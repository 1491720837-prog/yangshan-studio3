/* 航行时间以秒计，横移以一道宽为单位。无 DOM 和时钟依赖，可接入独立场景。 */
(() => {
  'use strict';
  const cfg = window.SAIL_CONFIG;
  const lanes = [-1, 0, 1];
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const toward = (value, target, maxStep) => value + clamp(target - value, -maxStep, maxStep);
  const routeById = id => {
    const route = cfg.routes.find(row => row.id === id);
    if (!route) throw new Error('无法识别航线 ' + id);
    return route;
  };
  function manifest(boxId = 'reefer') {
    const box = cfg.boxes[boxId];
    if (!box) throw new Error('无法识别箱型 ' + boxId);
    return {box: boxId, batches: [...box.preset]};
  }
  function checkManifest(load) {
    if (!load || !Object.hasOwn(cfg.boxes, load.box) || !Array.isArray(load.batches)
        || load.batches.length < 1 || load.batches.length > 4) {
      throw new Error('舱单需要一个有效箱型和 1 至 4 个货物批次。');
    }
    for (const id of load.batches) {
      if (!Object.hasOwn(cfg.cargo, id) || !(cfg.cargo[id].fit[load.box] > 0)) {
        throw new Error('箱型与货物不适配：' + id);
      }
    }
    if (load.box === 'tank' && new Set(load.batches).size > 1) throw new Error('罐式箱只能装同一品种液料。');
  }
  function quote(routeId, load, damagePoints = 0) {
    checkManifest(load);
    if (!Number.isFinite(damagePoints) || damagePoints < 0) throw new Error('累计扣损点必须为非负数。');
    const route = routeById(routeId);
    const box = cfg.boxes[load.box];
    const batches = new Map();
    for (const id of load.batches) batches.set(id, (batches.get(id) || 0) + 1);
    const rows = [];
    let unhurt = 0, settlement = 0, cost = 0, departureValue = 0, maxDamageRate = 0;
    for (const [id, qty] of batches) {
      const cargo = cfg.cargo[id];
      const unitValue = cargo.base * cargo.fit[load.box];
      const market = route.market[id] ?? 1;
      const damageRate = Math.min(cfg.motion.maxDamageRate, damagePoints * box.collision * cargo.fragility / 100);
      const amount = unitValue * qty * (1 - damageRate) * market;
      const condition = damageRate < cfg.motion.intactBelow ? '完好' : damageRate < cfg.motion.severeFrom ? '擦伤' : '明显受损';
      rows.push({id, name:cargo.name, qty, unitValue, market, damageRate, condition, amount, cost:cargo.cost * qty});
      unhurt += unitValue * qty * market;
      settlement += amount;
      cost += cargo.cost * qty;
      departureValue += unitValue * qty;
      maxDamageRate = Math.max(maxDamageRate, damageRate);
    }
    // Convert to the currency unit once, after adding the unrounded batches.
    const gross = Math.round(settlement + 1e-9);
    const noDamageGross = Math.round(unhurt + 1e-9);
    return {rows, gross, cost, workFee:box.fee, freight:route.freight,
      profit:gross - cost - box.fee - route.freight, lostValue:noDamageGross - gross,
      departureValue, noDamageGross, maxDamageRate};
  }
  function randomFrom(seed) {
    let bits = 2166136261;
    for (const char of String(seed)) bits = Math.imul(bits ^ char.charCodeAt(0), 16777619);
    return () => {
      bits = (bits + 0x6D2B79F5) | 0;
      let n = Math.imul(bits ^ (bits >>> 15), bits | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }
  function generate(route, seed) {
    const rand = randomFrom(seed);
    const pick = values => values[Math.floor(rand() * values.length)];
    const range = route.seconds - cfg.motion.leadIn - cfg.motion.leadOut;
    const spacing = range / Math.max(1, route.groups - 1);
    const kinds = ['white', 'reef', 'eddy'];
    const groups = [];
    const maxSpeed = Math.max(1, ...Object.values(cfg.events).map(item => item.speed));
    let safe = 0;
    for (let i=0; i<route.groups; i++) {
      // A connected, always unoccupied path. Extra "boost" signals can be collected voluntarily.
      safe = pick(lanes.filter(lane => Math.abs(lane - safe) <= 1));
      const other = lanes.filter(lane => lane !== safe);
      if (rand() < 0.5) other.reverse();
      const kind = i < 3 ? kinds[i] : pick(kinds);
      const items = [{lane:other[0], kind}];
      if (i >= 2 && rand() < route.doubleChance) items.push({lane:other[1], kind:pick(kinds)});
      if (i % 4 === 2) items.push({lane:safe, kind:'boost'});
      const jitter = i === 0 || i === route.groups - 1 ? 0 : (rand() - 0.5) * spacing * 0.24;
      const at = cfg.motion.leadIn + i * spacing + jitter;
      groups.push({at, reveal:at - route.warning * maxSpeed, safeLane:safe, items, resolved:false});
    }
    return groups;
  }
  function start(routeId, load = manifest(), seed = Date.now()) {
    checkManifest(load);
    const route = routeById(routeId);
    return {routeId, route, manifest:{box:load.box,batches:[...load.batches]}, seed,
      groups:generate(route, seed), cursor:0, total:route.seconds, distance:0, elapsed:0,
      x:0, speed:1, points:0, done:false, steady:false, counts:{reef:0,white:0,eddy:0,boost:0},
      log:[], immune:0, effect:null, effectLeft:0, eddyTarget:0, lastSteer:0, drift:0};
  }
  function travel(state, dt, input) {
    const box = cfg.boxes[state.manifest.box];
    const steer = clamp(Number(input.steer) || 0, -1, 1);
    const lane = input.lane;
    const rate = cfg.motion.laneSpeed * box.agility;
    if (lanes.includes(lane)) {
      state.x = toward(state.x, lane, rate * dt);
      state.drift = 0;
    } else if (steer) {
      state.x += steer * rate * dt;
      state.drift = 0;
    } else {
      if (state.lastSteer) state.drift = box.drift * Math.sign(state.lastSteer);
      const drift = clamp(state.drift, -rate * dt, rate * dt);
      state.x += drift;
      state.drift -= drift;
    }
    state.lastSteer = lanes.includes(lane) ? 0 : steer;
    if (state.effect === 'eddy') {
      state.x = toward(state.x, state.eddyTarget, cfg.events.eddy.pull * dt);
    }
    state.x = clamp(state.x, -1, 1);
  }
  function resolve(state, group, events) {
    group.resolved = true;
    // At a lane boundary the closest signal wins; each cross-section only registers once.
    const match = group.items.filter(item => Math.abs(item.lane - state.x) <= cfg.motion.hitRadius)
      .sort((a,b) => Math.abs(a.lane - state.x) - Math.abs(b.lane - state.x))[0];
    if (!match || (state.immune > 0 && match.kind !== 'boost')) return;
    const def = cfg.events[match.kind];
    const points = state.steady ? def.steadyPoints : def.points;
    if (points) state.immune = cfg.motion.immunity;
    if (def.duration > 0) {
      state.effect = match.kind;
      state.effectLeft = def.duration;
      state.eddyTarget = match.lane;
    }
    state.points += points;
    state.counts[match.kind]++;
    const hit = {kind:match.kind, lane:match.lane, points, at:group.at, time:state.elapsed, steady:state.steady};
    state.log.push(hit);
    events.push(hit);
  }
  function step(state, dt, input = {}) {
    const events = [];
    if (!Number.isFinite(dt) || dt <= 0 || state.done) return events;
    state.steady = Boolean(input.steady);
    let remaining = dt;
    while (!state.done && remaining > 1e-9) {
      const mod = state.effectLeft > 0 ? cfg.events[state.effect].speed : 1;
      state.speed = state.steady ? Math.min(mod, cfg.motion.steadySpeed) : mod;
      const slice = Math.min(1/60, remaining, (state.total - state.distance) / state.speed);
      travel(state, slice, input);
      state.immune = Math.max(0, state.immune - slice);
      state.effectLeft = Math.max(0, state.effectLeft - slice);
      if (state.effectLeft < 1e-9) {state.effectLeft = 0; state.effect = null;}
      state.distance += slice * state.speed;
      state.elapsed += slice;
      remaining -= slice;
      while (state.cursor < state.groups.length && state.groups[state.cursor].at <= state.distance + 1e-9) {
        resolve(state, state.groups[state.cursor++], events);
      }
      if (state.total - state.distance < 1e-8) {
        state.distance = state.total;
        state.done = true;
      }
    }
    return events;
  }
  window.SailEngine = Object.freeze({manifest, checkManifest, quote, start, step});
})();
