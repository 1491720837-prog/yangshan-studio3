(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./game-config.js'));
  else root.PortGame = factory(root.PortConfig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Config) {
  'use strict';

  const money = value => Math.round(value * 100) / 100;
  const shelfOf = index => Math.floor(index / Config.game.positionsPerShelf);
  const shuffled = (items, rng) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const pick = (items, rng) => items[Math.floor(rng() * items.length)];

  function category(multiplier) {
    if (multiplier >= 1.25) return 'high';
    if (multiplier >= 1) return 'normal';
    if (multiplier > 0) return 'low';
    return 'forbidden';
  }

  function drawContainer(rng = Math.random) {
    const roll = rng() * 100;
    let boundary = 0;
    const containers = Object.values(Config.containers);
    for (const container of containers) {
      boundary += container.probability * 100;
      if (roll < boundary) return container.id;
    }
    return containers[containers.length - 1].id;
  }

  class Session {
    constructor(containerId, options = {}) {
      if (!Config.containers[containerId]) throw new Error(`未知箱型：${containerId}`);
      this.containerId = containerId;
      this.rng = options.rng || Math.random;
      this.pendingRefills = [];
      this.state = {
        board: Array(Config.game.shelfCount * Config.game.positionsPerShelf).fill(null),
        loaded: [], returned: [], loadedBatches: 0, clearedGroups: 0,
        value: 0, cost: 0, tankMedium: null, status: 'ready', endReason: null
      };
      this.generateOpening();
    }

    pools() {
      const pools = { high: [], normal: [], low: [], forbidden: [] };
      Object.values(Config.goods).forEach(good => {
        if (this.goodsPool && !this.goodsPool.includes(good.id)) return;
        let multiplier = good.multipliers[this.containerId];
        if (this.containerId === 'tank' && this.state.tankMedium && good.id !== this.state.tankMedium) multiplier = 0;
        pools[category(multiplier)].push(good.id);
      });
      return pools;
    }

    generateOpening() {
      const pools = this.pools();
      const groups = [];
      const choose = pool => {
        const fresh = pool.filter(id => !groups.includes(id));
        const id = pick(fresh.length ? fresh : pool, this.rng);
        groups.push(id);
      };
      for (let i = 0; i < 3; i++) choose(pools.high);
      ['normal', 'low', 'forbidden'].forEach(kind => {
        const fallback = [...pools.high, ...pools.normal, ...pools.low, ...pools.forbidden];
        choose(pools[kind].length ? pools[kind] : fallback);
      });
      this.goodsPool = [...new Set(groups)];

      // Two matching pieces and a vacant position make the first high-value batch reachable in one move.
      const targetShelf = Math.floor(this.rng() * Config.game.shelfCount);
      const targetSlots = shuffled([0, 1, 2], this.rng).map(slot => targetShelf * 3 + slot);
      this.state.board[targetSlots[0]] = groups[0];
      this.state.board[targetSlots[1]] = groups[0];
      const pieces = shuffled([groups[0], ...groups.slice(1).flatMap(id => [id, id, id])], this.rng);
      const positions = [];
      for (let shelf = 0; shelf < Config.game.shelfCount; shelf++) {
        if (shelf === targetShelf) continue;
        const slots = shuffled([0, 1, 2], this.rng);
        positions.push(shelf * 3 + slots[0], shelf * 3 + slots[1]);
      }
      shuffled(positions, this.rng).forEach((position, index) => { this.state.board[position] = pieces[index]; });
    }

    start() {
      if (this.state.status === 'ready') this.state.status = 'playing';
      return this.state;
    }

    move(from, to) {
      const { board } = this.state;
      if (this.state.status !== 'playing') return { ok: false, reason: 'inactive', matches: [] };
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= board.length || to >= board.length) {
        return { ok: false, reason: 'invalid-position', matches: [] };
      }
      if (!board[from] || board[to] || shelfOf(from) === shelfOf(to)) return { ok: false, reason: 'invalid-move', matches: [] };
      board[to] = board[from];
      board[from] = null;
      const shelf = shelfOf(to);
      const row = board.slice(shelf * 3, shelf * 3 + 3);
      const matches = [];
      if (row[0] && row.every(id => id === row[0])) matches.push(this.clear(shelf, row[0]));
      return { ok: true, matches };
    }

    clear(shelf, goodsId) {
      const state = this.state;
      const good = Config.goods[goodsId];
      const multiplier = good.multipliers[this.containerId];
      let reason = multiplier ? category(multiplier) : 'incompatible';
      let loaded = multiplier > 0;
      if (loaded && this.containerId === 'tank') {
        if (!state.tankMedium) state.tankMedium = goodsId;
        else if (state.tankMedium !== goodsId) {
          loaded = false;
          reason = 'medium-mismatch';
        }
      }
      const batch = {
        shelf, goodsId, name: good.name, loaded, multiplier,
        standardValue: good.value, value: loaded ? money(good.value * multiplier) : 0,
        cost: loaded ? good.cost : 0, reason, quantity: 3, sequence: state.clearedGroups + 1
      };
      state.board.fill(null, shelf * 3, shelf * 3 + 3);
      state.clearedGroups++;
      if (loaded) {
        state.loaded.push(batch);
        state.loadedBatches++;
        state.value = money(state.value + batch.value);
        state.cost += batch.cost;
      } else state.returned.push(batch);
      this.pendingRefills.push({ shelf, goodsId });
      if (state.loadedBatches >= Config.game.capacity) this.end('capacity');
      return batch;
    }

    refill() {
      if (this.state.status !== 'playing' || !this.pendingRefills.length) return null;
      const pools = this.pools();
      const weights = Config.game.refillWeights;
      const categories = Object.keys(pools).filter(kind => pools[kind].length);
      const totalWeight = categories.reduce((sum, kind) => sum + weights[kind], 0);
      let roll = this.rng() * totalWeight;
      let chosenCategory = categories[categories.length - 1];
      for (const kind of categories) {
        roll -= weights[kind];
        if (roll < 0) { chosenCategory = kind; break; }
      }
      let goodsId = pick(pools[chosenCategory], this.rng);
      const candidateSlots = id => {
        const slots = [];
        for (let shelf = 0; shelf < Config.game.shelfCount; shelf++) {
          const row = this.state.board.slice(shelf * 3, shelf * 3 + 3);
          const empty = row.map((item, index) => item === null ? shelf * 3 + index : -1).filter(index => index >= 0);
          if (empty.length && row.filter(item => item === id).length < 2) slots.push(pick(empty, this.rng));
        }
        return slots;
      };
      let slots = candidateSlots(goodsId);
      if (slots.length < 3) {
        // A heavily repeated type can occupy every usable shelf; pick another whole batch rather than create an unattended match.
        const alternatives = shuffled(this.goodsPool.filter(id => id !== goodsId), this.rng);
        for (const id of alternatives) {
          const candidates = candidateSlots(id);
          if (candidates.length >= 3) { goodsId = id; slots = candidates; break; }
        }
      }
      if (slots.length < 3) return null;
      const positions = shuffled(slots, this.rng).slice(0, 3);
      positions.forEach(position => { this.state.board[position] = goodsId; });
      this.pendingRefills.shift();
      return { goodsId, positions };
    }

    hint() {
      if (this.state.status === 'ended') return null;
      const board = this.state.board;
      const ids = [...new Set(board.filter(Boolean))];
      const targets = [];
      ids.forEach(id => {
        for (let shelf = 0; shelf < Config.game.shelfCount; shelf++) {
          const row = board.slice(shelf * 3, shelf * 3 + 3);
          const count = row.filter(item => item === id).length;
          if (!count) continue;
          const blockers = row.filter(item => item && item !== id).length;
          const multiplier = this.containerId === 'tank' && this.state.tankMedium && id !== this.state.tankMedium ? 0 : Config.goods[id].multipliers[this.containerId];
          targets.push({ id, shelf, count, blockers, moves: 3 - count + blockers, multiplier });
        }
      });
      targets.sort((a, b) => a.moves - b.moves || b.multiplier - a.multiplier);
      for (const target of targets) {
        let from;
        let to;
        if (target.blockers) {
          from = board.findIndex((id, index) => shelfOf(index) === target.shelf && id && id !== target.id);
          to = board.findIndex((id, index) => shelfOf(index) !== target.shelf && id === null);
        } else {
          from = board.findIndex((id, index) => shelfOf(index) !== target.shelf && id === target.id);
          to = board.findIndex((id, index) => shelfOf(index) === target.shelf && id === null);
        }
        if (from >= 0 && to >= 0) return { from, to, goodsId: target.id, targetShelf: target.shelf };
      }
      return null;
    }

    availableMove() { return this.hint(); }

    end(reason = 'timeout') {
      if (this.state.status !== 'ended') {
        this.state.status = 'ended';
        this.state.endReason = reason;
      }
      return this.state;
    }

    result() {
      const cargo = [];
      this.state.loaded.forEach(batch => {
        let entry = cargo.find(item => item.goodsId === batch.goodsId);
        if (!entry) {
          entry = { goodsId: batch.goodsId, name: batch.name, batches: 0, multiplier: batch.multiplier, standardValue: batch.standardValue, unitValue: batch.value, unitCost: batch.cost, value: 0, cost: 0 };
          cargo.push(entry);
        }
        entry.batches++;
        entry.value = money(entry.value + batch.value);
        entry.cost += batch.cost;
      });
      return {
        version: 1,
        containerId: this.containerId,
        container: { id: this.containerId, name: Config.containers[this.containerId].name, rarity: Config.containers[this.containerId].rarity },
        duration: Config.game.duration,
        loadedBatches: this.state.loadedBatches,
        clearedGroups: this.state.clearedGroups,
        returnedBatches: this.state.returned.length,
        returnedItems: this.state.returned.length * 3,
        cargo,
        initialValue: this.state.value,
        procurementCost: this.state.cost,
        tankMedium: this.state.tankMedium,
        endReason: this.state.endReason,
        loaded: this.state.loaded.map(item => ({ ...item })),
        returned: this.state.returned.map(item => ({ ...item }))
      };
    }
  }

  return { drawContainer, Session, category };
});
