'use strict';

// Optional browser checks. Supply an installed Playwright module / Chrome via environment variables.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const Config = require('../game-config.js');
const { Session } = require('../game-core.js');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const output = process.env.SCREENSHOT_DIR || path.join(os.tmpdir(), 'yangshan-game-preview');
const failures = [];

async function snapshot(page) {
  return page.locator('.slot').evaluateAll(slots => slots.map(slot => slot.querySelector('img')?.getAttribute('src') || null));
}

async function hint(page) {
  const board = (await snapshot(page)).map(src => src ? path.basename(src, '.svg') : null);
  const name = await page.locator('#container-name').textContent();
  const containerId = Object.values(Config.containers).find(container => container.name === name)?.id;
  assert.ok(containerId, '从界面读取当前箱型');
  const lock = await page.locator('#tank-lock').textContent();
  const tankMedium = containerId === 'tank' && lock.startsWith('介质已锁定') ? Object.values(Config.goods).find(good => lock.includes(good.name))?.id : null;
  const move = Session.prototype.hint.call({ containerId, state: { board, tankMedium, status: 'playing' } });
  assert.ok(move, '测试读取货架后能计算下一步移动');
  return { from: page.locator(`.slot[data-index="${move.from}"]`), to: page.locator(`.slot[data-index="${move.to}"]`) };
}

async function point(locator) {
  const rect = await locator.boundingBox();
  assert.ok(rect);
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height * 0.67 };
}

