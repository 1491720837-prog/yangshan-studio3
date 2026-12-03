/* A reversible painted timeline. The camera and every moving part use the same
   stage coordinates as the source plates, including on extra-wide phones. */
(() => {
  'use strict';
  const width=900, height=507;
  const sources={
    port:'assets/port-paint.webp', ship:'assets/ship-scene.jpg',
    watch:'assets/watch-scene.webp', map:'assets/route-scene.jpg', works:'assets/receipt-scene.webp'
  };
  const mounted=new WeakMap();
  let sequence=0;
  const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,n));
  const mix=(from,to,t)=>from+(to-from)*t;
  const progress=(v,a,b)=>clamp((v-a)/(b-a));
  const ease=t=>t*t*(3-2*t);
  const fade=(v,a,b)=>ease(progress(v,a,b));
  const round=n=>Number(n.toFixed(3));
  function between(points,v){
    const j=points.findIndex(p=>p[0]>v);
    if(j<0)return points[points.length-1].slice(1);
    if(j===0)return points[0].slice(1);
    const a=points[j-1],b=points[j],f=ease(progress(v,a[0],b[0]));
    return a.slice(1).map((n,i)=>mix(n,b[i+1],f));
  }

  // Values are [progress, magnification, camera centre x, camera centre y].
  const cameras={
    port:[[0,1.015,450,250],[16,1.19,475,274],[31,1.36,425,246],[39,1.34,414,246]],
    ship:[[31,1.18,425,273],[43,1.09,451,261],[52,1.08,445,261],[61,1.13,478,260]],
    watch:[[51,1.085,436,256],[61,1.025,450,253],[65,1.08,438,259],[70,1.12,420,256]],
    map:[[64,1.16,441,285],[70,1.05,450,259],[83,1.13,438,267],[94,1.22,489,284],[99,1.18,488,277]],
    works:[[95,1.14,487,269],[100,1.005,450,253.5]]
  };
  const stops=[
    [0,'洋山四期 · 临窗调度台'],[15,'堆场 · 导引车接箱'],[27,'岸桥 · 出口箱跨过船舷'],
    [37,'海川号 · 甲板交接'],[54,'接驳港 · 夜班电台'],[66,'清晨 · 接驳班次复航'],
    [79,'海图 · 航线确认'],[89,'支线 · 到达收货港'],[97,'机修车间 · 水泵签收']
  ];
  function caption(value){
    let result=stops[0][1];
    for(const [at,label] of stops){if(at>value)break;result=label;}
    return result;
  }
  function mount(el){
    if(!el)return;
    if(mounted.has(el))return mounted.get(el);
    const id='maritime-'+(++sequence)+'-';
    const use=(key,attrs='')=>'<use href="#'+id+key+'" '+attrs+'/>';
    const plate=(key,content)=>'<g data-plate="'+key+'"><g data-camera="'+key+'">'+use('image-'+key)+content+'</g></g>';
    const defs=Object.entries(sources).map(([name,uri])=>'<image id="'+id+'image-'+name+'" href="'+uri+'" width="900" height="507" preserveAspectRatio="none"/>').join('');
    const port=plate('port',
      '<g clip-path="url(#'+id+'clean-sky)">'+use('image-port','transform="translate(287 0)"')+'</g>'+
      '<g clip-path="url(#'+id+'old-trolley)">'+use('image-port','transform="translate(39 -0.5)"')+'</g>'+
      '<g data-part="cart">'+use('image-port','clip-path="url(#'+id+'cart-mask)"')+'</g>'+
      '<g data-part="haul"><g clip-path="url(#'+id+'old-trolley)">'+use('image-port')+'</g>'+
      '<g data-part="rope" stroke="#746844" stroke-width=".62" fill="none" opacity=".82">'+
      [447.8,452.8,461.8,469.2].map(x=>'<path d="M'+x+' 196.4V240"/>').join('')+'</g>'+
      '<g data-part="slung"><g clip-path="url(#'+id+'spreader)">'+use('image-port')+'</g>'+
      '<g clip-path="url(#'+id+'metal-box)">'+use('image-port','filter="url(#'+id+'orange-ink)"')+'</g></g></g>');
    const ship=plate('ship',
      '<g data-part="sea" fill="none" stroke="#e9dfb3" stroke-width="1" stroke-linecap="round">'+
      '<path d="M53 285q12-2 25 0m4-3h10m34 4q14-2 27-1m266-23 12-1m87-13 8-1m-4 4 10 1"/></g>'+
      '<g data-part="lamp-ship"><circle cx="839" cy="158" r="9" fill="url(#'+id+'amber)"/></g>');
    const watch=plate('watch',
      '<g data-part="signal"><circle cx="288" cy="282" r="5.5" fill="url(#'+id+'signal)"/><circle cx="201" cy="183" r="35" fill="url(#'+id+'amber)"/></g>');
    const direct='M150 268 C277 245 504 344 655 355';
    const transfer='M150 268 C245 268 262 324 379 326 S511 308 563 333 Q596 346 655 355';
    const map=plate('map',
      '<g data-part="map-ink" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
      '<path data-part="direct" d="'+direct+'" pathLength="1" stroke="#235e55" stroke-width="2.7"/>'+
      '<path data-part="transfer" d="'+transfer+'" pathLength="1" stroke="#bb4e2d" stroke-width="2.7"/>'+
      '<g data-part="ship-marker"><circle r="6" fill="#f2ddb2" stroke="#815334" stroke-width=".9"/><circle r="2.8" fill="#ac4b2d"/></g></g>');
    const works=plate('works','');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 '+width+' '+height);
    svg.setAttribute('preserveAspectRatio','xMidYMid slice');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('class','painted-film');
    svg.innerHTML='<defs>'+defs+
      '<clipPath id="'+id+'clean-sky"><path d="M445 196h27v42h-27z M433 237h49v38h-49z"/></clipPath>'+
      '<clipPath id="'+id+'old-trolley"><path d="M445.2 187.2l28-.9v10.8l-26.4-.9z"/></clipPath>'+
      '<clipPath id="'+id+'spreader"><path d="M436.6 251.8v-3.6l3.7-2.2 6.5-.3 1.4-2.2-.6-4.4 1.2-1.8 18.9.6 1.9 2-.1 4.2 1.2 2.7 6.1 1.9 2.6 2.4v3.5z"/></clipPath>'+
      '<clipPath id="'+id+'metal-box"><path d="M436.6 252.1l20-.1 22.1 3.1.4 17.8-23.8.4-18.7-1.8z"/></clipPath>'+
      '<clipPath id="'+id+'cart-mask"><path d="M393.1 354l31.4-2 39.7-2v22.4l5.1 1.4-.7 8.2-3.6 1.7-1.4 4.5-2.1 1.1-2.1-.3-.7-3-20.8 4-1.1 3.4-2.2 1-2-.5-.9-2.3-22.9-.5-1.7 2-4.6.2-3-2.3-5.4.3-2.6 2-4.4-.5-1.1-2.1-4.3-1 .4-7.6 9-2.1z"/></clipPath>'+
      '<filter id="'+id+'orange-ink" color-interpolation-filters="sRGB"><feColorMatrix values=".77 .62 .15 0 .14  .20 .63 .02 0 .015  .09 .18 .24 0 .01  0 0 0 1 0"/></filter>'+
      '<radialGradient id="'+id+'amber"><stop stop-color="#ffd78b" stop-opacity=".8"/><stop offset=".35" stop-color="#e6a34a" stop-opacity=".28"/><stop offset="1" stop-color="#ffd78b" stop-opacity="0"/></radialGradient>'+
      '<radialGradient id="'+id+'signal"><stop stop-color="#e7ffb0"/><stop offset=".32" stop-color="#c9e985" stop-opacity=".7"/><stop offset="1" stop-color="#bbdc77" stop-opacity="0"/></radialGradient></defs>'+
      port+ship+watch+map+works;
    el.replaceChildren(svg);
    const parts=Object.fromEntries([...svg.querySelectorAll('[data-part]')].map(n=>[n.dataset.part,n]));
    const plates=Object.fromEntries([...svg.querySelectorAll('[data-plate]')].map(n=>[n.dataset.plate,n]));
    const lenses=Object.fromEntries([...svg.querySelectorAll('[data-camera]')].map(n=>[n.dataset.camera,n]));
    const lengths={direct:parts.direct.getTotalLength(),transfer:parts.transfer.getTotalLength()};
    const state={parts,plates,lenses,lengths};
    mounted.set(el,state);update(el,0);
    return state;
  }
  function update(el,value,route=''){
    if(!el)return;
    const {parts:p,plates,lenses,lengths}=mounted.get(el)||mount(el);
    const v=clamp(Number(value)||0,0,100);
    // Dissolves lie strictly between narrative stops. Every resting frame is a
    // fully opaque plate, even with motion reduction or a hand-scrubbed replay.
    const transitions=[fade(v,32,39),fade(v,51,57),fade(v,63,69),fade(v,94.5,98)];
    const visibility=[1-transitions[0],transitions[0]*(1-transitions[1]),transitions[1]*(1-transitions[2]),transitions[2]*(1-transitions[3]),transitions[3]];
    Object.keys(sources).forEach((key,i)=>{
      const plate=plates[key], amount=visibility[i];
      plate.style.display=amount===0?'none':'';
      if(!amount)return;
      // Later plates cover earlier ones. Keep the underlying plate opaque
      // during a dissolve so that the theatre background never shows through.
      plate.style.opacity=String(i===0 || transitions[i-1]===1?1:round(transitions[i-1]));
      const [z,x,y]=between(cameras[key],v);
      lenses[key].setAttribute('transform','translate('+round(width/2-z*x)+' '+round(height/2-z*y)+') scale('+round(z)+')');
    });
    if(visibility[0]){
      const [x,y,s]=between([[0,601,357,.45],[16,530,373,.65],[31,479,389,.78]],v);
      p.cart.setAttribute('transform','translate('+round(x)+' '+round(y)+') scale('+round(s)+') translate(-426 -393)');
      p.cart.style.opacity=String(1-fade(v,23,31));
      const [dx,dy]=between([[0,0,0],[9,0,-7],[16,0,-18],[24,-75,-18],[27,-105,-16],[31,-105,4]],v);
      p.haul.setAttribute('transform','translate('+round(dx)+' 0)');
      p.rope.setAttribute('transform','translate(0 196.4) scale(1 '+round((43.6+dy)/43.6)+') translate(0 -196.4)');
      p.slung.setAttribute('transform','translate(0 '+round(dy)+')');
    }
    if(visibility[1]){
      p.sea.setAttribute('transform','translate('+round((v-32)*.45)+' 0)');
      p.sea.style.opacity=String(round(.24+.16*Math.cos(v*.6)));
      p['lamp-ship'].style.opacity=String(round(.22+.2*Math.sin(v*.3)));
    }
    if(visibility[2])p.signal.style.opacity=String(round(.58+.35*Math.cos((v-54)*1.05)));
    if(visibility[3]){
      const ink=fade(v,67,71);
      p['map-ink'].style.opacity=String(ink);
      const cut=route==='direct'||route==='transfer', path=route==='transfer'?'transfer':'direct';
      const travelled=fade(v,73,94);
      for(const key of ['direct','transfer']){
        const line=p[key],active=cut && key===path && v>=74;
        const reveal=active?Math.max(.02,travelled):fade(v,67,83);
        line.style.strokeDasharray=(reveal || .0001)+' 1';
        line.style.opacity=String(active?.9:cut && v>=74?.14:.4);
        line.setAttribute('stroke-width',active?'3.1':'2');
      }
      const segment=p[path].getPointAtLength(travelled*lengths[path]);
      p['ship-marker'].setAttribute('transform','translate('+round(segment.x)+' '+round(segment.y)+')');
      p['ship-marker'].style.opacity=String(cut?1-fade(v,93,94)*.4:0);
    }
    el.setAttribute('aria-label',caption(v));
  }
  window.YangshanPainting=Object.freeze({mount,update,caption});
})();