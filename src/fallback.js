import {dragToolbar,dragFromLabels} from './map-navigation.js';
import detail from './fallback-geo.json';
import {installSceneMotion,showCameras} from './show-controls.js';
import {createPlanWater} from './plan-water.js';
import {createNightPlan} from './night-plan.js';
import {createPlanBuildingLight} from './plan-building-light.js';
import {drawPlanFlocks} from './plan-flocks.js';

const byId=id=>document.getElementById(id);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const reduced=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const niceDistance=meters=>meters>=1000?(meters/1000).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 公里':Math.round(meters).toLocaleString('zh-CN')+' 米';

function combinedPath(items, rings=false, close=false) {
  const path=new Path2D();
  for(const item of items||[])for(const pts of rings?item:[item]){
    if(!pts?.length)continue;
    path.moveTo(pts[0][0],pts[0][1]);
    for(let i=1;i<pts.length;i++)path.lineTo(pts[i][0],pts[i][1]);
    if(close)path.closePath();
  }
  return path;
}

const palettes={
  night:{desk:'#102130',grid:'#182c35',land:'#273339',water:'#0c293d',coast:'#488187',tree:'#243e38',woods:'#233a35',lawn:'#2d4239',park:'#283c37',pitch:'#35433b',paving:'#434849',line:'#ad9569',edge:'#635c51',block:'#555956',blockLine:'#798079',clay:'#777c77',mark:'#d8b97e',area:'#57767b'},
  day:{desk:'#e8ece6',grid:'#dce3db',land:'#e1e3cd',water:'#a3c5c7',coast:'#78a2a5',tree:'#8faa81',woods:'#afc49b',lawn:'#c7d2ac',park:'#cdd8b7',pitch:'#b8c99d',paving:'#dedbc8',line:'#fbf7e9',edge:'#b9b7a5',block:'#c1b9a5',blockLine:'#a79e8d',clay:'#f5f2e8',mark:'#086358',area:'#518372'},
  dusk:{desk:'#344441',grid:'#3e4e49',land:'#4f5546',water:'#385963',coast:'#6f9a9b',tree:'#4f715a',woods:'#526a52',lawn:'#63745b',park:'#62725b',pitch:'#6a795b',paving:'#6f695b',line:'#ac9e7b',edge:'#655d4e',block:'#92846f',blockLine:'#6b6254',clay:'#c3bca9',mark:'#f3bf76',area:'#8db7a6'}
};

import {viewpoints} from './viewpoints.js';
import {readSurfacePixels} from './surface-imagery.js';

