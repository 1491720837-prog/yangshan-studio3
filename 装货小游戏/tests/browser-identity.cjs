'use strict';

// Optional real-browser checks. Use the same environment variables as browser-smoke.cjs.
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
const errors = [];

async function assertUnknown(page) {
  const details = await page.locator('#draw-screen').evaluate(element => ({
    text: element.textContent,
    images: [...element.querySelectorAll('img[src]')].map(image => image.getAttribute('src')),
    types: [...element.querySelectorAll('[data-type]')].map(item => item.dataset.type).filter(Boolean)
  }));
  for (const container of Object.values(Config.containers)) {
    assert.ok(!details.text.includes(container.name), `识别前不泄露${container.name}`);
    assert.ok(details.images.every(src => !new RegExp(`(?:characters|containers)/${container.id}\\.svg$`).test(src)), `识别前不加载${container.name}形象`);
  }
  assert.deepEqual(details.types, [], '未知阶段不创建可辨认箱型的 DOM');
  assert.equal(await page.locator('#identity-info').isHidden(), true);
  assert.equal(await page.locator('#skill-modal').isHidden(), true);
  assert.equal(await page.locator('.identity-card').count(), 0, '取消原四箱并排展示');
}

async function setRoll(page, roll) {
  await page.evaluate(value => {
    window.identityTestRandom ||= Math.random;
    Math.random = () => value;
  }, roll);
}

async function restoreRandom(page) {
  await page.evaluate(() => {
    Math.random = window.identityTestRandom;
    delete window.identityTestRandom;
  });
}

async function finishDraw(page, id, roll) {
  await setRoll(page, roll);
  await page.locator('#draw-button').click();
  await page.clock.runFor(400);
  await page.locator('#identity-info').waitFor({ state: 'visible' });
  await restoreRandom(page);
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'revealed');
  assert.equal(await page.locator('#identity-character').getAttribute('data-type'), id);
  assert.equal(await page.locator('#identity-character-image').getAttribute('src'), `assets/characters/${id}.svg`);
  assert.equal(await page.locator('#identity-name').textContent(), Config.containers[id].name);
  assert.equal((await page.locator('#identity-rarity').textContent()).trim(), Config.containers[id].rarity);
  assert.equal(await page.locator('#reel-strip').isVisible(), false, '揭晓后隐藏全部滚动元素');
  assert.equal(await page.locator('#unknown-container').isVisible(), false);
  assert.equal(await page.locator('#go-warehouse').isHidden(), true);
}

async function storyTyping(page) {
  assert.equal(await page.locator('#story-screen').evaluate(element => element.classList.contains('is-speaking')), true);
  assert.equal(await page.locator('#story-next').isDisabled(), true);
  assert.equal(await page.locator('#story-bubble i').count(), 3);
  const initial = await page.locator('#story-text').textContent();
  await page.clock.runFor(180);
  const partial = await page.locator('#story-text').textContent();
  assert.ok(partial.length > initial.length, '剧情文字随时间逐字出现');
  assert.equal(await page.locator('#story-next').isDisabled(), true, '文字播放中不能跳至下一段');
  const dots = await page.locator('#story-bubble i').evaluateAll(elements => elements.map(element => ({ name: getComputedStyle(element).animationName, delay: getComputedStyle(element).animationDelay })));
  assert.ok(dots.every(dot => dot.name !== 'none'), '说话时三个圆点均有动画');
  assert.equal(new Set(dots.map(dot => dot.delay)).size, 3, '圆点按不同延迟依次跳动');
  await page.clock.runFor(5000);
  const complete = await page.locator('#story-text').textContent();
  assert.ok(complete.length > partial.length);
  assert.equal(await page.locator('#story-next').isEnabled(), true);
  assert.equal(await page.locator('#story-screen').evaluate(element => element.classList.contains('is-speaking')), false);
  const stopped = await page.locator('#story-bubble i').evaluateAll(elements => elements.every(element => {
    const style = getComputedStyle(element);
    return style.animationName === 'none' || style.animationPlayState === 'paused';
  }));
  assert.ok(stopped, '文字完成时讲话动画同步停止');
  await page.screenshot({ path: path.join(output, 'identity-story.png') });
  await page.locator('#story-next').click();
  assert.equal(await page.locator('#story-screen').evaluate(element => element.classList.contains('is-speaking')), true);
  await page.clock.runFor(180);
  await page.locator('#skip-story').click();
  const skippedText = await page.locator('#story-text').textContent();
  await page.clock.runFor(1000);
  assert.equal(await page.locator('#story-text').textContent(), skippedText, '跳过剧情会取消旧打字定时器');
  assert.equal(await page.locator('#story-screen').evaluate(element => element.classList.contains('is-speaking')), false);
  await assertUnknown(page);
}

