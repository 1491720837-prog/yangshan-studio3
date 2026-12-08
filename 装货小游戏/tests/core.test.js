'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Config = require('../game-config.js');
const { Session, drawContainer } = require('../game-core.js');

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function assertBoard(session, expectedCount = 18) {
  const board = session.state.board;
  assert.equal(board.length, 27);
  assert.equal(board.filter(Boolean).length, expectedCount);
  const counts = {};
  board.filter(Boolean).forEach(id => { counts[id] = (counts[id] || 0) + 1; });
  Object.values(counts).forEach(count => assert.equal(count % 3, 0));
  for (let shelf = 0; shelf < 9; shelf++) {
    const row = board.slice(shelf * 3, shelf * 3 + 3);
    assert.ok(!row[0] || !row.every(id => id === row[0]), '补货或开局不应直接形成三件同款');
  }
}

function completeBatch(session, goodsId) {
  session.state.board.fill(null);
  session.state.board[0] = goodsId;
  session.state.board[1] = goodsId;
  session.state.board[3] = goodsId;
  return session.move(3, 2).matches[0];
}

test('箱型概率分界准确，含 40%、65%、85% 边界', () => {
  for (const [roll, expected] of [[0, 'dry'], [0.399999, 'dry'], [0.4, 'reefer'], [0.649999, 'reefer'], [0.65, 'tank'], [0.849999, 'tank'], [0.85, 'flat'], [0.999999, 'flat']]) {
    assert.equal(drawContainer(() => roll), expected);
  }
  const counts = { dry: 0, reefer: 0, tank: 0, flat: 0 };
  for (let i = 0; i < 10000; i++) counts[drawContainer(() => (i + 0.5) / 10000)]++;
  assert.deepEqual(counts, { dry: 4000, reefer: 2500, tank: 2000, flat: 1500 });
});

test('所有箱型 400 个随机开局：18 件、9 空位、5—6 种货物且可快速完成高适配组', () => {
  for (const containerId of Object.keys(Config.containers)) {
    for (let seed = 0; seed < 100; seed++) {
      const session = new Session(containerId, { rng: seeded(seed) });
      assertBoard(session);
      assert.ok(session.goodsPool.length >= 5 && session.goodsPool.length <= 6);
      session.start();
      const hint = session.hint();
      assert.ok(hint);
      const move = session.move(hint.from, hint.to);
      assert.equal(move.matches.length, 1);
      assert.ok(move.matches[0].multiplier >= 1.25);
      assert.equal(move.matches[0].loaded, true);
    }
  }
});

test('移动只允许从已占用货位到其他货格空位，普通移动不补货', () => {
  const session = new Session('dry', { rng: seeded(5) });
  assert.equal(session.move(0, 1).reason, 'inactive');
  session.start();
  const from = session.state.board.findIndex(Boolean);
  const sameShelfEmpty = session.state.board.findIndex((id, index) => !id && Math.floor(index / 3) === Math.floor(from / 3));
  assert.equal(session.move(from, sameShelfEmpty).ok, false);
  assert.equal(session.move(-1, 2).ok, false);
  const to = session.state.board.findIndex((id, index) => !id && Math.floor(index / 3) !== Math.floor(from / 3));
  const id = session.state.board[from];
  const move = session.move(from, to);
  assert.equal(move.ok, true);
  assert.equal(move.matches.length, 0);
  assert.equal(session.state.board[to], id);
  assert.equal(session.state.board[from], null);
  assert.equal(session.pendingRefills.length, 0);
  assert.equal(session.refill(), null);
  assert.equal(session.state.board.filter(Boolean).length, 18);
});

test('成功装载逐批计价，补货由 UI 延时调用，三同款分散到不同货格', () => {
  const session = new Session('reefer', { rng: seeded(3) });
  session.start();
  const match = completeBatch(session, 'shrimp');
  assert.equal(match.value, 120);
  assert.equal(match.cost, 42);
  assert.equal(session.state.loadedBatches, 1);
  assert.equal(session.state.value, 120);
  assert.equal(session.state.cost, 42);
  assert.equal(session.state.board.filter(Boolean).length, 0);
  assert.equal(session.pendingRefills.length, 1);
  assert.equal(Config.game.refillDelay, 300);
  const replacement = session.refill();
  assert.equal(replacement.positions.length, 3);
  assert.equal(new Set(replacement.positions.map(index => Math.floor(index / 3))).size, 3);
  replacement.positions.forEach(index => assert.equal(session.state.board[index], replacement.goodsId));
  assert.equal(session.pendingRefills.length, 0);
});