export function createFallback(places, overview, atlasData={}) {
  const ui=window.MapUI, stage=byId('stage'),labels=byId('map-labels');
  // A canvas which previously acquired a WebGL context cannot acquire a 2D context.
  const original=byId('map-canvas');
  const canvas=original.cloneNode(false);
  original.replaceWith(canvas);
  canvas.setAttribute('aria-label','南山二维地图，拖动平移、滚轮缩放，可开启两点测距');
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('Canvas 2D unavailable');
  byId('help-input').textContent='二维地图中拖动平移，选择“环绕”、按住 Shift 或右键拖动可旋转，滚轮缩放。触屏可双指旋转或捏合。进入地标单体后，可左右拖动切换预渲染视角。';
  const state={view:'district',cx:0,cz:0,mpp:60,bearing:0,light:'day',style:'material',selected:null,
    layers:{buildings:true,landmarks:true,water:true,birds:true,terrain:true,imagery:true,vegetation:true,roads:true,labels:true,contours:false},
    angle:0,posterZoom:1,measure:false,points:[]};
  const control=new AbortController(), signal=control.signal;
  const listen=(el,evt,fn,opts={})=>el.addEventListener(evt,fn,{...opts,signal});
  const styles=document.createElement('style');
  styles.textContent=
    '.fb-mode{position:absolute;bottom:44px;left:var(--margin);z-index:4;padding:4px 8px;border-radius:5px;background:#f5f7efd9;border:1px solid #a9bdb2;color:#275749;font-size:10px;letter-spacing:.02em;pointer-events:none}.fb-label{position:absolute;transform:translate(-50%,-100%);display:flex;align-items:center;gap:5px;white-space:nowrap;font:600 11px/1.35 "Microsoft YaHei UI",sans-serif;padding:4px 7px;border-radius:6px;background:#fbfbf2ec;color:#28493c;border:1px solid #9ab19e;box-shadow:0 2px 6px #153a2c24}.fb-label:after{content:"";width:5px;height:5px;position:absolute;bottom:-4px;left:calc(50% - 3px);background:#e7efe1;border:1px solid #9ab19e;border-width:0 1px 1px 0;transform:rotate(45deg)}.fb-label.selected,.fb-label.selected:after{background:#075a4d;border-color:#075a4d;color:white}.fb-angles{position:absolute;left:50%;bottom:57px;transform:translateX(-50%);z-index:5;display:flex;align-items:center;gap:7px;background:var(--paper);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:3px 5px}.fb-angles button{width:28px;height:28px;border-radius:4px;font-size:18px}.fb-angles button:hover{background:var(--pale)}.fb-angles span{font-size:11px;color:var(--soft);white-space:nowrap}.immersive .fb-mode,.immersive .fb-angles{display:none}.button-soft[aria-pressed=true]{background:var(--pale);color:var(--accent);border-color:#95baaa}#stage[data-measuring=true] canvas{cursor:crosshair}@media(max-width:680px){.fb-mode{bottom:85px}.fb-angles{bottom:87px}.place-info:not([hidden])~.fb-mode{display:none}}';
  document.head.append(styles);
  const mode=document.createElement('div');mode.className='fb-mode';mode.textContent='二维地图 · WebGL 未启用';document.body.append(mode);
  const angles=document.createElement('div');angles.className='fb-angles';angles.hidden=true;
  const prev=document.createElement('button'),next=document.createElement('button'),number=document.createElement('span');
  prev.type=next.type='button';prev.textContent='‹';next.textContent='›';prev.setAttribute('aria-label','上一个角度');next.setAttribute('aria-label','下一个角度');
  angles.append(prev,number,next);document.body.append(angles);
  const d=overview||{},h=detail.houhai, far={
    boundary:combinedPath(d.boundary,true,true),roads:combinedPath(d.roads),minor:combinedPath(detail.minorRoads),
    sea:combinedPath(detail.sea,true,true),
    coast:combinedPath(d.coasts),water:combinedPath(d.water,false,true),woods:combinedPath(d.woods,false,true),blocks:combinedPath(d.blocks,false,true)
  };
  const near={};
  for(const k of ['water','sea','park','woods','lawn','pitch','track','paving','road','walk','roadbridge','footbridge','building','tower'])near[k]=combinedPath(h[k],true,true);
  const treeDots=new Path2D();
  for(const [x,z,r] of h.trees){treeDots.moveTo(x+r,z);treeDots.arc(x,z,r,0,Math.PI*2)}
  let renderId=0,w=1,ht=1,dpr=1,anchorX=0,anchorY=0,flight=0,tourTimer=0,tourStep=0,dead=false;
  const cached=document.createElement('canvas');
  let dirty=true,seconds=0;
  const nightPlan=createNightPlan(overview,places);
  let buildingLight=null;
  const drawWater=createPlanWater(ctx,near.water,far.sea,far.water);
  const schedule=()=>{if(!renderId&&!dead&&!document.hidden&&(document.documentElement.dataset.city||'shenzhen')==='shenzhen')renderId=requestAnimationFrame(draw)};
  const redraw=()=>{dirty=true;schedule()};
  const loadImage=url=>{const img=new Image();img.onload=redraw;if(url)img.src=url;return img};
  const relief=Object.fromEntries(Object.entries(detail.relief).map(([key,url])=>[key,loadImage(url)]));
  const satellite=readSurfacePixels();
  const imageTile=document.createElement('canvas');
  imageTile.width=satellite.w;imageTile.height=satellite.h;
  const {rgba}=satellite;
  imageTile.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer,rgba.byteOffset,rgba.byteLength),satellite.w,satellite.h),0,0);
  const poster=loadImage(detail.poster);
  const atlases=new Map(Object.entries(atlasData));
  function selectedAtlas(){
    const a=atlases.get(isolated);
    if(!a)return null;
    const skin=state.light==='night'&&state.style==='material'?'night':state.style;
    a.images??={};
    if(skin==='night'&&!a.images.night){
      for(const other of atlases.values())if(other!==a&&other.images?.night){
        other.images.night.onload=null;other.images.night.removeAttribute('src');delete other.images.night;
      }
    }
    a.images[skin]??=loadImage(a.getUri(skin));
    return {image:a.images[skin],cols:a.cols,rows:a.rows,night:skin==='night'};
  }
  let isolated='spring',orbitTimer=0;
  function setOrbit(on){clearInterval(orbitTimer);orbitTimer=on?setInterval(()=>changeAngle(1),800):0;ui.setOrbit(!!orbitTimer,true);}
  const countAngles=()=>{const a=atlases.get(isolated);return a?a.cols*a.rows:1};
  const markers=new Map();
  labels.replaceChildren();
  for(const p of places){
    const b=document.createElement('button');b.type='button';b.className='fb-label';b.textContent=p.id==='spring'?'春笋':p.name;b.title=p.name;b.dataset.place=p.id;
    listen(b,'click',()=>{if(!state.measure)focusPlace(p)});markers.set(p.id,b);labels.append(b);
  }
  ui.setPlaces(places);
  const watch=new ResizeObserver(()=>{size();redraw()});watch.observe(stage);
  function size(){
    const r=stage.getBoundingClientRect();
    w=Math.max(1,Math.round(r.width));ht=Math.max(1,Math.round(r.height));dpr=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(ht*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(ht*dpr)}
    const desktopIndex=(!byId('catalog-panel').hidden&&w>830&&!document.body.classList.contains('immersive'));
    anchorX=w/2+(desktopIndex?95:0);anchorY=ht/2+(ht>500?24:6);
  }
  function project(x,z){
    const c=Math.cos(state.bearing),s=Math.sin(state.bearing),dx=(x-state.cx)/state.mpp,dz=(z-state.cz)/state.mpp;
    return [anchorX+dx*c+dz*s,anchorY-dx*s+dz*c];
  }
  function unproject(x,y){
    const c=Math.cos(state.bearing),s=Math.sin(state.bearing),dx=(x-anchorX)*state.mpp,dy=(y-anchorY)*state.mpp;
    return [state.cx+dx*c-dy*s,state.cz+dx*s+dy*c];
  }
  function fill(path,color,rule='nonzero'){ctx.fillStyle=color;ctx.fill(path,rule)}
  function stroke(path,color,pixels){ctx.strokeStyle=color;ctx.lineWidth=pixels*state.mpp;ctx.stroke(path)}
  function drawMap(){
    const p=palettes[state.light],layers=state.layers,m=state.mpp;
    ctx.fillStyle=p.desk;ctx.fillRect(0,0,w,ht);
    ctx.save();ctx.translate(anchorX,anchorY);ctx.rotate(-state.bearing);ctx.scale(1/m,1/m);ctx.translate(-state.cx,-state.cz);
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.save();ctx.clip(far.boundary,'evenodd');fill(far.boundary,p.land,'evenodd');
    const [minX,minZ,maxX,maxZ]=detail.bounds;
    const terrain=relief[state.light];
    if(layers.terrain&&terrain?.complete&&terrain.naturalWidth)ctx.drawImage(terrain,minX,minZ,maxX-minX,maxZ-minZ);
    if(layers.vegetation)fill(far.woods,p.woods);
    if(layers.terrain&&layers.imagery){
      ctx.save();ctx.globalAlpha=state.light==='day'?.49:state.light==='night'?.10:.25;
      ctx.translate(satellite.x,-satellite.n);ctx.scale(1,-1);
      ctx.drawImage(imageTile,0,0,satellite.w*satellite.step,satellite.h*satellite.step);
      ctx.restore();
    }
    if(layers.contours&&relief.contours.complete&&relief.contours.naturalWidth)ctx.drawImage(relief.contours,minX,minZ,maxX-minX,maxZ-minZ);
    if(layers.water){const water=relief[state.light+'Water'];if(water?.complete&&water.naturalWidth)ctx.drawImage(water,minX,minZ,maxX-minX,maxZ-minZ);fill(far.sea,p.water,'evenodd');fill(far.water,p.water);stroke(far.coast,p.coast,1.1)}
    if(layers.buildings && m<29){fill(far.blocks,state.style==='clay'?p.clay:p.block);if(m<9)stroke(far.blocks,p.blockLine,.45)}
    if(layers.roads){
      if(m<22)stroke(far.minor,p.line,clamp(2.2/m,.55,1.15));
      stroke(far.roads,p.edge,clamp(9/m,1.05,4.4));stroke(far.roads,p.line,clamp(6/m,.68,3.3));
    }
    if(m<10){
      if(layers.vegetation)for(const key of ['park','woods','lawn','pitch','track'])fill(near[key],p[key]||p.paving,'evenodd');
      if(layers.water){fill(near.sea,p.water,'evenodd');fill(near.water,p.water,'evenodd');stroke(near.water,p.coast,.7)}
      fill(near.paving,p.paving,'evenodd');
      if(layers.roads)for(const key of ['walk','road','footbridge','roadbridge']){fill(near[key],p.line,'evenodd');if(m<3.8)stroke(near[key],p.edge,.5)}
      if(layers.buildings){fill(near.building,state.style==='clay'?p.clay:p.block,'evenodd');if(m<5)stroke(near.building,p.blockLine,.65);fill(near.tower,p.mark,'evenodd')}
      if(layers.vegetation&&m<4.5)fill(treeDots,p.tree);
    }
    ctx.restore();
    ctx.setLineDash([4*m,4*m]);stroke(far.boundary,p.area,1.15);ctx.setLineDash([]);
    if(state.points.length){
      ctx.lineWidth=2.6*m;ctx.strokeStyle=state.light==='day'?'#c04f23':'#ffb370';
      ctx.beginPath();state.points.forEach(([x,z],i)=>i?ctx.lineTo(x,z):ctx.moveTo(x,z));ctx.stroke();
      for(const [x,z] of state.points){ctx.beginPath();ctx.arc(x,z,4*m,0,Math.PI*2);ctx.fillStyle='#fff6df';ctx.fill();ctx.stroke()}
    }
    ctx.restore();
    setMarkerPositions();
    const nominal=75*m,step=10**Math.floor(Math.log10(nominal)),value=[1,2,5,10].map(k=>k*step).reduce((a,b)=>Math.abs(a-nominal)<=Math.abs(b-nominal)?a:b);
    ui.setScale(niceDistance(value),value/m);ui.setCompass(-state.bearing*180/Math.PI);
  }
  function setMarkerPositions(){
    const used=[];
    const obscurers=['.topbar','#catalog-panel','#settings-panel','#place-info','.tools','.view-switch'].map(s=>document.querySelector(s)).filter(el=>el&&!el.hidden&&getComputedStyle(el).display!=='none').map(el=>el.getBoundingClientRect());
    const priority=[...places].sort((a,b)=>Number(b.id===state.selected)-Number(a.id===state.selected));
    for(const p of priority){
      const marker=markers.get(p.id);
      if(!state.layers.labels||state.measure||(!state.layers.landmarks&&atlases.has(p.id))){marker.hidden=true;continue}
      const [x,y]=project(p.x,p.z),mw=Math.max(38,Array.from(marker.textContent).length*12+15);
      const rect={left:x-mw/2,right:x+mw/2,top:y-25,bottom:y+4};
      const overlaps=o=>rect.left<o.right+3&&rect.right>o.left-3&&rect.top<o.bottom+1&&rect.bottom>o.top-1;
      const clipped=rect.left<4||rect.right>w-4||rect.top<4||rect.bottom>ht-18;
      marker.hidden=clipped||used.some(overlaps)||obscurers.some(overlaps);
      if(marker.hidden)continue;
      used.push(rect);marker.style.left=x+'px';marker.style.top=y+'px';marker.classList.toggle('selected',state.selected===p.id);
    }
  }
  function drawTower(){
    markers.forEach(m=>m.hidden=true);ui.setScale('',0);ui.setCompass(0);
    const atlas=selectedAtlas(),useAtlas=atlas?.image?.complete&&atlas.image.naturalWidth;
    const image=useAtlas?atlas.image:isolated==='spring'&&state.light!=='night'?poster:null;
    ctx.fillStyle=state.light==='night'?'#101b2a':state.light==='dusk'?'#283b40':'#c5d3d0';ctx.fillRect(0,0,w,ht);
    if(!image?.complete||!image.naturalWidth)return;
    const count=useAtlas?countAngles():1, c=useAtlas?atlas.cols:1,r=useAtlas?atlas.rows:1;
    const columns=atlas?.night?24:c,fw=image.naturalWidth/columns,fh=atlas?.night?fw:image.naturalHeight/r,idx=state.angle%count;
    const maxH=Math.max(50,ht-(w<680?150:115));
    const scale=Math.min((w-(w>830?190:12))/fw,maxH/fh)*state.posterZoom;
    const dx=anchorX-fw*scale/2,dy=anchorY-fh*scale/2-(w<680?20:0);
    const phases=atlas?.night?Math.round(image.naturalHeight/fh)*columns/count:1;
    const frame=seconds/48*phases,phase=Math.floor(frame)%phases,index=phase*count+idx;
    const sx=(index%columns)*fw,sy=Math.floor(index/columns)*fh;
    ctx.save();
    const filters=[];
    if(state.light==='dusk')filters.push('brightness(.71)');
    ctx.filter=filters.join(' ')||'none';
    // Extend the studio image's border tones to the viewport, keeping its real camera crop intact.
    if(dy>0)ctx.drawImage(image,sx+2,sy+2,1,1,0,0,w,dy+1);
    const endY=dy+fh*scale;
    if(endY<ht)ctx.drawImage(image,sx+2,sy+fh-2,1,1,0,endY-1,w,ht-endY+1);
    ctx.drawImage(image,sx+2,sy,1,fh,0,dy,w,fh*scale);
    ctx.drawImage(image,sx,sy,fw,fh,dx,dy,fw*scale,fh*scale);
    if(atlas?.night){
      const u=frame-phase;ctx.globalAlpha=u*u*(3-2*u);
      const nextIndex=((phase+1)%phases)*count+idx;
      ctx.drawImage(image,(nextIndex%columns)*fw,Math.floor(nextIndex/columns)*fh,fw,fh,dx,dy,fw*scale,fh*scale);
    }
    ctx.restore();
    number.textContent=useAtlas?(idx+1)+' / '+count+' 角度':'单体渲染静帧';
    prev.disabled=next.disabled=!useAtlas||count<2;
  }
  function draw(now){
    renderId=0;if(dead)return;size();ctx.setTransform(dpr,0,0,dpr,0,0);
    if(state.light==='night')seconds=show.score();
    const detailedWater=state.view!=='tower'&&state.layers.water&&state.mpp<=20;
    const hasBirds=state.layers.birds&&state.view!=='tower'&&state.mpp<=80;
    if(state.view==='tower')drawTower();
    else if(state.light==='night'||detailedWater||hasBirds){
      if(dirty||cached.width!==canvas.width||cached.height!==canvas.height){
        drawMap();cached.width=canvas.width;cached.height=canvas.height;
        cached.getContext('2d').drawImage(canvas,0,0);
      }else ctx.drawImage(cached,0,0,w,ht);
      if(detailedWater)drawWater(state,anchorX,anchorY,w,ht,show.elapsed());
      if(state.light==='night'){
        if(state.layers.buildings&&state.style==='material'){
          buildingLight??=createPlanBuildingLight();
          buildingLight(ctx,state,project,w,ht,seconds);
        }
        nightPlan(ctx,state,project,w,ht,seconds);
      }
      if(hasBirds)drawPlanFlocks(ctx,state,project,w,ht,show.flightTime());
    }else drawMap();
    dirty=false;if(show.running&&(detailedWater||hasBirds||state.light==='night'))schedule();
  }
  function changeAngle(amount){const n=countAngles();state.angle=(state.angle+amount+n)%n;redraw()}
  listen(prev,'click',()=>changeAngle(-1));listen(next,'click',()=>changeAngle(1));
  function stopFlight(){if(flight){cancelAnimationFrame(flight);flight=0}}
  function stopTour(){if(tourTimer){clearTimeout(tourTimer);tourTimer=0}ui.setTour(false)}
  function fly(x,z,mpp,instant=false){
    stopFlight();mpp=clamp(mpp,.16,550);
    if(instant||reduced()){Object.assign(state,{cx:x,cz:z,mpp});redraw();return}
    const sx=state.cx,sz=state.cz,sm=state.mpp,begin=performance.now();
    function move(now){const t=Math.min(1,(now-begin)/650),e=t*t*(3-2*t);state.cx=sx+(x-sx)*e;state.cz=sz+(z-sz)*e;state.mpp=Math.exp(Math.log(sm)+(Math.log(mpp)-Math.log(sm))*e);redraw();flight=t<1?requestAnimationFrame(move):0}
    flight=requestAnimationFrame(move);
  }
  function setLocation(id){state.selected=id;ui.setSelected(id)}
  function configureView(v){
    setOrbit(false);
    state.view=v;ui.setView(v);angles.hidden=v!=='tower';
    dragButtons.single(v==='tower');
    mode.textContent=v==='tower'?(countAngles()>1?'单体预渲染 · 拖动切换角度':'单体预渲染 · 静帧'):'二维地图 · WebGL 未启用';
    const material=document.querySelector('button[data-style="material"]'),clay=document.querySelector('button[data-style="clay"]');
    material.textContent='材质';clay.textContent='白模';
    material.title=clay.title=v==='tower'?'切换材质模型与 Blender 白模的同角度渲染':'调整地图建筑的绘制外观';
    byId('measure-btn').disabled=v==='tower';
    if(v==='tower'&&state.measure)enableMeasure(false);
  }
  function setView(v,manual=true,instant=false,id=null){
    if(!['district','houhai','tower'].includes(v))return;
    if(v==='tower'&&atlases.has(id||state.selected))isolated=id||state.selected;
    if(manual)stopTour();configureView(v);state.bearing=0;
    if(state.measure)enableMeasure(false);
    if(v==='tower'){
      stopFlight();state.posterZoom=1;state.angle=0;
      const p=places.find(p=>p.id===isolated);if(p){setLocation(p.id);ui.setPlaceInfo({...p,description:p.description+' 左右拖动可切换十二个预渲染视角。'})}
      redraw();
    } else {
      setLocation(null);ui.setPlaceInfo(null);size();const mobile=w<680;
      if(v==='district'){
        const b=detail.bounds, width=Math.max(120,w-(mobile?28:285)),height=Math.max(130,ht-(mobile?185:117));
        fly((b[0]+b[2])/2,(b[1]+b[3])/2,Math.max((b[2]-b[0])/width,(b[3]-b[1])/height)*1.04,instant);
      }else fly(0,0,Math.max(2210/Math.max(180,w-(mobile?35:280)),2050/Math.max(170,ht-(mobile?165:120))),instant);
    }
  }
  function focusPlace(place,manual=true){
    const p=typeof place==='string'?places.find(v=>v.id===place):place;
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z))return;if(manual)stopTour();if(state.measure)enableMeasure(false);
    const nearSite=(Math.abs(p.x)<1100&&Math.abs(p.z)<1040);
    configureView(nearSite?'houhai':'district');setLocation(p.id);ui.setPlaceInfo(p);
    const pixels=Math.max(220,Math.min(w-24,ht-(w<680?150:105)));fly(p.x,p.z,Math.max(.35,p.distance/pixels));
  }
  function zoom(mult,x=anchorX,y=anchorY){
    stopFlight();stopTour();
    if(state.view==='tower'){state.posterZoom=clamp(state.posterZoom/mult,.65,2.8);redraw();return}
    const before=unproject(x,y);state.mpp=clamp(state.mpp*mult,.16,550);
    const after=unproject(x,y);state.cx+=before[0]-after[0];state.cz+=before[1]-after[1];redraw();
  }
  function enableMeasure(enabled){
    if(enabled&&state.view==='tower')return;
    state.measure=enabled;state.points=[];stage.dataset.measuring=String(enabled);
    byId('measure-btn').setAttribute('aria-pressed',String(enabled));byId('map-status').textContent=enabled?'在地图上点击起点':'';ui.toggleSettings(false);redraw();
  }
  function measurePoint(x,y){
    if(state.points.length>=2)state.points=[];state.points.push(unproject(x,y));
    byId('map-status').textContent=state.points.length===1?'点击终点':niceDistance(Math.hypot(state.points[0][0]-state.points[1][0],state.points[0][1]-state.points[1][1]))+' · 再点地图可重新测量';
    redraw();
  }
  const tour=['district',...['library','dji','qianhai','seaarts','hex','tencent','stadium','plaza','talent','spring'].filter(id=>places.some(p=>p.id===id)),'tower'];
  function tourNext(){
    const id=tour[tourStep%tour.length];tourStep++;
    if(id==='district'||id==='tower')setView(id,false);else focusPlace(id,false);
    ui.setTour(true);tourTimer=setTimeout(tourNext,4500);
  }
  listen(byId('tour-btn'),'click',()=>{if(tourTimer)stopTour();else{tourStep=0;tourNext()}});
  listen(byId('reset-btn'),'click',()=>setView(state.view));listen(byId('compass-btn'),'click',()=>{stopTour();state.bearing=0;redraw()});
  listen(byId('zoom-in'),'click',()=>zoom(.70));listen(byId('zoom-out'),'click',()=>zoom(1/.70));
  listen(byId('measure-btn'),'click',()=>{stopTour();enableMeasure(!state.measure)});
  listen(byId('place-list'),'click',e=>{const id=e.target.closest('[data-place]')?.dataset.place;if(id)focusPlace(id)});
  listen(byId('landmark-inspect'),'click',()=>state.view==='tower'?focusPlace(isolated):setView('tower'));
  listen(byId('landmark-select'),'change',e=>setView('tower',true,true,e.target.value));
  listen(byId('landmark-orbit'),'click',()=>setOrbit(state.view==='tower'&&!orbitTimer));
  listen(document,'visibilitychange',()=>{if(document.hidden)setOrbit(false)});
  document.querySelectorAll('[data-look]').forEach(button=>listen(button,'click',()=>{
    const p=viewpoints[button.dataset.look];stopTour();configureView(p.mode);setLocation(null);ui.setPlaceInfo(null);
    ui.toggleCatalog(false);if(state.measure)enableMeasure(false);size();
    fly(p.x,p.z,p.radius/Math.max(260,Math.min(w,ht)*.66));
  }));
  document.querySelectorAll('[data-view]').forEach(el=>listen(el,'click',()=>setView(el.dataset.view)));
  document.querySelectorAll('input[data-layer]').forEach(el=>listen(el,'change',()=>{state.layers[el.dataset.layer]=el.checked;redraw()}));
  function changeTheme(v,explicit=false){state.light=v;ui.setLight(v);show.setTheme(v,explicit);redraw();}
  function chooseCamera(id,instant=false){
    const c=showCameras[id];stopTour();setLocation(null);ui.setPlaceInfo(null);ui.toggleCatalog(false);ui.toggleSettings(false);
    configureView(c.mode??(id==='bridges'?'district':'houhai'));size();
    fly(c.x,c.z,c.radius/Math.max(240,Math.min(w,ht)*.66),instant);
  }
  const show=installSceneMotion({changeTheme,chooseCamera,redraw});
  document.querySelectorAll('button[data-light]').forEach(el=>listen(el,'click',()=>changeTheme(el.dataset.light,true)));
  document.querySelectorAll('button[data-style]').forEach(el=>listen(el,'click',()=>{state.style=el.dataset.style;ui.setStyle(state.style);redraw()}));
  for(const id of ['catalog-close','index-btn','fold-btn','restore-btn','settings-btn','settings-close','info-close'])listen(byId(id),'click',redraw);
  let dragMode='pan';
  canvas.dataset.navigation=dragMode;
  const dragButtons=dragToolbar(byId('sz-navigation'),v=>{dragMode=v;canvas.dataset.navigation=v;});
  const releaseLabelDrag=dragFromLabels(labels,canvas);
  if(window.nanshanCapture)window.nanshanCapture.navigationCamera=()=>({center:[state.cx,state.cz],bearing:state.bearing,scale:1/state.mpp});
  const points=new Map();let pinch=null,orbitOffset=0;
  function pinchState(){const p=[...points.values()];return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,dist:Math.max(1,Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y)),a:Math.atan2(p[1].y-p[0].y,p[1].x-p[0].x)}}
  listen(canvas,'pointerdown',e=>{
    setOrbit(false);
    stopTour();stopFlight();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,drag:false,rotate:e.shiftKey||(dragMode==='pan'?e.button===2:e.button===0)});
    if(points.size===2){pinch=pinchState();points.forEach(p=>p.drag=true)}else orbitOffset=0;
  });
  listen(canvas,'pointermove',e=>{
    const p=points.get(e.pointerId);if(!p)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;Object.assign(p,{x:e.clientX,y:e.clientY});
    if(Math.hypot(p.x-p.startX,p.y-p.startY)>4)p.drag=true;
    if(points.size===2&&pinch){
      const now=pinchState();
      if(state.view==='tower'){state.posterZoom=clamp(state.posterZoom*now.dist/pinch.dist,.65,2.8)}
      else{
        const oldWorld=unproject(pinch.x,pinch.y);state.mpp=clamp(state.mpp*pinch.dist/now.dist,.16,550);state.bearing-=now.a-pinch.a;
        const newWorld=unproject(now.x,now.y);state.cx+=oldWorld[0]-newWorld[0];state.cz+=oldWorld[1]-newWorld[1];
      }
      pinch=now;
    }else if(points.size===1&&p.drag){
      if(state.view==='tower'){orbitOffset+=dx;const turn=Math.trunc(orbitOffset/16);if(turn){changeAngle(turn);orbitOffset-=turn*16}}
      else if(p.rotate)state.bearing+=dx*.007;
      else{const c=Math.cos(state.bearing),s=Math.sin(state.bearing);state.cx-=(dx*c-dy*s)*state.mpp;state.cz-=(dx*s+dy*c)*state.mpp}
    }
    redraw();
  });
  function release(e){const p=points.get(e.pointerId);if(!p)return;points.delete(e.pointerId);pinch=null;if(e.type==='pointerup'&&state.measure&&!p.drag)measurePoint(e.clientX,e.clientY)}
  listen(canvas,'pointerup',release);listen(canvas,'pointercancel',release);listen(canvas,'contextmenu',e=>e.preventDefault());
  listen(canvas,'wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY*.0015,-.6,.6)),e.clientX,e.clientY)},{passive:false});
  listen(canvas,'dblclick',e=>{if(!state.measure)zoom(.62,e.clientX,e.clientY)});
  listen(canvas,'keydown',e=>{
    if(e.key==='+'||e.key==='='){e.preventDefault();zoom(.75)}
    if(e.key==='-'){e.preventDefault();zoom(1/.75)}
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();stopTour();
      if(state.view==='tower')changeAngle(e.key==='ArrowLeft'?-1:1);
      else {const [dx,dz]={'ArrowLeft':[-1,0],'ArrowRight':[1,0],'ArrowUp':[0,-1],'ArrowDown':[0,1]}[e.key];state.cx+=dx*state.mpp*75;state.cz+=dz*state.mpp*75;redraw()}
    }
  });
  listen(document,'keydown',e=>{if(e.key==='Escape'){stopTour();if(state.measure)enableMeasure(false);redraw()}});
  size();setView('houhai',false,true);
  if(new URLSearchParams(location.search).get('show')==='night')show.open();
  document.body.dataset.renderer='fallback';
  return {setView,focusPlace,resize:redraw,getState:()=>({...state}),setActive(on){
    if(on){size();redraw();return;}
    stopTour();stopFlight();setOrbit(false);if(renderId)cancelAnimationFrame(renderId);renderId=0;
  },destroy(){
    dragButtons.dispose();releaseLabelDrag();
    dead=true;setOrbit(false);stopTour();stopFlight();if(renderId)cancelAnimationFrame(renderId);control.abort();watch.disconnect();labels.replaceChildren();mode.remove();angles.remove();styles.remove();
  }};
}
