/* The same print assets are used on the water, in the guide and on the chart. */
(() => {
  'use strict';
  const artDirectory = new URL('art/', document.currentScript.src);
  const asset = name => new URL(name, artDirectory).href;
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const tau = Math.PI * 2;
  const colors = { ink:'#244840', cream:'#faefd2', rust:'#ad4f32' };
  const ports = {
    yangshan: [122.1,30.62], busan: [129.055,35.09],
    yokohama: [139.68,35.45], singapore: [103.82,1.22]
  };
  const names = { yangshan:'洋山港', busan:'釜山', yokohama:'横滨', singapore:'新加坡' };
  const labelSettings = {
    yangshan:[-16,5,'end'], busan:[-9,-20,'end'],
    yokohama:[20,-6,'start'], singapore:[21,7,'start']
  };
  const itineraries = {
    busan: [[123.6,30.95],[125.95,32.15],[128.2,33.5],[129.05,34.32]],
    yokohama: [[123.8,29.9],[128.6,29.65],[131.3,30.25],[134.5,31.9],[137.6,33.25],[139.6,34.53],[139.78,35.1]],
    singapore: [[122.7,29.25],[122.2,27.7],[120.55,25.45],[119.25,23.8],[117.55,21.5],[114.65,17.5],[111.8,13.9],[110.2,10.1],[106.8,5.6],[104.4,2.2],[104.25,1.48],[104.0,1.23]]
  };
  const weather = {
    singapore: { tint:'#7caa87', seconds:60 },
    yokohama: { tint:'#769aa2', seconds:120 },
    busan: { tint:'#606b87', seconds:180 }
  };
  const hazardName = { reef:'暗礁', wave:'白浪', whirlpool:'旋涡', current:'顺流' };
  const hazardFiles = {reef:'reef.svg',wave:'wave.svg',whirlpool:'whirlpool.svg',current:'current.svg'};
  const resolveRoute = r => ({sg:'singapore',sin:'singapore',jp:'yokohama',yok:'yokohama',kr:'busan',pus:'busan'})[r] || r;
  function project([longitude, latitude]) {
    return [(longitude - 98) / 49 * 800, (41 - latitude) / 43 * 540];
  }
  function routePath(route) {
    const points = [ports.yangshan, ...itineraries[route], ports[route]].map(project);
    const point = ([x,y]) => x.toFixed(2) + ' ' + y.toFixed(2);
    let d='M'+point(points[0]);
    for(let i=1;i<points.length-1;i++){
      const mid=points[i].map((n,j)=>(n+points[i+1][j])/2);
      d+=' Q'+point(points[i])+' '+point(mid);
    }
    return d+' T'+point(points[points.length-1]);
  }
  const maps = new WeakMap();
  function map(host, routeId, onSelect) {
    if(!host) return;
    let plate=maps.get(host);
    if(!plate){
      const svgNS='http://www.w3.org/2000/svg';
      const svg=host.namespaceURI===svgNS?host:document.createElementNS(svgNS,'svg');
      svg.setAttribute('viewBox','0 0 800 540');
      svg.setAttribute('preserveAspectRatio','xMidYMid meet');
      svg.setAttribute('aria-label','从洋山港出发的三条航线，可选择目的港');
      svg.setAttribute('role','group');
      svg.style.cssText='display:block;width:100%;height:100%;min-width:0;min-height:0;grid-area:1 / 1;position:relative;overflow:hidden';
      svg.innerHTML=`<style>
        .voyage-port{cursor:pointer;outline:none}
        .voyage-port .port-ring{stroke:#335d51;stroke-width:2;fill:#f7edce}
        .voyage-port .port-dot{fill:#456a56}
        .voyage-port[aria-pressed="true"] .port-ring,.voyage-port:focus-visible .port-ring{stroke:#984a31;stroke-width:3}
        .voyage-port[aria-pressed="true"] .port-dot{fill:#a7452c}
        .voyage-port .port-halo{fill:#efae65;opacity:0}
        .voyage-port[aria-pressed="true"] .port-halo{opacity:.39}
        .voyage-port:focus-visible text{text-decoration:underline}
        .voyage-port text,.voyage-home text{font:700 24px "Microsoft YaHei","PingFang SC",sans-serif;fill:#29483c;paint-order:stroke;stroke:#f2ebd2;stroke-width:5;stroke-linejoin:round}
        .voyage-port[aria-pressed="true"] text{fill:#83381e}
        @media(max-width:600px){.voyage-port text,.voyage-home text{font-size:30px}}
      </style>
        <g class="chart-routes" fill="none" stroke-linecap="round" stroke-linejoin="round"></g>
        <g class="chart-ports"></g>`;
      // The base chart and the geographic overlay share a box and a contain
      // transformation. An ordinary HTML image also works in local file mode.
      if(host!==svg){
        const base=new Image();
        base.alt='';base.setAttribute('aria-hidden','true');
        base.style.cssText='display:block;width:100%;height:100%;min-width:0;min-height:0;grid-area:1 / 1;object-fit:contain;pointer-events:none';
        base.src=asset('east-asia-chart.svg');
        host.style.display='grid';host.style.gridTemplate='minmax(0,1fr) / minmax(0,1fr)';
        host.style.background='#bdcfbb';host.replaceChildren(base,svg);
      } else {
        const image=document.createElementNS(svgNS,'image');
        image.setAttribute('width','800');image.setAttribute('height','540');
        image.setAttribute('href',asset('east-asia-chart.svg'));svg.prepend(image);
      }
      const lines=svg.querySelector('.chart-routes'), marks=svg.querySelector('.chart-ports');
      const routeNodes={},portNodes={};
      const paths=Object.keys(itineraries);
      for(const id of paths){
        const group=document.createElementNS(svgNS,'g');
        const d=routePath(id);
        group.innerHTML=`<path d="${d}" stroke="#f7e4b5" stroke-width="6" opacity=".64"/><path d="${d}" stroke-width="3"/>`;
        lines.appendChild(group); routeNodes[id]=group;
      }
      plate={svg,routeNodes,portNodes,lines,select:null};
      for(const id of ['yangshan',...paths]){
        const group=document.createElementNS(svgNS,'g');
        const [x,y]=project(ports[id]),[dx,dy,align]=labelSettings[id];
        group.setAttribute('transform',`translate(${x} ${y})`);
        group.setAttribute('class',id==='yangshan'?'voyage-home':'voyage-port');
        const symbol=id==='yangshan'
          ? '<path d="M0 -11 11 0 0 11 -11 0Z" fill="#224b3c" stroke="#f7ebca" stroke-width="3"/><path d="M-3 0h6M0-3v6" stroke="#fff0c8" stroke-width="1.7"/>'
          : '<circle class="port-halo" r="17"/><circle class="port-ring" r="9"/><circle class="port-dot" r="4.4"/>';
        group.innerHTML=`<circle r="38" fill="transparent"/>${symbol}<text x="${dx}" y="${dy}" text-anchor="${align}">${names[id]}</text>`;
        if(id!=='yangshan'){
          group.setAttribute('role','button');
          group.setAttribute('tabindex','0');
          group.setAttribute('data-port',id);
          group.setAttribute('aria-label','选择'+names[id]+'航线');
          group.addEventListener('click',()=>plate.select?.(id));
          group.addEventListener('keydown',e=>{
            if(e.key!=='Enter'&&e.key!==' ')return;
            e.preventDefault();plate.select?.(id);
            if(!group.isConnected)document.querySelector('.voyage-port[data-port="'+id+'"]')?.focus({preventScroll:true});
          });
          portNodes[id]=group;
        }
        marks.appendChild(group);
      }
      maps.set(host,plate);
    }
    plate.select=onSelect;
    const active=resolveRoute(routeId);
    for(const [id,group] of Object.entries(plate.routeNodes)){
      const isActive=id===active,stroke=group.lastElementChild;
      stroke.setAttribute('stroke',isActive?'#ab4b2b':'#517b70');
      stroke.setAttribute('stroke-width',isActive?'4.8':'2.6');
      stroke.setAttribute('stroke-dasharray',isActive?'none':'6 6');
      group.setAttribute('opacity',isActive?'1':'.8');
      plate.portNodes[id].setAttribute('aria-pressed',String(isActive));
    }
    if(plate.routeNodes[active])plate.lines.appendChild(plate.routeNodes[active]);
  }

  function create(canvas) {
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('当前浏览器无法显示航行画面。');
    let width=0,height=0,ratio=1,pending=0,destroyed=false,last=null;
    const images={};
    const files={ship:'freighter.webp',sea:'sea-print.webp',pilot:'pilot-boat.svg',
      singapore:'coast-singapore.svg',yokohama:'coast-yokohama.svg',busan:'coast-busan.svg',...hazardFiles};
    for(const [name,file] of Object.entries(files)){
      const image=new Image();
      image.onload=()=>requestPaint();
      image.src=asset(file); images[name]=image;
    }
    const loaded=(img)=>img?.complete&&img.naturalWidth>0;
    function requestPaint(){
      if(destroyed||pending||!last)return;
      pending=requestAnimationFrame(()=>{pending=0;if(!destroyed)draw(last);});
    }
    function resize(){
      if(destroyed)return;
      const box=canvas.getBoundingClientRect();
      if(!box.width || !box.height)return;
      width=box.width;height=box.height;
      ratio=Math.min(window.devicePixelRatio||1,2,2200/Math.max(width,height));
      const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
      if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
    }
    const observer=window.ResizeObserver?new ResizeObserver(()=>{resize();requestPaint();}):null;
    observer?.observe(canvas);
    const onResize=()=>{resize();requestPaint();};
    window.addEventListener('resize',onResize);
    resize();
    function laneSpacing(){return Math.min(width*.265,Math.max(height*.60,width*.17));}
    function shipY(){return height*(height>width*1.12?.755:.746);}
    function shipSize(){return Math.min(149,height*.24,laneSpacing()*1.22);}
    function laneAt(clientX){
      const box=canvas.getBoundingClientRect();
      if(!box.width)return 0;
      if(Math.abs(width-box.width)>1)resize();
      return clamp(Math.round((clientX-box.left-width/2)/laneSpacing()),-1,1);
    }
    function curveLine(build,stroke,lineWidth=1){
      ctx.beginPath();build(ctx);ctx.strokeStyle=stroke;ctx.lineWidth=lineWidth;ctx.stroke();
    }
    function sea(t,route){
      ctx.fillStyle='#6e9891';ctx.fillRect(0,0,width,height);
      const img=images.sea;
      if(loaded(img)){
        const scale=Math.max((width+12)/img.naturalWidth,(height+20)/img.naturalHeight);
        const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
        ctx.drawImage(img,(width-w)/2+Math.sin(t*.047)*4,(height-h)/2+Math.sin(t*.061)*8,w,h);
      }
      ctx.globalAlpha=route==='busan'?.18:.075;ctx.fillStyle=(weather[route]||weather.singapore).tint;ctx.fillRect(0,0,width,height);ctx.globalAlpha=1;
      const step=clamp(width/7,48,106),vertical=40;
      const tide=t*11;
      for(let row=-1;row<Math.ceil(height/vertical)+1;row++){
        const seq=row-Math.floor(tide/vertical),y=row*vertical+tide%vertical;
        for(let n=-1;n<Math.ceil(width/step)+1;n++){
          const phase=seq*3.17+n*6.89+.6;
          const x=n*step+Math.sin(phase*1.82)*step*.32,k=9+7*(1+Math.cos(phase)),a=.12+.09*Math.sin(t*.7+phase);
          curveLine(c=>{c.moveTo(x,y);c.quadraticCurveTo(x+k*.6,y-3.6,x+k,y-1.7)},'rgba(239,229,184,'+a+')',.9);
        }
      }
      const shade=ctx.createLinearGradient(0,0,width,0);
      shade.addColorStop(0,'rgba(34,62,57,.23)');shade.addColorStop(.24,'rgba(52,80,70,0)');
      shade.addColorStop(.76,'rgba(52,80,70,0)');shade.addColorStop(1,'rgba(34,62,57,.23)');
      ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
    }
    function lanes(t,spread,sy){
      ctx.save();ctx.lineCap='round';
      for(const div of [-1.5,-.5,.5,1.5]){
        const x=width/2+div*spread,outer=Math.abs(div)>1;
        ctx.setLineDash(outer?[2.3,12]:[9,12]);ctx.lineDashOffset=-t*14;
        curveLine(c=>{c.moveTo(width/2+div*spread*.84,-2);c.lineTo(x,sy);c.lineTo(width/2+div*spread*1.045,height+2)},
          outer?'rgba(240,231,195,.38)':'rgba(229,232,196,.55)',outer?1.05:1.25);
      }
      ctx.setLineDash([]);ctx.lineDashOffset=0;
      for(const s of [-1,1]){
        const x=width/2+s*1.51*spread;
        for(let i=-1;i<=Math.ceil(height/95);i++){
          const y=(t*18%95)+i*95,depth=clamp(y/sy,0,1.2),offset=(.84+depth*.16)*((x-width/2));
          ctx.save();ctx.translate(width/2+offset,y);
          ctx.fillStyle='rgba(231,219,176,.62)';ctx.beginPath();ctx.ellipse(0,0,2.3,1.5,0,0,tau);ctx.fill();ctx.restore();
        }
      }
      ctx.restore();
    }
    function fringes(t,spread,route){
      const margin=width/2-spread*1.5;
      const coast=images[route];
      if(loaded(coast) && margin>16){
        const cycle=(t+5)/22,step=Math.floor(cycle);
        const scale=Math.min(margin*.93,height*.30,118);
        const h=scale*214/150,y=lerp(-h,height+8,cycle-step);
        ctx.save();ctx.globalAlpha=.77;ctx.translate(step%2?width:0,y);
        if(step%2)ctx.scale(-1,1);
        ctx.drawImage(coast,0,0,scale,h);ctx.restore();
      }
      // An escort is outside the channel and passes once per chart segment.
      if(!loaded(images.pilot))return;
      if(margin<18)return;
      const side=Math.floor((t+7)/31)%2===0?-1:1;
      const phase=(t+7)%31/31;
      if(phase>.64)return;
      const len=Math.min(height*.105,margin*1.6,45);
      const y=lerp(-len,height+len,phase/.64),x=side<0?margin*.46:width-margin*.46;
      ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI+side*.11);ctx.globalAlpha=.84;
      curveLine(c=>{c.moveTo(-len*.12,len*.4);c.quadraticCurveTo(-len*.22,len*.62,-len*.3,len*.82);c.moveTo(len*.12,len*.4);c.lineTo(len*.27,len*.73)},'#d6d6ac',1.3);
      ctx.drawImage(images.pilot,-len*.22,-len*.5,len*.44,len);ctx.restore();
    }
    function wake(x,y,len,angle,t,steady,speed){
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      const plume=steady?.72:clamp(speed||1,.68,1.28),stern=len*.43;
      for(const side of [-1,1]){
        ctx.fillStyle='rgba(216,224,192,.40)';
        ctx.beginPath();ctx.moveTo(side*len*.115,stern);
        ctx.bezierCurveTo(side*len*.2,stern+len*.30,side*len*.37,stern+len*.69*plume,side*len*.57,stern+len*1.05*plume);
        ctx.bezierCurveTo(side*len*.35,stern+len*.88*plume,side*len*.18,stern+len*.3,side*len*.075,stern);ctx.fill();
        for(let k=0;k<8;k++){
          const phase=(k/8+t*.42)%1,wy=stern+phase*len*plume*.94,wx=side*len*(.09+.4*phase);
          curveLine(c=>{c.moveTo(wx,wy);c.quadraticCurveTo(wx+side*len*.028,wy+len*.05,wx+side*len*.06,wy+len*.09)},'rgba(248,240,202,'+(1-phase)*.72+')',1.6);
        }
      }
      ctx.restore();
    }
    function vessel(s,spread,sy,len,t){
      const x=width/2+clamp(s.position||0,-1.14,1.14)*spread;
      const angle=clamp(s.steer||0,-1,1)*.115+Math.sin(t*1.3)*.009;
      wake(x,sy,len,angle,t,s.steady,s.speed);
      ctx.save();ctx.translate(x,sy);ctx.rotate(angle);
      const ship=images.ship;
      if(loaded(ship)){
        const w=len*ship.naturalWidth/ship.naturalHeight*1.13;
        ctx.shadowColor='rgba(20,50,45,.57)';ctx.shadowBlur=3;ctx.shadowOffsetX=2;ctx.shadowOffsetY=2;
        ctx.drawImage(ship,-w/2,-len/2,w,len);
      }else{
        ctx.fillStyle='#c9a06a';ctx.strokeStyle=colors.ink;ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(0,-len*.5);ctx.quadraticCurveTo(len*.17,-len*.38,len*.15,len*.4);
        ctx.lineTo(len*.09,len*.5);ctx.lineTo(-len*.09,len*.5);ctx.quadraticCurveTo(-len*.21,len*.20,-len*.14,-len*.27);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.fillStyle=colors.rust;ctx.fillRect(-len*.1,-len*.23,len*.2,len*.42);
      }
      ctx.restore();
      if(s.impact && Number.isFinite(s.impact.age) && s.impact.age>=0 && s.impact.age<.8){
        const u=s.impact.age/.8;
        ctx.save();ctx.strokeStyle=s.impact.type==='current'?'rgba(224,245,187,'+(1-u)+')':'rgba(253,191,137,'+(1-u)+')';
        ctx.lineWidth=lerp(3,.8,u);ctx.beginPath();ctx.ellipse(x,sy+len*.1,len*(.27+u*.61),len*(.14+u*.3),0,0,tau);ctx.stroke();ctx.restore();
      }
    }
    function obstacle(e,s,spread,sy,t){
      const type=e.type,approach=e.approach;
      if(!hazardName[type]||!Number.isFinite(approach)||approach<0||approach>1.52)return;
      const u=clamp(approach,0,1.65),depth=.84+.16*u;
      const x=width/2+clamp(e.lane,-1,1)*spread*depth;
      const spawnY=Math.min(sy*.54,clamp(height*.15,65,90));
      const y=lerp(spawnY,sy,u);
      const w=Math.min(spread*.84,shipSize()*1.08,112)*(.77+.23*Math.min(1,u));
      const h=w*(type==='current'?.69:.79),img=images[type],safe=type==='current';
      ctx.save();ctx.translate(x,y);
      // The crossbar shows the actual range of a hit, even on wide phones
      // where the printed reef is much narrower than one lane.
      const span=spread*depth*(s.hitRadius??window.SAIL_CONFIG?.motion?.hitRadius??.52);
      const bed=ctx.createLinearGradient(0,-h*.24,0,h*.24);
      bed.addColorStop(0,'rgba(54,73,63,0)');
      bed.addColorStop(.52,safe?'rgba(196,219,154,.22)':'rgba(88,73,52,.18)');
      bed.addColorStop(1,'rgba(54,73,63,0)');
      ctx.fillStyle=bed;ctx.fillRect(-span,-h*.24,span*2,h*.48);
      curveLine(c=>{c.moveTo(-span+1,-4);c.lineTo(-span,1);c.lineTo(-w*.44,1);
        c.moveTo(w*.44,1);c.lineTo(span,1);c.lineTo(span-1,-4);},
        safe?'rgba(222,235,177,.8)':'rgba(234,204,156,.79)',1.3);
      ctx.beginPath();ctx.ellipse(0,h*.15,w*.54,h*.35,0,0,tau);
      ctx.fillStyle=safe?'rgba(178,218,157,.24)':'rgba(55,72,65,.17)';ctx.fill();
      ctx.strokeStyle=safe?'rgba(214,233,175,.67)':'rgba(233,200,151,.68)';ctx.lineWidth=1.3;ctx.setLineDash([4,4]);ctx.stroke();ctx.setLineDash([]);
      if(loaded(img)){
        ctx.save();
        if(type==='wave')ctx.rotate(Math.sin(t*2)*.035);
        if(type==='current')ctx.translate(0,Math.sin(t*3)*h*.027);
        ctx.drawImage(img,-w/2,-h/2,w,h);ctx.restore();
      }
      // A compact chart tab stays paired with its symbol throughout approach.
      const fs=clamp(Math.min(spread*.15,height*.041),10,15);
      ctx.font='700 '+fs+'px "Microsoft YaHei","PingFang SC",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const tw=ctx.measureText(hazardName[type]).width;
      const labelY=clamp(-h*.52,-y+fs*.72,-fs*.3);
      ctx.fillStyle=safe?'#27594e':'#504a3c';ctx.fillRect(-(tw+9)/2,labelY-fs*.70,tw+9,fs*1.4);
      ctx.fillStyle='#fff0ca';ctx.fillText(hazardName[type],0,labelY+fs*.03);
      ctx.restore();
    }
    function draw(state={}){
      if(destroyed)return;
      last=state;
      if(!width||!height)resize();
      if(!width||!height)return;
      ctx.setTransform(ratio,0,0,ratio,0,0);
      const route=resolveRoute(state.routeId),t=Math.max(0,state.elapsed||0);
      const seaTime=Number.isFinite(state.distance)?Math.max(0,state.distance):t;
      const spread=laneSpacing(),sy=shipY(),len=shipSize();
      sea(seaTime,route);lanes(seaTime,spread,sy);fringes(seaTime,spread,route);
      const events=state.events||[];
      for(const event of events)obstacle(event,state,spread,sy,t);
      vessel(state,spread,sy,len,t);
    }
    function destroy(){
      destroyed=true;if(pending)cancelAnimationFrame(pending);
      observer?.disconnect();window.removeEventListener('resize',onResize);
      for(const img of Object.values(images))img.onload=null;
    }
    return {draw,laneAt,destroy};
  }
  window.VoyageArt=Object.freeze({create,map});
})();