async function mouseDrag(page, from, to) {
  const a = await point(from);
  const b = await point(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
}

async function touchDrag(page, from, to) {
  const a = await point(from);
  const b = await point(to);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  for (let step = 1; step <= 8; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * step / 8, y: a.y + (b.y - a.y) * step / 8 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function draw(page, id, roll) {
  await page.locator('#skip-story').click();
  await page.evaluate(value => { window.savedRandom = Math.random; Math.random = () => value; }, roll);
  await page.locator('#draw-button').click();
  await page.clock.runFor(400);
  await page.locator('#identity-info').waitFor({ state: 'visible' });
  await page.evaluate(() => { Math.random = window.savedRandom; delete window.savedRandom; });
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'revealed');
  assert.equal(await page.locator('#identity-character').getAttribute('data-type'), id);
  assert.equal(await page.locator('#identity-character-image').getAttribute('src'), `assets/characters/${id}.svg`);
  assert.equal(await page.locator('#go-warehouse').isHidden(), true, '首次查看技能前保留探索提示');
  await page.locator('#identity-character').click();
  await page.locator('#skill-modal').waitFor({ state: 'visible' });
  await page.locator('#close-skill').click();
  await page.locator('#go-warehouse').click();
  assert.equal(await page.locator('.slot.occupied').count(), 18);
  assert.equal(await page.locator('.slot.empty').count(), 9);
  assert.equal(await page.locator('.shelf').count(), 9);
  const before = await page.locator('#time-value').textContent();
  await page.clock.fastForward(500);
  assert.equal(await page.locator('#time-value').textContent(), before, '说明页不启动倒计时');
  await page.locator('#start-game').click();
}

async function run() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  try {
    for (const [id, roll, mobile] of [['dry', 0.2, false], ['reefer', 0.5, true], ['tank', 0.75, false], ['flat', 0.9, false]]) {
      if (process.env.TEST_CONTAINER && process.env.TEST_CONTAINER !== id) continue;
      const context = await browser.newContext({ viewport: mobile ? { width: 844, height: 390 } : { width: 1600, height: 900 }, hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce' });
      const page = await context.newPage();
      page.on('pageerror', error => failures.push(`${id}: ${error.message}`));
      page.on('requestfailed', request => failures.push(`${id}: ${request.url()} ${request.failure()?.errorText}`));
      page.on('request', request => { if (/^https?:/.test(request.url())) failures.push(`意外网络请求: ${request.url()}`); });
      await page.clock.install();
      await page.goto(url);
      if (mobile) {
        await page.screenshot({ path: path.join(output, 'mobile-layout.png') });
        const fits = await page.locator('#skip-story').evaluate(element => {
          const rect = element.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        });
        assert.ok(fits, '手机横屏下剧情按钮在视口内');
      }
      if (id === 'dry') {
        await page.screenshot({ path: path.join(output, '01-story.png') });
        for (let step = 0; step < 3; step++) await page.locator('#story-next').click();
        assert.match(await page.locator('#story-next').textContent(), /开启我的航行/);
      }
      await draw(page, id, roll);
      if (id === 'flat') {
        await page.clock.fastForward(46_000);
        await page.locator('#result-screen').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#seal-button').isDisabled(), true);
        assert.equal((await page.evaluate(() => window.lastShipmentResult)).loadedBatches, 0);
        await page.locator('#retry-button').click();
        assert.equal(await page.locator('#time-value').textContent(), '45');
        assert.equal(await page.locator('.slot.occupied').count(), 18);
        await page.locator('#start-game').click();
      }
      await page.screenshot({ path: path.join(output, mobile ? '03-mobile.png' : `02-warehouse-${id}.png`) });
      let move = await hint(page);
      if (mobile) {
        await move.from.tap();
        await move.to.tap();
      } else await mouseDrag(page, move.from, move.to);
      assert.equal(await page.locator('#batch-number').textContent(), '1', '真实输入完成首批装箱');
      assert.equal(await page.locator('.slot.occupied').count(), 15, '补货前先消除三件');
      await page.clock.fastForward(310);
      assert.equal(await page.locator('.slot.occupied').count(), 18, '约300ms后整组三件补货');
      if (id === 'tank') assert.match(await page.locator('#tank-lock').textContent(), /介质已锁定/);

      // A legal move which cannot clear must not refill. A same-shelf move must be rejected.
      const board = await snapshot(page);
      let ordinary;
      let illegal;
      for (let from = 0; from < 27; from++) for (let to = 0; to < 27; to++) {
        if (!board[from] || board[to]) continue;
        if (Math.floor(from / 3) === Math.floor(to / 3)) illegal ||= { from, to };
        else {
          const row = board.slice(Math.floor(to / 3) * 3, Math.floor(to / 3) * 3 + 3);
          row[to % 3] = board[from];
          if (!row.every(item => item === board[from])) ordinary ||= { from, to };
        }
      }
      assert.ok(illegal && ordinary);
      const slot = index => page.locator(`.slot[data-index="${index}"]`);
      await slot(illegal.from).click();
      await slot(illegal.to).click();
      assert.deepEqual(await snapshot(page), board);
      await page.keyboard.press('Escape');
      if (mobile) await touchDrag(page, slot(ordinary.from), slot(ordinary.to));
      else { await slot(ordinary.from).click(); await slot(ordinary.to).click(); }
      const moved = await snapshot(page);
      assert.equal(moved[ordinary.to], board[ordinary.from]);
      assert.equal(moved[ordinary.from], null);
      await page.clock.fastForward(400);
      assert.deepEqual(await snapshot(page), moved, '纯移动不得补货');

      if (id === 'reefer' || id === 'flat') {
        await page.clock.fastForward(46_000);
      } else {
        let moves = 0;
        while (await page.locator('#result-screen').isHidden() && moves++ < 150) {
          move = await hint(page);
          await move.from.click();
          await move.to.click();
          await page.clock.fastForward(310);
        }
        assert.ok(moves < 150, '持续理货可达到容量');
      }
      await page.locator('#result-screen').waitFor({ state: 'visible' });
      const result = await page.evaluate(() => window.lastShipmentResult);
      assert.equal(result.containerId, id);
      assert.equal(result.initialValue, result.cargo.reduce((sum, item) => sum + item.value, 0));
      assert.equal(result.procurementCost, result.cargo.reduce((sum, item) => sum + item.cost, 0));
      assert.equal(result.loadedBatches, result.cargo.reduce((sum, item) => sum + item.batches, 0));
      assert.equal(result.clearedGroups, result.loadedBatches + result.returnedBatches);
      if (id === 'dry' || id === 'tank') { assert.equal(result.loadedBatches, 10); assert.equal(result.endReason, 'capacity'); }
      else assert.equal(result.endReason, 'timeout');
      if (id === 'tank') assert.ok(result.cargo.every(item => item.goodsId === result.tankMedium));
      assert.deepEqual(await page.locator('#result-screen button').evaluateAll(buttons => buttons.map(button => button.id)), ['retry-button', 'seal-button'], '结算页只保留重新挑战和封箱操作');
      assert.equal(await page.locator('#json-button,#json-modal,#json-output,#close-json,#download-json').count(), 0, 'JSON入口和弹窗已移除');
      await page.screenshot({ path: path.join(output, `04-manifest-${id}.png`) });
      await page.locator('#seal-button').click();
      await page.locator('#sealed-screen').waitFor({ state: 'visible' });
      if (id === 'dry') await page.screenshot({ path: path.join(output, '05-sealed.png') });
      await page.locator('#new-journey').click();
      assert.equal(await page.locator('#draw-button').isEnabled(), true);
      const missingImages = await page.locator('img').evaluateAll(images => images.filter(image => image.getAttribute('src') && image.complete && !image.naturalWidth).map(image => image.src));
      assert.deepEqual(missingImages, []);
      console.log(`PASS ${id}: ${mobile ? '844×390 触屏点击与拖拽' : '1600×900 鼠标拖拽与点击'}，${result.loadedBatches}批，${result.endReason}，货值${result.initialValue}，成本${result.procurementCost}`);
      await context.close();
    }
    assert.deepEqual(failures, [], '无浏览器异常、缺失资源或网络依赖');
    console.log(`Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
