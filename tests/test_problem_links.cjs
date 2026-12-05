'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const root = path.resolve(process.env.ALGOARCHIVE_QA_ROOT || path.join(__dirname, '..'));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'algo-link-browser-'));
  const screenshots = process.env.ALGOARCHIVE_QA_SCREENSHOTS || temp;
  let processInfo, browser;
  const errors = [], results = [];
  async function start() {
    const child = spawn(process.env.ALGOARCHIVE_TEST_PYTHON || 'python', [
      '-X', 'utf8', path.join(root, 'app.py'), '--port', '0', '--no-browser',
      '--data-dir', path.join(temp, 'data'), '--config-path', path.join(temp, 'config.json')
    ], { cwd: root, windowsHide: true, stdio: 'pipe' });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    processInfo = { child };
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline && child.exitCode === null) {
      const base = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (base) {
        const html = await fetch(base).then(response => response.text());
        const token = html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
        if (token) {
          Object.assign(processInfo, { base, token });
          return;
        }
      }
      await pause(100);
    }
    throw new Error('Preview did not start: ' + output);
  }
  async function api(route, method = 'GET', body) {
    const { base, token } = processInfo;
    const response = await fetch(base + route, {
      method, headers: { 'Content-Type': 'application/json', Origin: base, 'X-CSRF-Token': token },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json();
    assert.ok(response.ok, `${method} ${route}: ${JSON.stringify(data)}`);
    return data;
  }
  async function stop() {
    if (!processInfo) return;
    const child = processInfo.child;
    if (processInfo.token && child.exitCode === null) await api('/api/shutdown', 'POST', {});
    for (let i = 0; i < 100 && child.exitCode === null; i++) await pause(100);
    if (child.exitCode === null) child.kill();
  }
  const codeSnapshot = () => fs.readdirSync(path.join(temp, 'data', 'codes')).sort().map(name => [
    name, fs.readFileSync(path.join(temp, 'data', 'codes', name), 'utf8')
  ]);
  try {
    await start();
    const originURL = 'https://www.acwing.com/problem/content/1/?from=archive&tag=a%2Bb#submit';
    const contest = (await api('/api/contests', 'POST', {
      platform: 'AcWing', title: '独立统计回归比赛', url: 'https://www.acwing.com/activity/1/'
    })).contest;
    await api('/api/problems', 'POST', {
      platform: 'AcWing', name: '正式题库示例', url: originURL, contest_id: contest.id,
      code: 'int main(){return 0;}\n', language: 'cpp'
    });
    let state = await api('/api/state');
    const codes = codeSnapshot();
    async function assertIndependent() {
      assert.deepEqual(await api('/api/state'), state, 'formal library and all counters must be unchanged');
      assert.deepEqual(codeSnapshot(), codes, 'code directory must be unchanged');
    }
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write']
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => {
      if (response.status() >= 400 && response.url().startsWith(processInfo.base)) errors.push(response.url() + ' ' + response.status());
    });
    await page.goto(processInfo.base + '/#home');
    await page.locator('#nav-problems').getByText('1').waitFor();
    await page.locator('nav [data-nav="problem-links"]').click();
    await page.getByRole('heading', { name: '题目收藏', exact: true }).waitFor();
    assert.equal(await page.title(), '算法档案');
    assert.equal(await page.locator('#nav-problems').innerText(), '1');
    async function add(name, url, platform, builtIn = false) {
      await page.getByRole('button', { name: '添加收藏', exact: true }).click();
      assert.equal(await page.locator('#problem-link-form input').count(), 3);
      await page.locator('#problem-link-form [name="name"]').fill(name);
      if (builtIn) {
        await page.getByRole('combobox', { name: '所属平台' }).click();
        await page.getByRole('option', { name: platform, exact: true }).click();
      } else {
        await page.getByRole('combobox', { name: '所属平台' }).fill(platform);
      }
      await page.locator('#problem-link-form [name="url"]').fill(url);
      await page.getByRole('button', { name: '保存收藏', exact: true }).click();
      await page.locator('#problem-link-form').waitFor({ state: 'detached' });
      await page.locator('#problem-link-table tbody tr').filter({ hasText: name }).waitFor();
      assert.equal(await page.locator('#problem-link-table tbody tr').filter({ hasText: name })
        .locator('.platform-badge > span:last-child').innerText(), platform);
      await assertIndependent();
    }
    await add('加法收藏', originURL, 'AcWing', true);
    await add('洛谷 P1001 · A+B Problem', 'https://www.luogu.com.cn/problem/P1001?from=links#submit', '洛谷', true);
    await add('等待做的题', 'https://example.com/problems/3?x=1&y=2#examples', '自定义题站');
    assert.deepEqual(await page.locator('.problem-links-table th').allTextContents(), ['题目名称', '平台', '操作']);
    assert.equal((await page.locator('#problem-link-table').innerText()).includes(originURL), false);
    const search = page.locator('#problem-link-search');
    await search.fill('自定义题站');
    assert.equal(await page.locator('#problem-link-table tbody tr').count(), 1);
    await search.fill('a%2Bb');
    assert.equal(await page.locator('#problem-link-table tbody tr').count(), 1);
    assert.equal(await page.getByRole('button', { name: '一键逆序' }).isDisabled(), true);
    await search.fill('不存在的题');
    await page.getByRole('heading', { name: '没有找到匹配的题目收藏' }).waitFor();
    await search.fill('');
    assert.equal(await page.locator('#problem-link-table tbody tr').count(), 3);
    const first = page.locator('#problem-link-table tbody tr').filter({ hasText: '加法收藏' });
    await first.getByRole('button', { name: '复制链接' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), originURL);
    await context.route('https://www.acwing.com/**', route => route.fulfill({ body: '<title>原题跳转测试</title>' }));
    for (const link of [first.getByRole('link', { name: '加法收藏', exact: true }), first.getByRole('link', { name: '打开原题' })]) {
      const popupPromise = context.waitForEvent('page');
      await link.click();
      const popup = await popupPromise;
      await popup.waitForLoadState();
      assert.equal(popup.url(), originURL);
      assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      await popup.close();
    }
    await first.getByRole('button', { name: '编辑', exact: true }).click();
    assert.equal(await page.getByRole('combobox', { name: '所属平台' }).inputValue(), 'AcWing');
    const editedURL = originURL.replace('from=archive', 'from=edited');
    await page.locator('#problem-link-form [name="name"]').fill('加法收藏·已编辑');
    await page.locator('#problem-link-form [name="url"]').fill(editedURL);
    await page.getByRole('combobox', { name: '所属平台' }).fill('我的平台');
    await page.getByRole('button', { name: '保存修改', exact: true }).click();
    await page.locator('#problem-link-form').waitFor({ state: 'detached' });
    await assertIndependent();
    await first.getByRole('link', { name: '加法收藏·已编辑' }).waitFor();
    assert.match(await first.locator('.platform-badge').innerText(), /我的平台/);
    await first.getByRole('button', { name: '复制链接' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), editedURL);
    await page.setViewportSize({ width: 872, height: 1000 });
    let rows = await api('/api/problem-links');
    const original = rows.links.map(item => item.id);
    const dragResponse = page.waitForResponse(response => response.url().endsWith('/api/problem-links/order') && response.request().method() === 'PUT');
    const lastRow = page.locator('#problem-link-table tbody tr').last();
    const rect = await lastRow.boundingBox();
    await page.locator('[data-drag-algorithm-problem]').first().dragTo(lastRow, { targetPosition: { x: 80, y: rect.height - 3 } });
    assert.equal((await dragResponse).status(), 200);
    await page.getByText('题目收藏顺序已保存。', { exact: true }).last().waitFor();
    rows = await api('/api/problem-links');
    const draggedOrder = [original[1], original[2], original[0]];
    assert.deepEqual(rows.links.map(item => item.id), draggedOrder);
    await assertIndependent();
    await page.getByRole('button', { name: '一键逆序' }).click();
    await page.waitForFunction(id => document.querySelector('[data-problem-link-row]')?.dataset.problemLinkRow === id, original[0]);
    const reversed = [...draggedOrder].reverse();
    assert.deepEqual((await api('/api/problem-links')).links.map(item => item.id), reversed);
    await page.locator('[data-drag-algorithm-problem]').first().focus();
    await page.locator('[data-drag-algorithm-problem]').first().press('Alt+ArrowDown');
    const keyboardOrder = [reversed[1], reversed[0], reversed[2]];
    await page.waitForFunction(id => document.querySelector('[data-problem-link-row]')?.dataset.problemLinkRow === id, keyboardOrder[0]);
    await page.reload();
    await page.getByRole('heading', { name: '题目收藏', exact: true }).waitFor();
    assert.deepEqual((await api('/api/problem-links')).links.map(item => item.id), keyboardOrder);
    // The sidebar reduces list width before the old viewport breakpoint is reached.
    for (const width of [760, 761, 872, 960, 1024, 1100, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const titlesFit = await page.locator('.problem-links-table .problem-title > a')
        .evaluateAll(elements => elements.every(element =>
          element.getBoundingClientRect().height <= parseFloat(getComputedStyle(element).lineHeight) * 2 + 1));
      assert.equal(titlesFit, true, `titles must stay readable at viewport width ${width}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.screenshot({ path: path.join(screenshots, 'problem-links-desktop.png') });
    const backup = (await api('/api/backups/create', 'POST', {})).backup;
    const deletion = page.locator('#problem-link-table tbody tr').filter({ hasText: '等待做的题' });
    await deletion.getByRole('button', { name: '删除', exact: true }).click();
    assert.match(await page.locator('#delete-problem-link-form').innerText(), /等待做的题/);
    await page.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal((await api('/api/problem-links')).links.length, 3);
    await deletion.getByRole('button', { name: '删除', exact: true }).click();
    await page.getByRole('button', { name: '删除收藏', exact: true }).click();
    await page.locator('#delete-problem-link-form').waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelectorAll('[data-problem-link-row]').length === 2);
    await assertIndependent();
    await api('/api/backups/restore', 'POST', { name: backup.name, confirmed: true });
    assert.deepEqual((await api('/api/problem-links')).links.map(item => item.id), keyboardOrder);
    const restoredState = await api('/api/state');
    // Restore intentionally invalidates cached platform order revisions.
    const withoutOrderVersions = data => ({
      ...data,
      platform_problem_orders: Object.fromEntries(Object.entries(data.platform_problem_orders)
        .map(([key, value]) => [key, value.problem_ids]))
    });
    assert.deepEqual(withoutOrderVersions(restoredState), withoutOrderVersions(state));
    state = restoredState;
    await page.reload();
    await page.getByRole('heading', { name: '题目收藏', exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#problem-link-table').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(screenshots, 'problem-links-mobile.png') });
    await page.getByRole('button', { name: '添加收藏', exact: true }).click();
    const fields = page.locator('#problem-link-form');
    await fields.getByRole('combobox', { name: '所属平台' }).click();
    await page.getByRole('option', { name: 'Codeforces', exact: true }).click();
    await fields.getByRole('combobox', { name: '所属平台' }).blur();
    assert.equal(await fields.getByRole('button', { name: '保存收藏' }).isVisible(), true);
    await page.screenshot({ path: path.join(screenshots, 'problem-link-form-mobile.png') });
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.getByRole('button', { name: '添加收藏', exact: true }).click();
    const saveRect = await page.getByRole('button', { name: '保存收藏', exact: true }).boundingBox();
    assert.ok(saveRect.y >= 0 && saveRect.y + saveRect.height <= 500);
    await page.keyboard.press('Escape');
    await stop();
    await start();
    assert.deepEqual((await api('/api/problem-links')).links.map(item => item.id), keyboardOrder);
    assert.equal((await api('/api/problem-links')).links.find(item => item.name.startsWith('加法收藏')).url, editedURL);
    assert.equal((await api('/api/problem-links')).links.find(item => item.name.startsWith('加法收藏')).platform, '我的平台');
    await assertIndependent();
    await page.goto(processInfo.base + '/#problem-links');
    await page.getByRole('button', { name: '添加收藏', exact: true }).click();
    await page.locator('#problem-link-form [name="name"]').fill('题目稍后补链接');
    await page.getByRole('combobox', { name: '所属平台' }).fill('Codeforces');
    await page.locator('#problem-link-form [name="url"]').fill('无');
    await page.getByRole('button', { name: '保存收藏', exact: true }).click();
    await page.locator('#problem-link-form').waitFor({ state: 'detached' });
    const noteRow = page.locator('#problem-link-table tbody tr').filter({ hasText: '题目稍后补链接' });
    await noteRow.waitFor();
    assert.equal(await noteRow.locator('.problem-title a').count(), 0);
    assert.equal(await noteRow.getByRole('link', { name: '打开原题' }).count(), 0);
    assert.equal(await noteRow.getByRole('button', { name: '复制链接' }).count(), 0);
    assert.match(await noteRow.innerText(), /暂无有效链接/);
    await assertIndependent();
    await page.goto(processInfo.base + '/#home');
    await page.locator('#nav-problems').getByText('1').waitFor();
    assert.equal(await page.locator('#nav-contests').innerText(), '1');
    assert.deepEqual(errors, []);
    results.push('independent statistics and code files; add/search/edit/delete/copy/external tabs; real drag/reverse/keyboard sorting; reload/restart/backup restore; desktop/mobile/short window; no console errors or local 404s');
    console.log(JSON.stringify({ passed: true, results, temp, screenshots }, null, 2));
  } finally {
    if (browser) await browser.close();
    await stop();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