async function scanRitual(page) {
  await page.locator('#skip-story').click();
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'idle');
  assert.equal(await page.locator('#reel-window').count(), 1);
  assert.equal(await page.locator('#unknown-container').isVisible(), true);
  assert.match(await page.locator('#draw-button').textContent(), /启动身份识别/);
  await assertUnknown(page);
  await page.screenshot({ path: path.join(output, 'identity-waiting.png') });
  await setRoll(page, 0.75);
  await page.evaluate(() => {
    window.identityDrawCount = 0;
    const draw = window.PortGame.drawContainer;
    window.PortGame.drawContainer = (...args) => { window.identityDrawCount++; return draw(...args); };
  });
  await page.locator('#draw-button').click();
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'scanning');
  assert.equal(await page.locator('#draw-button').isDisabled(), true);
  await page.locator('#draw-button').evaluate(button => button.click());
  assert.equal(await page.evaluate(() => window.identityDrawCount), 1, '重复点击不会重复抽取');
  assert.match(await page.locator('#draw-status').textContent(), /正在识别你的运输身份/);
  assert.ok(await page.locator('#reel-strip .scan-card').count() > 1);
  await assertUnknown(page);
  await page.clock.runFor(2600);
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'scanning', '普通动画保持约三秒识别过程');
  await assertUnknown(page);
  await page.screenshot({ path: path.join(output, 'identity-scanning.png') });
  await page.clock.runFor(700);
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'revealed');
  assert.equal(await page.locator('#identity-character').getAttribute('data-type'), 'tank');
  assert.equal(await page.locator('#identity-name').textContent(), '罐式箱');
  const sources = await page.locator('#draw-screen img[src]').evaluateAll(images => images.map(image => image.getAttribute('src')).filter(src => /(?:characters|containers)\/(?:dry|reefer|tank|flat)\.svg$/.test(src)));
  assert.deepEqual(sources, ['assets/characters/tank.svg'], '揭晓只载入当前箱型角色');
  assert.equal(await page.locator('#reel-strip').isVisible(), false);
  assert.equal(await page.locator('#unknown-container').isVisible(), false);
  await page.clock.runFor(800);
  await page.locator('#identity-info').evaluate(async element => {
    const finiteAnimations = element.getAnimations({ subtree: true }).filter(animation => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.all(finiteAnimations.map(animation => animation.finished.catch(() => {})));
  });
  await page.screenshot({ path: path.join(output, 'identity-revealed.png') });
  await restoreRandom(page);
}

