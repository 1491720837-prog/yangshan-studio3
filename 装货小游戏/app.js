(function () {
  'use strict';

  const Config = window.PortConfig;
  const Engine = window.PortGame;
  const $ = id => document.getElementById(id);
  const format = number => Number(number).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  const screens = ['story', 'draw', 'warehouse', 'result', 'sealed'];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Presentation copy only; every displayed modifier comes from Config.goods.
  const identityProfiles = {
    dry: { title: '全能运输', specialty: '干货专精 · 稳定运输', intro: '把平凡的日常，稳稳送向远方。', note: '▥ 防风防雨 · 日常干货的可靠伙伴' },
    reefer: { title: '鲜度守护', specialty: '冷链 BUFF · 低温保鲜', intro: '跨越山海，也留住出发时的新鲜。', note: '❄ 低温保鲜 · 冷鲜货物优先，怕冷植物需留意' },
    tank: { title: '液料专精', specialty: '液料 BUFF', intro: '一罐一心，只为一种液料远行。', note: '⚿ 介质锁定 · 首批液料决定品种，本航次禁止混装' },
    flat: { title: '重装运输', specialty: '重装 BUFF · 机械专精', intro: '敞开怀抱，托起远行的大家伙。', note: '⚙ 重装运输 · 大型机械优先，普通小件货值较低' }
  };
  const story = [
    '地面轻轻震了一下。',
    '一辆没有驾驶室的小车从我身边滑过。这里是上海洋山港。',
    '每天都有无数和我一样的集装箱，从这里出发，驶向世界。',
    '今天，终于轮到我了。可是……我究竟是一只什么样的集装箱？'
  ];
  let storyIndex = 0;
  let storyTimer = null;
  let containerId = null;
  let session = null;
  let selected = null;
  let drag = null;
  let ghost = null;
  let deadline = 0;
  let remaining = Config.game.duration;
  let timer = null;
  let drawAnimation = null;
  let drawGeneration = 0;
  let lastResult = null;
  let skillReturnTarget = null;
  const pendingTimers = new Set();
  const metricAnimations = new Map();

  function resize() {
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    $('game').style.transform = `translate(-50%, -50%) scale(${Math.min(width / 1600, height / 900)})`;
  }

  function showScreen(name) {
    $('skill-modal').hidden = true;
    skillReturnTarget = null;
    if (name !== 'story') stopStory();
    screens.forEach(screen => { $(screen + '-screen').hidden = screen !== name; });
  }

  function announce(message) {
    $('announcement').textContent = message;
    $('warehouse-status').textContent = message;
  }

  function schedule(callback, delay) {
    const id = setTimeout(() => { pendingTimers.delete(id); callback(); }, delay);
    pendingTimers.add(id);
    return id;
  }

  function clearAsyncWork() {
    clearInterval(timer);
    timer = null;
    pendingTimers.forEach(clearTimeout);
    pendingTimers.clear();
    metricAnimations.forEach(cancelAnimationFrame);
    metricAnimations.clear();
    clearDrag();
    selected = null;
    $('effects').replaceChildren();
  }

  function stopStory() {
    clearTimeout(storyTimer);
    storyTimer = null;
    $('story-screen').classList.remove('is-speaking');
    $('story-text').setAttribute('aria-busy', 'false');
  }

  function renderStory() {
    stopStory();
    const characters = Array.from(story[storyIndex]);
    let visible = 0;
    $('story-text').textContent = '';
    $('story-page').textContent = `0${storyIndex + 1} / 04`;
    $('story-next').textContent = storyIndex === story.length - 1 ? '开启我的航行 →' : '继续 →';
    $('story-next').disabled = true;
    $('story-cue').textContent = '听听我的故事……';
    $('story-screen').classList.add('is-speaking');
    $('story-text').setAttribute('aria-busy', 'true');
    function typeNext() {
      visible = reducedMotion.matches ? characters.length : visible + 1;
      $('story-text').textContent = characters.slice(0, visible).join('');
      if (visible < characters.length) storyTimer = setTimeout(typeNext, /[，。？！…]/.test(characters[visible - 1]) ? 180 : 48);
      else {
        stopStory();
        $('story-next').disabled = false;
        $('story-cue').textContent = '点击继续，听下一段故事';
        $('announcement').textContent = story[storyIndex];
      }
    }
    typeNext();
  }

  function makeScanCard(index) {
    const card = document.createElement('div');
    card.className = 'scan-card';
    card.innerHTML = `<img src="assets/characters/unknown.svg" alt=""><span>YS / ${String(1703 + index * 137).padStart(5, '0')} / ?</span>`;
    return card;
  }

  function cancelDraw() {
    drawGeneration++;
    if (drawAnimation) drawAnimation.cancel();
    drawAnimation = null;
    $('draw-screen').classList.remove('is-flashing');
  }

  function openDraw() {
    clearAsyncWork();
    if (session && session.state.status === 'playing') session.end('abandoned');
    cancelDraw();
    containerId = null;
    $('draw-screen').dataset.phase = 'idle';
    delete $('draw-screen').dataset.type;
    $('identity-info').hidden = true;
    $('skill-modal').hidden = true;
    $('skill-content').replaceChildren();
    $('skill-title').textContent = '';
    $('skill-container-name').textContent = '';
    $('identity-character-image').removeAttribute('src');
    $('identity-character-image').alt = '';
    $('identity-character').removeAttribute('data-type');
    $('identity-name').textContent = '';
    $('identity-rarity').textContent = '';
    $('identity-description').textContent = '';
    $('go-warehouse').hidden = true;
    $('skill-hint').hidden = false;
    $('draw-button').hidden = false;
    $('draw-button').disabled = false;
    $('draw-status').textContent = '下一次远行，从认识自己开始。';
    $('unknown-container').hidden = false;
    const strip = $('reel-strip');
    strip.hidden = true;
    strip.replaceChildren();
    strip.style.transform = '';
    showScreen('draw');
    $('draw-button').focus({ preventScroll: true });
  }

  function identify() {
    if ($('draw-screen').dataset.phase !== 'idle') return;
    const generation = drawGeneration;
    containerId = Engine.drawContainer();
    $('draw-screen').dataset.phase = 'scanning';
    $('draw-button').disabled = true;
    $('draw-button').hidden = true;
    $('draw-status').textContent = '正在识别你的运输身份……';
    $('unknown-container').hidden = true;
    const strip = $('reel-strip');
    strip.replaceChildren(...Array.from({ length: 20 }, (_, index) => makeScanCard(index)));
    strip.hidden = false;
    const duration = reducedMotion.matches ? 300 : 3100;
    drawAnimation = strip.animate([
      { transform: 'translateY(0)', filter: 'blur(5px)' },
      { transform: 'translateY(-6560px)', filter: 'blur(3px)', offset: 0.72 },
      { transform: 'translateY(-7790px)', filter: 'blur(0px)' }
    ], { duration, easing: 'cubic-bezier(.12,.62,.22,1)', fill: 'forwards' });
    schedule(() => { if (generation === drawGeneration) $('draw-screen').classList.add('is-flashing'); }, duration - (reducedMotion.matches ? 30 : 180));
    schedule(() => {
      if (generation !== drawGeneration) return;
      if (drawAnimation) drawAnimation.cancel();
      drawAnimation = null;
      strip.hidden = true;
      strip.replaceChildren();
      const container = Config.containers[containerId];
      $('draw-screen').dataset.type = containerId;
      $('draw-screen').dataset.phase = 'revealed';
      $('draw-screen').classList.remove('is-flashing');
      $('identity-character').dataset.type = containerId;
      $('identity-character').setAttribute('aria-label', `${container.name}，点击解锁运输技能`);
      $('identity-character-image').src = `assets/characters/${containerId}.svg`;
      $('identity-character-image').alt = `${container.name}的拟人化运输角色`;
      $('identity-name').textContent = container.name;
      $('identity-rarity').textContent = container.rarity;
      $('identity-description').textContent = identityProfiles[containerId].intro;
      $('identity-info').hidden = false;
      $('draw-status').textContent = '身份认证完成';
      $('announcement').textContent = `识别完成，你是${container.name}。点击角色解锁运输技能。`;
      $('identity-character').focus({ preventScroll: true });
    }, duration);
  }

  function openSkills() {
    const inWarehouse = !$('warehouse-screen').hidden;
    if (inWarehouse) {
      if (!checkTime()) return;
    } else if ($('draw-screen').hidden || $('draw-screen').dataset.phase !== 'revealed') return;
    skillReturnTarget = inWarehouse ? 'warehouse-skill-button' : 'identity-character';
    const profile = identityProfiles[containerId];
    const goods = Object.values(Config.goods);
    function goodCard(good) {
      const multiplier = good.multipliers[containerId];
      const percent = multiplier === 0 ? '禁装' : `${multiplier > 1 ? '+' : '−'}${format(Math.abs(multiplier - 1) * 100)}%`;
      return `<div class="skill-good ${multiplier === 0 ? 'forbidden' : multiplier < 1 ? 'penalty' : 'bonus'}" data-goods="${good.id}" data-multiplier="${multiplier}"><img src="${good.image}" alt=""><span>${good.name}</span><strong class="skill-percent">${percent}</strong></div>`;
    }
    $('skill-container-name').textContent = Config.containers[containerId].name;
    $('skill-title').textContent = profile.title;
    $('skill-content').innerHTML = `<section class="skill-advantages"><h3><span>↑</span> ${profile.specialty}</h3><div class="skill-goods-grid">${goods.filter(good => good.multipliers[containerId] > 1).map(goodCard).join('')}</div><p class="skill-rule">${profile.note}</p></section><section class="skill-limits"><h3><span>!</span> 运输限制</h3><div class="skill-limit-grid">${goods.filter(good => good.multipliers[containerId] < 1).map(goodCard).join('')}</div>${containerId === 'tank' ? '<p class="medium-note">⚿ 只装同一种液料 <span>首次装载后锁定</span></p>' : ''}</section>`;
    $('skill-footer-note').textContent = inWarehouse ? '查看档案时继续计时 · 收好档案后继续理货' : '三件同款成一批 · 找到适合我的货物';
    $('skill-modal').hidden = false;
    $('close-skill').focus({ preventScroll: true });
  }

  function closeSkills() {
    if ($('skill-modal').hidden) return;
    $('skill-modal').hidden = true;
    const returnTarget = skillReturnTarget;
    skillReturnTarget = null;
    if (returnTarget === 'warehouse-skill-button') {
      $('warehouse-skill-button').focus({ preventScroll: true });
      return;
    }
    $('skill-hint').hidden = true;
    $('go-warehouse').hidden = false;
    $('identity-character').setAttribute('aria-label', `${Config.containers[containerId].name}，查看运输技能`);
    $('identity-character').focus({ preventScroll: true });
  }

  function createBoard() {
    const shelves = [];
    for (let shelf = 0; shelf < 9; shelf++) {
      const element = document.createElement('div');
      element.className = 'shelf';
      element.dataset.label = `0${shelf + 1}`;
      element.setAttribute('aria-label', `第 ${shelf + 1} 货格`);
      for (let position = 0; position < 3; position++) {
        const slot = document.createElement('button');
        slot.type = 'button';
        slot.className = 'slot empty';
        slot.dataset.index = shelf * 3 + position;
        element.append(slot);
      }
      shelves.push(element);
    }
    $('board').replaceChildren(...shelves);
  }

  function fitFor(id) {
    if (containerId === 'tank' && session.state.tankMedium && id !== session.state.tankMedium) return 'forbidden';
    return Engine.category(Config.goods[id].multipliers[containerId]);
  }

  function renderBoard() {
    const fitLabels = { high: '高适配', normal: '普通适配', low: '折价装载', forbidden: '不适配，归组后退回' };
    const slots = $('board').querySelectorAll('.slot');
    session.state.board.forEach((id, index) => {
      const slot = slots[index];
      const isSelected = selected === index && id;
      slot.className = `slot ${id ? 'occupied' : 'empty'}${isSelected ? ' selected' : ''}${drag && drag.moving && drag.from === index ? ' drag-source' : ''}`;
      slot.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      if (id) {
        const good = Config.goods[id];
        slot.dataset.fit = fitFor(id);
        slot.innerHTML = `<img src="${good.image}" alt="" draggable="false"><span class="slot-name">${good.name}</span>`;
        slot.setAttribute('aria-label', `第${Math.floor(index / 3) + 1}格，第${index % 3 + 1}位：${good.name}，${fitLabels[slot.dataset.fit]}`);
      } else {
        slot.removeAttribute('data-fit');
        slot.replaceChildren();
        slot.setAttribute('aria-label', `第${Math.floor(index / 3) + 1}格，第${index % 3 + 1}位：空位`);
      }
    });
    $('board').classList.toggle('has-selection', selected !== null);
  }

  function animateMetric(id, target, instant = false) {
    const element = $(id);
    if (Number(element.dataset.target) === target && !instant) return;
    cancelAnimationFrame(metricAnimations.get(id));
    const from = Number(element.dataset.value) || 0;
    element.dataset.target = target;
    if (instant || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.textContent = format(target);
      element.dataset.value = target;
      return;
    }
    const start = performance.now();
    function frame(now) {
      const progress = Math.min((now - start) / 280, 1);
      const current = from + (target - from) * (1 - (1 - progress) ** 3);
      element.textContent = format(progress === 1 ? target : Math.round(current));
      element.dataset.value = current;
      if (progress < 1) metricAnimations.set(id, requestAnimationFrame(frame));
      else metricAnimations.delete(id);
    }
    metricAnimations.set(id, requestAnimationFrame(frame));
  }

  function renderStats(instant = false) {
    const state = session.state;
    animateMetric('value-number', state.value, instant);
    animateMetric('cost-number', state.cost, instant);
    $('batch-number').textContent = state.loadedBatches;
    $('capacity-pips').innerHTML = Array.from({ length: Config.game.capacity }, (_, index) => `<i class="${index < state.loadedBatches ? 'filled' : ''}"></i>`).join('');
    const cargo = session.result().cargo;
    $('loaded-list').innerHTML = cargo.length ? cargo.map(good => `<li><span>${good.name}</span><b>× ${good.batches}</b></li>`).join('') : '<li class="empty-list">等待第一批货物入箱</li>';
    $('returned-number').textContent = `${state.returned.length * 3} 件`;
    if (state.returned.length) {
      const last = state.returned[state.returned.length - 1];
      $('return-message').textContent = `${last.name} · ${last.reason === 'medium-mismatch' ? '运输介质不同' : '不适配'}，已退回`;
    } else $('return-message').textContent = '不适配货物将自动退回';
    $('tank-lock').hidden = containerId !== 'tank';
    if (containerId === 'tank') $('tank-lock').textContent = state.tankMedium ? `介质已锁定：${Config.goods[state.tankMedium].name}` : '首批成功装载的液料决定本航次介质';
  }

  function renderClock() {
    $('time-value').textContent = Math.ceil(remaining).toString().padStart(2, '0');
    $('time-bar').style.width = `${Math.max(0, remaining / Config.game.duration * 100)}%`;
    $('time-value').closest('.time-panel').classList.toggle('urgent', remaining <= 10);
  }

  function openWarehouse() {
    clearAsyncWork();
    session = new Engine.Session(containerId);
    const container = Config.containers[containerId];
    $('container-rarity').textContent = container.rarity;
    $('container-image').src = container.image;
    $('container-image').alt = container.name;
    $('container-name').textContent = container.name;
    $('container-ability').textContent = container.ability;
    $('recommendations').innerHTML = container.recommended.map(id => `<span class="recommended-item"><img src="${Config.goods[id].image}" alt="">${Config.goods[id].name}</span>`).join('');
    remaining = Config.game.duration;
    renderBoard();
    renderStats(true);
    renderClock();
    $('tutorial').hidden = false;
    showScreen('warehouse');
    announce('理货员已就位，等待开始');
    $('start-game').focus({ preventScroll: true });
  }

  function startGame() {
    if (!session || session.state.status !== 'ready') return;
    session.start();
    deadline = performance.now() + Config.game.duration * 1000;
    $('tutorial').hidden = true;
    announce('开始理货！优先将高适配的货物归组。');
    timer = setInterval(checkTime, 100);
    $('board').querySelector('.occupied').focus({ preventScroll: true });
  }

  function checkTime() {
    if (!session || session.state.status !== 'playing') return false;
    remaining = Math.max(0, (deadline - performance.now()) / 1000);
    renderClock();
    if (remaining <= 0) { endGame('timeout'); return false; }
    return true;
  }

  function matchEffect(match) {
    const shelf = $('board').children[match.shelf];
    const stageRect = $('game').getBoundingClientRect();
    const rect = shelf.getBoundingClientRect();
    const scale = stageRect.width / 1600;
    const effect = document.createElement('div');
    const fit = match.loaded ? Engine.category(match.multiplier) : 'forbidden';
    effect.className = `match-effect ${fit}`;
    effect.style.left = `${(rect.left + rect.width / 2 - stageRect.left) / scale}px`;
    effect.style.top = `${(rect.top + rect.height / 2 - stageRect.top) / scale}px`;
    const label = match.loaded ? `${fit === 'low' ? '折价装载 ' : '装箱成功 '}+${format(match.value)}` : '不适配，已退回';
    effect.innerHTML = `<img src="${Config.goods[match.goodsId].image}" alt=""><span>${label}</span>`;
    $('effects').append(effect);
    schedule(() => effect.remove(), 900);
    announce(`${Config.goods[match.goodsId].name}：${label}`);
  }

  function moveCargo(from, to) {
    if (!checkTime()) return false;
    const result = session.move(from, to);
    if (!result.ok) {
      announce('请选择其他货格中的空位。');
      return false;
    }
    selected = null;
    renderBoard();
    renderStats();
    const currentSession = session;
    result.matches.forEach(match => {
      matchEffect(match);
      if (session.state.status === 'playing') {
        schedule(() => {
          if (session !== currentSession || !checkTime()) return;
          session.refill();
          renderBoard();
        }, Config.game.refillDelay);
      }
    });
    if (session.state.status === 'ended') endGame('capacity');
    return true;
  }

  function clearDrag() {
    if (ghost) ghost.remove();
    ghost = null;
    drag = null;
    $('board').querySelectorAll('.drag-source,.drop-hover').forEach(slot => slot.classList.remove('drag-source', 'drop-hover'));
  }

  function slotAt(clientX, clientY) {
    const element = document.elementFromPoint(clientX, clientY);
    const slot = element && element.closest('#board .slot');
    return slot ? Number(slot.dataset.index) : null;
  }

  function selectSlot(index) {
    if (!checkTime()) return;
    if (session.state.board[index]) {
      selected = selected === index ? null : index;
      renderBoard();
    } else if (selected !== null) moveCargo(selected, index);
  }

  $('board').addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !checkTime()) return;
    const slot = event.target.closest('.slot');
    if (!slot) return;
    event.preventDefault();
    const index = Number(slot.dataset.index);
    if (session.state.board[index]) {
      drag = { from: index, startX: event.clientX, startY: event.clientY, moving: false, pointerId: event.pointerId, previousSelected: selected };
      $('board').setPointerCapture(event.pointerId);
    }
  });

  $('board').addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moving && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
      drag.moving = true;
      selected = drag.from;
      renderBoard();
      const source = $('board').querySelector(`[data-index="${drag.from}"]`);
      source.classList.add('drag-source');
      ghost = document.createElement('img');
      ghost.src = Config.goods[session.state.board[drag.from]].image;
      ghost.alt = '';
      ghost.className = 'drag-ghost';
      ghost.style.width = `${source.getBoundingClientRect().width}px`;
      ghost.style.height = ghost.style.width;
      document.body.append(ghost);
    }
    if (ghost) {
      ghost.style.left = `${event.clientX}px`;
      ghost.style.top = `${event.clientY}px`;
      $('board').querySelectorAll('.drop-hover').forEach(slot => slot.classList.remove('drop-hover'));
      const target = slotAt(event.clientX, event.clientY);
      if (target !== null && !session.state.board[target] && Math.floor(target / 3) !== Math.floor(drag.from / 3)) $('board').querySelector(`[data-index="${target}"]`).classList.add('drop-hover');
    }
  });

  $('board').addEventListener('pointerup', event => {
    if (!event.isPrimary) return;
    const target = slotAt(event.clientX, event.clientY);
    if (drag) {
      if (drag.pointerId !== event.pointerId) return;
      const action = drag;
      clearDrag();
      if ($('board').hasPointerCapture(event.pointerId)) $('board').releasePointerCapture(event.pointerId);
      if (action.moving) {
        if (target === null || !moveCargo(action.from, target)) renderBoard();
      } else {
        selected = action.previousSelected === action.from ? null : action.from;
        renderBoard();
      }
    } else if (target !== null) selectSlot(target);
  });
  $('board').addEventListener('pointercancel', () => { clearDrag(); selected = null; if (session) renderBoard(); });
  $('board').addEventListener('lostpointercapture', () => { if (drag) { clearDrag(); if (session) renderBoard(); } });
  $('board').addEventListener('click', event => {
    const slot = event.target.closest('.slot');
    if (event.detail === 0 && slot) selectSlot(Number(slot.dataset.index));
  });
  $('board').addEventListener('keydown', event => {
    const slot = event.target.closest('.slot');
    if (!slot) return;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[event.key];
    if (offset) {
      event.preventDefault();
      const next = Math.max(0, Math.min(26, Number(slot.dataset.index) + offset));
      $('board').querySelector(`[data-index="${next}"]`).focus();
    }
  });

  function endGame(reason) {
    if (!session || !$('result-screen').hidden) return;
    remaining = Math.max(0, (deadline - performance.now()) / 1000);
    session.end(reason);
    clearAsyncWork();
    renderClock();
    renderStats(true);
    lastResult = session.result();
    lastResult.elapsedSeconds = Math.min(Config.game.duration, Math.round((Config.game.duration - remaining) * 100) / 100);
    // Stable integration point for future modules, with a detached, serializable snapshot.
    window.lastShipmentResult = JSON.parse(JSON.stringify(lastResult));
    window.dispatchEvent(new CustomEvent('port:shipment-complete', { detail: JSON.parse(JSON.stringify(lastResult)) }));
    $('result-container').textContent = Config.containers[containerId].name;
    $('result-reason').textContent = session.state.endReason === 'capacity' ? '已达装箱容量' : '45 秒理货结束';
    $('result-batches').textContent = lastResult.loadedBatches;
    $('result-groups').textContent = lastResult.clearedGroups;
    $('result-returned').textContent = lastResult.returnedItems;
    $('result-cargo').innerHTML = lastResult.cargo.length ? lastResult.cargo.map(good => `<tr><td><img src="${Config.goods[good.goodsId].image}" alt="">${good.name}</td><td>${good.batches}</td><td>×${good.multiplier}</td><td>${format(good.value)}</td><td>${format(good.cost)}</td></tr>`).join('') : '<tr><td colspan="5">还没有货物成功装载。再试一次，先整理推荐货物吧！</td></tr>';
    $('result-value').textContent = format(lastResult.initialValue);
    $('result-cost').textContent = format(lastResult.procurementCost);
    $('result-narrative').textContent = lastResult.loadedBatches ? '箱门终于合上了！我的第一批货物已经准备就绪。\n接下来，就等岸桥把我送上远航的货轮了。' : '这次还没有找到能装载的货物。\n请重新挑战，试着将三件推荐货物移入同一个货格。';
    $('seal-button').disabled = !lastResult.loadedBatches;
    showScreen('result');
    (lastResult.loadedBatches ? $('seal-button') : $('retry-button')).focus({ preventScroll: true });
  }

  $('story-next').addEventListener('click', () => { if (storyIndex < story.length - 1) { storyIndex++; renderStory(); } else openDraw(); });
  $('skip-story').addEventListener('click', openDraw);
  $('back-story').addEventListener('click', () => { clearAsyncWork(); cancelDraw(); $('skill-modal').hidden = true; $('identity-info').hidden = true; storyIndex = 0; renderStory(); showScreen('story'); });
  $('draw-button').addEventListener('click', identify);
  $('identity-character').addEventListener('click', openSkills);
  $('close-skill').addEventListener('click', closeSkills);
  $('skill-modal').addEventListener('click', event => { if (event.target === $('skill-modal')) closeSkills(); });
  $('go-warehouse').addEventListener('click', openWarehouse);
  $('start-game').addEventListener('click', startGame);
  $('warehouse-skill-button').addEventListener('click', openSkills);
  $('reroll-button').addEventListener('click', openDraw);
  $('retry-button').addEventListener('click', openWarehouse);
  $('seal-button').addEventListener('click', () => {
    if (!lastResult || !lastResult.loadedBatches) return;
    $('sealed-summary').textContent = `${Config.containers[containerId].name}　／　装载 ${lastResult.loadedBatches} 批　／　出港货值 ${format(lastResult.initialValue)} 航运币`;
    showScreen('sealed');
    $('new-journey').focus();
  });
  $('new-journey').addEventListener('click', openDraw);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!$('skill-modal').hidden) closeSkills();
      else if (session && session.state.status === 'playing') { clearDrag(); selected = null; renderBoard(); }
    }
    if (event.key === 'Tab') {
      const modal = !$('skill-modal').hidden ? $('skill-modal') : !$('warehouse-screen').hidden && !$('tutorial').hidden ? $('tutorial') : null;
      if (modal) {
        const focusable = [...modal.querySelectorAll('button:not(:disabled),[tabindex="0"]')];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkTime(); });
  window.addEventListener('resize', resize);
  createBoard();
  renderStory();
  resize();
})();
