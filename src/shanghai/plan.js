import {local,viewpoints} from './places.js';
import {planLamp} from './bund-show.js';
import {estuaryRoutes,planBirds} from '../estuary-flyways.js';

const places={bund:[121.4914,31.2400,3300],promenade:[121.4851,31.2397,1250],lujiazui:[121.5008,31.2379,2200],birdwater:[121.4898,31.2387,640],bridge:[121.4863,31.2443,1200],people:[121.4746,31.2307,1600],city:[121.4902,31.2395,25500]};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),angle=(x,y)=>Math.atan2(y,x);
function geom(records,line){
  const result=new Map();for(const item of records){
    const rings=line?[item.points]:item.rings;if(!rings?.[0]?.length)continue;
    const first=rings[0],i=Math.floor(first[0]/1100),j=Math.floor(first[1]/1100);
    const kind=line?(item.width>=15?2:item.width>=7?1:0):0,k=i+':'+j+':'+kind;
    let bucket=result.get(k);if(!bucket){bucket={path:new Path2D(),kind,x0:Infinity,z0:Infinity,x1:-Infinity,z1:-Infinity};result.set(k,bucket);}
    for(const r of rings){if(r.length<4)continue;bucket.path.moveTo(r[0],r[1]);for(let q=0;q<r.length;q+=2){
      if(q)bucket.path.lineTo(r[q],r[q+1]);bucket.x0=Math.min(bucket.x0,r[q]);bucket.x1=Math.max(bucket.x1,r[q]);bucket.z0=Math.min(bucket.z0,r[q+1]);bucket.z1=Math.max(bucket.z1,r[q+1]);
    }if(!line)bucket.path.closePath();}
  }return [...result.values()];
}
export function mountShanghaiPlan({canvas,container,geography:g,landmarks,onState=()=>{},onPick=()=>{},onFrame=()=>{}}){
  const ctx=canvas.getContext('2d',{alpha:false}),sites=landmarks.map(m=>{const [x,z]=local(g,m.lon,m.lat);return {...m,x,z};});
  const bands={terrain:geom(g.green),water:geom(g.water),buildings:geom(g.buildings),roads:geom(g.roads,true)};
  const river=g.routes?.filter(r=>/黄浦/.test(r.name||'')&&r.kind==='river').sort((a,b)=>b.points.length-a.points.length)[0],clockStart=18;
  const track=[];let length=0;
  if(river)for(let i=2;i<river.points.length;i+=2){const a=river.points.slice(i-2,i),b=river.points.slice(i,i+2),d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(Math.min(Math.hypot(...a),Math.hypot(...b))<4200&&d>1){track.push({a,b,d,s:length});length+=d;}}
  const layers={terrain:true,water:true,roads:true,buildings:true,trees:true,landmarks:true,boats:true,birds:true};
  const flights=estuaryRoutes('shanghai');
  let flags={ready:true,mode:'bund',selected:null,night:true,style:'material',tour:false,showPlaying:true,labels:true,motion:true,dragMode:'pan',layers,counts:{buildings:g.buildings.length,landmarks:sites.length}};
  let center=[0,0],extent=3300,bearing=0,active=false,raf=0,prev=0,time=0,show=clockStart,tween=null,dirty=true,w=0,h=0,step=0,tourTime=0;
  let pinPositions=[],pointers=new Map(),tap=null,drag=null,frameClock=-1;
  function state(){return {...flags,showTime:show,flying:!!tween,layers:{...layers}};}
  const notify=()=>onState(state());
  const scale=()=>Math.max(1,Math.min(w,h)*1.42)/extent;
  function screen(x,z){const dx=x-center[0],dy=z-center[1],c=Math.cos(bearing),s=Math.sin(bearing),k=scale();return [w*.5+(dx*c-dy*s)*k,h*.5+(dx*s+dy*c)*k];}
  function world(x,y){const px=(x-w*.5)/scale(),py=(y-h*.5)/scale(),c=Math.cos(bearing),s=Math.sin(bearing);return [center[0]+px*c+py*s,center[1]-px*s+py*c];}
  function constrain(){center[0]=clamp(center[0],g.bounds[0],g.bounds[2]);center[1]=clamp(center[1],g.bounds[1],g.bounds[3]);}
  function move(c,zoom,instant=false){const e=clamp(zoom,120,36000);tween=null;if(!active||instant){center=c;extent=e;}else tween={start:center.slice(),end:c,e0:extent,e1:e,t:0};dirty=true;notify();}
  function setMode(id,o={}){const v=viewpoints[id],p=places[id]||(v?.extent&&[v.aim[0],v.aim[1],v.extent]);if(!p)return;flags.selected=null;flags.mode=id;if(!o.automatic)flags.tour=false;move(local(g,p[0],p[1]),p[2],o.instant);}
  function focus(id,o={}){const m=sites.find(s=>s.id===id);if(!m)return;flags.mode='focus';flags.selected=id;layers.landmarks=true;if(!o.automatic)flags.tour=false;move([m.x,m.z],Math.max(460,(m.height||55)*2),o.instant);}
  function draw(){
    const dpi=canvas.width/w||1,k=scale(),c=Math.cos(bearing),s=Math.sin(bearing),night=flags.night&&flags.style!=='clay',white=flags.style==='clay';
    ctx.setTransform(dpi,0,0,dpi,0,0);ctx.fillStyle=white?'#e5e2d9':night?'#162732':'#dad8ca';ctx.fillRect(0,0,w,h);
    ctx.translate(w*.5,h*.5);ctx.rotate(bearing);ctx.scale(k,k);ctx.translate(-center[0],-center[1]);
    const [x0,z0,x1,z1]=g.bounds,R=Math.hypot(w,h)/(k*2)+200;
    if(g.orthophoto&&layers.terrain&&!white){ctx.globalAlpha=night?.24:.47;ctx.drawImage(g.orthophoto,x0,z0,x1-x0,z1-z0);ctx.globalAlpha=1;}
    function paint(which,color,line){
      if(!layers[which])return;ctx.fillStyle=color;ctx.strokeStyle=color;const chunks=bands[which];
      for(const b of chunks){if(b.x1<center[0]-R||b.x0>center[0]+R||b.z1<center[1]-R||b.z0>center[1]+R)continue;
        if(line){if(k<.055&&b.kind===0)continue;ctx.lineWidth=Math.max(.45/k,[2,6,12][b.kind]);ctx.globalAlpha=[.32,.57,.83][b.kind];ctx.stroke(b.path);}
        else{
          if(which==='buildings'&&night){const x=(b.x0+b.x1)*.5,z=(b.z0+b.z1)*.5;
            ctx.fillStyle=planLamp(x,z,show);
          }ctx.fill(b.path,'evenodd');}}ctx.globalAlpha=1;
    }
    if(layers.trees)paint('terrain',white?'#c3c7b7':night?'#28433a':'#91a58a');
    paint('buildings',white?'#c2beb0':night?'#354551':'#a5a393');paint('water',white?'#acb7bb':night?'#163e50':'#82a7a8');paint('roads',white?'#eeeae0':night?'#a99874':'#faf3d8',true);
    if(river&&layers.water){const p=river.points;ctx.beginPath();for(let i=0;i<p.length;i+=2)i?ctx.lineTo(p[i],p[i+1]):ctx.moveTo(p[i],p[i+1]);
      ctx.setLineDash([4/k,12/k]);ctx.lineDashOffset=-time*2/k;ctx.lineWidth=1/k;ctx.strokeStyle=night?'#86b1b747':'#e4f4e84a';ctx.stroke();ctx.setLineDash([]);}
    if(layers.boats&&length>0){for(let j=0;j<8;j++){const s=(time*(j%2?7:5)+length*(.045+j*.125))%length,v=track.find(q=>s<=q.s+q.d);if(!v)continue;
      const f=(s-v.s)/v.d,dx=(v.b[0]-v.a[0])/v.d,dz=(v.b[1]-v.a[1])/v.d,boat=Math.max(17,3/k);
      ctx.save();ctx.translate(v.a[0]+dx*v.d*f,v.a[1]+dz*v.d*f);ctx.rotate(Math.atan2(dz,dx));ctx.fillStyle=night?'#efc984':'#f7ebd2';
      ctx.beginPath();ctx.moveTo(boat*.65,0);ctx.lineTo(0,-boat*.19);ctx.lineTo(-boat*.5,-boat*.15);ctx.lineTo(-boat*.5,boat*.15);ctx.lineTo(0,boat*.19);ctx.closePath();ctx.fill();ctx.restore();}}
    if(layers.birds)planBirds(ctx,flights,time,k,night);
    ctx.setTransform(dpi,0,0,dpi,0,0);pinPositions=[];
    const labels=[],priority=sites.slice().sort((a,b)=>(b.id===flags.selected)-(a.id===flags.selected));
    if(layers.landmarks)for(const m of priority){const [x,y]=screen(m.x,m.z);if(x<4||x>w-4||y<4||y>h-4)continue;
      ctx.beginPath();ctx.arc(x,y,m.id===flags.selected?6:4,0,Math.PI*2);ctx.fillStyle=night?'#f3c681':'#854c2f';ctx.fill();ctx.strokeStyle=night?'#263a49':'#fff7df';ctx.lineWidth=2;ctx.stroke();pinPositions.push([x,y,m.id]);
      if(!flags.labels)continue;ctx.font='600 12px "Microsoft YaHei", sans-serif';const len=ctx.measureText(m.name).width;
      const loc=[[9,2],[-len-10,2],[-len*.5,-15],[-len*.5,19]].map(([dx,dy])=>[x+dx,y+dy]);
      for(const [px,py] of loc){const box=[px-4,py-10,px+len+4,py+7];if(box[0]<0||box[2]>w||box[1]<0||box[3]>h||labels.some(a=>a[0]<box[2]+3&&a[2]>box[0]-3&&a[1]<box[3]+2&&a[3]>box[1]-2))continue;
        labels.push(box);ctx.fillStyle=night?'#152934ed':'#f5f0dfed';ctx.fillRect(box[0],box[1],box[2]-box[0],17);ctx.textBaseline='middle';ctx.fillStyle=night?'#ecdec7':'#3e4141';ctx.fillText(m.name,px,py-1);pinPositions.push([box[0],box[1],m.id,box[2],box[3]]);break;}
    }
  }
  function resize(){w=Math.max(1,container.clientWidth);h=Math.max(1,container.clientHeight);const dpi=Math.min(1.65,devicePixelRatio||1);canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi);dirty=true;}
  const obs=new ResizeObserver(resize);obs.observe(container);resize();
  function events(e){const rect=canvas.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top];}
  function hold(e){flags.tour=false;tween=null;canvas.setPointerCapture(e.pointerId);const p=events(e);pointers.set(e.pointerId,p);tap=pointers.size===1&&e.button===0?p:null;
    if(pointers.size>1){const [a,b]=[...pointers.values()];drag={pinch:true,k:Math.hypot(a[0]-b[0],a[1]-b[1]),angle:angle(b[0]-a[0],b[1]-a[1]),ext:extent,bearing,anchor:world((a[0]+b[0])/2,(a[1]+b[1])/2)};}
    else drag={p,anchor:world(...p),rotate:(flags.dragMode==='orbit')!==(e.button===2),bearing};notify();}
  function slide(e){if(!pointers.has(e.pointerId)||!drag)return;const p=events(e);pointers.set(e.pointerId,p);if(tap&&Math.hypot(tap[0]-p[0],tap[1]-p[1])>4)tap=null;
    if(drag.pinch&&pointers.size>=2){const [a,b]=[...pointers.values()];extent=clamp(drag.ext*drag.k/(Math.hypot(a[0]-b[0],a[1]-b[1])||1),120,36000);bearing=drag.bearing+angle(b[0]-a[0],b[1]-a[1])-drag.angle;
      const q=world((a[0]+b[0])/2,(a[1]+b[1])/2);center[0]+=drag.anchor[0]-q[0];center[1]+=drag.anchor[1]-q[1];}
    else if(!drag.pinch){if(drag.rotate)bearing=drag.bearing+(p[0]-drag.p[0])*.006;else{const q=world(...p);center[0]+=drag.anchor[0]-q[0];center[1]+=drag.anchor[1]-q[1];}}
    constrain();dirty=true;}
  function release(e){const p=events(e),up=e.type==='pointerup';if(tap&&up){const hit=pinPositions.find(a=>a.length===5?p[0]>=a[0]&&p[1]>=a[1]&&p[0]<=a[3]&&p[1]<=a[4]:Math.hypot(a[0]-p[0],a[1]-p[1])<=8);if(hit){focus(hit[2]);onPick(hit[2]);}}
    tap=null;pointers.delete(e.pointerId);const rest=[...pointers.values()][0];drag=rest?{p:rest,anchor:world(...rest),rotate:false,bearing}:null;}
  function wheel(e){e.preventDefault();tween=null;const p=events(e),a=world(...p);extent=clamp(extent*Math.exp(clamp(e.deltaY*.0018,-.58,.58)),120,36000);const b=world(...p);center[0]+=a[0]-b[0];center[1]+=a[1]-b[1];constrain();dirty=true;}
  const handlers={pointerdown:hold,pointermove:slide,pointerup:release,pointercancel:release,wheel,contextmenu:e=>e.preventDefault()};for(const [k,v] of Object.entries(handlers))canvas.addEventListener(k,v,{passive:false});
  function tick(t){if(!active)return;raf=requestAnimationFrame(tick);const elapsed=prev?(t-prev)/1000:0,dt=Math.min(.18,elapsed);prev=t;
    if(flags.motion){time+=dt;if(flags.showPlaying)show=(show+elapsed)%48;}
    if(tween){tween.t+=dt;const f=Math.min(1,tween.t/1.12),s=f*f*(3-2*f);center=tween.start.map((v,i)=>v+(tween.end[i]-v)*s);extent=tween.e0*(tween.e1/tween.e0)**s;dirty=true;if(f>=1){tween=null;notify();}}
    if(flags.tour){tourTime+=dt;if(tourTime>4.2){tourTime=0;focus(sites[step++%sites.length].id,{automatic:true});}}
    if(dirty||flags.motion&&t-frameClock>170){draw();dirty=false;frameClock=t;onFrame(show);}}
  function setActive(v){if(active===!!v)return;active=!!v;if(active){resize();prev=0;raf=requestAnimationFrame(tick);}else{cancelAnimationFrame(raf);pointers.clear();tap=null;drag=null;}}
  const api={state,setActive,setMode,focus,overview:o=>setMode('bund',o),setNight(v){flags.night=!!v;dirty=true;notify();},setStyle(v){flags.style=v;dirty=true;notify();},
    setMotion(v){flags.motion=!!v;notify();},playShow(v=true){flags.showPlaying=!!v;if(v)flags.motion=true;notify();},seekShow(v){show=((+v%48)+48)%48;dirty=true;onFrame(show);notify();},
    setLabels(v){flags.labels=!!v;dirty=true;notify();},setLayer(k,v){if(k in layers)layers[k]=!!v;dirty=true;notify();},setDragMode(m){flags.dragMode=m;notify();},
    setTour(v){flags.tour=!!v;tourTime=2.5;notify();},zoom(v){if(v>0)move(center.slice(),extent/v,true);},
    dispose(){setActive(false);obs.disconnect();for(const [k,v] of Object.entries(handlers))canvas.removeEventListener(k,v);}};
  setMode('bund',{instant:true});if(new URLSearchParams(location.search).has('capture'))window.shCapture={...api,camera:()=>({center:center.slice(),extent,bearing}),frame:()=>draw(),view:(id,o)=>setMode(id,{instant:true,...o}),landmark:(id,o)=>focus(id,{instant:true,...o}),counts:flags.counts};
  return api;
}

