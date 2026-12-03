(() => {

  'use strict';
  const engine = window.VoyageEngine;
  const live = window.VoyageLive;
  const app = document.getElementById('app');
  const art = document.getElementById('art');
  if (!live || !engine || !live.get()) {
    app.textContent = '剧情框架未能载入。请将完整的洋山港游戏文件夹放在一起，再打开本页。';
    return;
  }
  let story = live.get();
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const statNames = {progress:'装卸进度', stability:'系统稳定', team:'班组状态', service:'船期服务'};
  const shortStatNames = {progress:'装卸', stability:'稳定', team:'班组', service:'服务'};
  const roundCount = () => story.rounds.length;
  const exhibitFor = id => story.exhibits.find(item => item.id === id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clock = n => engine.clock(n);
  const portrait = scene => /^assets\/[\w.-]+\.(png|jpe?g|webp|svg)$/i.test(scene.portrait) ? scene.portrait : 'assets/dispatcher.png';
  const compactPortrait = url => /^assets\/(dispatcher|remote-operator|first-officer|route-planner)\.png$/.test(url) ? url.replace(/\.png$/,'.webp') : '';
  const warmed=new Set();
  function preparePortrait(url) {
    if(warmed.has(url) || url.endsWith('.svg'))return;
    warmed.add(url);
    const img=new Image();img.decoding='async';img.src=compactPortrait(url)||url;
  }
  const mark = icon => `<img class="print-mark" src="assets/mark-${icon}.svg" alt="">`;
  const nameOfRoute = id => story.timing.routes[id]?.label || (id === 'direct' ? '直达支线' : '中转支线');
  const isAssetKey = id => ['agv','crane','route'].includes(id);
  const runKey = 'yangshan:journey:v2';
  const oldRunKey = 'yangshan:journey:v1';
  const claimPrefix = 'yangshan:exhibit:v1:';
  let storage;
  if (!preview) {
    for (const name of ['localStorage','sessionStorage']) {
      try {
        const candidate = window[name];
        candidate.setItem('yangshan:storage-test','1');
        candidate.removeItem('yangshan:storage-test');
        storage = candidate;
        break;
      } catch { /* A visitor who disables storage can still finish in this tab. */ }
    }
  }
  function read(key) {
    try { return storage?.getItem(key); } catch { return null; }
  }
  function readJSON(key) {
    try { return JSON.parse(read(key) || 'null'); } catch { return null; }
  }
  function write(key,value) {
    try { storage?.setItem(key,value); } catch { /* Progress stays available in memory. */ }
  }
  const collected = new Set(story.exhibits.filter(x => read(claimPrefix+x.id) === '1').map(x => x.id));
  let openClue = -1;
  let sheetTab = 'about';
  let lastFocus;
  let slideTimer = 0;
  let initialNotice = '';
  function fresh() {
    return {
      storyId:story.id, screen:'cover', history:[], grantList:[...collected].map(id => ({id,fromRound:0})),
      observations:[], pull:0, revision:0, phase:'dialogue', line:0, filmDone:false
    };
  }
  function normalize(input) {
    const saved = fresh();
    if (input.storyId && input.storyId!==story.id) return saved;
    const history = Array.isArray(input.history) ? input.history : [];
    const count = engine.validPrefix(story,history);
    saved.history = history.slice(0,count).map((item,index) => ({
      round:story.rounds[index].id, choice:typeof item === 'string' ? item : item.choice
    }));
    saved.screen = input.screen;
    if (count < history.length) saved.screen = 'play';
    if (count === roundCount() && saved.screen !== 'feedback') saved.screen = 'receipt';
    else if (saved.screen === 'receipt' || (count && saved.screen === 'cover')) saved.screen = 'play';
    if (!['cover','play','feedback','receipt'].includes(saved.screen)) saved.screen = count ? 'play' : 'cover';
    if (!count && saved.screen === 'feedback') saved.screen='play';
    const grants = Array.isArray(input.grantList) ? input.grantList : [];
    saved.grantList = grants.filter(g => g && exhibitFor(g.id) && Number.isInteger(g.fromRound) && g.fromRound >= 0);
    const validRoundIds = new Set(story.rounds.slice(0,Math.min(count+1,roundCount())).map(n => n.id));
    saved.observations = (Array.isArray(input.observations) ? input.observations : [])
      .filter(record => record && validRoundIds.has(record.round) && Array.isArray(record.seen))
      .map(record => ({round:record.round, seen:record.seen.filter(key => typeof key === 'string')}));
    saved.pull = Math.max(0, Math.min(100, Number(input.pull)||0));
    const samePrefix = count === history.length;
    saved.phase = samePrefix && ['dialogue','dossier','decision'].includes(input.phase) ? input.phase : 'dialogue';
    saved.line = samePrefix ? Math.max(0,Math.floor(Number(input.line)||0)) : 0;
    saved.filmDone = samePrefix && input.filmDone === true;
    saved.revision = Number(input.revision)||0;
    return saved;
  }
  function loadInitial() {
    const saved = readJSON(runKey);
    if (saved && Array.isArray(saved.history)) {
      const normalized = normalize(saved);
      if (saved.history.length !== normalized.history.length) initialNotice='剧情版本已更新，已保留能够对应的选择，从变化处继续。';
      return normalized;
    }
    const old = readJSON(oldRunKey);
    const run = fresh();
    if (!Array.isArray(old?.choices)) return run;
    // The two opening decisions have the same meaning in the original four-turn draft.
    const legacy = [['careful','parallel'],['standard','priority']];
    for (let i=0; i<legacy.length && i<old.choices.length; i++) {
      const aOrB = legacy[i].indexOf(old.choices[i]);
      const node = story.rounds[i];
      if (aOrB < 0 || node?.id !== `r${i+1}`) break;
      const optionId = ['A','B'][aOrB];
      if (!node.choices.some(o => o.id === optionId)) break;
      run.history.push({round:node.id, choice:optionId});
    }
    if (Array.isArray(old.exhibits)) {
      for (const grant of run.grantList) {
        const savedGrant=old.exhibits.find(item=>item?.id===grant.id);
        if (Number.isInteger(savedGrant?.fromRound)) grant.fromRound=Math.max(0,Math.min(run.history.length,savedGrant.fromRound));
      }
    }
    run.screen = run.history.length || old.screen !== 'cover' ? 'play' : 'cover';
    initialNotice = `故事已换为新版。已衔接 ${run.history.length} 次原班次决定，展品收藏继续可用。`;
    return normalize(run);
  }
  let game = loadInitial();
  const results = () => engine.evaluate(story,game.history,game.grantList);
  const save = () => { game.revision=Date.now(); write(runKey,JSON.stringify(game)); };
  const roundIndex = () => Math.min(roundCount()-1, Math.max(0, game.history.length-(game.screen==='feedback' ? 1 : 0)));
  function sceneAt(index = roundIndex()) {
    return engine.scene(story,game.history.slice(0,index));
  }
  function seenList(scene) {
    let row = game.observations.find(record => record.round===scene.id);
    if (!row) { row={round:scene.id,seen:[]}; game.observations.push(row); }
    return row.seen;
  }
  const clueKey = clue => JSON.stringify([clue.title,clue.text]);
  const minReads = (scene,index) => Math.min(scene.clues.length,!scene.prop && index===0 ? 2 : 1);
  function notice(message) {
    document.getElementById('scan-message').innerHTML = `<div class="scan-banner">${esc(message)}<button type="button" data-action="dismiss">收起</button></div>`;
  }
  function stopAnimation() {
    if (slideTimer) cancelAnimationFrame(slideTimer);
    slideTimer=0;
    inMotion=false;
  }
  function claim(id) {
    const item = exhibitFor(id);
    if (!item) { notice('当前剧本没有这个展签。你仍可继续本次航次。'); return; }
    const old=collected.has(id);
    collected.add(id); write(claimPrefix+id,'1');
    if (!game.grantList.some(g => g.id===id)) game.grantList.push({id,fromRound:game.history.length});
    save();
    const spent=results().steps.some(s => s.buffs.includes(id));
    const detail=game.history.length===roundCount() || spent ? '下次开局仍可使用。' : `本航次首次降低${statNames[item.stat]}时，最多减免 ${item.max} 点。`;
    notice(`${old?'已收藏':'展品已点亮'} · ${item.title}。${item.knowledge} ${detail}`);
  }
  function applyEntry() {
    const url=new URL(location.href);
    const hash=new URLSearchParams(url.hash.replace(/^#\??/,''));
    const id=url.searchParams.get('exhibit')||hash.get('exhibit');
    if (url.searchParams.get('restart')==='1') { game=fresh(); save(); initialNotice=''; }
    if (initialNotice) {save();notice(initialNotice);}
    if (id) claim(id);
    if (id || url.searchParams.has('restart')) {
      url.searchParams.delete('exhibit'); url.searchParams.delete('restart');
      if (hash.has('exhibit')) { hash.delete('exhibit'); url.hash=hash.toString(); }
      try { history.replaceState(null,'',url.href); } catch { /* Local file viewers may preserve the original URL. */ }
    }
  }
  const icons={
    back:'<path d="m14 6-6 6 6 6"/>',book:'<path d="M3 5c4-1 6 0 9 2 3-2 5-3 9-2v13c-4-1-6 0-9 2-3-2-5-3-9-2zM12 7v13"/>',
    next:'<path d="M4 12h15m-6-6 6 6-6 6"/>',file:'<path d="M5 3h10l4 4v14H5zM14 3v6h5M8 13h8m-8 4h6"/>',
    check:'<path d="m4 12 5 5L20 6"/>',play:'<path d="m7 4 12 8-12 8z"/>',pause:'<path d="M8 5v14m8-14v14"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>'
  };
  const icon=name=>`<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
  const two=n=>String(n).padStart(2,'0');
  let replaying=false, replayOpen=false, replayValue=100, quietFilm=false, inMotion=false;
  let replayStops=[];
  const progressBefore=i=>i>0?story.rounds[i-1].pull:0;
  function vitalsHud(stats) {
    const measures=Object.entries(statNames).map(([key,name])=>
      `<span class="vital-pill" data-stat="${key}"><span class="vital-name">${name}</span><b class="vital-value">${stats[key]}</b></span>`).join('');
    const summary=Object.entries(statNames).map(([key,name])=>name+stats[key]).join('，');
    return `<button type="button" class="vitals-hud" data-action="manual" data-tab="record" aria-label="当前数值，${summary}。查看航次记录" title="查看航次记录">${measures}</button>`;
  }
  function bar(scene=null, index=0, title='', stats=scene?results().stats:null) {
    const label=scene?`<b>${esc(scene.act)}</b><i></i><span>${esc(scene.title)}</span>`:`<b>${esc(title||'沪上开物志')}</b>`;
    return `<header class="game-bar"><div class="bar-left"><a class="bar-back" href="lobby.html" aria-label="回到剧本大厅" title="回到剧本大厅">${icon('back')}</a><div class="act-label">${label}</div></div>
      ${stats?vitalsHud(stats):''}
      <div class="bar-right">${scene?`<span class="round-counter" aria-label="第 ${index+1} 节，共 ${roundCount()} 节">${two(index+1)} / ${two(roundCount())}</span>`:''}<button type="button" class="icon-button" data-action="manual" aria-label="航次手册" title="航次手册">${icon('book')}</button></div></header>`;
  }
  function cover() {
    return `<article class="screen screen--cover"><div class="cover-wash"></div>${bar()}
      <div class="cover-lockup"><p class="cover-kicker">上海工业博物馆 · 互动故事</p><h1 class="cover-title">${esc(story.title)}</h1><p class="cover-subtitle">${esc(story.subtitle)}</p>
      <button type="button" class="cover-start" data-action="start">开始航次 ${icon('next')}</button></div><span class="cover-edition">${esc(story.player.name)}</span></article>`;
  }
  // Preserve authored punctuation. Quoted speech, stage directions and explicit
  // newlines become tap-through beats, including dialogue edited during play.
  function scriptLines(scene,i) {
    const lines=[];
    function compile(source,speaker,narration=false) {
      const raw=String(source||'').replace(/「([^」]+)」|"([^"]+)"/gu,(_,a,b)=>'“'+(a||b)+'”');
      const chunks=raw.match(/“[^”]*”?|[^“”\n]+/gu)||[];
      const unquotedSpeech=!narration && !raw.includes('“');
      let cue='';
      for (const chunk of chunks) {
        const quoted=chunk.startsWith('“'), text=chunk.trim().replace(/^“|”$/gu,'').trim();
        const who=quoted?(/无线电|通告/.test(cue)?'接驳站 · 无线电':/直达站值班员/.test(cue)?'直达站值班员':/值班员隔窗/.test(cue)?'收货港值班员':speaker):unquotedSpeech?speaker:'旁白';
        const sentences=text.match(/[^。！？；\n]+[。！？；]?/gu)||[];
        let beat='';
        const flush=()=>{if(beat.trim())lines.push({speaker:who,text:beat.trim()});beat='';};
        for(const sentence of sentences) {
          if(beat.length+sentence.length>52)flush();
          for(const char of sentence){beat+=char;if(beat.length>=72)flush();}
        }
        flush();
        if(!quoted)cue=text;
      }
    }
    function compileDialogue(source, fallback, narration=false) {
      if (!source.includes('｜')) {
        compile(source,fallback,narration);
        return;
      }
      for (const row of source.split('\n')) {
        const line=/^([^｜]+)｜(.+)$/u.exec(row);
        if (line) compile(line[2],line[1],line[1]==='旁白');
        else compile(row,fallback,narration);
      }
    }
    if(i===0)compileDialogue(story.intro,'机修班来电',true);
    compileDialogue(scene.dialogue,scene.role);
    return lines.length ? lines : [{speaker:scene.role,text:scene.title}];
  }
  function dialogueView(scene,i) {
    const lines=scriptLines(scene,i);game.line=Math.min(game.line,lines.length-1);
    const line=lines[game.line],end=game.line===lines.length-1;
    const src=portrait(scene),small=compactPortrait(src);
    const showPerson=line.speaker===scene.role && !src.endsWith('.svg');
    preparePortrait(src);
    return `<article class="screen screen--dialogue ${showPerson?'has-npc':'narrating'}">${bar(scene,i)}
      ${showPerson?`<div class="npc-layer"><picture>${small?`<source srcset="${esc(small)}" type="image/webp">`:''}<img src="${esc(src)}" alt=""></picture></div>`:''}
      <button class="speech-panel" data-action="advance" type="button" aria-label="${esc(line.speaker+'。'+line.text+'。继续')}">
        <span class="speaker-tag">${esc(line.speaker)}</span><span class="speech-line" aria-live="polite">${esc(line.text)}</span>
        <span class="speech-footer"><span class="line-count">${two(game.line+1)} / ${two(lines.length)}</span><span class="continue-label">${end?(scene.clues.length?'查阅线索':'进入抉择'):'点击继续'} ${icon('next')}</span></span>
      </button></article>`;
  }
  function readCount(scene) {const seen=seenList(scene);return scene.clues.filter(c=>seen.includes(clueKey(c))).length;}
  function dossierView(scene,i) {
    const need=minReads(scene,i),n=readCount(scene),c=scene.clues[openClue];
    const tabs=scene.clues.map((cl,j)=>`<button type="button" class="file-tab" data-action="clue" data-index="${j}" aria-pressed="${openClue===j}" aria-selected="${openClue===j}">
      <small>${two(j+1)}</small><span>${esc(cl.title)}</span>${seenList(scene).includes(clueKey(cl))?icon('check'):''}</button>`).join('');
    return `<article class="screen screen--dossier">${bar(scene,i)}<section class="paper-panel dossier-panel">
      <header class="panel-head"><div><span class="panel-kicker">${esc(scene.prop||'船岸联络档案')}</span><h1>作业线索</h1></div>
        <button type="button" class="dossier-back ink-button" data-action="conversation">${icon('back')} 回看对话</button></header>
      <div class="dossier-body"><div class="file-list" aria-label="线索目录">${tabs}</div>
        <article class="file-paper" tabindex="0"><div class="document-symbol">${icon('file')} <span>${c?'档案 '+two(openClue+1):'档案'}</span></div>
          <h2>${esc(c?.title||'暂无资料')}</h2><p>${esc(c?.text||'可直接进入抉择。')}</p></article></div>
      <footer class="panel-foot"><span class="read-count">${n<need?`再读 ${need-n} 份即可决策`:`已查阅 ${n} / ${scene.clues.length} 份`}</span>
        <button class="ink-button solid-button" type="button" data-action="decide" ${n<need?'disabled':''}>进入抉择 ${icon('next')}</button></footer></section></article>`;
  }
  function choiceMark(scene,o,j) {
    if(o.route||o.reserve)return mark(o.route||o.reserve);
    if(o.receipt)return mark('slip');
    if(roundIndex()===0)return mark(j===0?'single':'parallel');
    return mark(scene.act==='港口'?(j===0?'queue':'priority'):(j===0?'manifest':'slip'));
  }
  function decisionView(scene,i) {
    const state=results(), booking=state.booking,hasRoutes=scene.choices.some(c=>c.route);
    const opts=scene.choices.map((o,j)=>{
      let time='';
      if(o.route) {
        const f=engine.forecast(story,game.history,o.route);
        const switchMinutes=f.readyMinute-state.readyMinute-o.ready;
        time=`${switchMinutes?`改线核对 +${switchMinutes} 分 · `:''}${clock(f.readyMinute)} 办完手续 · ${clock(f.cutoffMinute)} 截单<br>${f.caught?'首班':'后续班'} ${clock(f.dockMinute)} 到港`;
      } else if(booking) {
        time=i===roundCount()-1?`集合 +${o.delivery} 分 · 预计 ${clock(booking.dockMinute+state.deliveryMinutes+o.delivery)} 签收`:`交接 +${o.delivery} 分`;
      } else if(o.reserve) {
        time=`预留 ${esc(nameOfRoute(o.reserve))} · 第 ${story.rounds.findIndex(r=>r.choices.some(c=>c.route))+1} 次决定订哪班`;
      } else {
        time=`办理 +${o.ready} 分 · 暂计 ${clock(state.readyMinute+o.ready)} 办完手续`;
      }
      const preview=engine.evaluate(story,[...game.history,o.id],game.grantList).steps[i];
      const scores=statChanges(preview).map(({key,delta,signed})=>
        `<span class="${delta<0?'loss':''}">${shortStatNames[key]} ${signed}</span>`).join('');
      return `<button type="button" class="choice-card" data-action="choose" data-index="${j}"><span class="choice-mark">${choiceMark(scene,o,j)}</span><span class="choice-inner">
        <strong class="choice-label">${esc(o.label)}</strong><span class="choice-desc">${esc(o.description)}</span><small class="choice-time">${time}</small><small class="choice-scores" aria-label="预计评分变化">${scores}</small></span><span class="choice-arrow">${icon('next')}</span></button>`;
    }).join('');
    return `<article class="screen screen--decision">${bar(scene,i,'',state.stats)}<section class="paper-panel decision-panel"><div class="panel-head"><div>
        <span class="panel-kicker">${esc(scene.prop || '当班安排')}</span><h1>${esc(scene.question)}</h1></div></div>
      ${hasRoutes||booking?`<div class="forecast-row">${booking?`${esc(nameOfRoute(booking.route))} · ${clock(booking.dockMinute)} 到港　`:''}机修班希望 ${clock(story.timing.target)} 前签收</div>`:''}
      <div class="choice-grid">${opts}</div><div class="decision-tools">
      ${scene.clues.length?`<button type="button" class="ink-button" data-action="dossier">${icon('file')} 回看线索</button>`:''}
      <button type="button" class="ink-button" data-action="conversation">${icon('back')} 回看对话</button></div></section></article>`;
  }
  function statChanges(step) {
    return Object.entries(statNames).map(([key,name])=>{
      const after=step.stats[key],delta=step.delta[key],before=after-delta;
      const signed=delta===0?'±0':delta>0?'+'+delta:String(delta);
      return {key,name,before,after,delta,signed};
    });
  }
  function choiceNotes(step) {
    const notes=[];
    if(step.choice.reserve) notes.push('已预留 · '+nameOfRoute(step.choice.reserve));
    if(step.choice.receipt) notes.push('单箱回执 · 改线核对 '+story.timing.switchWithReceipt+' 分钟');
    const support=step.buffs.map(id=>exhibitFor(id)?.title).filter(Boolean);
    if(support.length) notes.push('展品支援 · '+support.join('、'));
    return notes.join('　');
  }
  function changeStrip(step) {
    const cells=statChanges(step).map(({key,name,before,after,delta,signed})=>{
      const direction=delta>0?'up':delta<0?'down':'flat';
      return `<div class="change-item is-${direction}" data-stat="${key}"><small>${name}</small>
        <span class="change-numbers"><span class="old-value">${before}</span><i>→</i><b>${after}</b><em>${signed}</em></span></div>`;
    }).join('');
    const note=choiceNotes(step);
    return `<section class="change-strip" role="status" aria-label="本次选择的数值变化" aria-live="polite" aria-atomic="true">${cells}${note?`<div class="grant-note">${esc(note)}</div>`:''}</section>`;
  }
  function cinemaView(scene,i) {
    const step=results().steps[i],done=game.filmDone;
    return `<article class="screen screen--cinema ${done?'film-held':'film-running'} ${quietFilm?'film-quiet':''}">
      <div class="cinema-tag">${esc(scene.act)}　/　${two(i+1)}</div>
      ${quietFilm?'':changeStrip(step)}
      ${done&&!quietFilm?`<div class="film-caption"><small>航次回音</small><h2>${esc(step.choice.label)}</h2><p>${esc(step.choice.feedback)}</p></div>`:''}
      <div class="cinema-actions">${done?`<button class="ink-button" type="button" data-action="quiet-film" aria-label="${quietFilm?'显示航次反馈':'欣赏停帧'}">${icon('eye')}${quietFilm?'返回':'赏画'}</button>
        ${quietFilm?'':`<button class="solid-button" type="button" data-action="next">${i===roundCount()-1?'查看签收':'继续剧情'} ${icon('next')}</button>`}`:
      '<button class="ink-button" type="button" data-action="skip-film">跳过演出 ›</button>'}</div>
      ${!done?'<div class="film-progress" aria-hidden="true"><i></i></div>':''}</article>`;
  }
  function replayConsole() {
    return `<div class="replay-console"><button type="button" class="icon-button replay-toggle" data-action="replay-toggle" aria-label="自动回放画卷">${icon(replaying?'pause':'play')}</button>
      <label for="panorama">航程回看</label><input id="panorama" type="range" min="0" max="100" step="0.1" value="${replayValue}" aria-label="拖动回看完整工业画"><output id="replay-stop" for="panorama"></output></div>`;
  }
  function endingView() {
    const {ending:e,steps,stats}=results();
    replayStops=steps.map(s=>({at:s.scene.pull,label:s.scene.act+' · '+s.choice.label}));
    return `<article class="screen screen--ending ${replayOpen?'is-viewing':''}">${bar(null,0,replayOpen?'航程回看':'航次签收',stats)}
      <div class="ending-intro" ${replayOpen?'hidden':''}><div class="ending-paper"><span class="panel-kicker">水泵箱 · 机修班签收联</span><h1>${esc(e.title)}</h1><p>${esc(e.text)}</p>
        <div class="arrival-line"><strong>${clock(e.arrivalMinute)}</strong><span>次日签收 · ${esc(nameOfRoute(e.route))}</span></div>
        <div class="ending-actions"><button type="button" class="ink-button" data-action="manual" data-tab="record">查看航次记录</button><button type="button" class="ink-button" data-action="restart">重新接班</button></div></div></div>
      <div class="replay-top" ${replayOpen?'':'hidden'}><button type="button" class="ink-button" data-action="return-receipt">${icon('back')} 签收回执</button></div>
      ${replayConsole()}</article>`;
  }
  function artAt(value) {
    const route=game.history.length?resultsRoute():'';
    window.YangshanPainting?.update(art,value,route);
  }
  let cachedHistory=null, cachedChoiceKey='', cachedStory=null,cachedRoute='';
  function resultsRoute(){
    const key=game.history.length+':'+(game.history.at(-1)?.choice||'');
    if(cachedHistory!==game.history||cachedStory!==story||cachedChoiceKey!==key){
      cachedHistory=game.history;cachedChoiceKey=key;cachedStory=story;cachedRoute=results().route;
    }
    return cachedRoute;
  }
  function replayLabel(value) {
    if(value===0)return '洋山 · 接班';
    return (replayStops.find(s=>s.at>=value)||replayStops.at(-1))?.label || '港口';
  }
  function render() {
    stopAnimation();
    document.title=`${story.title} · 沪上开物志`;
    let markup,value;
    if(game.screen==='cover') { markup=cover();value=0; }
    else if(game.screen==='receipt') { markup=endingView();value=replayValue; }
    else {
      const i=roundIndex(),scene=sceneAt(i);
      value=progressBefore(i);
      if(game.screen==='feedback'){
        if(game.filmDone)value=scene.pull;
        markup=cinemaView(scene,i);
      } else {
        if(game.phase==='decision' && readCount(scene)<minReads(scene,i))game.phase='dossier';
        if(game.phase==='dossier') {
          if(scene.clues.length)readClue(scene,Math.max(0,Math.min(scene.clues.length-1,openClue)));
          else game.phase='decision';
        }
        markup=game.phase==='dossier'?dossierView(scene,i):game.phase==='decision'?decisionView(scene,i):dialogueView(scene,i);
      }
    }
    app.innerHTML=markup;artAt(value);
    if(game.screen==='feedback'&&!game.filmDone) playSegment();
    if(game.screen==='receipt')syncReplay();
  }
  const journal=document.getElementById('journal');
  const sheetButtons=[['record','航次记录'],['about','操作'],['exhibits','展品'],['sources','史料']];
  function sheet() {
    let content;
    if (sheetTab==='record') {
      const state=results();
      const measures='<div class="journal-stats">'+Object.entries(statNames).map(([k,label])=>`<span>${label}<b>${state.stats[k]}</b></span>`).join('')+'</div>';
      const entries=state.steps.map((s,i)=>{
        const diffs=statChanges(s).map(({name,before,after,signed})=>
          `<span>${name} ${before} → ${after}（${signed}）</span>`).join('　');
        const note=choiceNotes(s);
        return `<div class="sheet-item"><strong>${two(i+1)}　${esc(s.choice.label)}</strong><small>${esc(s.choice.feedback)}</small><small class="journal-changes">${diffs}</small>${note?`<small>${esc(note)}</small>`:''}</div>`;
      }).join('');
      const e=state.ending;
      content=measures+(e?`<p class="sheet-explain">次日 ${clock(e.readyMinute)} 备妥，首班 ${clock(e.cutoffMinute)} 截单，${clock(e.dockMinute)} 到港。交接与集合用时 ${state.deliveryMinutes} 分钟，${clock(e.arrivalMinute)} 签收。</p>`:'')+
        `<div class="sheet-list">${entries||'<p>接班后，这里会记下你的安排。</p>'}</div>`+
        (e?'<button class="ink-button" type="button" data-action="reroute">回到订班，改走另一条线</button>':'');
    } else if (sheetTab==='about') {
      content=`<div class="sheet-list"><div class="sheet-item"><strong>${esc(story.player.name)}</strong><small>${esc(story.player.brief)}</small></div>
        <div class="sheet-item"><strong>横屏操作</strong><small>点击对白继续。查阅线索后作出安排，工业画会自动演出并停下。签收后可拖动画卷回看全程。</small></div>
        <div class="sheet-item"><strong>班次与评分</strong><small>评分范围为 0–100。装卸评分记录作业取舍。备妥时钟单独累加办理和改线的分钟数，早于或等于截单时刻即可赶上首班。到港时刻加上交接、集合用时，就是签收时刻。</small></div></div>
        <a class="editor-link" href="编辑器.html" target="_blank" rel="noopener">打开剧情编辑器 ↗</a>`;
    } else if (sheetTab==='exhibits') {
      const state=results();
      content=`<p class="sheet-explain">所有判断线索都在游戏内。在馆内遇到对应展签时，可以扫码领取一次岗位支援。</p><div class="sheet-list">${story.exhibits.map(item=>{
        const retained=game.grantList.find(g=>g.id===item.id);
        const flag=!retained ? '' : retained.fromRound>=roundCount()?'下次开局可用':state.remainingBuffs.includes(item.id)?'本航次可用':'本航次已用';
        return `<div class="sheet-item fixture">${isAssetKey(item.id)?mark(item.id):''}<div><strong>${esc(item.title)}<span class="claimed">${flag}</span></strong>
          <small>${esc(item.knowledge)} 首次降低${esc(statNames[item.stat])}时最多减免 ${esc(item.max)} 点。</small></div></div>`;
      }).join('')}</div><p class="sheet-explain">展签点位待馆方核定。</p>`;
    } else {
      content=`<p class="sheet-explain">${esc(story.fiction)}</p><div class="sheet-list">${story.sources.map(source=>`<div class="sheet-item"><strong>${esc(source.title)}</strong><small>${esc(source.note)}</small>
        ${/^https?:\/\//i.test(source.url)?`<div><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">阅读原文 ↗</a></div>`:''}</div>`).join('')}</div>`;
    }
    const buttons=sheetButtons.map(([key,label])=>`<button type="button" data-action="sheet-tab" data-tab="${key}" class="${sheetTab===key?'selected':''}" aria-pressed="${sheetTab===key}">${label}</button>`).join('');
    document.getElementById('sheet-content').innerHTML=`<div class="sheet-tabs">${buttons}</div>${content}`;
  }
  function openSheet(tab='about') {
    lastFocus=document.activeElement; sheetTab=tab; sheet();
    if (!journal.open) journal.showModal();
  }
  function focusScreen(selector) {
    const next=selector && app.querySelector(selector);
    (next||app).focus({preventScroll:true});
  }
  function restart() {
    game=fresh(); game.screen='play'; openClue=-1;replayOpen=false;replaying=false;quietFilm=false;
    save();render();focusScreen('[data-action="advance"]');
  }
  function readClue(scene,index) {
    const clue=scene.clues[index];if(!clue)return;
    openClue=index;
    const seen=seenList(scene),k=clueKey(clue);
    if(!seen.includes(k))seen.push(k);
  }
  function advance() {
    if(game.screen!=='play'||game.phase!=='dialogue')return;
    const s=sceneAt(),lines=scriptLines(s,roundIndex());
    if(game.line<lines.length-1)game.line++;
    else {
      game.phase=s.clues.length?'dossier':'decision';
      if(s.clues.length)readClue(s,0);
    }
    save();render();focusScreen(game.phase==='dialogue'?'[data-action="advance"]':null);
  }
  function choose(index) {
    if(game.screen!=='play'||game.phase!=='decision')return;
    const s=sceneAt(),option=s.choices[index];
    if(!option||readCount(s)<minReads(s,roundIndex()))return;
    game.history.push({round:s.id,choice:option.id});game.screen='feedback';
    game.filmDone=false;quietFilm=false;openClue=-1;
    save();render();focusScreen();
  }
  function finishFilm() {
    if(game.screen!=='feedback'||game.filmDone)return;
    stopAnimation();game.filmDone=true;game.pull=sceneAt().pull;save();render();focusScreen('[data-action="next"]');
  }
  function playSegment() {
    const i=roundIndex(),begin=progressBefore(i),end=sceneAt(i).pull;
    const bar=app.querySelector('.film-progress i');
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration=reduce || begin===end ? 0 : Math.min(4200,2350+(end-begin)*45);
    let elapsed=0,last=null;
    inMotion=true;
    function tick(t) {
      if(!inMotion || game.screen!=='feedback')return;
      // Keep the key beats visible when a background tab returns to the foreground.
      if(last!==null && !document.hidden)elapsed+=Math.min(100,t-last);
      last=t;
      const u=duration?Math.min(1,elapsed/duration):1;
      artAt(begin+(end-begin)*u*u*(3-2*u));
      if(bar)bar.style.transform='scaleX('+u+')';
      if(u>=1){finishFilm();return;}
      slideTimer=requestAnimationFrame(tick);
    }
    slideTimer=requestAnimationFrame(tick);
  }
  function nextScene() {
    if(game.screen!=='feedback'||!game.filmDone)return;
    game.screen=game.history.length===roundCount()?'receipt':'play';
    game.phase='dialogue';game.line=0;openClue=-1;game.filmDone=false;quietFilm=false;
    replayValue=100;replayOpen=false;replaying=false;save();render();focusScreen('[data-action="advance"]');
  }
  function syncReplay() {
    const screen=app.querySelector('.screen--ending'),range=document.getElementById('panorama');
    if(!screen || !range)return;
    screen.classList.toggle('is-viewing',replayOpen);
    screen.querySelector('.ending-intro').hidden=replayOpen;screen.querySelector('.replay-top').hidden=!replayOpen;
    range.value=replayValue;const label=replayLabel(replayValue);
    range.setAttribute('aria-valuetext',label+' · '+Math.round(replayValue)+'%');
    document.getElementById('replay-stop').textContent=label;
    const button=screen.querySelector('.replay-toggle');
    const action=replaying?'暂停回放':'自动回放画卷';
    if(button.getAttribute('aria-label')!==action){button.setAttribute('aria-label',action);button.innerHTML=icon(replaying?'pause':'play');}
    artAt(replayValue);
  }
  function toggleReplay() {
    if(game.screen!=='receipt')return;
    if(replaying){stopAnimation();replaying=false;syncReplay();return;}
    replayOpen=true;replaying=true;
    if(replayValue>=100)replayValue=0;
    syncReplay();let last=null;
    function tick(t) {
      if(!replaying||game.screen!=='receipt')return;
      if(last!==null&&!document.hidden)replayValue=Math.min(100,replayValue+Math.min(100,t-last)/150);
      last=t;if(replayValue>=100){replaying=false;slideTimer=0;}
      syncReplay();if(replaying)slideTimer=requestAnimationFrame(tick);
    }
    slideTimer=requestAnimationFrame(tick);
  }
  function loadAcrossTabs() {
    if (preview) return;
    const saved=readJSON(runKey);
    if (saved && saved.revision>game.revision) {
      stopAnimation(); game=normalize(saved); openClue=-1; render();
      if (journal.open) sheet();
    }
  }
  live.subscribe(newStory=>{
    stopAnimation();
    replaying=false;
    const was=game.history.length, oldId=story.id;
    story=newStory;
    story.exhibits.forEach(x=>{if(read(claimPrefix+x.id)==='1')collected.add(x.id);});
    for (const id of collected) if (!exhibitFor(id)) collected.delete(id);
    game = oldId===story.id ? normalize(game) : fresh();
    openClue=-1;
    if (game.history.length !== was || oldId!==story.id) save();
    render();
    if (journal.open) sheet();
    if (oldId!==story.id) notice('已切换到发布的新剧本，可以开始新航次。');
    else if (game.history.length<was) notice(`剧情已更新。前 ${game.history.length} 次选择仍然有效，从变化处继续。`);
    else notice('剧情已更新。当前航次与选择已保留。');
  });
  document.getElementById('close-journal').addEventListener('click',()=>journal.close());
  journal.addEventListener('close',()=>{if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});});
  journal.addEventListener('click',event=>{
    if(event.target!==journal)return;
    const r=journal.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)journal.close();
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-action]');
    if(!button){
      if(event.target.closest('.screen--dialogue')&&!event.target.closest('header,button,a'))advance();
      return;
    }
    if(button.disabled)return;
    const cmd=button.dataset.action,idx=Number(button.dataset.index);
    switch(cmd){
      case 'start':case 'restart':restart();break;
      case 'advance':advance();break;
      case 'dossier':
        if(game.screen==='play'){game.phase='dossier';readClue(sceneAt(),Math.max(0,openClue));save();render();focusScreen();}break;
      case 'conversation':
        if(game.screen==='play'){game.phase='dialogue';game.line=0;save();render();focusScreen('[data-action="advance"]');}break;
      case 'clue':
        if(game.screen==='play'&&game.phase==='dossier'){readClue(sceneAt(),idx);save();render();focusScreen('[data-action="clue"][data-index="'+idx+'"]');}break;
      case 'decide':
        if(game.screen==='play'&&readCount(sceneAt())>=minReads(sceneAt(),roundIndex())){game.phase='decision';save();render();focusScreen();}break;
      case 'choose':choose(idx);break;
      case 'skip-film':finishFilm();break;
      case 'quiet-film':quietFilm=!quietFilm;render();focusScreen('[data-action="quiet-film"]');break;
      case 'next':nextScene();break;
      case 'return-receipt':replaying=false;replayOpen=false;replayValue=100;render();focusScreen();break;
      case 'replay-toggle':toggleReplay();break;
      case 'manual':
        if(replaying){stopAnimation();replaying=false;syncReplay();}
        openSheet(button.dataset.tab||'about');break;
      case 'sheet-tab':sheetTab=button.dataset.tab;sheet();journal.querySelector('.selected')?.focus();break;
      case 'dismiss': document.getElementById('scan-message').replaceChildren();break;
      case 'reroute':{
        if(game.screen!=='receipt')return;
        const i=results().steps.findIndex(s=>s.choice.route);if(i<0)return;
        if(journal.open)journal.close();game.history=game.history.slice(0,i);game.screen='play';
        game.observations=game.observations.filter(r=>story.rounds.slice(0,i+1).some(s=>s.id===r.round));
        game.phase='dialogue';game.line=0;openClue=-1;replayOpen=false;replaying=false;save();render();focusScreen();break;
      }
    }
  });
  document.addEventListener('input',event=>{
    if(event.target.id==='panorama'&&game.screen==='receipt'){
      stopAnimation();replaying=false;replayOpen=true;replayValue=Number(event.target.value);syncReplay();
    }
  });
  document.addEventListener('keydown',event=>{
    if(!event.repeat&&!journal.open&&event.key==='ArrowRight'&&game.screen==='play'&&game.phase==='dialogue'){
      event.preventDefault();advance();
    }
  });
  if (!preview) {
    window.addEventListener('storage',event=>{
      if (event.key===runKey) loadAcrossTabs();
      if (event.key?.startsWith(claimPrefix)&&event.newValue==='1') {
        const item=exhibitFor(event.key.slice(claimPrefix.length));
        if (item) { collected.add(item.id); notice('已同步馆内观察 · '+item.title+'。'); }
      }
    });
    window.addEventListener('pageshow',event=>{ if(event.persisted) loadAcrossTabs(); });
  }
  applyEntry(); render();

})();

