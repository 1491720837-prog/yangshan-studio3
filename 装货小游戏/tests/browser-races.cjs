'use strict';

// Optional real-browser checks. Use the same environment variables as browser-smoke.cjs.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const Config = require('../game-config.js');
const { Session } = require('../game-core.js');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const errors = [];

const slot = (page, index) => page.locator(`.slot[data-index="${index}"]`);

async function snapshot(page) {
  return page.locator('.slot').evaluateAll(slots => slots.map(element => element.querySelector('img')?.getAttribute('src') || null));
}

async function point(locator) {
  const rect = await locator.boundingBox();
  assert.ok(rect, '交互货位应可见');
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height * 0.67 };
}

async function setDrawRoll(page, roll) {
  await page.evaluate(value => {
    window.raceTestRandom ||= Math.random;
    Math.random = () => value;
  }, roll);
}

async function restoreRandom(page) {
  await page.evaluate(() => {
    Math.random = window.raceTestRandom;
    delete window.raceTestRandom;
  });
}

async function finishDraw(page, roll = 0.2) {
  await setDrawRoll(page, roll);
  await page.locator('#draw-button').click();
  await page.clock.runFor(400);
  await page.locator('#identity-info').waitFor({ state: 'visible' });
  await restoreRandom(page);
}

async function unlockSkills(page) {
  await page.locator('#identity-character').click();
  await page.locator('#skill-modal').waitFor({ state: 'visible' });
  await page.locator('#close-skill').click();
}

async function startWarehouse(page) {
  await page.locator('#skip-story').click();
  await finishDraw(page);
  await unlockSkills(page);
  await page.locator('#go-warehouse').click();
  await page.locator('#start-game').click();
  assert.equal(await page.locator('.slot.occupied').count(), 18);
}

async function clearFirstBatch(page) {
  const board = (await snapshot(page)).map(src => src ? path.basename(src, '.svg') : null);
  const name = await page.locator('#container-name').textContent();
  const containerId = Object.values(Config.containers).find(container => container.name === name)?.id;
  assert.ok(containerId, '从界面读取当前箱型');
  const lock = await page.locator('#tank-lock').textContent();
  const tankMedium = containerId === 'tank' && lock.startsWith('介质已锁定') ? Object.values(Config.goods).find(good => lock.includes(good.name))?.id : null;
  const move = Session.prototype.hint.call({ containerId, state: { board, tankMedium, status: 'playing' } });
  assert.ok(move, '测试读取货架后能计算第一批移动');
  await slot(page, move.from).click();
  await slot(page, move.to).click();
  assert.equal(await page.locator('#batch-number').textContent(), '1');
  assert.equal(await page.locator('.slot.occupied').count(), 15);
}

function ordinaryMove(board, fixedFrom) {
  for (let from = 0; from < board.length; from++) {
    if (!board[from] || (fixedFrom !== undefined && fixedFrom !== from)) continue;
    for (let to = 0; to < board.length; to++) {
      if (board[to] || Math.floor(from / 3) === Math.floor(to / 3)) continue;
      const row = board.slice(Math.floor(to / 3) * 3, Math.floor(to / 3) * 3 + 3);
      row[to % 3] = board[from];
      if (!row.every(id => id === board[from])) return { from, to };
    }
  }
  assert.fail('应始终存在不消除的跨格移动');
}

async function beginMouseDrag(page, from) {
  const start = await point(slot(page, from));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 14, start.y - 10, { steps: 3 });
  assert.equal(await page.locator('.drag-ghost').count(), 1);
  assert.equal(await slot(page, from).evaluate(element => element.classList.contains('drag-source')), true);
}

async function refillDuringDrag(page) {
  await startWarehouse(page);
  await clearFirstBatch(page);
  const beforeRefill = await snapshot(page);
  const from = beforeRefill.findIndex(Boolean);
  await beginMouseDrag(page, from);
  await page.clock.fastForward(310);
  assert.equal(await page.locator('.slot.occupied').count(), 18, '拖动期间补货仍按时完成');
  assert.equal(await slot(page, from).evaluate(element => element.classList.contains('drag-source')), true, '补货重绘必须保留正在拖动的源样式');
  assert.equal(await page.locator('.drag-ghost').count(), 1, '补货不会移除或复制拖影');
  const board = await snapshot(page);
  const move = ordinaryMove(board, from);
  const end = await point(slot(page, move.to));
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.mouse.up();
  const expected = board.slice();
  expected[move.to] = expected[move.from];
  expected[move.from] = null;
  assert.deepEqual(await snapshot(page), expected, '补货后的拖放仍准确移动原货物');
  assert.equal(await page.locator('.drag-ghost').count(), 0);
  assert.equal(await page.locator('.drag-source').count(), 0);
}

