/* The report and sensor stay separate. Only the sailing loop can move a ship. */
(() => {
  'use strict';
  const cfg=window.SAIL_CONFIG, engine=window.SailEngine;
  const app=document.querySelector('#app'), sheet=document.querySelector('#sheet');
  const body=document.body, status=document.querySelector('#sr-status');
  const q=(sel,el=document)=>el.querySelector(sel);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const paths={
    box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10m-4.5-16 9 4"/>',
    book:'<path d="M3 5c4-1 7 0 9 2 3-2 6-3 9-2v13c-4-1-7 0-9 2-2-2-5-3-9-2zm9 2v13"/>',
    arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',back:'<path d="M20 12H4m6-6-6 6 6 6"/>',
    map:'<path d="m2 5 7-2 6 3 7-2v15l-7 2-6-3-7 2zM9 3v15m6-12v15"/>',
    picture:'<rect x="3" y="4" width="18" height="16" rx="1"/><path d="m4 16 5-5 4 4 3-3 5 5"/><circle cx="16" cy="8.5" r="1"/>',
    clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 6v6l4 2"/>',
    pause:'<path d="M8 5v14m8-14v14" stroke-width="3"/>',
    helm:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v8m0 4v8M2 12h8m4 0h8M5 5l6 6m2 2 6 6m0-14-6 6m-2 2-6 6"/>',
    ripple:'<path d="M2 8c3 0 3-3 6-3s3 3 6 3 3-3 7-3M2 13c3 0 3-3 6-3s3 3 6 3 3-3 7-3M2 18c3 0 3-3 6-3s3 3 6 3 3-3 7-3"/>',
    touch:'<path d="m6 14 3 4c1 2 3 3 6 3 3 0 5-2 5-5v-4c0-1-2-2-3 0-1-2-3-2-4-1V5c0-2-3-2-3 0v10l-2-2c-2-2-4-1-2 1z"/>',
    mobile:'<rect x="6.5" y="2" width="11" height="20" rx="2"/><path d="M11 18.5h2M2 8 1 11l1 3m20-6 1 3-1 3"/>'
  };
  const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(paths[id]||'')+'</svg>';
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
  const ports={
    singapore:{code:'SIN',english:'SINGAPORE',market:'工业采购季',category:'散装液料',finish:'新加坡的收货员正在核对罐签和货单。'},
    yokohama:{code:'YOK',english:'YOKOHAMA',market:'冷链补货',category:'冰鲜虾',finish:'横滨的冷库打开了卸货门。'},
    busan:{code:'PUS',english:'BUSAN',market:'设备补货',category:'重件与已固定部件',finish:'釜山岸边的设备班已经备好吊具。'}
  };
  const signs={reef:{asset:'reef',action:'看见尖顶，提前换道',type:'reef'},white:{asset:'wave',action:'绕开或按住稳航穿过',type:'wave'},eddy:{asset:'whirlpool',action:'远离涡眼，向外修舵',type:'whirlpool'},boost:{asset:'current',action:'驶入箭纹，借流前进',type:'current'}};
  const formatTime=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
  const money=n=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(n);
  const duration=n=>n%60===0?(n/60)+' 分钟':n+' 秒';
  const routeFor=id=>cfg.routes.find(x=>x.id===id);
  const day=()=>{const d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')};
  const routeName=()=>esc(routeFor(routeId).port);
  let routeId=cfg.routes[0].id, load=engine.manifest('reefer'), shelfSeed='demo', imported=false, startMessage='';
  let scene='routes', coverView='art', sheetKind='', restoreFocus=null, session=null, receipt=null, painter=null;
  let mode='touch', notice='', countdown=0, countdownMark=0, prior=0, raf=0, targetLane=0, held=false, keys=new Set();
  let transient=null, previousX=0, statsCache='', steerDisplay=0, awaiting=0, lastAnnouncement='', best=null;
  let stage=null;
  let playerId='local-player';
  const localBoards=new Map();
  const query=new URLSearchParams(location.search);
  if(query.has('manifest')){
    try{
      const input=JSON.parse(query.get('manifest'));engine.checkManifest(input);
      load={box:input.box,batches:[...input.batches]};imported=true;
      shelfSeed=String(input.shelfSeed??'external').slice(0,100);
      if(typeof input.playerId==='string' && input.playerId.trim())playerId=input.playerId.trim().slice(0,96);
    }catch{startMessage='传入装箱单未通过校验，已装载冷藏示例箱。';}
  }
  if(routeFor(query.get('route')))routeId=query.get('route');
  function announce(s){if(lastAnnouncement!==s){status.textContent=s;lastAnnouncement=s}}
  function writeMain(html){
    app.innerHTML=html;body.dataset.scene=scene;
    q('#manifest-open').hidden=scene!=='routes';
    app.focus({preventScroll:true});
  }
  function internalDialog(kind,title,html,focus=true){
    sheetKind=kind;q('#sheet-title').textContent=title;q('#sheet-body').innerHTML=html;
    if(!sheet.open){restoreFocus=document.activeElement;sheet.showModal();}
    if(focus)q('[data-action=close]',sheet).focus({preventScroll:true});
  }
  function closeSheet(){
    if(sheetKind==='permission')++awaiting;
    if(sheet.open)sheet.close();
    sheetKind='';
    if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});
  }
  function signalList(){
    return '<div class="sign-list">'+['reef','white','eddy','boost'].map(id=>{
      const s=signs[id],n=cfg.events[id];
      const effect=id==='white'?'扣 '+n.points+' 点，稳航扣 '+n.steadyPoints+' 点':id==='boost'?'零扣损，'+n.speed+' 倍速 '+n.duration+' 秒':id==='eddy'?'扣 '+n.points+' 点，牵引 '+n.duration+' 秒':'扣 '+n.points+' 点，减速 '+n.duration+' 秒';
      return '<div class="signal"><img src="art/'+s.asset+'.svg" alt=""><div><b>'+esc(n.name)+'</b><span>'+s.action+' · '+effect+'</span></div></div>';
    }).join('')+'</div>';
  }
  function guide(){
    if(scene==='sailing'||scene==='countdown')pause('手册打开，航程已暂停。');
    internalDialog('guide','航行手册','<p class="sheet-intro">我是一只装好货的集装箱。请帮我在三条水道间择路，让货物完好抵港。</p>'+signalList()+
      '<h3 class="sheet-sub">怎样掌舵</h3><p class="sheet-intro">自然握机，随三秒倒数校准。左右倾斜 '+cfg.motion.deadZone+'° 起舵，'+cfg.motion.fullTilt+'° 满舵。也可点目标水道，或按左右方向键。按住「稳航」或空格减速，松开恢复。</p><p class="sheet-intro">手机体感请通过 HTTPS 网页打开。切回后台或旋转屏幕后会暂停；继续时可重新校准。</p>'+
      '<h3 class="sheet-sub">这趟赚了多少？</h3><p class="sheet-intro">每批货按箱型、货物易损性和当地市场分别验价。全船成交额减去采购、箱型作业费和固定运费，就是净利润。</p>');
  }
  function marketText(route){
    const keys=Object.keys(route.market);if(!keys.length)return '当前目的港按常规货价收购。';
    const uniform=keys.every(k=>route.market[k]===route.market[keys[0]]);
    const original={singapore:['glycerin','oil','slurry'],yokohama:['shrimp'],busan:['bed','pump','gear']}[route.id]||[];
    const common=uniform&&keys.length===original.length&&keys.every(k=>original.includes(k));
    const items=common?ports[route.id].category+' ×'+route.market[keys[0]].toFixed(2):keys.map(k=>cfg.cargo[k].name+' ×'+route.market[k].toFixed(2)).join('、');
    return esc(ports[route.id].market)+'，'+esc(items)+'。';
  }
  function loadNames(){
    const rows=engine.quote(routeId,load,0).rows;
    return rows.map(r=>r.name+' ×'+r.qty).join('　');
  }
  function manifests(refresh=false){
    const b=cfg.boxes[load.box],q0=engine.quote(routeId,load,0);
    const boxes=imported?'':Object.entries(cfg.boxes).map(([id,box])=>'<button type="button" data-box="'+id+'" aria-pressed="'+(load.box===id)+'">'+esc(box.name)+'</button>').join('');
    internalDialog('manifest','出港装箱单','<p class="sheet-intro">'+(imported?'此箱由前序装箱环节封箱交接，以下为实际装载。':'独立试玩已备好四只样箱，可任选一只出航。')+'</p><div class="box-grid">'+boxes+'</div><h3 class="sheet-sub">'+esc(b.name)+' · '+load.batches.length+' 批</h3><table class="simple-table"><thead><tr><th>货物</th><th>批数</th><th>离港货值</th><th>采购成本</th></tr></thead><tbody>'+q0.rows.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+r.qty+'</td><td>'+money(r.unitValue*r.qty)+'</td><td>'+money(r.cost)+'</td></tr>').join('')+'</tbody></table><p class="sheet-intro">箱型作业费 '+b.fee+' 币 · 碰撞系数 '+b.collision.toFixed(2)+'。'+({dry:'干货箱操作均衡。',reefer:'箱内货物对颠簸的反应不同。',tank:'放平手机后仍有少量余移。',flat:'重件已系固，横移比普通箱稍慢。'}[load.box]||'')+'</p><button class="cta" data-action="close">确认装箱单</button>',!refresh);
    if(refresh)q('[data-box="'+load.box+'"]',sheet)?.focus({preventScroll:true});
  }
  function home(){
    ++awaiting;scene='routes';session=null;stage=null;clearLoop();helm.stop();painter?.destroy?.();painter=null;clearInput();
    const route=routeFor(routeId), details=ports[routeId], value=engine.quote(routeId,load,0);
    const rows=cfg.routes.map(r=>'<button class="port-row" type="button" data-route="'+r.id+'" aria-pressed="'+(r.id===routeId)+'"><i class="flag f-'+r.id+'" aria-hidden="true"></i><span><span class="port-title"><b>'+esc(r.port)+'</b><code>'+ports[r.id].english+'</code></span><span class="port-sub">'+esc(r.name)+'</span></span><span class="port-dim"><b>'+formatTime(r.seconds)+'</b><small>'+esc(r.difficulty)+'</small></span><i class="port-select-mark"></i></button>').join('');
    writeMain('<div class="page home"><header class="page-head"><div><p class="eyebrow">航行篇 &nbsp;/&nbsp; OCEAN PASSAGE</p><h1>洋山集装箱航行记</h1></div><p class="head-caption"><strong>SHANGHAI · YANGSHAN</strong>上海 · 洋山深水港</p></header>'+
      '<div class="route-spread"><figure class="poster '+(coverView==='map'?'show-map':'')+'"><div class="poster-head"><span class="plate-id">YANGSHAN &nbsp; / &nbsp; '+details.code+'</span><div class="view-switch"><button data-view="art" aria-pressed="'+(coverView==='art')+'">'+icon('picture')+'港口图景</button><button data-view="map" aria-pressed="'+(coverView==='map')+'">'+icon('map')+'航线海图</button></div></div><div class="art-surface">'+(coverView==='map'?'<div id="chart" class="chart"></div>':'<img class="keyart" src="art/departure.webp" alt="橘红与赭黄的集装箱装上了墨绿货轮，船艏劈开洋山港的青色浪花。">')+'</div><figcaption class="poster-foot"><span><strong>洋山港　→　'+esc(route.port)+'</strong><small>'+details.code+'</small></span><span class="coord">'+(coverView==='map'?'航线示意图':'出港 · 货轮离泊')+'</span></figcaption></figure>'+
      '<section class="route-select" aria-label="目的港选择"><div class="select-head"><h2>选择目的港</h2><small>标准航时 · 分 / 秒</small></div><div class="route-list">'+rows+'</div><div class="market"><span>市场快讯</span><p>'+marketText(route)+'</p></div><div class="fare"><span>固定运费　<b>'+route.freight+'</b> 币</span><span>无损预计净利　<b>'+money(value.profit)+'</b> 币</span></div><button class="cta launch" data-action="prepare">准备出航 '+icon('arrow')+'</button></section></div>'+
      '<div class="manifest-band">'+icon('box')+'<div class="band-copy"><b>我的装箱单 · '+esc(cfg.boxes[load.box].name)+'</b><span>'+esc(loadNames())+'</span></div><button class="link-button" data-action="manifest">查看装载 '+icon('arrow')+'</button></div>'+
      (startMessage?'<p class="sheet-intro">'+esc(startMessage)+'</p>':'')+'</div>');
    if(coverView==='map')VoyageArt.map(q('#chart'),routeId,id=>{if(routeFor(id)){routeId=id;home();}});
  }
  function prepare(){
    const r=routeFor(routeId),q0=engine.quote(routeId,load,0);
    internalDialog('prepare','离港准备','<div class="departure-tag"><i class="flag f-'+r.id+'"></i><b>洋山港 → '+esc(r.port)+'</b><span>'+duration(r.seconds)+' · '+esc(r.difficulty)+'</span></div><p class="sheet-intro">“吊具松开了。我这只'+esc(cfg.boxes[load.box].name)+'已经装船，完好抵港预计能赚 '+money(q0.profit)+' 币。”</p>'+signalList()+'<p class="control-hint">自然握机等待三秒校准，左右倾斜掌舵。也可以点目标航道或使用方向键。</p><div class="sheet-actions"><button class="cta" data-action="tilt">'+icon('mobile')+'体感出航</button><button class="btn" data-action="touch">'+icon('touch')+'触控 / 键盘出航</button></div>');
  }
  function clearLoop(){if(raf)cancelAnimationFrame(raf);raf=0;prior=0}
  function clearInput(){keys.clear();held=false;targetLane=null;steerDisplay=0}
  const helm=new VoyageHelm({deadZone:cfg.motion.deadZone,fullAngle:cfg.motion.fullTilt,onFallback(reason){
    mode='touch';notice=reason;targetLane=null;announce(reason);if(stage)updateControl();
  },onRotate(){pause('屏幕方向已改变，请重新握稳设备。');}});
  async function launch(useTilt,resume=false){
    const token=++awaiting;notice='';
    if(useTilt && !(resume && helm.permitted)){
      const request=helm.request();
      if(sheet.open){sheetKind='permission';sheet.querySelectorAll('.sheet-actions button').forEach(b=>b.disabled=true);}
      const response=await request;
      if(token!==awaiting||document.hidden){if(token===awaiting)helm.stop();return;}
      mode=response.ok?'tilt':'touch';notice=response.reason||'';
    }else if(useTilt){mode='tilt';}else{helm.stop();mode='touch';}
    if(sheet.open){sheetKind='';closeSheet();}
    if(!resume){
      const seed=String(query.get('seed')||Date.now());
      session=engine.start(routeId,load,seed);transient=null;previousX=0;receipt=null;statsCache='';
    }
    clearInput();
    if(mode==='tilt')helm.calibrate();
    startCount();
  }
  function updateControl(){
    if(!stage)return;
    stage.control.textContent=mode==='tilt'?'体感操舵':'点道 / 方向键';
    stage.hint.textContent=notice||(mode==='tilt'?'左右倾斜掌舵，按住稳航减速':'点海面换道，或按 ← →；按住稳航减速');
  }
  function makeStage(){
    const r=routeFor(routeId);
    writeMain('<section class="sea-page" aria-label="航行"><div class="bridge-top"><div class="bridge-route"><i class="flag f-'+routeId+'"></i><div><small>航行中 · '+ports[routeId].code+'</small><b>洋山 → '+esc(r.port)+'</b></div></div><div class="progress-read"><div><span>航程</span><b id="pct">0%</b></div><progress id="miles" max="100" value="0" aria-label="航程完成度"></progress></div><button class="btn pause-control" data-action="pause">'+icon('pause')+'暂停</button></div>'+
      '<div class="sea-window"><canvas id="sea" aria-label="三条航道，点左、中、右可换道"></canvas><div class="hud"><span>航速 <b id="speed">16</b><small> 节</small></span><span>累计扣损 <b id="damage">0</b><small> 点</small></span><span>预计净利 <b id="profit"></b><small> 币</small></span></div><div id="event-read" role="status" aria-live="polite"></div><div id="veil" class="veil" hidden></div></div>'+
      '<div class="bridge-foot"><div class="control-copy"><small id="control-mode"></small><p id="play-hint"></p></div><button class="steady-control" id="steady" type="button" aria-pressed="false">'+icon('helm')+'<span>按住稳航</span></button></div></section>');
    stage={canvas:q('#sea'),control:q('#control-mode'),hint:q('#play-hint'),veil:q('#veil'),event:q('#event-read'),pct:q('#pct'),bar:q('#miles'),speed:q('#speed'),points:q('#damage'),profit:q('#profit'),steady:q('#steady')};
    painter=VoyageArt.create(stage.canvas);statsCache='';
    stage.canvas.addEventListener('pointerdown',e=>{if(scene==='sailing'){targetLane=painter.laneAt(e.clientX);stage.canvas.focus?.({preventScroll:true});}});
    stage.steady.addEventListener('pointerdown',e=>{if(scene!=='sailing')return;e.preventDefault();stage.steady.setPointerCapture(e.pointerId);held=true;});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.steady.addEventListener(event,()=>{held=false;});
    updateControl();
  }
  function startCount(){
    clearLoop();scene='countdown';body.dataset.scene=scene;if(!stage)makeStage();updateControl();
    stage.veil.hidden=false;countdown=3;countdownMark=performance.now();
    showCount();paint(0);raf=requestAnimationFrame(countFrame);
  }
  function showCount(){
    stage.veil.innerHTML='<div class="count-panel"><small>'+ (mode==='tilt'?'校准中 · 保持自然握姿':'准备启航')+'</small><strong>'+countdown+'</strong><span>'+esc(notice||(mode==='tilt'?'让屏幕保持你觉得舒服的角度':'点航道或按方向键掌舵'))+'</span></div>';
  }
  function countFrame(t){
    if(scene!=='countdown')return;
    const n=Math.max(0,3-Math.floor((t-countdownMark)/1000));
    if(n===0){
      if(mode==='tilt')helm.engage();
      scene='sailing';body.dataset.scene=scene;stage.veil.hidden=true;prior=t;updateControl();raf=requestAnimationFrame(frame);return;
    }
    if(n!==countdown){countdown=n;showCount();}
    raf=requestAnimationFrame(countFrame);
  }
  function readInput(){
    const key=(keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0);
    const tilt=mode==='tilt'?helm.read():0;
    const steer=key||tilt;
    if(Math.abs(steer)>.025)targetLane=null;
    return {steer,lane:targetLane,steady:held||keys.has(' ')};
  }
  function paint(dt){
    const s=session;
    const events=[];
    const index=Math.max(0,s.cursor-1);
    for(let i=index;i<s.groups.length;i++){
      const g=s.groups[i];
      if(s.distance<g.reveal)break;
      const approach=(s.distance-g.reveal)/(g.at-g.reveal);
      if(approach>1.32)continue;
      for(const item of g.items)events.push({lane:item.lane,type:signs[item.kind].type,approach});
    }
    steerDisplay=dt?steerDisplay*.77+Math.max(-1,Math.min(1,(s.x-previousX)/(dt*cfg.motion.laneSpeed)))*.23:0;
    previousX=s.x;
    const impact=transient?{type:signs[transient.kind].type,age:s.elapsed-transient.time}:null;
    painter.draw({routeId,progress:s.distance/s.total,distance:s.distance,elapsed:s.elapsed,position:s.x,steer:steerDisplay,speed:s.speed,events,impact:impact&&impact.age<1.5?impact:null,steady:s.steady});
    const pct=Math.floor(s.distance/s.total*100), speed=(cfg.motion.baseKnots*s.speed).toFixed(1).replace(/\.0$/,'');
    const next=[pct,speed,s.points,s.steady].join('/');
    if(next!==statsCache){
      statsCache=next;stage.pct.textContent=pct+'%';stage.bar.value=pct;stage.speed.textContent=speed;stage.points.textContent=s.points;stage.profit.textContent=money(engine.quote(routeId,load,s.points).profit);
      stage.steady.setAttribute('aria-pressed',String(!!s.steady));
    }
    if(transient&&s.elapsed-transient.time>2.6){stage.event.replaceChildren();transient=null}
  }
  function hitView(hit,before){
    const after=engine.quote(routeId,load,session.points).profit, def=cfg.events[hit.kind];
    const delta=after-before;transient=hit;
    const headline=hit.kind==='boost'?'借到顺流':hit.kind==='reef'?'船底擦过暗礁':hit.kind==='eddy'?'进入旋涡':hit.steady?'稳航穿过白浪':'穿过白浪带';
    const detail=hit.kind==='boost'?(hit.steady?'顺流持续 '+def.duration+' 秒，松开稳航即可借流提速':'航速 ×'+def.speed+' · '+def.duration+' 秒，货物无损'):'扣损 +'+hit.points+' 点　净利 '+before+' → '+after+' 币（'+(delta>0?'+':'')+delta+'）';
    stage.event.innerHTML='<div class="event '+(hit.points?'loss':'gain')+'"><b>'+headline+'</b><span>'+detail+'</span></div>';
  }
  function frame(t){
    if(scene!=='sailing')return;
    const dt=Math.min(.12,Math.max(0,(t-prior)/1000));prior=t;
    const old=session.points, events=engine.step(session,dt,readInput());
    if(events.length)hitView(events.at(-1),engine.quote(routeId,load,old).profit);
    paint(dt);
    if(session.done){finish();return;}
    raf=requestAnimationFrame(frame);
  }
  function pause(reason='航程已暂停。'){
    if(scene!=='sailing'&&scene!=='countdown')return;
    ++awaiting;clearLoop();clearInput();helm.stop();scene='paused';body.dataset.scene=scene;
    stage.steady.setAttribute('aria-pressed','false');stage.veil.hidden=false;
    stage.veil.innerHTML='<div class="pause-panel"><small class="kicker">航行暂停</small><h2>暂时停航</h2><p>'+esc(reason)+'</p><div class="pause-actions"><button class="cta" data-action="resume">继续航行 '+icon('arrow')+'</button>'+(mode==='tilt'?'<button class="btn" data-action="resume-touch">改用触控</button>':'')+'<button class="link-button" data-action="abandon">退出本航次</button></div></div>';
    q('[data-action=resume]',stage.veil).focus({preventScroll:true});
  }
  function recordBest(profit){
    const key='yangshan.sea.board.v1:'+JSON.stringify([day(),load.box,shelfSeed]);
    let entries=localBoards.get(key)||[];
    try{
      const saved=JSON.parse(localStorage.getItem(key)||'null');
      if(Array.isArray(saved))entries=saved.filter(r=>Array.isArray(r)&&typeof r[0]==='string'&&Number.isFinite(r[1]));
    }catch{}
    const scores=new Map(entries);
    const personalBest=Math.max(scores.get(playerId)??profit,profit);
    scores.set(playerId,personalBest);
    const rank=1+[...scores.values()].filter(value=>value>personalBest).length;
    const updated=[...scores];
    localBoards.set(key,updated);
    try{localStorage.setItem(key,JSON.stringify(updated));}catch{}
    return {personalBest,rank,players:scores.size};
  }
  function finish(){
    clearLoop();clearInput();helm.stop();receipt=engine.quote(routeId,load,session.points);scene='result';
    painter?.destroy?.();painter=null;stage=null;const row=receipt;
    const condition=row.maxDamageRate<cfg.motion.intactBelow?'完好':row.maxDamageRate<cfg.motion.severeFrom?'擦伤':'明显受损';
    const portWords={
      singapore:load.box==='tank'?ports.singapore.finish:'新加坡的收货员核对了我的箱号，在码头等我落箱。',
      yokohama:load.box==='reefer'?ports.yokohama.finish:'横滨的码头已送来卸船清单，上面有我的箱号。',
      busan:ports.busan.finish
    };
    const advice={white:'下次看见白浪，我会提醒你先按住稳航。',reef:'下次看见水面露出的礁尖，我想提前换道。',eddy:'下次再看到那圈深水，我想在它把船拉偏前绕过去。'};
    const losses={white:0,reef:0,eddy:0};
    for(const hit of session.log)if(Object.hasOwn(losses,hit.kind))losses[hit.kind]+=hit.points;
    const mainCause=Object.keys(losses).sort((a,b)=>losses[b]-losses[a])[0];
    const words={完好:'我的封条完好，货物已经交到收货人手里。',擦伤:'验货员在我的单子上记了几处擦伤。翻开回执，还能找到它们发生在哪段航程。',明显受损:'我的几批货被重新估了价。'+advice[mainCause]};
    const board=recordBest(row.profit);
    best=board.personalBest;
    const tankInspection=load.box==='tank'?'<div><dt>液位估算 / 密封检查</dt><dd>'+money((1-row.maxDamageRate)*100)+'% / '+({完好:'密封完好',擦伤:'封口复核',明显受损:'重点复检'}[condition])+'</dd></div>':'';
    writeMain('<div class="page receipt-page"><header class="page-head"><div><p class="eyebrow">到港验货 &nbsp;/&nbsp; ARRIVAL RECEIPT</p><h1>'+routeName()+' · 到港回执</h1></div><p class="head-caption"><strong>YANGSHAN → '+ports[routeId].code+'</strong>装箱单已核对</p></header><div class="receipt-grid"><div class="receipt-art"><div class="arrival-plate"><img src="art/arrival.webp" alt="目的港的吊具将集装箱卸到码头，收货员在一旁验收。"><span class="unload-cue" aria-hidden="true">卸箱入港</span></div><div class="arrival-letter"><small>集装箱来信</small><p>“'+esc(portWords[routeId]+words[condition])+'”</p></div></div>'+
      '<section class="receipt-paper"><div class="receipt-heading"><h2>航次成交单</h2><span class="stamp">已签收</span></div><div class="profit-line"><span>净利润</span><b>'+money(row.profit)+'</b><small>航运币</small></div><div class="result-facts"><span>货况 <b>'+condition+'</b></span><span>航时 <b>'+formatTime(Math.round(session.elapsed))+'</b></span><span>扣损 <b>'+session.points+' 点</b></span></div>'+
      '<dl class="invoice"><div><dt>实际成交额</dt><dd>'+money(row.gross)+'</dd></div><div><dt>采购成本 / 箱型作业费 / 运费</dt><dd>−'+money(row.cost)+' / −'+money(row.workFee)+' / −'+money(row.freight)+'</dd></div><div><dt>相比完好到港少赚</dt><dd>'+money(row.lostValue)+' 币</dd></div><div><dt>本机分榜 · 个人最佳</dt><dd>'+money(best)+' 币 · 第 '+board.rank+' / '+board.players+' 人</dd></div>'+tankInspection+'</dl>'+
      '<details><summary>逐批验货与航行记录</summary><table class="simple-table"><thead><tr><th>货物</th><th>损耗率</th><th>货况</th><th>成交额</th></tr></thead><tbody>'+row.rows.map(r=>'<tr><td>'+esc(r.name)+' ×'+r.qty+'</td><td>'+money(r.damageRate*100)+'%</td><td>'+esc(r.condition)+'</td><td>'+money(r.amount)+'</td></tr>').join('')+'</tbody></table><p class="muted">'+(load.box==='tank'?'液位与密封按本次货损折算。 ':'')+'整船成交额在逐批求和后取整。</p><ul class="log">'+(session.log.length?session.log.map(h=>'<li>'+formatTime(h.time)+'　'+esc(cfg.events[h.kind].name)+'　扣损 '+h.points+' 点</li>').join(''):'<li>全程没有命中海面信号。</li>')+'</ul></details><div class="receipt-actions"><button class="cta" data-action="home">另选航线 '+icon('arrow')+'</button><button class="btn" data-action="again">再航一趟</button></div></section></div></div>');
    const payload={version:1,route:routeId,manifest:session.manifest,shelfSeed,points:session.points,elapsed:session.elapsed,events:session.log.map(x=>({...x})),settlement:row,board};
    window.dispatchEvent(new CustomEvent('yangshan:voyage-finished',{detail:payload}));
    if(parent!==window&&/^https?:$/.test(location.protocol))parent.postMessage({type:'yangshan:voyage-finished',detail:payload},location.origin);
    announce('到港签收，净利润 '+row.profit+' 币。');window.scrollTo(0,0);
  }
  document.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.route&&scene==='routes'){routeId=b.dataset.route;home();q('[data-route="'+routeId+'"]')?.focus({preventScroll:true});return;}
    if(b.dataset.view&&scene==='routes'){coverView=b.dataset.view;home();q('[data-view="'+coverView+'"]')?.focus({preventScroll:true});return;}
    if(b.dataset.box&&!imported&&sheetKind==='manifest'&&scene==='routes'){
      load=engine.manifest(b.dataset.box);shelfSeed='demo';imported=false;home();manifests(true);return;
    }
    switch(b.dataset.action){
      case 'guide':guide();break;
      case 'manifest':if(scene==='routes')manifests();break;
      case 'close':closeSheet();break;
      case 'prepare':if(scene==='routes')prepare();break;
      case 'tilt':if(scene==='routes'&&sheet.open)launch(true);break;
      case 'touch':if(scene==='routes'&&sheet.open)launch(false);break;
      case 'pause':pause();break;
      case 'resume':if(scene==='paused')launch(mode==='tilt',true);break;
      case 'resume-touch':if(scene==='paused')launch(false,true);break;
      case 'abandon':if(scene==='paused')internalDialog('abandon','退出本航次？','<p class="sheet-intro">此次航程尚未到港，退出后从洋山重新出发。</p><div class="sheet-actions"><button class="btn" data-action="close">保留航程</button><button class="cta" data-action="leave">返回选线</button></div>');break;
      case 'leave':closeSheet();home();break;
      case 'home':home();window.scrollTo(0,0);break;
      case 'again':home();prepare();break;
    }
  });
  sheet.addEventListener('cancel',e=>{e.preventDefault();closeSheet()});
  sheet.addEventListener('click',e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet();}});
  document.addEventListener('keydown',e=>{
    if(sheet.open)return;
    if(e.code==='Escape'&&scene==='sailing'){pause();return;}
    if(scene!=='sailing'||!['ArrowLeft','ArrowRight',' '].includes(e.key))return;
    e.preventDefault();keys.add(e.key);if(e.key!==' ')targetLane=null;
  });
  document.addEventListener('keyup',e=>keys.delete(e.key));
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(sheetKind==='permission'){++awaiting;helm.stop();closeSheet();}pause('页面已切到后台，船停在原处。');}});
  window.addEventListener('pagehide',()=>pause('航行已暂停。'));
  window.addEventListener('blur',()=>{held=false;keys.clear()});
  const rotate=()=>pause('屏幕方向已改变，请重新握稳设备。');
  screen.orientation?.addEventListener?.('change',rotate);
  window.addEventListener('orientationchange',rotate);
  home();
})();
