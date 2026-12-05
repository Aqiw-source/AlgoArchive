"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");
const { buildDemo } = require("../scripts/build-demo.cjs");

async function main() {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "algo-demo-favorites-"));
  const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
  buildDemo(output, "/AlgoArchive/");
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, "http://127.0.0.1").pathname;
    if (!pathname.startsWith("/AlgoArchive/")) { response.writeHead(404).end(); return; }
    const relative = pathname.slice("/AlgoArchive/".length);
    const target = path.resolve(output, relative || "index.html");
    if (target !== output && !target.startsWith(output + path.sep)) { response.writeHead(403).end(); return; }
    fs.readFile(target || path.join(output, "index.html"), (error, content) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, { "Content-Type": mime[path.extname(target)] || "application/octet-stream" }).end(content);
    });
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    browser = await chromium.launch({ headless: true, channel: "msedge" });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/AlgoArchive/#home`);
    await page.locator('nav [data-nav="problem-links"]').click();
    const rows = page.locator("#problem-link-table tbody tr");
    await rows.nth(2).waitFor();
    assert.equal(await rows.count(), 3);
    assert.equal(await rows.nth(0).locator(".problem-title a").getAttribute("href"), "https://www.acwing.com/problem/content/6101/");
    assert.equal(await rows.nth(1).locator(".problem-title a").getAttribute("href"), "https://www.luogu.com.cn/problem/P1001");
    assert.equal(await rows.nth(0).getByRole("link", { name: "打开原题" }).count(), 1);
    assert.equal(await rows.nth(0).getByRole("button", { name: "复制链接" }).count(), 1);
    assert.equal(await rows.nth(2).locator(".problem-title a").count(), 0);
    assert.equal(await rows.nth(2).getByRole("link", { name: "打开原题" }).count(), 0);
    assert.equal(await rows.nth(2).getByRole("button", { name: "复制链接" }).count(), 0);
    assert.match(await rows.nth(2).innerText(), /暂无有效链接/);
    assert.deepEqual(pageErrors, []);
    console.log(JSON.stringify({ passed: true, sampleFavorites: await rows.allTextContents(), safeNote: true }));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(output, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