async function cancelTouchDrag(page) {
  await startWarehouse(page);
  const before = await snapshot(page);
  const move = ordinaryMove(before);
  const start = await point(slot(page, move.from));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 16, y: start.y - 10 }] });
    assert.equal(await page.locator('.drag-ghost').count(), 1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  } finally {
    await cdp.detach();
  }
  assert.deepEqual(await snapshot(page), before, '浏览器取消触摸不能移动或消除货物');
  assert.equal(await page.locator('.drag-ghost').count(), 0);
  assert.equal(await page.locator('.drag-source,.drop-hover,.slot.selected').count(), 0, '取消后清除全部临时交互状态');
  await slot(page, move.from).tap();
  await slot(page, move.to).tap();
  const expected = before.slice();
  expected[move.to] = expected[move.from];
  expected[move.from] = null;
  assert.deepEqual(await snapshot(page), expected, '取消之后下一次触摸仍可正常移动');
}

async function abandonPendingRefill(page) {
  await startWarehouse(page);
  await clearFirstBatch(page);
  const oldBoard = await snapshot(page);
  await page.locator('#reroll-button').click();
  await page.clock.fastForward(400);
  assert.deepEqual(await snapshot(page), oldBoard, '离开仓库必须取消旧局尚未执行的补货');
  assert.equal(await page.locator('#draw-button').isEnabled(), true);
  assert.equal(await page.locator('#identity-info').isHidden(), true);
  await finishDraw(page, 0.5);
  await unlockSkills(page);
  await page.locator('#go-warehouse').click();
  const newBoard = await snapshot(page);
  assert.equal(newBoard.filter(Boolean).length, 18);
  assert.equal(await page.locator('#container-name').textContent(), '冷藏箱');
  assert.equal(await page.locator('#batch-number').textContent(), '0');
  assert.equal(await page.locator('#value-number').textContent(), '0');
  assert.equal(await page.locator('#time-value').textContent(), '45');
  await page.clock.fastForward(1000);
  assert.deepEqual(await snapshot(page), newBoard);
  assert.equal(await page.locator('#time-value').textContent(), '45', '新局说明页不会继承旧计时器');
  await page.locator('#start-game').click();
  await page.clock.fastForward(1000);
  assert.deepEqual(await snapshot(page), newBoard, '新局不接受旧局补货');
  assert.equal(await page.locator('#time-value').textContent(), '44');
  assert.equal(await page.locator('#batch-number').textContent(), '0');
}

async function cancelIdentityAnimation(page) {
  await page.locator('#skip-story').click();
  await setDrawRoll(page, 0.2);
  await page.locator('#draw-button').click();
  assert.equal(await page.locator('#identity-info').isHidden(), true);
  assert.equal(await page.locator('#draw-button').isDisabled(), true);
  await page.locator('#back-story').click();
  await page.clock.fastForward(400);
  assert.equal(await page.locator('#story-screen').isVisible(), true);
  assert.equal(await page.locator('#identity-info').isHidden(), true, '取消的抽箱不能展示旧结果');
  await page.locator('#skip-story').click();
  assert.equal(await page.locator('#draw-button').isEnabled(), true);
  await finishDraw(page, 0.9);
  assert.equal(await page.locator('#identity-name').textContent(), '框架箱');
  await page.clock.fastForward(4000);
  assert.equal(await page.locator('#identity-name').textContent(), '框架箱', '旧抽箱完成时间过去后不能覆盖新结果');
  assert.equal(await page.locator('#identity-character').getAttribute('data-type'), 'flat');
  assert.equal(await page.locator('#identity-character-image').getAttribute('src'), 'assets/characters/flat.svg');
  await unlockSkills(page);
  await page.locator('#go-warehouse').click();
  assert.equal(await page.locator('#container-name').textContent(), '框架箱');
}

async function run() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  try {
    const cases = [
      ['补货期间继续拖拽', refillDuringDrag, false],
      ['触屏拖拽取消与恢复', cancelTouchDrag, true],
      ['返回识别后隔离补货和计时器', abandonPendingRefill, false],
      ['抽箱动画取消后重新识别', cancelIdentityAnimation, false]
    ];
    for (const [name, test, mobile] of cases) {
      const context = await browser.newContext({ viewport: mobile ? { width: 844, height: 390 } : { width: 1600, height: 900 }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
        page.on('requestfailed', request => errors.push(`${name}: ${request.url()} ${request.failure()?.errorText}`));
        page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(`意外网络请求: ${request.url()}`); });
        await page.clock.install({ time: new Date('2026-12-05T00:00:00Z') });
        await page.clock.pauseAt(new Date('2026-12-05T00:00:01Z'));
        await page.goto(url);
        await page.clock.runFor(100);
        await test(page);
        console.log(`PASS ${name}`);
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(errors, [], '竞态操作不产生浏览器异常、资源失败或网络请求');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
