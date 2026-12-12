"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const root = path.resolve(process.env.ALGOARCHIVE_QA_ROOT || path.join(__dirname, ".."));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "algo-lock-qa-"));
  const listener = http.createServer();
  await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const executable = process.env.ALGOARCHIVE_QA_EXECUTABLE;
  const child = spawn(executable || process.env.ALGOARCHIVE_TEST_PYTHON || "python", [...(executable ? [] : ["-X", "utf8", path.join(root, "app.py")]), "--port", String(port), "--data-dir", path.join(temp, "中文 题库"), "--config-path", path.join(temp, "配置.json"), "--no-browser"], { cwd: root, windowsHide: true, stdio: "pipe" });
  let logs = "", browser, token;
  child.stdout.on("data", b => { logs += b; }); child.stderr.on("data", b => { logs += b; });
  try {
    for (let i = 0; i < 100; i++) {
      try { token = (await fetch(base + "/").then(r => r.text())).match(/name="csrf-token" content="([^"]+)"/)?.[1]; if (token) break; } catch (_) {}
      await delay(100);
    }
    assert.ok(token, logs);
    async function api(route, method = "GET", body) {
      const r = await fetch(base + route, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": token, Origin: base }, body: body ? JSON.stringify(body) : undefined });
      const data = await r.json(); assert.ok(r.ok, `${route}: ${r.status} ${JSON.stringify(data)}`); return data;
    }
    const problem = (await api("/api/problems", "POST", { platform: "HDU", name: "Lock regression", url: "https://example.com/lock", language: "cpp", code: "int main(){return 0;}\n", tests: [{input:"", output:""}] })).problem;
    const algorithm = (await api("/api/algorithms", "POST", { name: "Lock templates" })).algorithm;
    const snippet = (await api(`/api/algorithms/${algorithm.id}/snippets`, "POST", { title: "Lock template", language: "cpp", code: "int main(){return 0;}\n" })).snippet;
    browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {channel:"msedge"}) });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [], requests = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => {
      if(m.type()==="error" && !/Failed to load resource: the server responded with a status of (409|503)/.test(m.text())) errors.push(m.text());
    });
    page.on("dialog", d => d.accept());
    page.on("request", r => { if (r.method() === "PUT") requests.push({url:r.url(),body:r.postDataJSON()}); });
    const results = [];
    const multi = await browser.newPage({viewport:{width:390,height:844}});
    multi.on("dialog", dialog => dialog.accept(dialog.type()==="prompt" ? "第二解法" : undefined));
    multi.on("pageerror", e=>errors.push(e.message));
    await multi.goto(`${base}/#problem/${problem.id}`);
    await multi.locator('[data-edit-solution="add"]').click();
    const alternate = '#include <iostream>\nint main(){std::cout << 73;}\n';
    await multi.locator('#code-input').fill(alternate);
    await multi.getByRole('button',{name:'主代码',exact:true}).click();
    assert.equal(await multi.locator('#code-input').inputValue(),problem.code);
    await multi.getByRole('button',{name:'主代码',exact:true}).press('ArrowRight');
    assert.equal(await multi.locator('.solution-tab:focus').textContent(),'第二解法');
    assert.equal(await multi.locator('#code-input').inputValue(),alternate);
    await multi.locator('#save-problem').click();
    await multi.waitForFunction(()=>document.querySelector('#save-state')?.classList.contains('saved'));
    await multi.reload();
    await multi.getByRole('button',{name:'主代码',exact:true}).press('ArrowRight');
    assert.equal(await multi.locator('.solution-tab:focus').textContent(),'第二解法');
    assert.equal(await multi.locator('#code-input').inputValue(),alternate);
    const savedMulti=(await api(`/api/problems/${problem.id}`)).problem;
    assert.equal(savedMulti.code,problem.code);
    assert.equal(savedMulti.solutions[0].code,alternate);
    if (process.env.ALGOARCHIVE_TEST_REAL_CPP === "1") {
      await multi.locator('#cph-expected-output').fill('73');
      await multi.locator('[data-run-cph-current]').click();
      await multi.locator('#cph-results .cph-result.passed').waitFor({timeout:45000});
      results.push('real C++ runner compiled the selected secondary solution and returned 73');
      await multi.locator('#cph-expected-output').fill('');
    }
    await multi.goto(`${base}/#problems`);
    await multi.locator('[data-problem-preview]').first().press('Enter');
    await multi.getByRole('button',{name:'第二解法',exact:true}).click();
    assert.match(await multi.locator('.preview-code').innerText(),/std::cout << 73/);
    if(process.env.ALGOARCHIVE_QA_SCREENSHOTS){
      const dir=process.env.ALGOARCHIVE_QA_SCREENSHOTS;
      await multi.locator('dialog[open]').screenshot({path:path.join(dir,'solution-tabs-mobile.png')});
      await multi.setViewportSize({width:1440,height:1000});
      await multi.goto(`${base}/#problem/${problem.id}`);
      await multi.getByRole('button',{name:'第二解法',exact:true}).click();
      await multi.locator('.solution-picker').screenshot({path:path.join(dir,'solution-tabs-desktop.png')});
    }
    await multi.close();
    results.push('secondary solution: switch with unsaved input, save, reload, mobile preview, primary code preserved');
    const cases=[{input:"\n31 42",output:"73"},{input:"-5 2",output:"-3"},{input:"6\n9",output:"15"}];
    const original=(await api("/api/problems","POST",{platform:"AcWing",name:"两数相加",url:"https://example.com/practice",language:"cpp",code:"// archived solution\nint main(){}\n",tests:cases})).problem;
    const practicePath=`/api/problems/${original.id}`;
    const beforePractice=(await api(practicePath)).problem;
    const screenshots=process.env.ALGOARCHIVE_QA_SCREENSHOTS;
    const code=page.locator("#code-input");
    await page.goto(`${base}/#compiler`);
    await code.fill("// ordinary playground");
    await page.locator("#cph-input").fill("private input");
    await page.locator("#save-playground").click();
    await page.locator("#code-lock-toggle").check();
    await page.goto(`${base}/#problem/${original.id}`);
    await page.locator('[data-cph-case="2"]').click();
    const transfer=page.getByRole("button",{name:"带用例去试跑"});
    await page.locator("#cph-input").fill("unsaved");
    await transfer.click();
    await page.getByText(/用例有修改，请先/).waitFor();
    assert.equal(await page.locator("#cph-input").inputValue(),"unsaved");
    await page.locator("#cph-input").fill(cases[2].input);
    if(screenshots)await page.locator(".cph-runner-head").screenshot({path:path.join(screenshots,"practice-entry.png")});
    await transfer.click();
    await page.locator("#playground-form").waitFor();
    assert.equal(page.url(),`${base}/#compiler?problem=${original.id}`);
    assert.equal(await page.title(),"算法档案");
    assert.match(await page.locator(".page-header").innerText(),/两数相加/);
    assert.equal(await page.locator(".cph-case-tab.active").getAttribute("data-cph-case"),"2");
    assert.equal(await page.locator("#cph-input").inputValue(),cases[2].input);
    assert.equal(await page.locator("#cph-expected-output").inputValue(),"15");
    assert.doesNotMatch(await code.inputValue(),/archived solution|ordinary playground/);
    assert.ok(await code.isEditable());
    assert.equal(await page.locator("#cph-tests-state").textContent(),"尚未保存");
    const rewrite="#include <iostream>\nint main(){int a,b; std::cin >> a >> b; std::cout << a+b;}\n";
    await code.fill(rewrite);
    assert.match(await page.locator("#cph-tests-state").textContent(),/尚未保存/);
    if(process.env.ALGOARCHIVE_TEST_REAL_CPP==="1"){
      const run=page.waitForRequest(r=>r.url()===base+"/api/compiler/run");
      await page.locator("[data-run-cph-all]").click();
      assert.deepEqual((await run).postDataJSON().tests,cases);
      await page.getByText("3 / 3 通过",{exact:true}).waitFor({timeout:45000});
      if(screenshots){
        await page.locator("#toast-area .toast").first().waitFor({state:"hidden"});
        await page.locator(".cph-runner").screenshot({path:path.join(screenshots,"practice-results.png")});
      }
      results.push("real standalone C++ run passed all three copied cases");
    }
    await page.locator("#cph-input").fill("practice only");
    await code.press("Control+s");
    await page.locator("#save-state.saved").waitFor();
    assert.match(await page.locator("#cph-tests-state").textContent(),/草稿已保存/);
    await page.reload();
    await page.locator("#playground-form").waitFor();
    assert.equal(await code.inputValue(),rewrite);
    await page.locator('[data-cph-case="2"]').click();
    assert.equal(await page.locator("#cph-input").inputValue(),"practice only");
    await page.getByText("返回原题编辑页",{exact:false}).click();
    await page.setViewportSize({width:390,height:844});
    await transfer.waitFor();
    assert.equal(await code.inputValue(),original.code);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(screenshots)await page.locator(".cph-runner-head").screenshot({path:path.join(screenshots,"practice-mobile.png")});
    await transfer.click();
    await page.locator("#playground-form").waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await code.inputValue(),rewrite);
    await page.locator('[data-cph-case="2"]').click();
    assert.equal(await page.locator("#cph-input").inputValue(),cases[2].input);
    await page.locator("[data-reset-playground]").click();
    assert.notEqual(await code.inputValue(),rewrite);
    assert.equal(await page.locator(".cph-case-tab").count(),3);
    assert.deepEqual((await api(practicePath)).problem,beforePractice);
    assert.equal(requests.length,0,"practice must not write to the problem API");
    await page.setViewportSize({width:1440,height:1000});
    await page.locator('nav [data-nav="compiler"]').click();
    await page.waitForFunction(()=>document.querySelector("#code-input")?.readOnly);
    assert.equal(await code.inputValue(),"// ordinary playground");
    assert.equal(await page.locator("#cph-input").inputValue(),"private input");
    results.push("problem practice: copy, save, reload, return, reset and isolation from locked playground");
    for (const [kind, entity, resource] of [["problem", problem, "problems"], ["snippet", snippet, "algorithm-snippets"]]) {
      await page.goto(`${base}/#${kind}/${entity.id}`);
      await page.locator("#code-input").waitFor();
      const code = `// unsaved ${kind}\nint main(){return 42;}\n`;
      await page.locator("#code-input").fill(code);
      if (kind === "problem") await page.locator("#cph-input").fill("draft test input");
      requests.length = 0;
      let releaseLock, lockStarted, lockWaitTimer;
      const lockGate = new Promise(resolve => {releaseLock=resolve;});
      const started = new Promise((resolve,reject) => {
        lockStarted=resolve;
        lockWaitTimer=setTimeout(()=>reject(new Error("Lock request was not sent within 15 seconds")),15000);
      });
      const lockURL = `**/api/${resource}/${entity.id}/code-lock`;
      await page.route(lockURL, async route => {lockStarted(); await lockGate; await route.continue();});
      try {
        await page.locator("#code-lock-toggle").click();
        await started;
        assert.equal(await page.locator("#editor-language").isDisabled(), true, "language must be frozen while the lock request is pending");
        assert.equal(await page.locator("#code-input").evaluate(el => el.readOnly), true);
      } finally { clearTimeout(lockWaitTimer); releaseLock(); }
      await page.waitForFunction(() => !document.querySelector("#code-lock-toggle").disabled);
      await page.unroute(lockURL);
      let saved = (await api(`/api/${resource}/${entity.id}`))[kind];
      assert.equal(saved.code, code, `${kind}: enabling the lock must persist the unsaved code first; requests=${JSON.stringify(requests)}`);
      assert.equal(saved.code_locked, true);
      if (kind === "problem") assert.equal(saved.tests[0].input, "draft test input");
      assert.equal(await page.locator("#code-input").inputValue(), code);
      assert.equal(await page.locator("#code-input").evaluate(el => el.readOnly), true);
      assert.equal(requests.length, 2, "draft save followed by lock");
      await page.locator(`#save-${kind}`).click();
      await page.waitForFunction(() => !document.querySelector("#save-problem, #save-snippet").disabled);
      assert.equal(await page.locator("#editor-error").textContent(), "");
      await page.locator("#code-lock-toggle").uncheck();
      await page.waitForFunction(() => !document.querySelector("#code-input").readOnly);
      const draft = code + "// validation failure\n";
      await page.locator("#code-input").fill(draft);
      const required = page.locator(kind === "problem" ? '#problem-form input[name="name"]' : '#snippet-form input[name="title"]');
      await required.fill("");
      requests.length = 0;
      await page.locator("#code-lock-toggle").click();
      await delay(250);
      saved = (await api(`/api/${resource}/${entity.id}`))[kind];
      assert.equal(saved.code_locked, false, "validation failure must not lock");
      assert.equal(requests.length, 0);
      assert.equal(await page.locator("#code-lock-toggle").isChecked(), false);
      assert.equal(await page.locator("#code-input").inputValue(), draft);
      assert.equal(await page.locator("#code-input").evaluate(el => el.readOnly), false);
      await required.fill(kind === "problem" ? "Lock regression" : "Lock template");
      const detailURL = `**/api/${resource}/${entity.id}`;
      await page.route(detailURL, route => route.request().method() === "PUT" ? route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Injected save failure"})}) : route.continue());
      await page.locator("#code-lock-toggle").click();
      await page.waitForFunction(() => document.querySelector("#editor-error").textContent.includes("Injected save failure"));
      assert.equal((await api(`/api/${resource}/${entity.id}`))[kind].code_locked, false);
      assert.equal(await page.locator("#code-input").inputValue(), draft);
      assert.equal(await page.locator("#code-input").evaluate(el => el.readOnly), false);
      assert.equal(await page.locator("#code-lock-toggle").isChecked(), false);
      await page.unroute(detailURL);
      const latest = (await api(`/api/${resource}/${entity.id}`))[kind];
      await api(`/api/${resource}/${entity.id}`, "PUT", {...latest, ...(kind === "problem" ? {name:"Other window"} : {title:"Other window"})});
      await page.locator("#code-lock-toggle").click();
      await page.waitForFunction(() => !document.querySelector("#code-lock-toggle").disabled);
      assert.equal((await api(`/api/${resource}/${entity.id}`))[kind].code_locked, false);
      assert.equal(await page.locator("#code-input").inputValue(), draft);
      assert.equal(await page.locator("#code-input").evaluate(el => el.readOnly), false);
      await page.waitForFunction(() => document.querySelector("#editor-error").textContent.includes("记录已发生变化"));
      assert.match(await page.locator("#editor-error").textContent(),/请先复制当前代码/);
      await page.reload(); await page.locator("#code-input").waitFor();
      const retryCode = code + "// lock request retry\n";
      await page.locator("#code-input").fill(retryCode);
      await page.route(`**/api/${resource}/${entity.id}/code-lock`, route => route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Injected lock failure"})}));
      const failedLock = page.waitForResponse(response => response.url().endsWith(`/api/${resource}/${entity.id}/code-lock`) && response.status() === 503);
      await page.locator("#code-lock-toggle").click();
      await failedLock;
      await page.waitForFunction(() => !document.querySelector("#code-lock-toggle").disabled && !document.querySelector("#code-input").readOnly);
      saved = (await api(`/api/${resource}/${entity.id}`))[kind];
      assert.equal(saved.code, retryCode);
      assert.equal(saved.code_locked, false);
      assert.equal(await page.locator("#code-input").evaluate(el => el.readOnly), false);
      await page.unroute(`**/api/${resource}/${entity.id}/code-lock`);
      await page.locator("#code-lock-toggle").click();
      await page.waitForFunction(() => document.querySelector("#code-input").readOnly && !document.querySelector("#code-lock-toggle").disabled);
      assert.equal((await api(`/api/${resource}/${entity.id}`))[kind].code_locked, true);
      for (const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
        await page.setViewportSize(viewport);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const output = process.env.ALGOARCHIVE_QA_ARTIFACTS || path.join(temp, "screenshots"); fs.mkdirSync(output,{recursive:true});
        await page.screenshot({path:path.join(output,`${kind}-${viewport.width}.png`)});
      }
      await page.setViewportSize({width:1440,height:1000});
      await page.locator("#code-lock-toggle").uncheck();
      await page.waitForFunction(() => !document.querySelector("#code-input").readOnly);
      if (kind === "problem") await page.locator("#cph-input").fill("tests-only draft");
      else await page.locator('#snippet-form input[name="title"]').fill("Metadata-only draft");
      await page.route("**/api/state", route => route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Injected refresh failure"})}));
      await page.locator("#code-lock-toggle").click();
      await page.waitForFunction(() => document.querySelector("#code-input").readOnly && !document.querySelector("#code-lock-toggle").disabled);
      saved = (await api(`/api/${resource}/${entity.id}`))[kind];
      assert.equal(saved.code_locked, true);
      if (kind === "problem") assert.equal(saved.tests[0].input, "tests-only draft");
      else assert.equal(saved.title, "Metadata-only draft");
      await page.unroute("**/api/state");
      results.push(`${kind}: save-before-lock, subsequent save, unlock, validation failure, HTTP failure, version conflict, lock failure/retry, desktop/mobile`);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({outcome:"PASS", results, temp}, null, 2));
  } finally {
    if (browser) await browser.close();
    if(token) {
      await fetch(base+"/api/shutdown",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":token,Origin:base},body:"{}",signal:AbortSignal.timeout(5000)}).catch(()=>{});
    }
    if (child.exitCode === null) child.kill();
    for (let i = 0; i < 30 && child.exitCode === null; i++) await delay(100);
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
