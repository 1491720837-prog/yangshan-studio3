(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const live = window.VoyageLive, engine = window.VoyageEngine;
  if (!live || !engine || !window.YANGSHAN_STORY) {
    $('page').textContent = '未能读取剧情框架，请将编辑器与 voyage-story.js、voyage-engine.js、voyage-live.js 放在同一文件夹。';
    return;
  }
  const copy = value => JSON.parse(JSON.stringify(value));
  const stamp = () => new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
  const metric = {progress:'装卸进度',stability:'系统稳定',team:'班组状态',service:'船期服务'};
  const draftKey = 'yangshan:editor:draft:v1';
  let draft, published, savedText, baseMark, storeOkay=true, previewWindow, noticeTimer;
  let view = {type:'story'};
  const serial = v => JSON.stringify(v);
  function fingerprint(model) {
    const text=serial(model);let hash=2166136261;
    for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
    return (hash>>>0).toString(36)+'-'+text.length;
  }
  const safeGet = () => {try{return live.get() || window.YANGSHAN_STORY;}catch{return window.YANGSHAN_STORY;}};
  published = copy(safeGet()); draft = copy(published);baseMark=fingerprint(published);
  try {
    let raw=null;
    try {raw=sessionStorage.getItem(draftKey);}catch{}
    if(!raw)raw=localStorage.getItem(draftKey);
    if (raw) {
      const record = JSON.parse(raw),candidate=record.model || record;
      if (candidate?.schemaVersion === 1 && Array.isArray(candidate.rounds) && Array.isArray(candidate.endings)) {
        draft=candidate;if(typeof record.base==='string')baseMark=record.base;
      }
    }
  } catch {storeOkay=false;}
  savedText=serial(draft);

  function el(tag,attrs={},...children) {
    const node=document.createElement(tag);
    for(const [key,val] of Object.entries(attrs)) {
      if (val===undefined || val===null) continue;
      if (key==='class') node.className=val;
      else if (key==='text') node.textContent=val;
      else if (key==='onClick') node.addEventListener('click',val);
      else if (key==='type' || key==='value' || key==='checked' || key==='disabled') node[key]=val;
      else node.setAttribute(key,String(val));
    }
    for (const child of children.flat(Infinity)) if(child!==undefined && child!==null) node.append(child);
    return node;
  }
  const btn=(text,fn,cls='quiet',attrs={})=>el('button',{type:'button',class:cls,onClick:fn,...attrs},text);
  const section=(title,...nodes)=>el('section',{class:'block'},el('h2',{class:'block-title'},title),...nodes);
  const row=(...n)=>el('div',{class:'row'},...n);
  const actions=(...n)=>el('div',{class:'actions'},...n);
  const hint=text=>el('p',{class:'hint'},text);
  const head=(title,detail)=>el('div',{class:'head'},el('div',{},el('h1',{},title),el('p',{},detail)));
  const group=(title,...nodes)=>el('div',{class:'sub-item'},el('h3',{},title),...nodes);
  const badge=text=>el('span',{class:'prop-id'},text);
  const field=(label,control,note)=>el('label',{class:'field'},el('span',{},label),control,note?el('small',{class:'field-note'},note):null);
  function status() {
    const text=serial(draft);
    const conflict=baseMark!==fingerprint(published) && text!==serial(published);
    $('conflict').hidden=!conflict;
    $('publish').disabled=conflict;
    $('draft-status').textContent=conflict?'需要核对新版':text!==savedText?'草稿有未保存修改':text!==serial(published)?'草稿待发布':'与发布版一致';
  }
  function changed(){
    status();clearTimeout(noticeTimer);noticeTimer=setTimeout(nav,180);
    const result=$('ending-check-result');
    if(result?.hasChildNodes()){result.textContent='草稿已修改，重新验算可查看最新结果。';}
  }
  function input(obj,key,label,opts={}) {
    const node=el(opts.long?'textarea':'input',opts.long?{rows:opts.rows||2}:{type:opts.number?'number':'text'});
    node.value=obj[key]??'';
    const commit=()=>{
      if(opts.optional && !node.value.trim()) delete obj[key];
      else obj[key]=opts.number?(node.value===''?null:Number(node.value)):node.value;
      changed();
    };
    node.addEventListener('input',commit);
    if(opts.number)node.step='1';
    return field(label,node,opts.note);
  }
  function select(obj,key,label,options,after) {
    const node=el('select');
    for(const item of options) {
      const [v,display]=Array.isArray(item)?item:[item,item];
      node.append(el('option',{value:v},display));
    }
    node.value=String(obj[key]??'');
    node.addEventListener('change',()=>{obj[key]=node.value;changed();if(after) after();});
    return field(label,node);
  }
  function clockField(obj,key,label) {
    const n=Number(obj[key]);
    const node=el('input',{type:'time'});
    if(Number.isInteger(n)&&n>=0&&n<1440)node.value=Math.floor(n/60).toString().padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    node.addEventListener('input',()=>{obj[key]=node.value?node.value.split(':').reduce((a,b)=>60*a+Number(b),0):null;changed();});
    return field(label,node);
  }
  function move(list,index,step) {
    if(index+step<0 || index+step>=list.length)return;
    [list[index],list[index+step]]=[list[index+step],list[index]];changed();render();
  }
  function nextId(arr,prefix) {let n=1;while(arr.some(v=>v.id===prefix+n))n++;return prefix+n;}
  function notify(text,kind='success'){
    const n=$('notice');n.className='notice '+kind;n.hidden=false;n.textContent=text;
  }
  function errors(list) {
    const n=$('validation');n.hidden=!list.length;n.replaceChildren();
    if(list.length)n.append(el('strong',{},'请先处理以下问题'),el('ul',{},list.map(v=>el('li',{},String(v)))));
  }
  function check(model){try{return engine.validate(model);}catch(e){return [e.message || String(e)];}}
  function save(quiet=false) {
    const entry=JSON.stringify({base:baseMark,model:draft});
    let session=false,browser=false;
    try {sessionStorage.setItem(draftKey,entry);session=true;}catch{}
    try {localStorage.setItem(draftKey,entry);browser=true;}catch{}
    if(session||browser){savedText=serial(draft);storeOkay=true;status();if(!quiet)notify((browser?'草稿已保存到此浏览器':'草稿已保存在当前标签页')+' · '+stamp());return true;}
    storeOkay=false;if(!quiet)notify('此环境无法保存本地草稿，可通过「文件」导出 JSON。','error');return false;
  }
  function go(type,id,branch) {
    view={type,id,branch};$('sidebar').classList.remove('open');rail(false);render();
    if(window.matchMedia('(max-width:730px)').matches)window.scrollTo({top:0});
  }
  function rail(open) {
    $('rail-toggle').setAttribute('aria-expanded',String(open));$('rail-toggle').textContent=open?'收起大纲':'展开大纲';
  }
  function navItem(label,type,id,branch,prefix,tail) {
    const current=view.type===type && view.id===id && view.branch===branch;
    return btn('',()=>go(type,id,branch),(current?'active ':'')+(type==='variant'?'branch-link':''),{'aria-current':current?'page':null});
  }
  function nav() {
    const host=$('outline');host.replaceChildren();
    function add(label,type,id,branch,prefix,tail) {
      const node=navItem(label,type,id,branch,prefix,tail);
      if(prefix)node.append(el('span',{class:'nav-num'},prefix));
      node.append(el('span',{class:'nav-text'},label));
      if(tail)node.append(el('small',{},tail));host.append(node);
    }
    add('剧本与玩家','story',undefined,undefined,'◈');
    add('剧情分支图','map',undefined,undefined,'↳');
    host.append(el('div',{class:'nav-header'},'剧情节点 · '+draft.rounds.length));
    draft.rounds.forEach((r,i)=>{
      add(r.title||r.id,'round',r.id,undefined,String(i+1).padStart(2,'0'),r.variants?.length?r.variants.length+' 分支':'');
      if(view.id===r.id && ['round','variant'].includes(view.type)) (r.variants||[]).forEach(v=>add(v.title||v.id,'variant',r.id,v.id,'↳'));
    });
    host.append(el('div',{class:'nav-header'},'航次配置'));
    add('结局与判定','endings',undefined,undefined,'◎',String(draft.endings.length));
    add('班次与状态','rules',undefined,undefined,'◷');
    add('展品与史料','sources',undefined,undefined,'▤');
  }
  function render(){
    const content=$('page');content.replaceChildren();nav();status();
    let title;
    if(view.type==='round' || view.type==='variant') {
      const r=draft.rounds.find(it=>it.id===view.id);
      if(!r){go('story');return;}
      const v=r.variants?.find(it=>it.id===view.branch);
      title='剧情节点 / '+r.act;
      if(view.type==='variant' && v) content.append(...variantPage(r,v));
      else content.append(...roundPage(r));
    } else if(view.type==='map'){title='剧情分支图';content.append(...mapPage());}
    else if(view.type==='endings'){title='结局与判定';content.append(...endingsPage());}
    else if(view.type==='rules'){title='班次与状态';content.append(...rulesPage());}
    else if(view.type==='sources'){title='展品与史料';content.append(...sourcesPage());}
    else {title='剧本与玩家';content.append(...storyPage());}
    $('crumb').textContent=(draft.title||'未命名剧本')+'　/　'+title;
  }
  function storyPage() {
    const hero=el('div',{class:'hero'},el('div',{class:'hero-copy'},el('p',{},'洋山航次剧本'),el('h2',{},draft.title),el('p',{},draft.rounds.length+' 次决定　·　'+draft.endings.length+' 种结局')),el('img',{src:'assets/original-dispatch.png',alt:'洋山四期码头与调度台'}));
    const chain=el('div',{class:'trace'},draft.rounds.map((r,i)=>btn((i+1)+' '+r.title,()=>go('round',r.id),'jump')));
    return [hero,section('剧本设置',row(input(draft,'title','剧本标题'),input(draft,'subtitle','副标题')),input(draft,'intro','开场剧情',{long:true}),input(draft,'mission','航次委托',{long:true})),
      section('玩家身份',input(draft.player,'name','玩家身份'),input(draft.player,'brief','身份说明',{long:true})),
      section('剧情顺序',chain,actions(btn('新增回合',()=>addRound(draft.rounds.length),'jump')))];
  }
  function addRound(at) {
    const id=nextId(draft.rounds,'r');
    const r={id,act:'港口',title:'新回合',role:'船岸联络员',portrait:'assets/dispatcher.png',pull:Math.max(0,Math.min(100,draft.rounds[at-1]?.pull??0)),question:'如何安排下一步？',dialogue:'请更新本回合对白。',clues:[{title:'交接记录',text:'请输入玩家可查看的线索。'}],
      choices:['A','B'].map(id=>({id,label:'方案 '+id,description:'选项说明',feedback:'选择后的反馈',delta:{progress:0,stability:0,team:0,service:0},ready:0,delivery:0,receipt:false,reserve:'',route:''})),variants:[]};
    draft.rounds.splice(at,0,r);changed();go('round',r.id);
  }
  function removeRound(r) {
    if(draft.rounds.length<2){notify('至少保留一个回合。','error');return;}
    const refs=draft.rounds.flatMap(n=>(n.variants||[]).filter(v=>v.when.round===r.id).map(v=>n.title+' · '+v.title));
    if(refs.length){notify('以下分支引用了这个回合，请先调整触发条件：'+refs.join('、'),'error');return;}
    if(!confirm('从草稿删除「'+r.title+'」及其选项？'))return;
    draft.rounds.splice(draft.rounds.indexOf(r),1);changed();go('story');
  }
  function addVariant(r) {
    const previous=draft.rounds.slice(0,draft.rounds.indexOf(r));
    if(!previous.length)return;
    const candidates=previous.slice().reverse().flatMap(p=>p.choices.map(c=>({round:p.id,choice:c.id})));
    const when=candidates.find(w=>!r.variants.some(v=>v.when.round===w.round&&v.when.choice===w.choice)) || candidates[0];
    const id=nextId(r.variants,'v');
    r.variants.push({id,title:'新分支',when,dialogue:r.dialogue,question:r.question});
    changed();go('variant',r.id,id);
  }
  function cluesEditor(owner,optional=false) {
    const wrap=el('div');
    if(!owner.clues){
      wrap.append(hint('沿用本回合的基础线索。'),btn('为此分支设独立线索',()=>{const r=draft.rounds.find(n=>n.id===view.id);owner.clues=copy(r.clues);changed();render();}));
      return wrap;
    }
    owner.clues.forEach((c,i)=>{
      wrap.append(el('div',{class:'sub-item'},el('div',{class:'sub-head'},el('h3',{},'线索 '+(i+1)),btn('移除线索',()=>{owner.clues.splice(i,1);changed();render();},'quiet danger',{disabled:owner.clues.length===1})),
        input(c,'title','线索名称'),input(c,'text','资料内容',{long:true})));
    });
    wrap.append(actions(btn('增加线索',()=>{owner.clues.push({title:'新线索',text:'请填写资料内容。'});changed();render();}),
      optional?btn('恢复使用基础线索',()=>{delete owner.clues;changed();render();}):null));return wrap;
  }
  const routeOpts=[['','无'],['direct','直达'],['transfer','中转']];
  function addOption(r) {
    const id=[...'ABCDEFGH'].find(key=>!r.choices.some(c=>c.id===key)) || nextId(r.choices,'choice');
    const route=r.choices[0].route || '';
    r.choices.push({id,label:'新方案 '+id,description:'请填写选项说明。',feedback:'请填写选择后的情节。',
      delta:{progress:0,stability:0,team:0,service:0},ready:0,delivery:0,receipt:false,reserve:'',route});
    changed();render();
  }
  function deleteOption(r,c) {
    const refs=draft.rounds.flatMap(n=>n.variants.filter(v=>v.when.round===r.id && v.when.choice===c.id).map(v=>n.title+' · '+v.title));
    if(refs.length){notify('此选项触发以下分支，请先调整条件：'+refs.join('、'),'error');return;}
    if(!confirm('从草稿删除选项「'+c.label+'」及其分支文案？'))return;
    r.choices.splice(r.choices.indexOf(c),1);
    r.variants.forEach(v=>{if(v.choices){delete v.choices[c.id];if(!Object.keys(v.choices).length)delete v.choices;}});
    changed();render();
  }
  function choicesEditor(r){
    return r.choices.map(c=>{
      const count=el('div',{class:'metrics'},Object.entries(metric).map(([k,t])=>input(c.delta,k,t,{number:true})));
      const has=el('input',{type:'checkbox',checked:!!c.receipt});
      has.addEventListener('change',()=>{c.receipt=has.checked;changed();});
      return el('article',{class:'option-box'},el('div',{class:'sub-head'},el('h3',{},'选项 '+c.id),btn('删除选项',()=>deleteOption(r,c),'quiet danger',{disabled:r.choices.length<=2})),input(c,'label','按钮文字'),input(c,'description','选项说明'),input(c,'feedback','选择后的剧情',{long:true}),
        count,row(input(c,'ready','备妥用时（分钟）',{number:true}),input(c,'delivery','交付用时（分钟）',{number:true})),
        row(select(c,'reserve','候补登记',routeOpts),select(c,'route','最终订舱',routeOpts)),el('label',{},has,'　获得单箱回执'));
    });
  }
  function conditionLabel(when) {
    const pos=draft.rounds.findIndex(n=>n.id===when?.round);
    if(pos<0)return '未关联回合';
    const r=draft.rounds[pos],o=r.choices.find(c=>c.id===when.choice);
    return '第 '+(pos+1)+' 回合 · '+(o?.label||when.choice);
  }
  function mapPage() {
    const surface=el('div',{class:'flow-sheet'});
    let lane,previousAct;
    draft.rounds.forEach((r,i)=>{
      if(r.act!==previousAct){lane=el('div',{class:'flow-lane'},el('h2',{},r.act));surface.append(lane);previousAct=r.act;}
      const card=el('article',{class:'flow-card'});
      card.append(btn(String(i+1).padStart(2,'0')+'　'+r.title,()=>go('round',r.id),'flow-title'));
      if(!r.variants.length) card.append(el('p',{class:'flow-question'},r.question));
      for(const v of r.variants) {
        const trigger=btn('',()=>go('variant',r.id,v.id),'flow-path');
        trigger.append(el('small',{},conditionLabel(v.when)),el('span',{},'↳　'+v.title));
        card.append(trigger);
      }
      const opts=el('div',{class:'flow-choices'});
      for(const c of r.choices)opts.append(el('span',{},el('b',{},c.id+'  '),c.label));
      card.append(opts);lane.append(card);
    });
    return [head('剧情分支图','从港口到签收，选择场景或条件分支可直接编辑。'),surface,section('签收结局',el('div',{class:'trace'},draft.endings.map((r,i)=>btn((i+1)+'　'+r.title,()=>go('endings'),'jump'))))];
  }
  function roundPage(r) {
    const i=draft.rounds.indexOf(r);
    const branches=(r.variants||[]).map(v=>el('div',{class:'sub-item'},el('div',{class:'sub-head'},el('h3',{},v.title),btn('编辑分支 →',()=>go('variant',r.id,v.id),'jump')),hint('触发于 '+conditionLabel(v.when))));
    const outgoing=draft.rounds.flatMap(n=>n.variants.filter(v=>v.when.round===r.id).map(v=>btn(v.when.choice+' → '+n.title+' / '+v.title,()=>go('variant',n.id,v.id),'jump')));
    return [head(r.title,'第 '+(i+1)+' 回合　·　'+r.act+'　·　节点 '+r.id),
      section('场景与请求',row(input(r,'title','节点标题'),select(r,'act','所属篇章',['港口','轮船','航线'])),
        row(input(r,'role','发言人物'),input(r,'portrait','立绘路径')),input(r,'dialogue','基础对白（多人对白每行写 人物｜对白）',{long:true,rows:6}),
        input(r,'prop','操作道具（选填）'),
        input(r,'question','当前抉择'),input(r,'pull','画卷可推至（0–100）',{number:true})),
      section('条件分支',branches.length?hint('按排列顺序匹配此前选择，首次命中的场景生效。'):hint(i?'本回合直接使用基础对白。':'开场回合从此处进入故事。'),branches,
        actions(i?btn('新增条件分支',()=>addVariant(r),'jump'):null)),
      section('玩家可读线索',cluesEditor(r)),
      section('选项与影响',hint('正负值改变四项状态。备妥和交付用时加入航次的两段时钟。'),choicesEditor(r),actions(btn('增加选项',()=>addOption(r),'jump',{disabled:r.choices.length>=8}))),
      section('后续走向',hint(i+1<draft.rounds.length?'下一回合为「'+draft.rounds[i+1].title+'」。':'此处进入结局判定。'),el('div',{class:'trace'},outgoing)),
      actions(btn('在此后新增回合',()=>addRound(i+1)),btn('删除本回合',()=>removeRound(r),'quiet danger'))];
  }
  function variantPage(r,v) {
    const previous=draft.rounds.slice(0,draft.rounds.indexOf(r));
    const source=previous.find(n=>n.id===v.when.round);
    function variantOption(c) {
      const override=v.choices?.[c.id]||{};
      const editor=el('div',{class:'option-box'},el('h3',{},'选项 '+c.id+' · '+c.label));
      function sync() {
        if(Object.keys(override).length){if(!v.choices)v.choices={};v.choices[c.id]=override;}
        else if(v.choices){delete v.choices[c.id];if(!Object.keys(v.choices).length)delete v.choices;}
        changed();
      }
      for(const [key,title] of [['label','分支按钮文字'],['description','分支说明'],['feedback','分支反馈']]){
        const fieldNode=input(override,key,title,{long:key==='feedback',optional:true});
        const control=fieldNode.querySelector('textarea,input');control.placeholder=c[key]||'沿用基础选项';
        control.addEventListener('input',sync);editor.append(fieldNode);
      }
      const on=override.delta!==undefined || override.ready!==undefined || override.delivery!==undefined;
      const toggle=el('input',{type:'checkbox',checked:on});
      toggle.addEventListener('change',()=>{
        if(toggle.checked){override.delta=copy(c.delta);override.ready=c.ready;override.delivery=c.delivery;}
        else {delete override.delta;delete override.ready;delete override.delivery;}
        sync();render();
      });
      editor.append(el('label',{},toggle,'　覆盖本分支数值'));
      if(on){
        const values={...c.delta,...(override.delta||{})};
        const numbers=el('div',{class:'metrics'},Object.entries(metric).map(([k,t])=>input(values,k,t,{number:true})));
        numbers.addEventListener('input',()=>{override.delta={...values};sync();});
        const times={ready:override.ready??c.ready,delivery:override.delivery??c.delivery};
        const costs=row(input(times,'ready','分支备妥用时（分钟）',{number:true}),input(times,'delivery','分支交付用时（分钟）',{number:true}));
        costs.addEventListener('input',()=>{override.ready=times.ready;override.delivery=times.delivery;sync();});
        editor.append(numbers,costs);
      }
      return editor;
    }
    const index=r.variants.indexOf(v);
    return [head(v.title,'条件分支　·　'+r.title),
      section('触发条件',row(select(v.when,'round','参考哪个回合',previous.map((n,i)=>[n.id,(i+1)+'　'+n.title]),()=>{const n=previous.find(n=>n.id===v.when.round);if(n&&!n.choices.some(o=>o.id===v.when.choice))v.when.choice=n.choices[0].id;render();}),
          select(v.when,'choice','当时选择了',(source?.choices||[]).map(c=>[c.id,c.id+'　'+c.label]))),
        actions(btn('移前判断',()=>move(r.variants,index,-1),'quiet',{disabled:index===0}),btn('移后判断',()=>move(r.variants,index,1),'quiet',{disabled:index===r.variants.length-1}))),
      section('分支剧情',row(input(v,'title','分支标题'),input(v,'role','分支发言人物',{optional:true,note:'留空沿用基础人物。'})),input(v,'dialogue','分支对白',{long:true,rows:4}),input(v,'question','分支抉择')),
      section('分支选项与影响',hint('文案留空即沿用基础选项。启用数值覆盖后，可单独调整此场景的状态与耗时。'),r.choices.map(variantOption)),
      section('分支线索',cluesEditor(v,true)),
      actions(btn('返回基础回合',()=>go('round',r.id)),btn('删除此分支',()=>{
        if(!confirm('从草稿删除「'+v.title+'」分支？'))return;
        r.variants.splice(index,1);changed();go('round',r.id);
      },'quiet danger'))];
  }
  const fields=[['onTime','按时签收'],...Object.entries(metric)];
  const cmp=[['eq','等于'],['gte','至少'],['lt','低于']];
  function endingCheck() {
    const result=el('div',{id:'ending-check-result','aria-live':'polite'});
    const run=btn('按当前草稿验算',async ()=>{
      const snapshot=copy(draft),problems=check(snapshot);
      errors(problems);
      if(problems.length){result.textContent='请修改校验信息中的问题后再验算。';return;}
      const total=snapshot.rounds.reduce((count,r)=>count*r.choices.length,1);
      if(total>4096){result.textContent='当前组合超过 4096 条，已跳过穷举。';return;}
      const version=serial(snapshot);
      const tally=new Map(snapshot.endings.map(e=>[e.id,{count:0,example:null}]));
      run.disabled=true;result.textContent='正在推演 '+total+' 条无展签增益的路线…';
      try{
        for(let index=0;index<total;index++){
          let number=index;
          const choices=new Array(snapshot.rounds.length);
          for(let j=choices.length-1;j>=0;j--){
            const r=snapshot.rounds[j];choices[j]={round:r.id,choice:r.choices[number%r.choices.length].id};
            number=Math.floor(number/r.choices.length);
          }
          const turn=engine.evaluate(snapshot,choices,[]);
          const hit=tally.get(turn.ending.id);hit.count++;
          if(!hit.example)hit.example=turn.steps.map(s=>({id:s.id,label:s.choice.label,title:s.scene.title}));
          if(index%128===127){
            await new Promise(resolve=>setTimeout(resolve,0));
            if(!result.isConnected || serial(draft)!==version)return;
          }
        }
        const rows=snapshot.endings.map(e=>{
          const hit=tally.get(e.id);
          const info=hit.example?el('details',{},el('summary',{},hit.example.map(s=>s.id).join(' → ')),
            el('ol',{},hit.example.map(s=>el('li',{},s.title+' · '+s.id+' '+s.label)))):el('span',{},'未命中');
          return el('tr',{},el('th',{scope:'row'},e.title),el('td',{},String(hit.count)),el('td',{},info));
        });
        result.replaceChildren(hint('共 '+total+' 条路线 · 使用当前草稿 · 无展签增益'),el('div',{class:'check-scroll'},
          el('table',{class:'check-table'},el('thead',{},el('tr',{},['结局','命中数','示例路线'].map(t=>el('th',{},t)))),el('tbody',{},rows))));
      }catch(err){result.textContent='验算失败：'+err.message;}
      finally{run.disabled=false;}
    },'jump');
    return section('路线验算',hint('穷举本剧本的选择，检查每个结局是否可达。展开示例路线即可查看当时的选择。'),run,result);
  }
  function endingsPage() {
    const cards=draft.endings.map((end,i)=>{
      const conditions=end.when.map((c,j)=>el('div',{class:'sub-item'},el('div',{class:'sub-head'},el('h3',{},'条件 '+(j+1)),btn('移除条件',()=>{end.when.splice(j,1);changed();render();})),
        el('div',{class:'metrics'},select(c,'field','判断字段',fields),select(c,'op','比较',cmp),input(c,'value','目标值',{number:true}))));
      return section('结局 '+(i+1)+'　'+end.title,badge(end.id),input(end,'title','结局名称'),input(end,'text','签收剧情',{long:true}),
        conditions.length?hint('以下条件须全部满足。「按时签收」取 1 或 0。'):hint('无条件匹配，用作最后的兜底结局。'),
        conditions,actions(btn('增加判定条件',()=>{end.when.push({field:'onTime',op:'eq',value:1});changed();render();}),
          btn('上移',()=>move(draft.endings,i,-1),'quiet',{disabled:i===0}),btn('下移',()=>move(draft.endings,i,1),'quiet',{disabled:i===draft.endings.length-1}),
          btn('删除结局',()=>{if(confirm('从草稿删除此结局？')){draft.endings.splice(i,1);changed();render();}},'quiet danger',{disabled:draft.endings.length===1})));
    });
    const add=btn('新增结局',()=>{
      draft.endings.splice(Math.max(0,draft.endings.length-1),0,{id:nextId(draft.endings,'ending'),title:'新结局',text:'请填写此结局的签收剧情。',when:[{field:'service',op:'gte',value:60}]});
      changed();render();
    },'jump');
    return [head('结局与判定','按顺序检查条件，命中首项即结算。最后一项保留为空条件。'),endingCheck(),add,...cards];
  }
  function rulesPage() {
    const t=draft.timing;
    const cards=Object.entries(t.routes).map(([id,r])=>section('班次 · '+r.label,badge(id),row(input(r,'label','显示名称'),input(r,'transfers','额外中转次数',{number:true})),
      el('div',{class:'metrics'},clockField(r,'cutoff','首班截单'),clockField(r,'arrival','首班到港'),clockField(r,'lateArrival','后续班到港'))));
    return [head('班次与状态','时刻使用次日当地时间；回合用时以分钟计。'),
      section('开班状态',el('div',{class:'metrics'},Object.entries(metric).map(([k,label])=>input(draft.stats,k,label,{number:true})))),
      section('交接时钟',row(clockField(t,'readyBase','基准备妥时刻'),clockField(t,'target','试装时限')),row(input(t,'switchWithReceipt','有单箱回执的改线用时',{number:true}),input(t,'switchWithoutReceipt','无单箱回执的改线用时',{number:true}))),...cards];
  }
  function sourcesPage() {
    const ex=draft.exhibits.map(x=>group(x.title,input(x,'title','点位名称'),input(x,'knowledge','展品观察线索',{long:true}),row(select(x,'stat','支援状态',Object.entries(metric)),input(x,'max','最多减免',{number:true})),badge('展签编号 '+x.id)));
    const src=draft.sources.map((x,i)=>el('div',{class:'sub-item'},el('div',{class:'sub-head'},el('h3',{},'资料 '+(i+1)),btn('移除',()=>{draft.sources.splice(i,1);changed();render();},'quiet danger')),
      input(x,'title','资料名称'),input(x,'url','来源网址'),input(x,'note','与剧情的关系',{long:true})));
    return [head('展品与史料','维护馆内可选支援与史实出处。'),section('创作说明',input(draft,'fiction','史实与虚构范围',{long:true,rows:3})),section('展签支援',ex),
      section('资料来源',src,actions(btn('新增来源',()=>{draft.sources.push({title:'新来源',url:'https://',note:'资料说明'});changed();render();})))];
  }
  function replace(model,msg){
    if(serial(draft)!==serial(model) && !confirm('用选中的剧情替换当前草稿？可先导出 JSON 留存。'))return false;
    draft=copy(model);baseMark=fingerprint(published);view={type:'story'};errors([]);save(true);render();notify(msg);return true;
  }
  function dl(data,name,type) {
    const url=URL.createObjectURL(new Blob([data],{type}));
    const a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportDraft(js) {
    const result=check(draft);
    if(js && result.length){$('file-dialog').close();errors(result);notify('默认剧本脚本需要通过校验。','error');return;}
    const data=JSON.stringify(draft,null,2);
    dl(js?'window.YANGSHAN_STORY = '+data+';\n':data+'\n',js?'voyage-story.js':(draft.id||'yangshan')+'-story.json',js?'text/javascript;charset=utf-8':'application/json;charset=utf-8');
    $('file-dialog').close();notify(js?'已导出 voyage-story.js，可随游戏文件分发。':'已导出 JSON 草稿。');
  }
  function connect(win) {if(win)live.connect(win);}
  $('file-menu').onclick=()=>$('file-dialog').showModal();
  $('file-close').onclick=()=>$('file-dialog').close();
  $('reconcile-draft').onclick=()=>{
    if(!confirm('确认已经核对新的发布版，并保留当前草稿作为下一次发布的完整内容？'))return;
    baseMark=fingerprint(published);save(true);status();notify('已确认使用当前草稿，仍需点击「发布热更新」才会更新试玩。');
  };
  $('reconcile-live').onclick=()=>replace(published,'已载入最新发布版。');
  $('save-draft').onclick=()=>save();
  $('rail-toggle').onclick=()=>rail($('sidebar').classList.toggle('open'));
  $('export-json').onclick=()=>exportDraft(false);$('export-js').onclick=()=>exportDraft(true);
  $('load-live').onclick=()=>{if(replace(safeGet(),'已将当前发布版载入草稿。'))$('file-dialog').close();};
  $('load-default').onclick=()=>{if(replace(window.YANGSHAN_STORY,'已将内置剧本载入草稿。'))$('file-dialog').close();};
  $('import-json').onclick=()=>$('file-input').click();
  $('file-input').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    try {
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      const invalid=check(data);$('file-dialog').close();
      if(invalid.length){errors(invalid);notify('导入文件未通过校验，当前草稿已保留。','error');return;}
      replace(data,'导入完成。确认后可发布到试玩。');
    } catch(err){$('file-dialog').close();notify('无法读取 JSON：'+err.message,'error');}
  };
  $('publish').onclick=async ()=>{
    const snapshot=copy(draft);
    const invalid=check(snapshot);errors(invalid);
    if(invalid.length){notify('草稿尚未发布，请查看校验信息。','error');$('validation').scrollIntoView({block:'nearest'});return;}
    const b=$('publish');b.disabled=true;b.textContent='发布中…';
    try {
      const result=await live.publish(snapshot);published=copy(snapshot);baseMark=fingerprint(snapshot);save(true);status();
      const place=result?.scope==='project'?'项目文件已更新':result?.scope==='browser'?'此浏览器的发布版已更新':'本次试玩已更新';
      notify(place+' · '+stamp()+'。已打开的试玩同步读取此版本。');
    } catch(err){notify('发布失败：'+err.message,'error');}
    finally{b.textContent='发布热更新';status();}
  };
  const frame=$('preview-frame');
  frame.addEventListener('load',()=>connect(frame.contentWindow));
  $('preview').onclick=()=>{
    if(!$('preview-panel').hidden){$('close-preview').click();return;}
    $('preview-panel').hidden=false;$('preview').setAttribute('aria-expanded','true');
    if(!frame.hasAttribute('src'))frame.src='index.html?preview=1';else connect(frame.contentWindow);
  };
  $('close-preview').onclick=()=>{$('preview-panel').hidden=true;$('preview').setAttribute('aria-expanded','false');$('preview').focus();};
  $('pop-preview').onclick=()=>{
    previewWindow=window.open('index.html?preview=1','yangshan_live_preview');if(!previewWindow){notify('独立窗口未打开，可继续使用内嵌试玩。','error');return;}
    connect(previewWindow);previewWindow.focus();
  };
  live.subscribe(story=>{
    const previous=serial(published);
    const follow=serial(draft)===previous;
    published=copy(story);
    if(follow && previous!==serial(story)){draft=copy(story);baseMark=fingerprint(story);save(true);render();}
    else status();
  });
  window.addEventListener('beforeunload',e=>{if(serial(draft)!==savedText){e.preventDefault();e.returnValue='';}});
  if(!storeOkay)notify('当前环境使用会话草稿，离开前可导出 JSON。','error');
  render();
})();
