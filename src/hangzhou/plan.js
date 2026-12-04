import {dragToolbar} from '../map-navigation.js';
// Offline plan view for devices without WebGL; all geometry shares the 3D map's metre grid.
import {regions,tourStops} from './regions.js';
import {hangzhouRoutes,sampleHangzhouLights,showTime} from './city-show.js';
import {estuaryRoutes,planBirds} from '../estuary-flyways.js';
export function mountPlan({canvas,geography:g,landmarks,container,onState,onPick,onFrame}){
  const ctx=canvas.getContext('2d'),layers={roads:true,trees:true,terrain:true,water:true,birds:true,landmarks:true,buildings:true};
  const flights=estuaryRoutes('hangzhou');
  const state={active:true,night:false,motion:true,tour:false,labels:true,selected:null,mode:'overview',style:'material',ready:true,layers,counts:g.counts};
  const byId=new Map(landmarks.map(m=>[m.id,m])),bounds=g.bounds;
  const water=new Path2D(),parks=new Path2D(),roads=new Map(),blocks=new Map(),nightBlocks=new Map(),channels=[0,0,0,0];
  function traced(path,flat,close){path.moveTo(flat[0],flat[1]);for(let i=2;i<flat.length;i+=2)path.lineTo(flat[i],flat[i+1]);if(close)path.closePath();}
  function batch(map,key){if(!map.has(key))map.set(key,new Path2D());return map.get(key);}
  for(const a of g.water)for(const r of a.rings)traced(water,r,true);
  for(const a of g.green)for(const r of a.rings)traced(parks,r,true);
  for(const a of g.roads)traced(batch(roads,a.bridge?'bridge':/motorway|trunk|primary/.test(a.kind)?'major':'street'),a.points,false);
  for(const a of g.buildings){
    const shade=Math.abs(Math.round(a.rings[0][0]*.04+a.rings[0][1]*.02+a.height*.08))%7;
    const bx=Math.floor(a.rings[0][0]/500),bz=Math.floor(a.rings[0][1]/500),key=[bx,bz,shade].join(',');
    if(!nightBlocks.has(key))nightBlocks.set(key,{x:(bx+.5)*500,z:(bz+.5)*500,shade,route:hangzhouRoutes((bx+.5)*500,(bz+.5)*500),path:new Path2D()});
    for(const r of a.rings){traced(batch(blocks,shade),r,true);traced(nightBlocks.get(key).path,r,true);}
  }
  let width=1,height=1,scale=1,x=0,z=0,raf=0,time=0,last=0,dirty=true,slow=0,cursor=0,nextStop=0;
  let score=0,showPlaying=true;
  let buttons=[],drag=null,moved=false,pinch=null;
  const fingers=new Map();let dragMode='pan',bearing=0;
  canvas.dataset.navigation='pan';const dragButtons=dragToolbar(document.getElementById('hz-navigation'),v=>{dragMode=v;canvas.dataset.navigation=v;});
  function unproject(dx,dy){const c=Math.cos(bearing),s=Math.sin(bearing);return [(c*dx+s*dy)/scale,(c*dy-s*dx)/scale];}
  function project(wx,wz){const c=Math.cos(bearing),s=Math.sin(bearing),dx=(wx-x)*scale,dy=(wz-z)*scale;
    return [width*.5+c*dx-s*dy,height*.55+s*dx+c*dy];}
  function frameCamera(){return {center:[x,z],bearing,scale};}
  let capture=null;
  if(new URLSearchParams(location.search).get('capture')==='1'){capture={camera:frameCamera};window.hzPlanCapture=capture;}
  const observer=new ResizeObserver(resize);observer.observe(container);
  function emit(){onState?.({...state,layers:{...layers}});dirty=true;schedule();}
  function resize(){const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
    const before=width;width=r.width;height=r.height;const dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    if(before<=1)frameMode('overview');dirty=true;schedule();}
  function fit(){x=(bounds[0]+bounds[2])/2;z=(bounds[1]+bounds[3])/2;scale=Math.min(width/(bounds[2]-bounds[0]),height/(bounds[3]-bounds[1]))*1.12;}
  function schedule(){if(state.active&&!document.hidden&&!raf)raf=requestAnimationFrame(draw);}
  function draw(t){raf=0;if(!state.active||document.hidden)return;
    const elapsed=last?t-last:0,dt=Math.min(120,elapsed);last=t;
    if(state.motion&&state.night&&showPlaying)score=showTime(score+elapsed/1000);
    if(state.motion)time+=dt/1000;
    if(state.tour){nextStop-=dt;if(nextStop<=0){
      const id=tourStops[cursor++%tourStops.length];if(byId.has(id))focus(id,true);else setMode(id,true);nextStop=3800;}}
    if(dirty||(state.motion&&t-slow>110)){
      slow=t;dirty=false;const d=canvas.width/width,n=state.night;
      ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle=n?'#1d302f':'#e1e3cf';ctx.fillRect(0,0,width,height);
      ctx.translate(width*.5,height*.55);ctx.rotate(bearing);ctx.scale(scale,scale);ctx.translate(-x,-z);
      if(g.orthophoto&&state.style!=='clay'){
        ctx.globalAlpha=n?.29:.69;ctx.drawImage(g.orthophoto,bounds[0],bounds[1],bounds[2]-bounds[0],bounds[3]-bounds[1]);ctx.globalAlpha=1;
      }
      if(layers.trees){ctx.fillStyle=n?'#254a3a':'#a8bd8d';ctx.fill(parks,'evenodd');}
      if(layers.water){ctx.fillStyle=n?'#163d4a':'#82b4af';ctx.fill(water,'evenodd');
        ctx.save();ctx.clip(water,'evenodd');ctx.lineWidth=.7/scale;ctx.strokeStyle=n?'#6ca9a866':'#bbd9cc88';ctx.beginPath();
        const step=106,shift=(time*10)%step;
        for(let j=bounds[1]-step+shift;j<bounds[3]+step;j+=step){
          let first=true;for(let i=bounds[0];i<=bounds[2]+80;i+=80){const h=j+Math.sin(i/325+j*.0012+time*.6)*9;if(first){ctx.moveTo(i,h);first=false;}else ctx.lineTo(i,h);}}
        ctx.stroke();ctx.restore();}
      if(layers.roads){for(const [kind,p] of roads){ctx.lineWidth=(kind==='bridge'?12:kind==='major'?10:3)+.45/scale;ctx.strokeStyle=n?(kind==='street'?'#405553':'#bb9763'):(kind==='street'?'#eeeadb':'#f2dab3');ctx.stroke(p);}}
      if(layers.buildings){
        if(n&&state.style!=='clay'){
          for(const b of nightBlocks.values()){
            const [px,py]=project(b.x,b.z);if(px< -700*scale||px>width+700*scale||py< -700*scale||py>height+700*scale)continue;
            const [blue,red,violet,gold]=sampleHangzhouLights(b.route,score,channels),gain=.63+.07*b.shade;
            const r=25+gain*(5*blue+151*red+78*violet+164*gold),g=36+gain*(152*blue+18*red+45*violet+91*gold),v=42+gain*(173*blue+37*red+148*violet+24*gold);
            ctx.fillStyle='rgb('+r+' '+g+' '+v+')';ctx.fill(b.path,'evenodd');
          }
        }else for(const [shade,p] of blocks){ctx.fillStyle=state.style==='clay'?(n?'#818887':'#f3f0e6'):`hsl(${31+shade*3} 12% ${58+shade*3}%)`;ctx.fill(p,'evenodd');}
      }
      if(layers.birds)planBirds(ctx,flights,time,scale,n);
      ctx.setTransform(d,0,0,d,0,0);buttons=[];ctx.font='600 13px "Microsoft YaHei", sans-serif';
      if(layers.landmarks)for(const m of landmarks){
        const [px,py]=project(m.x,m.z);
        if(px<0||py<0||px>width||py>height)continue;const picked=m.id===state.selected;
        ctx.beginPath();ctx.arc(px,py,picked?6:4,0,Math.PI*2);ctx.fillStyle=picked?'#b96639':n?'#c2ead9':'#15594c';ctx.fill();
        let right=px+9;if(state.labels){const l=ctx.measureText(m.name).width;right+=l+10;
          ctx.fillStyle=n?'#122d2ce8':'#fbfaeced';ctx.fillRect(px+7,py-12,l+10,22);ctx.fillStyle=n?'#ddf3e5':'#244e42';ctx.fillText(m.name,px+12,py+4);}
        buttons.push({m,px,py,right});}
    }
    onFrame?.(null,null,false,time,score,showPlaying&&state.motion);
    if(state.motion||state.tour)schedule();
  }
  function frameMode(mode){
    bearing=0;
    const region=regions.find(r=>r.id===mode);
    if(mode==='metro'){fit();return;}
    if(region){x=(region.lon-120.22)*96265;z=(30.235-region.lat)*110852;scale=Math.min(width,height)/(region.radius*1.45);return;}
    const landmark=byId.get(mode==='olympic'?'lotus':'sun');if(landmark){x=landmark.x;z=landmark.z;}
    if(mode==='overview'&&landmark&&byId.has('lotus')){x=(x+byId.get('lotus').x)/2;z=(z+byId.get('lotus').z)/2;}
    scale=Math.min(width,height)/(mode==='overview'?6600:3200);
  }
  function setMode(mode,touring=false){frameMode(mode);state.selected=null;state.mode=mode;state.tour=touring;emit();}
  function overview(){setMode('overview');}
  function focus(id,tour=false){const m=byId.get(id);if(!m)return;x=m.x;z=m.z;scale=Math.max(.26,Math.min(width,height)/1100);
    state.selected=id;state.mode='landmark';state.tour=tour;emit();}
  function zoom(factor){state.tour=false;scale=Math.max(.018,Math.min(5,scale*factor));dirty=true;emit();}
  canvas.onwheel=e=>{e.preventDefault();const r=canvas.getBoundingClientRect(),dx=e.clientX-r.left-width*.5,dy=e.clientY-r.top-height*.55;
    const a=unproject(dx,dy);zoom(e.deltaY<0?1.18:1/1.18);const b=unproject(dx,dy);x+=a[0]-b[0];z+=a[1]-b[1];};
  canvas.oncontextmenu=e=>e.preventDefault();
  function gesture(){
    if(fingers.size<2)return null;
    const [a,b]=fingers.values(),r=canvas.getBoundingClientRect();
    return {dx:(a[0]+b[0])*.5-r.left-width*.5,dz:(a[1]+b[1])*.5-r.top-height*.55,
      angle:Math.atan2(b[1]-a[1],b[0]-a[0]),distance:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))};
  }
  canvas.onpointerdown=e=>{
    const p=[e.clientX,e.clientY];fingers.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);
    if(fingers.size===1){drag={p,origin:p,orbit:dragMode==='pan'?e.button===2:e.button===0};moved=false;}else{pinch=gesture();moved=true;}
    if(state.tour){state.tour=false;emit();}
  };
  canvas.onpointermove=e=>{
    if(!fingers.has(e.pointerId))return;
    const p=[e.clientX,e.clientY];fingers.set(e.pointerId,p);
    if(fingers.size>1&&pinch){
      const next=gesture(),before=unproject(pinch.dx,pinch.dz);
      scale=Math.max(.018,Math.min(5,scale*next.distance/pinch.distance));bearing+=next.angle-pinch.angle;
      const after=unproject(next.dx,next.dz);x+=before[0]-after[0];z+=before[1]-after[1];pinch=next;
    }else if(drag){
      const dx=p[0]-drag.p[0],dz=p[1]-drag.p[1];
      if(Math.hypot(p[0]-drag.origin[0],p[1]-drag.origin[1])>4)moved=true;
      if(moved){if(drag.orbit)bearing+=dx*.007;else{const world=unproject(dx,dz);x-=world[0];z-=world[1];}drag.p=p;}
    }
    dirty=true;schedule();
  };
  function release(e){
    fingers.delete(e.pointerId);pinch=gesture();const p=fingers.values().next().value;drag=p?{p,origin:p,orbit:dragMode==='orbit'}:null;
  }
  canvas.onpointerup=e=>{if(!moved&&drag){const rect=canvas.getBoundingClientRect(),px=e.clientX-rect.left,py=e.clientY-rect.top;
    const hit=buttons.find(b=>px>b.px-10&&px<b.right&&Math.abs(py-b.py)<13);if(hit){focus(hit.m.id);onPick?.(hit.m.id);}}release(e);};
  canvas.onpointercancel=e=>{moved=true;release(e);};document.addEventListener('visibilitychange',schedule);
  resize();emit();
  return {state:()=>({...state,layers:{...layers}}),setActive(v){state.active=v;last=0;if(!v){cancelAnimationFrame(raf);raf=0;}else resize();},
    setTour(v){state.tour=v;cursor=0;nextStop=0;emit();},setLayer(k,v){if(k in layers)layers[k]=v;emit();},setMotion(v){state.motion=v;emit();},setNight(v){if(v&&!state.night){score=0;showPlaying=true;}state.night=v;emit();},setLabels(v){state.labels=v;emit();},
    seekShow(t){if(Number.isFinite(t)){score=showTime(t);emit();}},playShow(on){showPlaying=!!on;if(on)state.motion=true;emit();},
    setStyle(v){state.style=v;emit();},setMode,
    focusPoint(name,px,pz){x=px;z=pz;scale=Math.min(width,height)/1100;state.mode='place';state.selected=null;state.tour=false;emit();},
    focus,zoom,overview,dispose(){if(window.hzPlanCapture===capture)delete window.hzPlanCapture;dragButtons.dispose();cancelAnimationFrame(raf);observer.disconnect();document.removeEventListener('visibilitychange',schedule);}};
}
