const stage = document.querySelector('#stage');
const art = document.querySelector('#art');
const sheet = document.querySelector('#manifest');
document.querySelector('#close-manifest').addEventListener('click',()=>sheet.close());
const painting = window.YangshanPainting;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let artPosition = 0, filmFrame = 0, scene = 'cover', sceneLine = 0;
const shots = [4,16,27,73,43,99,100];
const act = ['港口','港口','港口','港口','轮船','到港','收货'];
const locations = ['调度台','洋山四期 · 堆场','洋山四期 · 查验口','调度台 · 海图','海川号 · 驾驶台','展区接驳','机修班 · 签收'];
const workTitles = ['港口中心 · 选择运单','堆场分拣','封箱辨认','航线规划','海川号航行','到港交付','航次调度报告'];
const phases = ['接单','分拣','辨认','规划','航行','交付','报告'];
const orderChoices = [
  {cargoIndex:3, title:'机修班紧急运单', detail:'优先交付冷却水泵与底板，为试装留出时间。'},
  {cargoIndex:0, title:'商贸补货运单', detail:'优先交付棉布，赶上宁波贸易窗口。'}
];
const minimumQuality = 75;
const boxes = {dry:['普通干货箱','防潮常温',4], cold:['冷藏箱','2–5℃',3], tank:['罐式箱','密封液料',4], frame:['框架箱','固定超规格设备',5]};
const ports = {
  base:['洋山',22,57,0], busan:['釜山',40,37,40], yokohama:['横滨',61,28,74],
  ningbo:['宁波',26,77,20], longbeach:['长滩',87,51,104]
};
const cargo = [
  {id:'TX-04',name:'棉布',qty:2,box:'dry',port:'ningbo',zone:4,value:760,deadline:780,req:'2 托 · 防潮常温'},
  {id:'EL-01',name:'交换机接线器材',qty:2,box:'dry',port:'busan',zone:1,value:620,deadline:810,req:'2 盒 · 防潮、防震'},
  {id:'RF-17',name:'鲜梨',port:'yokohama',zone:4,value:1250,deadline:820,req:'3 箱 · 2–5℃'},
  {id:'CP-05',name:'冷却水泵与底板',port:'busan',zone:5,value:1600,deadline:810,req:'1 套 · 固定底板、随附验孔联'}
];
const zones = {1:'接线站 · 人工电话交换机',4:'港口调度中心 · 贸易核验',5:'机修班 · 上海光源'};
const clues = [
  ['电源口旁可见制冷机组','温区贴纸残留「2℃–5℃」','包装贴纸留有梨形图案','地址贴纸残留「…横滨」'],
  ['箱底有两根重载固定梁','贴纸残留「…冷却…」「底板」','转运联残留港口代码「KRPUS」','旧封条背面写着「机修班 · 13:30」']
];
const types = ['鲜梨','蜜柑','交换机接线器材','冷却水泵与底板','机床床身'];
const portOptions = Object.keys(ports).filter(key => key !== 'base');
const label = key => ports[key][0];
const clock = min => '次日 '+String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');
const btn = (text,action,primary=false,disabled=false) => `<button data-do="${action}" ${primary?'class="primary"':''} ${disabled?'disabled':''}>${text}</button>`;
const option = (value,label,current) => `<option value="${value}" ${value===current?'selected':''}>${label}</option>`;
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
let s, frame, sailing, heading = 0, tilt = 0, sensor = false;
function fresh(){
  return {phase:0, selectedOrder:0, heldCargo:null, verified:false, box:['',''], guesses:['',''], side:[0,0], port:['ningbo','busan','',''],
    focus:2, route:[], leg:0, time:690, damage:[0,0,0,0], reasons:[[],[],[],[]], dock:null, results:[],
    pending:[], opened:0, step:0, scan:false, dispatch:null, notified:false, connected:false, repair:'', pumpChoice:''};
}
s=fresh();
function damage(index,amount,reason){
  s.damage[index]=clamp(s.damage[index]+amount,0,.97);
  if(!s.reasons[index].includes(reason))s.reasons[index].push(reason);
}
function onboard(){return cargo.map((_,i)=>i).filter(i=>!s.results[i]);}
function leadCargo(){return cargo[orderChoices[s.selectedOrder].cargoIndex];}
function orders(){
  const order=leadCargo();
  return `<p>选择一张主运单。四批货仍然同船，主运单决定优先靠港和过关目标。</p>
  <div class="work order-options" role="group" aria-label="可接运单">${orderChoices.map((choice,i)=>{
    const c=cargo[choice.cargoIndex];
    return `<button type="button" class="card order-card" data-do="choose-order:${i}" aria-pressed="${s.selectedOrder===i}">
      <small>${c.id}</small><b>${choice.title}</b><span>洋山 → ${label(c.port)} · ${clock(c.deadline)}前</span>
      </button>`;
  }).join('')}</div>
  <div class="brief"><b>${orderChoices[s.selectedOrder].title}</b><p>${orderChoices[s.selectedOrder].detail} ${order.req}。</p>
  <p><b>过关目标</b>　主货准时送到指定港，主货完好度至少 ${minimumQuality}%。</p></div>
  <details><summary>查阅随航货物、箱型和港口</summary>
  <p>起点：洋山四期。宁波接棉布，釜山接线材及机修设备，横滨和长滩设有冷鲜贸易窗口。其余箱位靠港后按单交付。</p>
  <p>随航清单：棉布、接线器材、两只待查验封箱。</p>
  <p>${Object.values(boxes).map(v=>v[0]+'（'+v[1]+'）').join('、')}。</p></details>
  <div class="bar">${btn('确认运单，进入堆场','accept-order',true)}</div>`;
}
function manifest(){
  document.querySelector('#papers').innerHTML=`<h2>随航运单</h2><p>主运单：${leadCargo().id} · 洋山 → ${label(leadCargo().port)}。主货完好度须至少 ${minimumQuality}%。</p>${cargo.slice(0,2).map(c=>`<p><b>${c.id} · ${c.name}</b><br>${c.req} · ${label(c.port)} · ${clock(c.deadline)}前</p>`).join('')}
    <p>封箱待辨认：RF-17、CP-05。宋师傅要求水泵在次日 13:30 前送到机修班。</p><p>港口代码：CNNGB 宁波 · KRPUS 釜山 · JPYOK 横滨 · USLGB 长滩。</p>`;
  sheet.showModal();
}
function paint(value){
  artPosition=value;
  painting.update(art,value);
}
function bar(){
  return `<header class="game-bar"><div class="bar-left"><div class="act-label"><b>${act[s.phase]}</b><i></i><span>${locations[s.phase]}</span></div></div>
    <div class="bar-right scene-log"><span>${String(s.phase+1).padStart(2,'0')} / 07</span><button class="icon-button" data-do="papers">运单</button></div></header>`;
}
function cover(){
  return `<article class="screen screen--cover"><div class="cover-wash"></div>${bar()}
    <div class="cover-lockup"><p class="cover-kicker">沪上开物志 · 洋山篇</p><h1 class="cover-title">从洋山出发</h1>
    <p class="cover-subtitle">海川号在等四批货。机修班的试装窗口，明天 13:30 关闭。</p>
    <button class="cover-start" data-do="story">开始航次 →</button></div><span class="cover-edition">洋山四期自动化码头 · 海川号</span></article>`;
}
const stories = {
  opening:[
    ['旁白','清早，岸桥第一盏灯亮起。你刚接过调度台的值班牌，机修班的电话就打了过来。',3],
    ['宋师傅 · 电话','水泵和底板要一块儿到。明天 13:30 前我得拿到签收联，否则试装只能排下一班。',4],
    ['林舟','堆场两批货还没装箱，有两只旧箱的标签泡过水。先看运单，封箱后我带你去查标签。',11,'dispatcher.webp']
  ],
  sealed:[
    ['旁白','导引车把新封的货箱送进队列。两只先到的原封箱停在查验位，贴纸湿过又干，字只剩一半。',23],
    ['林舟','四个箱面都看一遍。箱上的温区、收货地和底座能互相作证。现在登记判断，到港开箱再查。',27,'dispatcher.webp']
  ],
  dispatch:[
    ['旁白','岸桥抓起最后一只箱。箱体越过船舷时，海川号的夜班灯刚亮。',31],
    ['大副','货已上甲板。前面天气不稳，穿过去少走一段，绕过去就得挪出时间。调度台，请给我航向。',43,'first-officer.webp']
  ],
  arrival:[
    ['旁白',()=>`海川号在${label(s.dock)}靠泊。岸桥已经把这站的箱子交到接驳位。`,89],
    ['许澜','我在接驳口。现在抽人可以先把箱送走，等班组集合能省费用。请你确认接箱安排。',99,'route-planner.webp']
  ]
};
const storyEnds = {opening:0,sealed:2,dispatch:4,arrival:5};
function dialogue(){
  const lines=stories[scene], [speaker,line,,portrait]=lines[sceneLine];
  const text=typeof line==='function'?line():line;
  return `<article class="screen screen--dialogue ${portrait?'has-npc':'narrating'}">${bar()}
    ${portrait?`<div class="npc-layer"><img src="assets/${portrait}" alt=""></div>`:''}
    <button class="speech-panel" data-do="story-next" type="button">
      <span class="speaker-tag">${speaker}</span><span class="speech-line">${text}</span>
      <span class="speech-footer"><span class="line-count">${sceneLine+1} / ${lines.length}</span><span class="continue-label">${sceneLine+1===lines.length?'进入操作':'点击继续'} →</span></span>
    </button></article>`;
}
function story(name){
  cancelAnimationFrame(filmFrame);
  scene=name;sceneLine=0;
  paint(stories[name][0][2]);
  render();
  stage.querySelector('.speech-panel')?.focus({preventScroll:true});
}
function next(phase){
  cancelAnimationFrame(filmFrame);
  scene='work';s.phase=phase;paint(shots[phase]);render();
  if(phase===4)initSea();
  stage.querySelector('.work-header h2')?.focus({preventScroll:true});
}
const berthImages=Object.fromEntries(['berth','hull','load'].map(key=>{
  const image=new Image();
  image.src='assets/dispatch-'+key+'.webp';
  return [key,image];
}));
const ease=t=>{const x=clamp(t,0,1);return x*x*(3-2*x);};
const mix=(from,to,t)=>from+(to-from)*t;
function berthFrame(canvas,t,mode){
  const {berth,hull,load}=berthImages;
  if(!Object.values(berthImages).every(image=>image.complete&&image.naturalWidth))return;
  const ctx=canvas.getContext('2d');
  const arriving=mode==='arrival';
  const shipMotion=arriving?ease(t/.41):ease((t-.62)/.38);
  const shipX=arriving?mix(-275,185,shipMotion):mix(185,-290,shipMotion);
  const lift=arriving?clamp((t-.41)/.59,0,1):clamp(t/.62,0,1);
  const liftUp=ease(lift/.28), travel=ease((lift-.28)/.44), lower=ease((lift-.72)/.28);
  const dockX=456,dockY=338,shipBoxX=333,shipBoxY=293;
  const x=arriving?mix(shipBoxX,dockX,travel):mix(dockX,shipBoxX,travel);
  const y=arriving?mix(mix(shipBoxY,253,liftUp),dockY,lower):mix(mix(dockY,253,liftUp),shipBoxY,lower);
  ctx.clearRect(0,0,900,507);
  ctx.drawImage(berth,0,0);
  ctx.save();ctx.globalAlpha=arriving?.26*(1-shipMotion):.25*shipMotion;
  ctx.lineWidth=2;ctx.strokeStyle='#f5e7b6';
  for(let j=0;j<3;j++){
    const x=shipX+(arriving?10:247),y=346+j*3;
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+(arriving?-31:49),y+8,x+(arriving?-95:140),y+2);ctx.stroke();
  }
  ctx.restore();
  if(arriving){
    ctx.save();ctx.translate(shipX+268,0);ctx.scale(-1,1);ctx.drawImage(hull,0,248,268,110);ctx.restore();
  }else ctx.drawImage(hull,shipX,248,268,110);
  const hooked=arriving?t>=.41&&t<.99:t<.62;
  if(hooked){
    ctx.fillStyle='#693f2b';ctx.fillRect(x-12,189,24,7);
    ctx.strokeStyle='#735e45';ctx.lineWidth=1;
    for(const offset of [-8,8]){
      ctx.beginPath();ctx.moveTo(x+offset,195);ctx.lineTo(x+offset,y-7);ctx.stroke();
    }
    ctx.fillStyle='#b0853b';ctx.fillRect(x-19,y-7,38,5);
  }
  const loadFollowsShip=arriving?t<.41:t>=.62;
  const boxX=loadFollowsShip?shipBoxX+shipX-185:x;
  ctx.drawImage(load,boxX-22,y-3,44,28);
  canvas.dataset.operation=arriving?(t<.41?'进港':'卸箱'):(t<.62?'装船':'驶离');
}
let clip;
function runFilm(from,to,title,text,onFinish,berthMode){
  cancelAnimationFrame(filmFrame);
  const duration=berthMode?4200:1800;
  clip={title,text,onFinish,done:false,to,berthMode,duration};
  scene='film';paint(from);render();
  const canvas=stage.querySelector('#berth-film');
  const tag=stage.querySelector('.cinema-tag');
  if(reducedMotion.matches){finishFilm();return;}
  const begin=performance.now();
  function tick(now){
    const t=clamp((now-begin)/duration,0,1);
    if(canvas){
      berthFrame(canvas,t,berthMode);
      tag.textContent=(berthMode==='arrival'?label(s.dock):'洋山四期')+' · '+(canvas.dataset.operation||'岸桥作业');
    }else paint(mix(from,to,ease(t)));
    if(t<1)filmFrame=requestAnimationFrame(tick);else finishFilm();
  }
  filmFrame=requestAnimationFrame(tick);
}
function finishFilm(){
  cancelAnimationFrame(filmFrame);
  paint(clip.to);clip.done=true;render();
  const canvas=stage.querySelector('#berth-film');
  if(canvas)berthFrame(canvas,1,clip.berthMode);
}
function film(){
  return `<article class="screen screen--cinema">
    ${clip.berthMode?`<canvas id="berth-film" width="900" height="507" aria-label="${clip.berthMode==='arrival'?'船靠港后岸桥将箱吊上码头':'岸桥将箱吊上船后货船驶离港口'}"></canvas>`:''}
    <div class="cinema-tag">${clip.done?clip.title:painting.caption(artPosition)}</div>
    ${clip.done?`<div class="film-caption"><small>航次回音</small><h2>${clip.title}</h2><p>${clip.text}</p></div>`:`<div class="film-progress" aria-hidden="true"><i style="animation-duration:${clip.duration}ms"></i></div>`}
    <div class="cinema-actions">${clip.done?'<button class="solid-button" data-do="film-next">继续剧情 →</button>':'<button class="ink-button" data-do="film-skip">跳过演出 ›</button>'}</div>
  </article>`;
}
function render({retainScroll=false}={}){
  const scroll=retainScroll?stage.querySelector('.work-scroll')?.scrollTop||0:0;
  if(scene==='cover'){stage.innerHTML=cover();return;}
  if(scene==='film'){stage.innerHTML=film();return;}
  if(scene==='replay'){
    stage.innerHTML=`<article class="screen screen--cinema">${bar()}
     <div class="scene-replay"><label for="replay">航程回看 <output id="replay-caption" for="replay">${painting.caption(artPosition)}</output></label>
     <input id="replay" type="range" min="0" max="100" value="${artPosition}">
     <button class="ink-button" data-do="report">返回调度报告</button></div></article>`;
    return;
  }
  if(scene!=='work'){stage.innerHTML=dialogue();return;}
  const views=[orders,sort,identify,plan,voyage,delivery,report];
  const title=workTitles[s.phase];
  stage.innerHTML=`<article class="screen work-screen">${bar()}
    <aside class="work-scene-label"><strong>${locations[s.phase]}</strong><small>${clock(s.time)}</small></aside>
    <div class="workbench" data-phase="${s.phase}"><header class="work-header"><h2 tabindex="-1">${title}</h2><small>${s.phase===4?'第 '+(s.leg+1)+' / '+s.route.length+' 关 · '+label(s.route[s.leg]):phases[s.phase]}</small></header>
    <div class="work-scroll">${views[s.phase]()}</div></div></article>`;
  stage.querySelector('.work-scroll').scrollTop=scroll;
}
function sort(){
  const over=Object.entries(boxes).some(([k,v])=>s.box.reduce((n,b,i)=>n+(b===k?cargo[i].qty:0),0)>v[2]);
  return `<h2>堆场分拣</h2><p>拖动货物放进对应箱位，也可先选货物、再点箱子。封箱前可以重配。</p>
  <div class="work">${cargo.slice(0,2).map((c,i)=>`<article class="card"><div class="cargo-grip" draggable="true" data-cargo="${i}"><b><img class="cargo-stamp" src="assets/mark-manifest.svg" alt="">${c.id} · ${c.name}</b><p>${c.req}</p></div><label>分配箱位 <select data-box="${i}">${option('','请选择',s.box[i])}${Object.entries(boxes).map(([k,v])=>option(k,v[0],s.box[i])).join('')}</select></label><button type="button" data-do="hold:${i}" aria-pressed="${s.heldCargo===i}">${s.heldCargo===i?'已选中，点箱子装入':'选中这批货'}</button></article>`).join('')}</div>
  <div class="work packing-slots">${Object.entries(boxes).map(([k,v])=>{
    const stored=cargo.slice(0,2).filter((_,i)=>s.box[i]===k);
    return `<button class="card drop" type="button" data-drop="${k}" data-do="pack:${k}" data-ready="${s.heldCargo!==null}"><b>${v[0]}</b><span>${v[1]} · ${stored.reduce((n,c)=>n+c.qty,0)}/${v[2]} 件</span><small>${stored.map(c=>c.name).join('、')||'空箱'}</small></button>`;
  }).join('')}</div><p id="packing-status" role="status"></p>
  <label><input type="checkbox" id="verified" ${s.verified?'checked':''}> 接受林舟的提议，花 10 分钟核对底板并随箱附上验孔联</label>
  ${over?'<p role="alert">箱位超出容量，请重新分配。</p>':''}<div class="bar">${btn('查运单','papers')}${btn('封箱并查验','identify',true,over||s.box.includes(''))}</div>`;
}
function identify(){
  return `<h2>封箱辨认</h2><p>左右切换箱面，对照残缺标签与港口代码。判断将在开箱时核验。</p><div class="work">
  ${clues.map((faces,i)=>`<article class="card"><b>${cargo[i+2].id}</b><div class="container face-${s.side[i]} ${i===0?'cool':''}" data-swipe="${i}"><span class="sticker">${faces[s.side[i]]}</span></div>
  <div class="bar">${btn('上一面','side:'+i+':-1')}<small>${s.side[i]+1} / 4</small>${btn('下一面','side:'+i+':1')}</div>
  <label>推测货物 <select data-guess="${i}">${option('','请选择',s.guesses[i])}${types.map(t=>option(t,t,s.guesses[i])).join('')}</select></label>
  <label>推测卸货港 <select data-port="${i+2}">${option('','请选择',s.port[i+2])}${portOptions.map(p=>option(p,label(p),s.port[i+2])).join('')}</select></label></article>`).join('')}</div>
  <div class="bar">${btn('查运单','papers')}${btn('进入海图','plan',true,s.guesses.includes('')||s.port.includes(''))}</div>`;
}
function updateRoute(){s.route=[...s.route.filter(p=>s.port.includes(p)),...new Set(s.port.filter(p=>!s.route.includes(p)))];}
function distance(a,b){return a==='base'?ports[b][3]:Math.round(15+Math.abs(ports[b][3]-ports[a][3])*.8);}
function plan(){
  const coordinates=['base',...s.route].map(p=>ports[p].slice(1,3).join(',')).join(' ');
  let eta=690+(s.verified?10:0);
  return `<h2>航线规划</h2><p>选中一批货，再点海图指定卸货港。停靠顺序会影响主运单的到货时间。</p>
  <p class="route-line"><b>起点</b> 洋山　→　<b>途经</b> ${s.route.slice(0,-1).map(label).join('、')||'直航'}　→　<b>终点</b> ${label(s.route.at(-1))}</p>
  <label>指定卸货港的集装箱 <select id="focus">${cargo.map((c,i)=>option(i,`${c.id} · ${i<2?c.name:s.guesses[i-2]}`,String(s.focus))).join('')}</select></label>
  <div class="map" aria-label="示意航线地图"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${coordinates}" fill="none" stroke="#efbc79" stroke-width=".7" stroke-dasharray="1.3 1"/></svg>
  <span style="left:22%;top:57%">洋山 · 起点</span>${portOptions.map(p=>`<button data-do="assign:${p}" style="left:${ports[p][1]}%;top:${ports[p][2]}%">${label(p)}</button>`).join('')}</div>
  <p class="note">市场简报　横滨缺鲜梨，长滩冷鲜报价更高但航程较长。釜山接水泵及接线器材，宁波接棉布。</p>
  <div class="work route-list">${s.route.map((p,i)=>{eta+=distance(i?s.route[i-1]:'base',p);return `<article class="card"><b>${i+1}. ${label(p)}</b><p>${cargo.filter((_,j)=>s.port[j]===p).map(c=>c.id).join('、')}<br><small>预计靠港 ${clock(eta)}</small></p>${btn('提前停靠','earlier:'+i,false,i===0)}</article>`;}).join('')}</div>
  <div class="bar">${btn('查运单','papers')}${btn('确认航线并装船','load',true)}</div>`;
}
function voyage(){
  const p=s.route[s.leg];
  return `<h2>${label(p)}航段</h2><p><b>第 ${s.leg+1} 关</b>　${label(s.route[s.leg-1]||'base')} → ${label(p)} · ${s.leg===s.route.length-1?'终点港':'中途停靠港'}</p>
  <p>按住 ← / →，或点按、拖动海面换道。避开浅色风浪、暗礁和金色洋流。</p>
  <canvas id="sea" width="720" height="360" aria-label="三条航道，障碍自上而下接近海川号"></canvas>
  <progress id="progress" value="0" max="1" aria-label="航段进度"></progress><p id="seaStatus" role="status">等待进入航段</p>
  <div class="bar" id="seaControls">${btn('启用手机姿态','motion')}${btn('穿过风浪带','sail:direct',true)}${btn('绕开风浪带 +12 分钟','sail:detour')}</div>`;
}
async function motion(){
  try{
    if(!('DeviceOrientationEvent' in window))throw Error();
    if(typeof DeviceOrientationEvent.requestPermission==='function' && await DeviceOrientationEvent.requestPermission()!=='granted')throw Error();
    sensor=true;
    document.querySelector('#seaStatus').textContent='请水平持手机，轻轻左右倾斜。';
  }catch{document.querySelector('#seaStatus').textContent='姿态权限不可用，可用键盘或触控。';}
}
window.addEventListener('deviceorientation',e=>{
  if(!sensor || e.gamma===null)return;
  const angle=screen.orientation?.angle ?? window.orientation ?? 0;
  tilt=angle===90?(e.beta||0):Math.abs(angle)===90?-(e.beta||0):e.gamma;
});
function initSea(){
  const canvas=document.querySelector('#sea');
  drawSea(canvas.getContext('2d'),{x:360,t:0,rocks:[],roll:0});
}
function drawSea(ctx,run){
  const W=720,H=360;
  const sea=ctx.createLinearGradient(0,0,0,H);
  sea.addColorStop(0,'#294c56');sea.addColorStop(.52,'#2d6669');sea.addColorStop(1,'#143b48');
  ctx.fillStyle=sea;ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#8dcdb71a';ctx.fillRect(120,0,480,H);
  for(let n=0;n<55;n++){
    const x=(n*109)%W, y=(n*39+run.t*82)%H, w=10+n%17;
    ctx.strokeStyle=n%7===0?'#c5d5b879':'#aed4c336';
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+w*.55,y-3,x+w,y);ctx.stroke();
  }
  for(const x of [108,612]){
    ctx.fillStyle='#ddbb6e';
    for(let n=0;n<4;n++){
      const y=(n*96+run.t*82)%H;
      ctx.fillRect(x-3,y,6,13);
      ctx.fillStyle='#d5d6bf';ctx.fillRect(x-4,y-1,8,3);
      ctx.fillStyle='#ddbb6e';
    }
  }
  ctx.strokeStyle='#79b2a064';ctx.setLineDash([12,15]);
  for(const x of [120,280,440,600]){
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();
  }
  ctx.setLineDash([]);
  for(const rock of run.rocks){
    const y=(run.t-rock.at)*115+290;
    if(y<0||y>360||rock.hit)continue;
    ctx.beginPath();
    if(rock.type==='reef'){
      ctx.fillStyle='#454d3c';ctx.moveTo(rock.x-29,y+14);ctx.lineTo(rock.x-9,y-16);ctx.lineTo(rock.x+12,y-24);ctx.lineTo(rock.x+30,y+14);ctx.closePath();ctx.fill();
    }else{
      ctx.strokeStyle=rock.type==='current'?'#f7c76a':'#c2f0dc';ctx.lineWidth=4;
      for(const offset of [-8,7]){ctx.beginPath();ctx.moveTo(rock.x-35,y+offset);ctx.quadraticCurveTo(rock.x,y+offset-17,rock.x+35,y+offset);ctx.stroke();}
      ctx.lineWidth=1;
    }
  }
  ctx.save();ctx.translate(run.x,290);ctx.rotate(run.roll*.16);
  for(const side of [-1,1]){
    ctx.strokeStyle='#d8e6d085';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(side*9,-21);ctx.quadraticCurveTo(side*24,-4,side*37,56);ctx.stroke();
    ctx.strokeStyle='#d8e6d03b';
    ctx.beginPath();ctx.moveTo(side*15,11);ctx.quadraticCurveTo(side*29,22,side*44,60);ctx.stroke();
  }
  ctx.beginPath();ctx.moveTo(0,-36);ctx.quadraticCurveTo(13,-29,21,-15);ctx.lineTo(21,24);
  ctx.quadraticCurveTo(21,31,15,32);ctx.lineTo(-15,32);ctx.quadraticCurveTo(-21,31,-21,24);
  ctx.lineTo(-21,-15);ctx.quadraticCurveTo(-13,-29,0,-36);ctx.closePath();
  ctx.fillStyle='#7d4b33';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#eadbb9';ctx.stroke();
  ctx.fillStyle='#a69a72';ctx.fillRect(-15,-14,30,26);
  onboard().forEach((n,i)=>{
    const x=-13+(i%2)*14+run.roll*2,y=-11+Math.floor(i/2)*11;
    ctx.fillStyle=['#a74f2c','#315954','#c78330','#813c30'][n];ctx.fillRect(x,y,12,9);
    ctx.fillStyle='#f5e4b758';
    for(let j=1;j<=4;j++)ctx.fillRect(x+j*2,y+1,1,7);
  });
  ctx.fillStyle='#eae1c3';ctx.fillRect(-13,14,26,11);
  ctx.fillStyle='#345e63';ctx.fillRect(-11,14,22,3);
  ctx.fillStyle='#d6b976';ctx.fillRect(-2,18,4,7);
  ctx.restore();
}
function sail(detour){
  if(sailing)return;
  const p=s.route[s.leg], origin=s.route[s.leg-1]||'base';
  const mins=distance(origin,p), duration=mins>75?15:mins>45?12:9;
  if(detour)s.time+=12;
  s.time+=mins;
  onboard().forEach(i=>{
    if(i===0 && s.box[0]!=='dry')damage(i,.06,'箱型与防潮要求不匹配');
    if(i===1 && s.box[1]!=='dry')damage(i,.08,'箱内固定条件不匹配');
  });
  const lanes=[200,360,520], rocks=[];
  const count=(detour?3:5)+Math.floor(s.leg/2)+(duration===15?2:0);
  const kinds=['wave','reef','current'];
  for(let j=0;j<count;j++){
    const at=2+j*(duration-2.7)/count, lane=Math.floor(Math.random()*3);
    const type=kinds[j%3];
    rocks.push({at,x:lanes[lane],type});
    if(!detour && j%3===2)rocks.push({at,x:lanes[(lane+1)%3],type:'wave'});
  }
  const ctx=document.querySelector('#sea').getContext('2d'), progress=document.querySelector('#progress');
  document.querySelector('#seaControls').innerHTML=`<div class="sea-readout"><b>甲板货物完好度 <output id="live-quality">${quality(onboard())}%</output></b><span>浅色风浪伤货 · 暗礁延时 · 金色洋流偏航</span></div>`;
  const qualityReadout=document.querySelector('#live-quality');
  const run={t:0,x:360,roll:0,velocity:0,rocks,target:null,slow:0};
  heading=0;sailing=run;
  let last=performance.now(), announced='';
  function tick(now){
    const dt=Math.min((now-last)/1000,.05);last=now;
    const input=run.target!==null?clamp((run.target-run.x)/55,-1,1):heading||clamp(tilt/24,-1,1);
    const previous=run.velocity;
    run.velocity+=(input*240-run.velocity)*Math.min(1,dt*8);
    run.x=clamp(run.x+(run.velocity+(run.current||0))*dt,138,582);
    if(run.current)run.current*=Math.exp(-dt*2);
    run.roll=run.velocity/240;
    run.slow=Math.max(0,run.slow-dt);
    run.t+=dt*(run.slow>0?.55:1);
    if(Math.abs(run.velocity-previous)>32 || (sensor&&Math.abs(tilt)>35)){
      for(const i of onboard())damage(i,dt*(i===3?.075:.035),'急转或持续倾斜');
    }
    for(const rock of rocks){
      if(rock.hit||Math.abs(run.t-rock.at)>.14||Math.abs(run.x-rock.x)>49)continue;
      rock.hit=true;
      if(rock.type==='reef'){s.time+=6;run.slow=1;for(const i of onboard())damage(i,.04,'触礁碰撞');announced='触礁，货箱受到冲击，延时 6 分钟。';}
      else if(rock.type==='current'){run.current=run.x<360?110:-110;announced='进入洋流，船位偏移。';}
      else{
        for(const i of onboard())damage(i,i===2?.14:i===1?.1:.07,'风浪碰撞');
        announced='风浪冲击，甲板货箱晃动。';
      }
      document.querySelector('#seaStatus').textContent=announced;
    }
    progress.value=run.t/duration;
    qualityReadout.value=quality(onboard())+'%';
    drawSea(ctx,run);
    if(run.t<duration)frame=requestAnimationFrame(tick);
    else{
      sailing=null;heading=0;s.dock=p;s.pending=cargo.map((_,i)=>i).filter(i=>s.port[i]===p);
      s.opened=0;s.step=0;s.scan=false;s.dispatch=null;
      const finalPort=s.leg===s.route.length-1;
      runFilm(76,99,finalPort?'抵达终点港 · '+label(p):'第 '+(s.leg+1)+' 关完成 · '+label(p),
        `船已靠泊，${s.pending.length} 批到港货物进入卸船接驳。`,()=>story('arrival'),'arrival');
    }
  }
  document.querySelector('#seaStatus').textContent='海川号自动前进';
  frame=requestAnimationFrame(tick);
}
function delivery(){
  const i=s.pending[s.opened], c=cargo[i];
  if(!c)return `<h2>${label(s.dock)}交付完成</h2><p>本港待交货物已签收，明细记入调度报告。</p>${btn(s.leg+1<s.route.length?'继续下一航段':'查看调度报告','depart',true)}`;
  const receipt=s.results[i];
  const intro=`<h2>${label(s.dock)}靠港</h2><p>${label(s.dock)}岸桥已卸下 ${c.id} · 本港交付 ${s.opened+1} / ${s.pending.length}。</p>`;
  if(s.dispatch===null)return intro+`<p class="note"><b>许澜</b>　有专人在接驳口等货，只用 5 分钟，调用人员需从本港收益里扣 30。等班组到齐再接箱要 20 分钟。</p><div class="bar">${btn('专人接箱','dispatch:fast',true)}${btn('随班组接箱','dispatch:regular')}</div>`;
  if(!s.scan)return intro+`<h3>馆内接驳 · ${c.id}</h3><p>收货联：${i===1?'线路班，查找人工电话交换机':i===3?'机修班，查找上海光源':'贸易窗口，回洋山港调度中心'}</p>
  <div class="bar">${[1,4,5].map(z=>btn('确认第 '+z+' 区 · '+zones[z],'scan:'+z)).join('')}</div><p role="status" id="scanStatus"></p>`;
  if(!receipt){
    const steps=['拆除封条','转动锁杆','打开双门','移除固定与包装','取出货物和随箱单'];
    const gestures=['向右滑过箱面','在锁杆上向右拖','向两侧展开箱门','向上拖走包装','取出并查验'];
    return intro+`<div class="container ${i===2?'cool':''} ${s.step>=3?'open':''}" data-open="${s.step}"><span class="sticker">${c.id} · ${['封条完好','锁杆闭合','箱门待开','包装覆盖','随箱单可取'][s.step]}</span></div><p>${s.step+1} / 5 · ${gestures[s.step]}</p>${btn(steps[s.step],'open',true)}`;
  }
  let activity='';
  if(i===1 && !s.pumpChoice && !s.connected && s.dock===c.port){
    activity=`<h3>交换机接线</h3><p>线路名册：接驳站 A，装卸岗 B，机修班 C。将接驳站连到机修班。</p><div class="bar">${btn('A → B','wire:B')}${btn('A → C','wire:C')}</div><p id="wireStatus" role="status"></p>`;
  }else if(i===1 && s.connected && !s.pumpChoice){
    activity=`<p>接线成功。要提前通知宋师傅设备预计到达时间吗？</p><div class="bar">${btn('通知机修班','call:yes',true)}${btn('按原排班','call:no')}</div>`;
  }else if(i===3 && !s.repair && s.dock===c.port){
    activity=`<h3>底板验收</h3><p>${s.verified?'两处孔位与随箱验孔联吻合。':'随箱记录缺少验孔联，尺寸需要再查。'} ${s.notified?'宋师傅已安排人员等箱。':'机修班按原排班接货。'}</p><div class="bar">${btn('立即试装','repair:fit',true)}${btn('等待进一步核验','repair:check')}</div>`;
  }else activity=`${i===3&&s.repair?'<p class="note">'+s.repair+'</p>':''}${btn('确认签收','receipt',true)}`;
  return intro+`<div class="card"><h3><img class="cargo-stamp" src="assets/${i===3?'mark-crane':i===1?'mark-transfer':'mark-manifest'}.svg" alt="">${c.name}</h3><p>${receipt.condition} · 收货收益 ${receipt.value} 元</p><p>${receipt.reason}</p></div>${activity}`;
}
function settle(i){
  const c=cargo[i], correct=s.dock===c.port;
  const grade=s.damage[i], intact=grade<.05?'包装完整':grade<.2?'包装轻度碰伤':grade<.45?'包装破裂，需清点':'严重受损';
  const market=i===2?({longbeach:1.5,yokohama:1.25,ningbo:.65,busan:.9}[s.dock]):1;
  const deliveryTime=s.time+(i===3&&!s.notified?8:0);
  const timely=deliveryTime<=c.deadline, timeFactor=timely?1:.6;
  const tradeAlternative=i===2&&s.dock==='longbeach';
  const match=correct?1:tradeAlternative?.90:i===2?.45:.2;
  const value=Math.round(c.value*market*(1-grade)*timeFactor*match);
  const judged=i<2?'':s.guesses[i-2]===c.name?'辨认正确':'辨认错误，开箱复核实际货物';
  const reason=[`${clock(deliveryTime)}交付`,timely?'准时':'超过交付时限', correct?'运单港口匹配':tradeAlternative?'改港收购，原单未履约':'卸货港与运单不符，转运处理',judged,...s.reasons[i]].filter(Boolean).join(' · ');
  s.results[i]={value,condition:intact,reason,fulfilled:correct&&timely&&grade<.45,deliveryTime,grade};
  if(i===3&&!correct)s.repair='水泵改港转运，机修班未能接箱。';
}
function quality(indices){
  return Math.round((1-indices.reduce((sum,i)=>sum+s.damage[i],0)/indices.length)*100);
}
function report(){
  const items=s.results;
  const total=items.reduce((sum,r)=>sum+r.value,0)-(s.fees||0);
  const intact=quality(cargo.map((_,i)=>i));
  const fulfilled=items.filter(r=>r.fulfilled).length;
  const lead=items[orderChoices[s.selectedOrder].cargoIndex];
  const leadQuality=Math.floor((1-lead.grade)*100+1e-8);
  const won=lead.fulfilled&&leadQuality>=minimumQuality;
  const prestige=won?10+fulfilled*2:0;
  const verdict=won?'主货准时送达，达到本关完好度要求。':!lead.fulfilled?'主运单未准时完好送达指定港。':'主货完好度低于过关要求。';
  return `<h2>航次调度报告</h2><div class="result-head ${won?'won':'lost'}"><strong>${won?'闯关成功':'未达成过关目标'}</strong><p>${leadCargo().id} · 主货完好度 ${leadQuality}% · ${verdict}</p></div>
  <div class="cards summary"><div class="card"><small>货物完好度</small><strong>${intact}%</strong><span>全船平均</span></div>
  <div class="card"><small>威望</small><strong>+${prestige}</strong><span>本航次获得</span></div>
  <div class="card"><small>收入</small><strong>${total>=0?'+':''}${total} 元</strong><span>已扣除接箱费用</span></div></div>
  <p><b>订单履约</b>　${fulfilled} / ${cargo.length}　<b>停靠记录</b>　${['base',...s.route].map(label).join(' → ')}</p>
  <p class="note"><b>宋师傅</b>　${s.repair||'按验收记录安排下一班。'}</p>
  <div class="work">${items.map((r,i)=>`<article class="card"><h3>${cargo[i].id} · ${cargo[i].name}</h3><p>${r.condition} · ${r.value} 元</p><p>${r.reason}</p></article>`).join('')}</div>
  <details><summary>结算规则</summary>单批收益 = 基础货值 × 当地物价 ×（1 − 货损率）× 时效 × 目的地匹配。运输净收益为各批收益总和减去专人接箱费用。订单履约要求目的港正确、按时到达且货损低于 45%。主货完好度至少 ${minimumQuality}% 才能过关。过关奖励威望 10，每履约一单再加 2。</details>
  ${btn('回看工业画','replay')} ${btn('重新接班','restart',true)}`;
}
stage.addEventListener('click',event=>{
  const button=event.target.closest('[data-do]');
  if(!button)return;
  const [action,a,b]=button.dataset.do.split(':');
  switch(action){
    case 'papers': manifest(); break;
    case 'story': story('opening');break;
    case 'story-next':
      if(sceneLine+1===stories[scene].length){next(storyEnds[scene]);break;}
      sceneLine++;paint(stories[scene][sceneLine][2]);render();
      stage.querySelector('.speech-panel')?.focus({preventScroll:true});
      break;
    case 'film-skip': finishFilm();break;
    case 'film-next': clip.onFinish();break;
    case 'choose-order': s.selectedOrder=Number(a);render({retainScroll:true});stage.querySelector(`[data-do="choose-order:${a}"]`).focus();break;
    case 'accept-order': next(1);break;
    case 'hold': s.heldCargo=s.heldCargo===Number(a)?null:Number(a);render({retainScroll:true});break;
    case 'pack':
      if(s.heldCargo===null){document.querySelector('#packing-status').textContent='请先选中一批货，再点这个箱位。';break;}
      pack(s.heldCargo,a);
      break;
    case 'identify':
      runFilm(16,31,'堆场封箱',s.verified?'林舟已把核验过的验孔联随水泵单独归档。':'这班先走整批清单，验孔联留待收货时复核。',()=>story('sealed'));
      break;
    case 'side': s.side[+a]=(s.side[+a]+Number(b)+4)%4;render({retainScroll:true});break;
    case 'plan': s.route=[s.port[orderChoices[s.selectedOrder].cargoIndex]];updateRoute();next(3);break;
    case 'assign': s.port[s.focus]=a;updateRoute();render({retainScroll:true});break;
    case 'earlier': [s.route[+a-1],s.route[+a]]=[s.route[+a],s.route[+a-1]];render({retainScroll:true});break;
    case 'load':
      s.time+=s.verified?10:0;
      runFilm(25,49,'海川号离港','停靠序列已送上船：'+s.route.map(label).join(' → ')+'。',()=>story('dispatch'),'departure');
      break;
    case 'motion': motion();break;
    case 'sail': sail(a==='detour');break;
    case 'dispatch': s.dispatch=a;s.time+=a==='fast'?5:20;if(a==='fast')s.fees=(s.fees||0)+30;render();break;
    case 'scan': {
      const c=cargo[s.pending[s.opened]];
      if(+a===c.zone){s.scan=true;render();}
      else document.querySelector('#scanStatus').textContent='这张收货联对应另一处展区，请核对展品。';
      break;
    }
    case 'open': advanceOpening();break;
    case 'wire':
      if(a==='C'){s.connected=true;render();}
      else document.querySelector('#wireStatus').textContent='装卸岗已接通，请重新查看线路名册。';
      break;
    case 'call': s.pumpChoice=a;s.notified=a==='yes';render();break;
    case 'repair': {
      const r=s.results[3], onTime=r.deliveryTime<=810;
      if(a==='check')s.repair='设备已收存，机修班将在复核底板后安排试装。';
      else if(s.verified&&onTime&&r.grade<.30)s.repair='验孔联与底板吻合，机修班在维修窗口内完成试装。';
      else if(!onTime)s.repair='试装窗口已过，水泵留在车间等待下一班。';
      else s.repair='验孔资料或运输状态需复核，试装暂停。';
      render();break;
    }
    case 'receipt': s.opened++;s.step=0;s.scan=false;render();break;
    case 'depart':
      s.leg++;
      if(s.leg<s.route.length)next(4);
      else runFilm(91,100,'签收回执','最后一批货已结算，机修班的回电和贸易明细一起送回调度台。',()=>next(6));
      break;
    case 'replay': scene='replay';paint(0);render();stage.querySelector('#replay').focus();break;
    case 'report': next(6);break;
    case 'restart': cancelAnimationFrame(frame);cancelAnimationFrame(filmFrame);s=fresh();scene='cover';paint(0);render();break;
  }
});
function pack(index,key){
  s.box[index]=key;s.heldCargo=null;render({retainScroll:true});
  document.querySelector('#packing-status').textContent=cargo[index].name+'已装入'+boxes[key][0]+'。';
}
function advanceOpening(){
  if(++s.step>=5)settle(s.pending[s.opened]);
  render();
}
stage.addEventListener('input',e=>{
  if(e.target.id==='replay'){
    paint(+e.target.value);
    document.querySelector('#replay-caption').textContent=painting.caption(artPosition);
  }
});
stage.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='verified'){s.verified=el.checked;return;}
  if(el.id==='focus'){s.focus=Number(el.value);return;}
  for(const key of ['box','guess','port']){
    if(el.dataset[key]!==undefined){
      s[key==='guess'?'guesses':key][Number(el.dataset[key])]=el.value;
      render({retainScroll:true});
      stage.querySelector(`[data-${key}="${el.dataset[key]}"]`)?.focus({preventScroll:true});
      break;
    }
  }
});
stage.addEventListener('dragstart',event=>{
  const item=event.target.closest('[data-cargo]');
  if(item){event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',item.dataset.cargo);}
});
stage.addEventListener('dragover',event=>{
  if(event.target.closest('[data-drop]')){event.preventDefault();event.dataTransfer.dropEffect='move';}
});
stage.addEventListener('drop',event=>{
  const drop=event.target.closest('[data-drop]'), index=event.dataTransfer.getData('text/plain');
  if(drop && /^[01]$/.test(index)){event.preventDefault();pack(Number(index),drop.dataset.drop);}
});
const keys={'ArrowLeft':-1,'ArrowRight':1};
window.addEventListener('keydown',e=>{if(sailing && keys[e.key]){e.preventDefault();heading=keys[e.key];sailing.target=null;}});
window.addEventListener('keyup',e=>{if(keys[e.key]===heading)heading=0;});
window.addEventListener('blur',()=>{heading=0;if(sailing)sailing.target=null;});
let swipe;
stage.addEventListener('pointerdown',e=>{
  const target=e.target.closest('[data-swipe],[data-open],canvas');
  if(!target)return;
  target.setPointerCapture(e.pointerId);
  swipe={x:e.clientX,y:e.clientY,pointer:e.pointerId};
  if(sailing && target instanceof HTMLCanvasElement)sailing.target=(e.clientX-target.getBoundingClientRect().left)/target.clientWidth*720;
});
stage.addEventListener('pointermove',e=>{
  if(swipe?.pointer===e.pointerId && sailing && e.target instanceof HTMLCanvasElement)sailing.target=(e.clientX-e.target.getBoundingClientRect().left)/e.target.clientWidth*720;
});
stage.addEventListener('pointerup',e=>{
  if(swipe?.pointer!==e.pointerId)return;
  const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
  swipe=null;
  const target=e.target.closest('[data-swipe],[data-open]');
  if(!target)return;
  if(target.dataset.swipe!==undefined && Math.abs(dx)>25){
    const i=Number(target.dataset.swipe);s.side[i]=(s.side[i]+(dx<0?1:3))%4;render({retainScroll:true});
  }else if(target.dataset.open!==undefined && (Math.abs(dx)>25||dy< -25))advanceOpening();
});
stage.addEventListener('pointercancel',()=>{swipe=null;if(sailing)sailing.target=null;});
paint(0);
render();
