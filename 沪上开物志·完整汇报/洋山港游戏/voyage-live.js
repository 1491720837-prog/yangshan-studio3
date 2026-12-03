/* A project server persists to disk. Plain HTML hosting and file previews
   share the same editor using browser storage and paired-window messages. */
(() => {
  'use strict';
  const engine=window.VoyageEngine, bundled=window.YANGSHAN_STORY;
  const key='yangshan:published-story:1';
  const protocol='yangshan-voyage/live/1';
  const endpoint=new URL('./__voyage/story',document.currentScript.src);
  const paired=new Set(), listeners=new Set();
  const origin=location.protocol==='file:'?'*':location.origin;
  const author=globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  function signature(s) {
    const txt=JSON.stringify(s); let hash=2166136261;
    for(let i=0;i<txt.length;i++) hash=Math.imul(hash^txt.charCodeAt(i),16777619);
    return (hash>>>0).toString(36)+'-'+txt.length;
  }
  const base=signature(bundled);
  let current=bundled, serialized=JSON.stringify(bundled), stamp='',project=false,etag='',busy=false,pollInFlight=false;
  const clone=obj=>JSON.parse(JSON.stringify(obj));
  function errorsFor(story) {
    try {return engine.validate(story);}
    catch {return ['剧情包含无法读取的节点。'];}
  }
  function accept(story) {
    if(errorsFor(story).length) return false;
    const str=JSON.stringify(story);
    if(str===serialized) return true;
    current=JSON.parse(str); serialized=str;
    for(const fn of listeners) {
      try {fn(current);} catch(error){console.error('剧情更新回调',error);}
    }
    return true;
  }
  const frameMessage=(type,record)=>({protocol,type,record});
  const record=()=>({base,stamp,story:current});
  function tell(win, type, snapshot) {
    try {if(win && !win.closed) win.postMessage(frameMessage(type,snapshot),origin);}
    catch {paired.delete(win);}
  }
  function sendToChildren() {
    for(const child of paired) {
      if(child.closed) paired.delete(child); else tell(child,'story',record());
    }
  }
  function publishNotice() {
    sendToChildren();
    if(window.parent!==window) tell(window.parent,'published',record());
  }
  function incoming(value) {
    if(!value || value.base!==base || typeof value.stamp!=='string' || value.stamp<=stamp) return;
    if(accept(value.story)) {stamp=value.stamp;sendToChildren();}
  }
  try {
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if(saved) incoming(saved);
  } catch { /* local storage is optional */ }
  let channel;
  try {
    channel=new BroadcastChannel(protocol);
    channel.onmessage=e=>{if(!project) incoming(e.data);};
  } catch { /* paired windows still work */ }
  window.addEventListener('storage',e=>{
    if(!project && e.key===key && e.newValue) {try {incoming(JSON.parse(e.newValue));}catch {}}
  });
  window.addEventListener('message',e=>{
    if((e.origin!==location.origin && !(location.protocol==='file:' && e.origin==='null')) || !e.data || e.data.protocol!==protocol) return;
    const upstream=(e.source===window.parent && window.parent!==window) || (e.source && e.source===window.opener);
    if(e.data.type==='hello' && paired.has(e.source)) tell(e.source,'story',record());
    if(e.data.type==='story' && upstream && !project) incoming(e.data.record);
  });
  // Explicitly pairing a preview also works when the browser isolates file:// storage by path.
  if(window.parent!==window) tell(window.parent,'hello');
  if(window.opener) tell(window.opener,'hello');
  function newStamp() {
    const time=Math.max(Date.now(),(Number(stamp.split(':')[0])||0)+1);
    return time+':'+author;
  }
  async function readProject(first=false) {
    if(!['http:','https:'].includes(location.protocol) || busy || pollInFlight) return;
    pollInFlight=true;
    const previous=etag;
    try {
      const response=await fetch(endpoint,{cache:'no-store',headers:previous?{'If-None-Match':previous}:{}});
      if(response.status===304 || !response.ok || response.headers.get('X-Voyage-Project')!=='1') return;
      const next=await response.json();
      if(!busy && etag===previous && !errorsFor(next).length) {
        project=true; etag=response.headers.get('ETag')||'';stamp=newStamp();
        accept(next);sendToChildren();
      }
    } catch { /* ordinary static hosts have no project endpoint */ }
    finally {pollInFlight=false;}
    if(first && project) window.setInterval(()=>{if(!document.hidden)readProject();},1200);
  }
  const ready=readProject(true);
  window.addEventListener('focus',()=>{if(project)readProject();});
  document.addEventListener('visibilitychange',()=>{if(project && !document.hidden)readProject();});
  async function publish(story) {
    const errors=errorsFor(story);
    if(errors.length) throw new Error(errors.slice(0,5).join('\n'));
    // Detach the form model before an asynchronous write can yield.
    const copy=clone(story);
    await ready;
    if(busy) throw new Error('正在发布，请稍候。');
    busy=true;
    try {
      if(project) {
        const response=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':etag},body:JSON.stringify(copy)});
        if(response.status===412) throw new Error('项目文件已有更新。请先导出本地草稿，再载入已发布版本核对。');
        if(!response.ok) throw new Error('写入项目失败：'+(await response.text()).slice(0,240));
        etag=response.headers.get('ETag')||''; stamp=newStamp();accept(copy);publishNotice();
        channel?.postMessage({projectChanged:true});
        return {persisted:true,scope:'project'};
      }
      stamp=newStamp();accept(copy);
      const message=record();let persisted=false;
      try {localStorage.setItem(key,JSON.stringify(message));persisted=true;}catch{}
      channel?.postMessage(message);publishNotice();
      return {persisted,scope:persisted?'browser':'session'};
    } finally {busy=false;}
  }
  channel?.addEventListener('message',e=>{if(project && e.data?.projectChanged)readProject();});
  window.VoyageLive=Object.freeze({
    get:()=>current, subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},
    publish,ready,mode:()=>project?'project':'browser',
    connect:child=>{
      if(!child || child===window) return;
      paired.add(child);
      // An initial, unpublished default should also replace a stale preview.
      if(!stamp)stamp=newStamp();
      tell(child,'story',record());
    }
  });
})();