async function inspectSkills(page, id, roll) {
  await page.locator('#skip-story').click();
  await finishDraw(page, id, roll);
  assert.match(await page.locator('#skill-hint').textContent(), /点击我.*解锁运输技能/);
  await page.locator('#identity-character').click();
  await page.locator('#skill-modal').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#skill-container-name').textContent(), Config.containers[id].name);
  assert.ok((await page.locator('#skill-title').textContent()).length > 0);
  const rows = await page.locator('#skill-content .skill-good').evaluateAll(elements => elements.map(element => ({
    id: element.dataset.goods,
    multiplier: Number(element.dataset.multiplier),
    text: element.textContent,
    percent: element.querySelector('.skill-percent')?.textContent,
    image: element.querySelector('img')?.getAttribute('src')
  })));
  assert.ok(rows.length >= Config.containers[id].recommended.length, '技能以货物图示展示主要优势');
  for (const row of rows) {
    const good = Config.goods[row.id];
    assert.ok(good, `技能货物${row.id}来自原配置`);
    assert.equal(row.multiplier, good.multipliers[id]);
    assert.equal(row.image, good.image);
    assert.ok(row.text.includes(good.name));
    if (row.multiplier > 0 && row.multiplier !== 1) {
      const percent = Math.round((row.multiplier - 1) * 100);
      assert.ok(row.percent?.replace(/\s/g, '').replace(/−/g, '-').includes(`${percent}%`), `${good.name}显示配置换算的${percent}%`);
    }
  }
  for (const goodsId of Config.containers[id].recommended) assert.ok(rows.some(row => row.id === goodsId), `展示${Config.goods[goodsId].name}优势`);
  if (id === 'dry') assert.ok(rows.some(row => row.id === 'shrimp' && row.multiplier === 0.5));
  if (id === 'reefer') assert.ok(rows.some(row => row.id === 'basil' && row.multiplier === 0.5));
  if (id === 'flat') assert.ok(rows.some(row => row.id === 'cotton' && row.multiplier === 0.5));
  if (id === 'tank') assert.match(await page.locator('#skill-content').textContent(), /锁定|首.*液料/);
  assert.equal(await page.locator('#go-warehouse').isHidden(), true);
  for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    assert.equal(await page.locator('#skill-modal').evaluate(element => element.contains(document.activeElement)), true, '键盘焦点保留在技能档案内');
  }
  await page.screenshot({ path: path.join(output, `identity-skill-${id}.png`) });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#skill-modal').isHidden(), true);
  assert.equal(await page.locator('#go-warehouse').isVisible(), true);
  assert.match(await page.locator('#go-warehouse').textContent(), /开启装箱挑战/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'identity-character', '关闭档案后焦点返回角色');
  await page.locator('#identity-character').click();
  await page.locator('#close-skill').click();
  assert.equal(await page.locator('#go-warehouse').isVisible(), true, '技能可重复查看');
  await page.locator('#go-warehouse').click();
  assert.equal(await page.locator('#warehouse-screen').isVisible(), true);
  assert.equal(await page.locator('#container-name').textContent(), Config.containers[id].name);
  assert.equal(await page.locator('#time-value').textContent(), '45');
  assert.equal(await page.locator('#batch-number').textContent(), '0');
  assert.equal(await page.locator('#value-number').textContent(), '0', '查看技能不额外叠加货值');
  assert.equal(await page.locator('#hint-button').count(), 0, '理货界面已删除提示功能');
  assert.equal(await page.locator('#warehouse-skill-button').isVisible(), true);
  assert.equal(await page.locator('#skill-modal').evaluate(element => element.parentElement.id), 'game', '技能档案由不同场景共用');
  await page.locator('#start-game').click();
  const board = await page.locator('.slot').evaluateAll(elements => elements.map(element => {
    const src = element.querySelector('img')?.getAttribute('src');
    return src ? src.split('/').pop().replace(/\.svg$/, '') : null;
  }));
  const move = Session.prototype.hint.call({ containerId: id, state: { board, tankMedium: null, status: 'playing' } });
  assert.ok(move);
  await page.locator(`.slot[data-index="${move.from}"]`).click();
  await page.locator(`.slot[data-index="${move.to}"]`).click();
  await page.clock.runFor(310);
  assert.equal(await page.locator('#batch-number').textContent(), '1');
  assert.ok(Number((await page.locator('#value-number').textContent()).replace(/,/g, '')) > 0, '先获得实际货值再查看档案');
  const readWarehouse = () => page.evaluate(() => ({
    board: [...document.querySelectorAll('.slot')].map(element => element.querySelector('img')?.getAttribute('src') || null),
    value: document.getElementById('value-number').textContent,
    cost: document.getElementById('cost-number').textContent,
    batches: document.getElementById('batch-number').textContent,
    lock: document.getElementById('tank-lock').textContent
  }));
  const beforeArchive = await readWarehouse();
  const timeBefore = Number(await page.locator('#time-value').textContent());
  await page.locator('#warehouse-skill-button').click();
  assert.equal(await page.locator('#skill-modal').isVisible(), true, '理货进行时可打开技能档案');
  assert.equal(await page.locator('#skill-container-name').textContent(), Config.containers[id].name);
  const warehouseRows = await page.locator('#skill-content .skill-good').evaluateAll(elements => elements.map(element => ({
    id: element.dataset.goods, multiplier: Number(element.dataset.multiplier),
    text: element.textContent, percent: element.querySelector('.skill-percent')?.textContent,
    image: element.querySelector('img')?.getAttribute('src')
  })));
  assert.deepEqual(warehouseRows, rows, '理货档案显示当前身份相同的配置');
  await page.clock.runFor(1100);
  assert.ok(Number(await page.locator('#time-value').textContent()) < timeBefore, '查看档案时倒计时继续');
  assert.deepEqual(await readWarehouse(), beforeArchive, '打开档案不改变货架、货值、成本、批次和介质锁定');
  for (const key of ['Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    assert.equal(await page.locator('#skill-modal').evaluate(element => element.contains(document.activeElement)), true);
  }
  await page.screenshot({ path: path.join(output, `warehouse-skill-${id}.png`) });
  await page.locator('#close-skill').click();
  assert.equal(await page.locator('#skill-modal').isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'warehouse-skill-button', '收好档案后焦点返回理货按钮');
  await page.locator('#warehouse-skill-button').click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#skill-modal').isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'warehouse-skill-button', 'Esc关闭返回理货按钮');
  await page.locator('#warehouse-skill-button').click();
  await page.locator('#skill-modal').click({ position: { x: 5, y: 5 } });
  assert.equal(await page.locator('#skill-modal').isHidden(), true, '点击档案外侧可关闭');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'warehouse-skill-button');
  assert.deepEqual(await readWarehouse(), beforeArchive, '反复查看与关闭不重置理货进度');
  await page.locator('#warehouse-skill-button').click();
  await page.clock.fastForward(46_000);
  assert.equal(await page.locator('#result-screen').isVisible(), true, '档案打开时到点仍正常结算');
  assert.equal(await page.locator('#skill-modal').isHidden(), true, '结算自动收起技能档案');
  const result = await page.evaluate(() => window.lastShipmentResult);
  assert.equal(result.containerId, id);
  assert.equal(result.endReason, 'timeout');
  assert.equal(result.loadedBatches, 1);
  assert.equal(result.initialValue, Number(beforeArchive.value.replace(/,/g, '')));
  assert.equal(result.procurementCost, Number(beforeArchive.cost.replace(/,/g, '')));
}

