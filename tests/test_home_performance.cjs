"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const root = path.resolve(__dirname, ".."), temp = fs.mkdtempSync(path.join(os.tmpdir(), "algo-home-performance-"));
  const child = spawn(process.env.ALGOARCHIVE_TEST_PYTHON || "python", ["-X", "utf8", "app.py", "--port", "0", "--data-dir", path.join(temp, "data"), "--config-path", path.join(temp, "config.json"), "--no-browser"], { cwd: root, windowsHide: true, stdio: "pipe" });
  let output = "", logs = "", browser;
  child.stdout.on("data", chunk => { output += chunk; logs += chunk; });
  child.stderr.on("data", chunk => { logs += chunk; });
  try {
    let base, token;
    for (let i = 0; i < 200 && child.exitCode === null; i++) {
      base = output.match(/(http:\/\/127\.0\.0\.1:\d+)\r?\n/)?.[1];
      if (base) {
        token = (await fetch(base).then(response => response.text()).catch(() => "")).match(/name="csrf-token" content="([^"]+)"/)?.[1];
        if (token) break;
      }
      await delay(100);
    }
    assert.ok(base && token, logs);
    const api = async (route, payload) => {
      const response = await fetch(base + route, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": token, Origin: base }, body: JSON.stringify(payload) });
      const body = await response.json();
      assert.ok(response.ok, route + ": " + response.status + " " + JSON.stringify(body));
      return body;
    };
    browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : { channel: "msedge" }) });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(base + "/#home");
    await page.locator(".stats-grid").waitFor();
    assert.equal(await page.locator(".home-intro").count(), 1, "an empty library keeps the onboarding card");

    const contest = (await api("/api/contests", { title: "Home count regression", platform: "Codeforces", url: "https://example.com/contest" })).contest;
    for (const [name, platform] of [["CF A", "Codeforces"], ["CF B", "codeforces"], ["AC A", "AtCoder"]]) {
      await api("/api/problems", { name, platform, contest_id: platform.toLowerCase().includes("codeforces") ? contest.id : null, url: "https://example.com/" + encodeURIComponent(name), language: "cpp", code: "int main() {}" });
    }

    await page.reload();
    await page.locator(".stats-grid").waitFor();
    assert.equal(await page.locator(".home-intro").count(), 0, "a populated library removes the duplicate introduction card");
    const readCards = () => page.locator(".stats-grid .stat-card").evaluateAll(cards => Object.fromEntries(cards.map(card => [card.querySelector(".stat-label")?.textContent.trim(), card.querySelector(".stat-value")?.textContent.trim()])));
    let cards = await readCards();
    assert.equal(cards.Codeforces, "2");
    assert.equal(cards.AtCoder, "1");
    assert.equal(await page.locator(".contest-home-section .contest-card-bottom > span").innerText(), "2 道题目");

    const fallbackPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await fallbackPage.route("**/api/state", async route => {
      const response = await route.fetch();
      const body = await response.json();
      delete body.stats;
      await route.fulfill({ response, body: JSON.stringify(body) });
    });
    await fallbackPage.goto(base + "/#home");
    await fallbackPage.locator(".stats-grid").waitFor();
    cards = await fallbackPage.locator(".stats-grid .stat-card").evaluateAll(items => Object.fromEntries(items.map(card => [card.querySelector(".stat-label")?.textContent.trim(), card.querySelector(".stat-value")?.textContent.trim()])));
    assert.equal(cards.Codeforces, "2", "demo-style state without stats uses a single-pass fallback");
    assert.equal(cards.AtCoder, "1");

    const first = (await api("/api/algorithms", { name: "First tag", category: "graph" })).algorithm;
    const second = (await api("/api/algorithms", { name: "Second tag", category: "dp" })).algorithm;
    await api("/api/problems", { name: "Shared needle", platform: "HDU", language: "cpp",
      url: "https://example.com/tagged", algorithm_ids: [first.id, second.id] });
    await page.goto(base + "/?search#algorithms");
    const search = page.locator("#algorithm-search");
    await search.fill("NEEDLE");
    assert.equal(await page.locator("#algorithm-list article").count(), 2, "search includes secondary tags");
    await page.locator("#algorithm-category").selectOption("dp");
    assert.equal(await page.locator("#algorithm-list article").count(), 1);
    await search.fill("fresh problem");
    assert.equal(await page.locator("#algorithm-list article").count(), 0);
    await api("/api/problems", { name: "Fresh problem", platform: "HDU", language: "cpp",
      url: "https://example.com/fresh", algorithm_id: second.id });
    await page.evaluate(() => {
      const channel = new BroadcastChannel("algoarchive.data.v1");
      channel.postMessage("changed");
      channel.close();
    });
    await page.locator("#algorithm-list article").waitFor();
    assert.equal(await search.inputValue(), "fresh problem");
    assert.equal(await page.locator("#algorithm-list article").getAttribute("data-order-id"), second.id);

    await page.goto(base + "/?table#problems");
    const query = page.locator("#filter-query");
    await query.fill("CF");
    const rows = page.locator("#problem-table tbody tr");
    assert.equal(await rows.count(), 2);
    const original = await rows.first().elementHandle();
    await query.fill("cf ");
    assert.ok(await original.evaluate(row => row.isConnected), "same results keep their DOM nodes");
    await query.fill("cf b");
    assert.equal(await rows.count(), 1);
    assert.match(await rows.locator(".drag-handle").getAttribute("aria-label"), /CF B/);
    await query.fill("no result");
    assert.equal(await rows.count(), 0);
    await query.clear();
    assert.equal(await rows.count(), 5);
    // Keep one real problem in the middle so opening and returning uses the actual API.
    const large = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    large.on("pageerror", e => errors.push(e.message));
    let realId;
    await large.route("**/api/state", async route => {
      const response = await route.fetch({ headers: { ...route.request().headers(), "X-AlgoArchive-State": "initial" } });
      const data = await response.json(), sample = data.problems[0];
      realId = sample.id;
      data.problems = Array.from({ length: 10000 }, (_, i) => i === 5000 ?
        { ...sample, global_order: i } :
        { ...sample, id: "fixture" + i, global_order: i, name: "Virtual " + i, url: "", number: String(i) });
      await route.fulfill({ response, json: data });
    });
    await large.goto(base + "/#problems");
    const rendered = large.locator("#problem-table .problem-row-preview");
    await rendered.first().waitFor();
    assert.equal(await rendered.first().locator(".problem-order").innerText(), "1");
    assert.ok(await rendered.count() < 100);
    await large.evaluate(() => scrollTo(0, document.body.scrollHeight / 2));
    await large.locator('[data-open-problem="' + realId + '"]').click({ timeout: 5000 });
    await large.locator("a.back-link[data-return-problem-list]").click();
    await large.waitForFunction(id => document.activeElement?.dataset.openProblem === id, realId, { timeout: 5000 });
    assert.ok(await large.evaluate(() => scrollY > 100000));
    for (const width of [1440, 390]) {
      await large.setViewportSize({ width, height: 844 });
      await large.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await large.locator('[data-virtual-index="9999"]').waitFor({ timeout: 5000 });
      assert.equal(await rendered.last().locator(".problem-order").innerText(), "10000");
      assert.match(await rendered.last().locator(".drag-handle").getAttribute("aria-label"), /Virtual 9999/);
      assert.ok(await rendered.count() < 100);
      await large.evaluate(() => scrollTo(0, 0));
      await large.locator('[data-virtual-index="0"]').waitFor();
    }
    await large.locator("#filter-query").fill("Virtual 9999");
    assert.equal(await rendered.count(), 1);
    await large.locator("#filter-query").clear();
    assert.ok(await rendered.count() < 100);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ virtualRows: 10000, passed: true, emptyLibraryIntro: true, populatedLibraryIntro: false, platformCounts: { Codeforces: cards.Codeforces, AtCoder: cards.AtCoder }, contestCount: 2, browser: browser.version() }, null, 2));
  } finally {
    await browser?.close();
    child.kill();
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) {}
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
