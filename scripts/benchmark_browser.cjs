"use strict";
// Measures synchronous input handling. All requests use local fixtures, without starting a server.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const origin = "http://127.0.0.1:7890";
const algorithms = Array.from({ length: 200 }, (_, i) => ({
  id: "a" + i, name: "Algorithm " + i, category: "Data structures", description: "",
  links: [], snippets: [], sort_order: i,
}));
const problems = Array.from({ length: 5000 }, (_, i) => ({
  id: "p" + i, name: "题目 " + i, number: "P" + i, language: "cpp", url: "https://example.org/" + i,
  platform: "AtCoder", algorithm_ids: ["a" + (i % 200), "a" + ((i + 1) % 200)],
  global_order: 5000 - i, updated_at: "2026-12-01T00:00:00Z",
}));

async function measure(field, inputs) {
  return field.evaluate((element, values) => {
    const ms = [];
    for (const value of values) {
      element.value = value;
      const start = performance.now();
      element.dispatchEvent(new Event("input", { bubbles: true }));
      ms.push(Number((performance.now() - start).toFixed(3)));
    }
    const samples = ms.slice(1).sort((a, b) => a - b);
    return { first_ms: ms[0], median_ms: samples[Math.floor(samples.length / 2)], ms };
  }, inputs);
}

async function main() {
  const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: "msedge" });
  try {
    const page = await browser.newPage();
    let dataset = problems;
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url()), name = url.pathname;
      if (url.origin !== origin) return route.abort();
      if (name === "/api/state") return route.fulfill({ json: { algorithms, problems: dataset, contests: [] } });
      if (name.startsWith("/api/")) return route.fulfill({
        json: { app: "AlgoArchive", project_id: "demo", sidebar_art: { hidden: true, image: "debug" } },
      });
      const file = path.join(root, "web", name === "/" ? "index.html" : name);
      return fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
    });
    await page.goto(origin + "/#algorithms");
    const search = await measure(page.locator("#algorithm-search"), Array.from({ length: 8 }, (_, i) => "p" + (4999 - i)));
    assert.equal(await page.locator("#algorithm-list article").count(), 2);

    dataset = problems.slice(0, 1000);
    await page.goto(origin + "/?list#problems");
    const query = page.locator("#filter-query");
    const sameRows = await measure(query, Array.from({ length: 8 }, (_, i) => i % 2 ? "题目" : "题"));
    const handles = page.locator("[data-drag-algorithm-problem]");
    assert.equal(await handles.count(), 1000);
    assert.match(await handles.first().getAttribute("aria-label"), /题目 999/);
    const changedRows = await measure(query, Array.from({ length: 8 }, (_, i) => "题目 " + (i + 1)));
    assert.equal(await handles.count(), 111);
    assert.match(await handles.first().getAttribute("aria-label"), /题目 899/);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ browser: browser.version(), search, sameRows, changedRows }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