async function cancelAndRedraw(page) {
  await page.locator('#skip-story').click();
  await setRoll(page, 0.2);
  await page.locator('#draw-button').click();
  await page.clock.runFor(1200);
  await page.locator('#back-story').click();
  assert.equal(await page.locator('#story-screen').isVisible(), true);
  await page.locator('#skip-story').click();
  await assertUnknown(page);
  await setRoll(page, 0.9);
  await page.locator('#draw-button').click();
  await page.clock.runFor(2000);
  assert.equal(await page.locator('#draw-screen').getAttribute('data-phase'), 'scanning', '旧识别结束时间不会提前揭晓新抽箱');
  await assertUnknown(page);
  await page.clock.runFor(1300);
  assert.equal(await page.locator('#identity-name').textContent(), '框架箱');
  await restoreRandom(page);
  await page.locator('#identity-character').click();
  await page.locator('#close-skill').click();
  await page.locator('#back-story').click();
  await page.locator('#skip-story').click();
  await assertUnknown(page);
  assert.equal(await page.locator('#go-warehouse').isHidden(), true, '重新识别需要探索新身份技能');
  assert.equal(await page.locator('#identity-character-image').getAttribute('src'), null, '重新识别清除上一箱型形象');
  await page.clock.runFor(4000);
  await assertUnknown(page);
}

async function configurationSource(page) {
  await page.evaluate(() => { window.PortConfig.goods.cotton.multipliers.dry = 1.6; });
  await page.locator('#skip-story').click();
  await finishDraw(page, 'dry', 0.2);
  await page.locator('#identity-character').click();
  const cotton = page.locator('#skill-content .skill-good[data-goods="cotton"]');
  assert.equal(Number(await cotton.getAttribute('data-multiplier')), 1.6);
  assert.match(await cotton.locator('.skill-percent').textContent(), /60%/, '技能百分比直接跟随已有配置');
  await page.evaluate(() => { window.PortConfig.goods.cotton.multipliers.dry = 1.5; });
}

async function run() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  try {
    const cases = [
      ['剧情打字与讲话同步', storyTyping, false, false],
      ['三阶段识别与唯一角色揭晓', scanRitual, false, false],
      ...[['dry', 0.2], ['reefer', 0.5], ['tank', 0.75], ['flat', 0.9]].map(([id, roll]) => [`${id}技能档案与仓库衔接`, page => inspectSkills(page, id, roll), true, id === 'reefer']),
      ['取消识别与重抽清理', cancelAndRedraw, false, false],
      ['技能百分比读取原配置', configurationSource, true, false]
    ];
    for (const [name, test, reducedMotion, mobile] of cases) {
      const context = await browser.newContext({ viewport: mobile ? { width: 844, height: 390 } : { width: 1600, height: 900 }, isMobile: mobile, hasTouch: mobile, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
      try {
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
        page.on('requestfailed', request => errors.push(`${name}: ${request.url()} ${request.failure()?.errorText}`));
        page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(`意外网络请求: ${request.url()}`); });
        await page.clock.install({ time: new Date('2026-12-05T00:00:00Z') });
        await page.clock.pauseAt(new Date('2026-12-05T00:00:01Z'));
        await page.goto(url);
        await test(page);
        console.log(`PASS ${name}`);
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(errors, [], '身份与技能交互无浏览器异常、缺失资源或网络请求');
    console.log(`Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
