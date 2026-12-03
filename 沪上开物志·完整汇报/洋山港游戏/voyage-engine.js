/* Shared, deterministic story interpreter. The editor, preview server and game
   all use the same validation, branch resolution and ending rules. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VoyageEngine = api;
})(globalThis, () => {
  'use strict';
  const stats = ['progress', 'stability', 'team', 'service'];
  const routes = ['direct', 'transfer'];
  const ops = ['eq', 'lt', 'gte'];
  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  const idOk = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id) && !(id in Object.prototype) && id !== 'prototype';
  function sourceUrl(value) {
    try { const url=new URL(value); return ['https:','http:'].includes(url.protocol) && !!url.hostname; }
    catch {return false;}
  }
  function validate(story) {
    const errors = [];
    if (!isObject(story)) return ['剧本必须是 JSON 对象。'];
    const check = (ok, message) => { if (!ok) errors.push(message); };
    function itemIds(items, label) {
      const seen = new Set();
      for (const item of items) {
        if (!idOk(item?.id) || seen.has(item.id)) errors.push(label+'编号无效或重复：'+String(item?.id));
        seen.add(item?.id);
      }
    }
    function clues(list, label) {
      check(Array.isArray(list) && list.every(c => text(c?.title) && text(c?.text)), label+'资料卡需要标题和内容。');
    }
    check(story.schemaVersion === 1 && idOk(story.id), '不支持此剧本版本或编号。');
    for (const k of ['title','intro','mission']) check(text(story[k]), '缺少字段 '+k+'。');
    check(text(story.player?.name) && text(story.player?.brief), '请填写玩家身份和工作说明。');
    check(stats.every(k => int(story.stats?.[k], 0, 100)), '四项初始评分须为 0–100 的整数。');
    const t = story.timing || {};
    check(['readyBase','target','switchWithReceipt','switchWithoutReceipt'].every(k => int(t[k],0,1439)), '班次起点、目标和改订耗时须为有效的分钟数。');
    for (const key of routes) {
      const r = t.routes?.[key];
      check(text(r?.label) && ['cutoff','arrival','lateArrival'].every(k => int(r?.[k],0,1439)) &&
        r.cutoff <= r.arrival && r.arrival <= r.lateArrival && int(r.transfers,0,20), key+' 的截单、首班和后续到港时间或中转次数不合规。');
    }
    check(Array.isArray(story.sources) && story.sources.every(s=>text(s?.title) && sourceUrl(s?.url) && typeof s?.note==='string'), '史料需包含标题、可用的 http(s) 链接和说明。');
    if (Array.isArray(story.exhibits)) {
      itemIds(story.exhibits,'展品');
      for (const e of story.exhibits) check(text(e?.title) && text(e?.knowledge) && stats.includes(e?.stat) && int(e?.max,0,100), '展品的观察说明或增益参数无效。');
    } else errors.push('缺少展品列表。');
    if (!Array.isArray(story.rounds) || !int(story.rounds.length,1,64)) return errors.concat('须有 1–64 个回合。');
    itemIds(story.rounds,'回合');
    const earlier = new Map();
    let routeAt = -1, prevPull = 0;
    story.rounds.forEach((r,i) => {
      const tag = '第 '+(i+1)+' 回合：';
      if (!isObject(r)) { errors.push(tag+'格式错误。'); return; }
      check(['title','role','act','question','dialogue'].every(k => text(r[k])),tag+'请填写场景、角色、对白及问题。');
      check(typeof r.portrait === 'string' && /^assets\/[\w.-]+\.(png|jpe?g|webp|svg)$/i.test(r.portrait),tag+'立绘须引用 assets 中的本地图像。');
      check(int(r.pull,0,100) && r.pull >= prevPull,tag+'画卷进度须从前至后递增或持平。');
      prevPull = r.pull;
      clues(r.clues,tag);
      if (!Array.isArray(r.choices) || !int(r.choices.length,2,8)) {errors.push(tag+'须有 2–8 个选项。'); return;}
      itemIds(r.choices, tag+'选项');
      const ids = new Set(r.choices.map(o=>o?.id));
      const routing = r.choices.some(o=>o?.route);
      if (routing) {
        check(routeAt < 0 && r.choices.every(o=>routes.includes(o?.route)), tag+'同一回合的所有选项须明确订哪条线，全剧只订一次。');
        routeAt=i;
      }
      for (const o of r.choices) {
        check(text(o?.label) && typeof o.description==='string' && typeof o.feedback==='string',tag+'选项缺少名称、说明或反馈。');
        if (!o) continue;
        check(stats.every(k=>int(o.delta?.[k],-100,100)), tag+o.id+' 四项变化须为 −100 至 100 的整数。');
        check(int(o.ready,0,1439) && int(o.delivery,0,1439) && typeof o.receipt==='boolean' &&
          ['',...routes].includes(o.reserve) && ['',...routes].includes(o.route),tag+o.id+' 的时间、回执或航线标记无效。');
        if (routeAt >= 0 && i > routeAt) check(!o.ready && !o.reserve && !o.receipt, tag+'订线后请用交付耗时记录后续作业。');
      }
      const variants = r.variants;
      if (!Array.isArray(variants)) errors.push(tag+'分支须为列表。');
      else {
        itemIds(variants, tag+'分支');
        const guards = new Set();
        for (const v of variants) {
          if (!isObject(v)) {errors.push(tag+'分支格式无效。'); continue;}
          const guard = v.when || {};
          check(earlier.get(guard.round)?.has(guard.choice), tag+'分支条件必须引用前面已有的回合与选项。');
          const pair=guard.round+'|'+guard.choice;
          check(!guards.has(pair),tag+'多个分支使用同一条件。'); guards.add(pair);
          check(text(v.title) && typeof v.dialogue==='string' && typeof v.question==='string',tag+'分支缺少标题、对白或问题。');
          if (v.clues != null) clues(v.clues,tag+v.title);
          for (const [id,over] of Object.entries(v.choices || {})) {
            if (!ids.has(id) || !isObject(over)) {errors.push(tag+'分支的选项引用无效。');continue;}
            for (const [key,value] of Object.entries(over)) {
              if (['label','description','feedback'].includes(key)) check(typeof value==='string',tag+'分支选项文案有误。');
              else if (key==='delta') check(isObject(value) && Object.entries(value).every(([k,n])=>stats.includes(k) && int(n,-100,100)),tag+'分支的四项评分变化无效。');
              else if (key==='ready' || key==='delivery') check(int(value,0,1439) && !(key==='ready' && value && routeAt>=0 && i>routeAt),tag+'分支选项耗时无效或晚于订线。');
              else errors.push(tag+'未知的分支选项字段：'+key);
            }
          }
        }
      }
      earlier.set(r.id,ids);
    });
    check(routeAt >= 0,'剧本需要一个订线回合。');
    if (!Array.isArray(story.endings) || !story.endings.length) return errors.concat('请添加结局及兜底结局。');
    itemIds(story.endings,'结局');
    story.endings.forEach((e,i)=>{
      check(text(e?.title) && text(e?.text), '结局需要标题及回执。');
      if(!Array.isArray(e?.when)) {errors.push('结局条件格式无效。');return;}
      check((e.when.length===0)===(i===story.endings.length-1),'只有最后一个结局应为无条件兜底。');
      for (const c of e.when) check([...stats,'onTime'].includes(c?.field) && ops.includes(c?.op) &&
        int(c?.value,0,c?.field==='onTime'?1:100), '结局条件字段、比较或阈值无效。');
    });
    return errors;
  }
  function choiceId(item) { return typeof item === 'string' ? item : item?.choice; }
  function validPrefix(story, history=[]) {
    let i=0;
    for (const entry of history) {
      const r = story.rounds[i];
      if (!r || (typeof entry!=='string' && entry?.round!==r.id) || !r.choices.some(c=>c.id===choiceId(entry))) break;
      i++;
    }
    return i;
  }
  function scene(story, history=[]) {
    const r=story.rounds[history.length];
    if (!r) return null;
    const v=r.variants.find(x=>{
      const pos=story.rounds.findIndex(node=>node.id===x.when.round);
      return pos>=0 && choiceId(history[pos])===x.when.choice;
    });
    if (!v) return {...r,variantId:null};
    return {...r,variantId:v.id,title:v.title || r.title, role:v.role || r.role,
      dialogue:v.dialogue || r.dialogue,question:v.question || r.question,clues:v.clues ?? r.clues,
      choices:r.choices.map(o=>{
        const override=v.choices?.[o.id];
        return override?{...o,...override,delta:{...o.delta,...override.delta}}:o;
      })};
  }
  function booking(story, readyMinute, reserve, receipt, route) {
    const t=story.timing, service=t.routes[route];
    if (!service) throw new Error('未知的接驳路线。');
    if (reserve && reserve!==route) readyMinute+=receipt?t.switchWithReceipt:t.switchWithoutReceipt;
    const caught=readyMinute<=service.cutoff;
    return {route,caught,readyMinute,cutoffMinute:service.cutoff,dockMinute:caught?service.arrival:service.lateArrival,
      transfers:service.transfers,targetMinute:t.target};
  }
  function evaluate(story,history=[],grants=[]) {
    if (validPrefix(story,history)!==history.length) throw new Error('已选节点与当前剧情不匹配。');
    const result={stats:{...story.stats},readyMinute:story.timing.readyBase,deliveryMinutes:0,
      reserve:'',receipt:false,route:'',steps:[],remainingBuffs:[],ending:null,booking:null};
    const active=new Map();
    for (const entry of grants) {
      const id = typeof entry==='string'?entry:entry?.id;
      const from = typeof entry==='string'?0:entry?.fromRound;
      if (int(from,0,story.rounds.length) && story.exhibits.some(e=>e.id===id)) active.set(id,Math.min(active.get(id)??from,from));
    }
    const past=[];
    for (const entry of history) {
      const r=scene(story,past);
      const c=r.choices.find(o=>o.id===choiceId(entry));
      const delta={...c.delta},buffs=[];
      for (const grant of story.exhibits) {
        if ((active.get(grant.id)??Infinity)>past.length || delta[grant.stat]>=0 || !grant.max) continue;
        delta[grant.stat]+=Math.min(grant.max,-delta[grant.stat]); buffs.push(grant.id);active.delete(grant.id);
      }
      for (const k of stats) {
        const amount=Math.max(0,Math.min(100,result.stats[k]+delta[k]));
        delta[k]=amount-result.stats[k];result.stats[k]=amount;
      }
      result.readyMinute+=c.ready;result.deliveryMinutes+=c.delivery;
      result.receipt ||= c.receipt;
      if (c.reserve) result.reserve=c.reserve;
      if (c.route) {
        result.route=c.route;
        result.booking=booking(story,result.readyMinute,result.reserve,result.receipt,c.route);
        result.readyMinute=result.booking.readyMinute;
      }
      result.steps.push({round:r.id,id:c.id,choice:c,scene:r,delta,stats:{...result.stats},
        buffs,readyMinute:result.readyMinute,deliveryMinutes:result.deliveryMinutes});
      past.push(entry);
    }
    result.remainingBuffs=[...active].filter(([,from])=>from<=past.length).map(([id])=>id);
    if (past.length===story.rounds.length) {
      const ticket=result.booking;
      const arrivalMinute=ticket.dockMinute+result.deliveryMinutes;
      const onTime=arrivalMinute<=ticket.targetMinute;
      const fields={...result.stats,onTime:Number(onTime)};
      const ending=story.endings.find(e=>e.when.every(({field,op,value})=>
        op==='eq'?fields[field]===value:op==='lt'?fields[field]<value:fields[field]>=value));
      result.ending={...ticket,id:ending.id,title:ending.title,text:ending.text,arrivalMinute,onTime};
    }
    return result;
  }
  function forecast(story,history,route) {
    const r=evaluate(story,history), next=scene(story,history);
    const opt=next?.choices.find(o=>o.route===route);
    if(r.booking && r.route===route) return r.booking;
    return booking(story,r.readyMinute+(opt?.ready||0),opt?.reserve||r.reserve,r.receipt||!!opt?.receipt,route);
  }
  function clock(n) {
    const minutes=n%1440;
    return (n>=1440?'+'+Math.floor(n/1440)+'天 ':'')+String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  }
  return Object.freeze({validate,validPrefix,scene,evaluate,forecast,clock});
});