test('禁止货物消除后退回，不计采购成本、不占容量；折价货物按倍率计算', () => {
  const session = new Session('dry');
  session.start();
  const forbidden = completeBatch(session, 'oil');
  assert.equal(forbidden.loaded, false);
  assert.equal(session.state.cost, 0);
  assert.equal(session.state.value, 0);
  assert.equal(session.state.loadedBatches, 0);
  assert.equal(session.state.returned.length, 1);
  const discounted = completeBatch(session, 'shrimp');
  assert.equal(discounted.value, 40);
  assert.equal(discounted.cost, 42);
  assert.equal(session.state.loadedBatches, 1);
  assert.equal(session.state.clearedGroups, 2);
});

test('罐式箱第一批液料锁定介质，其余液料退回，补货高适配池只含锁定品种', () => {
  const session = new Session('tank', { rng: seeded(22) });
  session.start();
  completeBatch(session, 'glycerin');
  assert.equal(session.state.tankMedium, 'glycerin');
  assert.deepEqual(session.pools().high, ['glycerin']);
  const differentLiquid = completeBatch(session, 'oil');
  assert.equal(differentLiquid.loaded, false);
  assert.equal(differentLiquid.reason, 'medium-mismatch');
  assert.equal(session.state.loadedBatches, 1);
  assert.equal(session.state.cost, 37);
  assert.equal(session.state.value, 112.5);
  let matching = 0;
  for (let i = 0; i < 1000; i++) {
    session.state.board.fill(null);
    session.pendingRefills = [{ shelf: 0, goodsId: 'glycerin' }];
    if (session.refill().goodsId === 'glycerin') matching++;
  }
  assert.ok(matching > 750, `锁定介质补货占比应优先，实际 ${matching / 10}%`);
});

test('干货箱补货按 50/25/15/10 分类概率生成整组三件', () => {
  const session = new Session('dry', { rng: seeded(14) });
  session.start();
  const counts = { high: 0, normal: 0, low: 0, forbidden: 0 };
  for (let i = 0; i < 10000; i++) {
    session.state.board.fill(null);
    session.pendingRefills = [{ shelf: 0, goodsId: 'cotton' }];
    const replacement = session.refill();
    const multiplier = Config.goods[replacement.goodsId].multipliers.dry;
    const kind = multiplier >= 1.25 ? 'high' : multiplier >= 1 ? 'normal' : multiplier > 0 ? 'low' : 'forbidden';
    counts[kind]++;
    assertBoard(session, 3);
  }
  for (const [kind, percent] of Object.entries(Config.game.refillWeights)) assert.ok(Math.abs(counts[kind] - percent * 100) < 200);
});

test('持续按提示操作并补货：无死局，计数守恒，装满 10 批后停止', () => {
  for (const containerId of Object.keys(Config.containers)) {
    for (let seed = 0; seed < 40; seed++) {
      const session = new Session(containerId, { rng: seeded(seed + 1000) });
      session.start();
      let moves = 0;
      while (session.state.status === 'playing' && moves < 500) {
        const hint = session.hint();
        assert.ok(hint, `${containerId}/${seed} 不应出现死局`);
        const result = session.move(hint.from, hint.to);
        assert.equal(result.ok, true);
        if (result.matches.length && session.state.status === 'playing') {
          const replacement = session.refill();
          assert.ok(replacement);
          assert.ok(session.goodsPool.includes(replacement.goodsId));
          assertBoard(session);
        }
        moves++;
      }
      assert.equal(session.state.loadedBatches, 10);
      assert.equal(session.state.status, 'ended');
      assert.equal(session.state.endReason, 'capacity');
      assert.equal(session.refill(), null);
      assert.equal(session.move(0, 1).ok, false);
    }
  }
});

test('截止时间结束及 JSON 账目汇总，返回数据不泄露可修改的引擎数组', () => {
  const session = new Session('flat');
  session.start();
  completeBatch(session, 'base');
  completeBatch(session, 'base');
  completeBatch(session, 'gears');
  completeBatch(session, 'shrimp');
  session.end('timeout');
  session.end('capacity');
  const result = session.result();
  assert.equal(result.endReason, 'timeout');
  assert.equal(result.loadedBatches, 3);
  assert.equal(result.clearedGroups, 4);
  assert.equal(result.returnedBatches, 1);
  assert.equal(result.returnedItems, 3);
  assert.equal(result.initialValue, 391.5);
  assert.equal(result.procurementCost, 155);
  assert.equal(result.cargo.find(item => item.goodsId === 'base').batches, 2);
  assert.equal(result.cargo.find(item => item.goodsId === 'gears').multiplier, 1.25);
  assert.doesNotThrow(() => JSON.stringify(result));
  result.loaded[0].value = 0;
  assert.equal(session.state.loaded[0].value, 147);
});
