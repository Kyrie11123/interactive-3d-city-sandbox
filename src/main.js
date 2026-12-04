import {groundNavigation,dragToolbar,dragFromLabels} from './map-navigation.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {createLandmarkEnvironment} from './landmark-day-environment.js';
import {installSceneMotion,showCameras} from './show-controls.js';
import {createLightHalo} from './night-lights-optics.js';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import { createCity } from './engine-scene.js';
import { createFallback } from './fallback.js';
import {createSky} from './sky.js';
import {createCityFlocks} from './city-flocks.js';
import {viewpoints} from './viewpoints.js';
import {installSunShadows} from './sun-shadows.js';
import catalogPlaces from './places.json';
import {landmarkById,landmarkIndex,visualAsset} from './landmark-models.js';
import overview from './overview.json';

const $ = id => document.getElementById(id);
const ui = window.MapUI;
const places=catalogPlaces.map(p=>{
  const m=landmarkById.get(p.id);
  return m?{...p,kind:'精细模型',x:m.x,z:m.z,labelHeight:m.height,description:m.description||p.description,
    distance:Math.max(90,m.radius*4.1)}:p;
});
const byId = new Map(places.map(p=>[p.id,p]));
const narrow = () => window.innerWidth < 690;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const atlas = () => Object.fromEntries(landmarkIndex.map(m=>[m.id,{getUri:mode=>visualAsset(mode==='night'?'night':mode==='clay'?'clay':'angles',m.id),cols:6,rows:2}]));
const clamp = THREE.MathUtils.clamp;
const V = (x,y,z)=>new THREE.Vector3(x,y,z);
const fontStyles = document.createElement('style');
fontStyles.textContent = `
.poi-map-pin{position:absolute;left:0;top:0;transform-origin:0 0;display:flex;align-items:center;gap:5px;padding:4px 7px 4px 5px;border:1px solid rgba(68,99,86,.33);border-radius:15px;background:rgba(250,251,240,.94);box-shadow:0 1px 4px #344d4025;color:#29473c;font:600 12px/1.2 "Microsoft YaHei",sans-serif;white-space:nowrap;cursor:pointer;will-change:transform}
.poi-map-pin::before{content:"";width:7px;height:7px;border-radius:50%;background:#629181;box-shadow:0 0 0 2px #e7eee5;}
.poi-map-pin.featured,.poi-map-pin[aria-current="true"]{color:#f4fff8;background:#144e44;border-color:#124b42}
.poi-map-pin.featured::before,.poi-map-pin[aria-current="true"]::before{background:#bada9a;box-shadow:none}
.poi-map-pin[hidden]{display:none}
body.immersive .poi-map-pin{opacity:.83}
`;
document.head.append(fontStyles);

async function readCity() {
  const el=$('city-data');
  const encoded=el.textContent.trim();
  const bytes=Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const data=window.DecompressionStream ?
    new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) :
    gunzipSync(bytes);
  return JSON.parse(new TextDecoder().decode(data));
}

function createViewer(renderer, source) {
  const scene=new THREE.Scene();
  const sky=createSky(THREE,scene);
  const lightHalo=createLightHalo(THREE,renderer);
  const environment=createLandmarkEnvironment(THREE,renderer);
  const camera=new THREE.PerspectiveCamera(41,1,1,120000);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  const hemi=new THREE.HemisphereLight(0xf2f8ff,0xbdbfb0,1.8);
  const key=new THREE.DirectionalLight(0xffedcf,2.55);
  key.position.set(-3200,5000,1300);
  const fill=new THREE.DirectionalLight(0xadcde4,0.52);
  fill.position.set(1000,1200,-2000);
  scene.add(hemi,key,fill);
  const city=createCity(THREE,scene,source,{redraw:invalidate,environment:environment.texture});
  const flocks=createCityFlocks(THREE,scene);
  const updateShadows=installSunShadows(THREE,renderer,scene,key,city);
  const canvas=renderer.domElement;
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true;controls.dampingFactor=.13;
  controls.autoRotateSpeed=1.65;
  controls.maxPolarAngle=THREE.MathUtils.degToRad(83);
  controls.minPolarAngle=.09;
  controls.screenSpacePanning=false;
  controls.rotateSpeed=.63;controls.panSpeed=.90;controls.zoomSpeed=.94;
  const ray=new THREE.Raycaster();
  const vec=new THREE.Vector3();
  const layer={roads:true,terrain:true,imagery:true,buildings:true,landmarks:true,vegetation:true,water:true,birds:true,labels:true,contours:false};
  let mode='houhai', selected=null, isolated='spring', theme='day', style='material', raf=0, disposed=false;
  let flight=null, lastView=null, tourState='idle', tourIndex=0, tourTimeout=0;
  let messageTimeout=0,lastClock=0;
  let shadowRevision=-1;
  let needsDraw=true, inFrame=false, cameraMoving=true;
  const stage=$('stage'), labelRoot=$('map-labels');
  const pins=new Map();
  const svgNS='http://www.w3.org/2000/svg';
  const measureSvg=document.createElementNS(svgNS,'svg');
  measureSvg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden';
  measureSvg.setAttribute('aria-hidden','true');
  labelRoot.append(measureSvg);
  let measuring=false,measurePoints=[];
  function setMeasuring(on,announce=true){
    measuring=on && mode!=='tower';measurePoints=[];
    const btn=$('measure-btn');
    if(btn)btn.setAttribute('aria-pressed',String(measuring));
    canvas.style.cursor=measuring?'crosshair':'';
    if(measuring){ui.toggleSettings(false);if(announce)status('测距 · 点选地图上的起点和终点',0);}
    else if(announce)status('',0);
    invalidate();
  }
  function measureClick(e){
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
    const candidates=[...city.layers.terrain.children,...city.layers.water.children].filter(o=>o.visible);
    const hit=ray.intersectObjects(candidates,false)[0];
    const p=hit?.point||ray.ray.intersectPlane(new THREE.Plane(V(0,1,0),0),new THREE.Vector3());
    if(!p)return;
    if(measurePoints.length===2)measurePoints=[];
    measurePoints.push(p.clone());
    if(measurePoints.length===1)status('测距 · 已选起点，请点选终点',0);
    else{
      const [a,b]=measurePoints,d=Math.hypot(a.x-b.x,a.z-b.z);
      const value=d>=1000?(d/1000).toFixed(2)+' 千米':Math.round(d)+' 米';
      status('水平直线 '+value+'　·　再点地图重新测量',0);
    }
    invalidate();
  }
  function drawMeasure(){
    measureSvg.replaceChildren();if(!measuring||!measurePoints.length)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const a=measurePoints.map(p=>p.clone().project(camera));
    if(a.some(v=>v.z>1||v.z< -1))return;
    const xy=a.map(v=>[(v.x*.5+.5)*w,(.5-v.y*.5)*h]);
    const element=(tag,props)=>{
      const el=document.createElementNS(svgNS,tag);
      for(const[k,v] of Object.entries(props))el.setAttribute(k,String(v));
      measureSvg.append(el);
    };
    if(xy.length===2){
      const [[x1,y1],[x2,y2]]=xy;
      element('line',{x1,y1,x2,y2,stroke:'#f6fff5','stroke-width':5});
      element('line',{x1,y1,x2,y2,stroke:'#066857','stroke-width':2.5,'stroke-dasharray':'6 4'});
    }
    for(const [cx,cy] of xy)element('circle',{cx,cy,r:5.4,fill:'#116554',stroke:'white','stroke-width':2});
  }
  const usedModes=new Set();
  for(const p of places){
    const pin=document.createElement('button');
    pin.type='button';pin.className='poi-map-pin'+(city.landmarks.has(p.id)?' featured':'');
    pin.textContent=p.id==='spring'?'春笋 · 中国华润大厦':p.name;
    pin.hidden=true;pin.dataset.location=p.id;pin.setAttribute('aria-label','定位'+p.name);
    pin.addEventListener('click',()=>focusPlace(p.id));
    labelRoot.append(pin);pins.set(p.id,pin);
  }
  function status(s,ms=2100){
    clearTimeout(messageTimeout);$('map-status').textContent=s;
    if(ms)messageTimeout=setTimeout(()=>$('map-status').textContent='',ms);
  }
  const cityVisible=()=>(document.documentElement.dataset.city||'shenzhen')==='shenzhen';
  function invalidate(){needsDraw=true;if(!inFrame && !raf && !disposed && !document.hidden && cityVisible())raf=requestAnimationFrame(frame);}
  function setMode(id){
    if(!['district','houhai','tower'].includes(id))return;
    mode=id;navigation.setSingle(id==='tower');dragButtons.single(id==='tower');usedModes.add(id);city.setMode(id,isolated);ui.setView(id);
    if(id!=='tower')setOrbit(false);
    scene.fog=new THREE.Fog(scene.background||new THREE.Color('#c3d9d7'),1150,5200);
    if(id==='tower'&&measuring)setMeasuring(false);
    if($('measure-btn'))$('measure-btn').disabled=id==='tower';
    controls.minDistance=id==='tower'?Math.max(3,(landmarkById.get(isolated)?.radius||100)*.13):12;
    controls.maxDistance=id==='tower'?2200:95000;
    for(const [k,v] of Object.entries(layer))if(k!=='labels'&&k!=='contours'&&k!=='birds')city.setLayer(k==='vegetation'?'trees':k,v);
    city.setContours?.(layer.contours);
    document.body.dataset.sceneMode=mode;invalidate();
  }
  function setLight(v,explicit=false){
    theme=v;ui.setLight(v);city.setTheme(v);
    sky.setTheme(v);
    if(v==='night'){
      scene.background=new THREE.Color('#111d32');
      hemi.color.set('#819dc4');hemi.groundColor.set('#303747');hemi.intensity=.26;
      key.color.set('#abc4f4');key.intensity=.28;key.position.set(-3200,4500,1200);
      fill.color.set('#c8ac94');fill.intensity=.12;renderer.toneMappingExposure=.98;
    }else if(v==='dusk'){
      scene.background=new THREE.Color('#233b49');
      hemi.color.set(0xc8d8ed);hemi.groundColor.set(0x997e77);hemi.intensity=1.15;
      key.color.set(0xffb078);key.intensity=2.15;key.position.set(-3000,1200,-800);
      fill.color.set(0xadcde4);fill.intensity=.78;renderer.toneMappingExposure=1.05;
    }else{
      scene.background=new THREE.Color('#c3d9d7');
      hemi.color.set(0xf2f8ff);hemi.groundColor.set(0xa9b1a0);hemi.intensity=1.16;
      key.color.set(0xfff1d8);key.intensity=2.05;key.position.set(-3200,5000,1300);
      fill.color.set(0xadcde4);fill.intensity=.34;renderer.toneMappingExposure=.98;
    }
    if(scene.fog)scene.fog.color.copy(scene.background);
    show.setTheme(v,explicit);
    invalidate();
  }
  function showCamera(id,instant=false){
    const c=showCameras[id];if(!c)return;
    cancelByUser();setMeasuring(false,false);select(null);ui.toggleCatalog(false);ui.toggleSettings(false);
    fly({id:c.mode??(id==='bridges'?'district':'houhai'),target:V(c.x,c.y??c.elevation??(surface(c.x,c.z)+c.above),c.z),radius:viewRadius(c),theta:c.theta,phi:c.phi},instant?0:1.15);
  }
  const show=installSceneMotion({changeTheme:setLight,chooseCamera:showCamera,redraw:invalidate});
  const fit=(r,aspect=camera.aspect)=>r*Math.max(1,0.94/aspect);
  const viewRadius=p=>p===viewpoints.skyline?Math.min(fit(p.radius),p.radius*1.12):fit(p.radius);
  const surface=(x,z)=>Number(city.heightAt(x,z))||0;
  function preset(id) {
    if(id==='tower'){
      const m=landmarkById.get(isolated),p=city.landmarks.get(isolated).position;
      const aim=V(...m.center).add(p);
      const angle=Math.min(THREE.MathUtils.degToRad(camera.fov)*.5,Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov)*.5)*camera.aspect));
      return {id,target:aim,radius:Math.max(18,m.radius*1.10/Math.sin(angle)),theta:m.theta,phi:m.phi};
    }
    if(id==='district')return {id,target:V(-3650,45,-1400),radius:fit(43500),theta:.04,phi:.47};
    return {id:'houhai',target:V(-15,77,-16),radius:fit(1650),theta:.68,phi:1.00};
  }
  function cameraState(){
    const d=new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    return {id:mode,target:controls.target.clone(),radius:d.radius,theta:d.theta,phi:d.phi};
  }
  function applyPose(p){
    cameraMoving=true;
    controls.target.copy(p.target);
    camera.position.copy(p.target).add(vec.setFromSphericalCoords(p.radius,p.phi,p.theta));
    camera.lookAt(p.target);
  }
  function fly(p,seconds=1.30,onFinish=null){
    const start=cameraState();
    // From the lakeside, the line of sight to the skyline points slightly upward.
    controls.maxPolarAngle=Math.max(THREE.MathUtils.degToRad(83),p.phi);
    if(start.id!==p.id)setMode(p.id);
    if(reducedMotion.matches||seconds<=0){
      applyPose(p);controls.update();invalidate();if(onFinish)onFinish();return;
    }
    const arc=THREE.MathUtils.euclideanModulo(p.theta-start.theta+Math.PI,Math.PI*2)-Math.PI;
    flight={start,end:p,arc,time:performance.now(),ms:seconds*1000,onFinish};
    invalidate();
  }
  function transition(now){
    if(!flight)return;
    const f=flight,raw=clamp((now-f.time)/f.ms,0,1),t=raw*raw*(3-2*raw);
    const span=f.start.target.distanceTo(f.end.target);
    applyPose({target:new THREE.Vector3().lerpVectors(f.start.target,f.end.target,t),
      radius:Math.exp(THREE.MathUtils.lerp(Math.log(Math.max(1,f.start.radius)),Math.log(f.end.radius),t))+
        Math.sin(Math.PI*t)*Math.min(span*.31,8500),theta:f.start.theta+f.arc*t,phi:THREE.MathUtils.lerp(f.start.phi,f.end.phi,t)});
    if(raw>=1){flight=null;if(f.onFinish)f.onFinish();}
  }
  function select(id,info=true){
    selected=id;ui.setSelected(id);
    if(info)ui.setPlaceInfo(id ? byId.get(id) : null);
    for(const [k,pin] of pins)pin.setAttribute('aria-current',String(k===id));
    invalidate();
  }
  function pauseTour(manual=false) {
    clearTimeout(tourTimeout);tourTimeout=0;
    if(tourState==='playing'){tourState=manual?'idle':'paused';ui.setTour(false);}
    if(manual){tourState='idle';tourIndex=0;}
  }
  function setOrbit(active){
    const running=controls.autoRotate;
    controls.autoRotate=active;
    if(running&&!active){
      // Flush the residual orbit-controls damping without advancing the view.
      // Otherwise opening a panel later can nudge an already paused facade.
      const eye=camera.position.clone(),aim=controls.target.clone();
      controls.enableDamping=false;controls.update();
      camera.position.copy(eye);controls.target.copy(aim);controls.update();
      controls.enableDamping=true;cameraMoving=false;
    }
    ui.setOrbit(active);
    if(active||running)invalidate();
  }
  function cancelByUser(){flight=null;pauseTour(true);setOrbit(false);}
  function setView(id,animate=true,landmarkId=null){
    cancelByUser();
    if(measuring)setMeasuring(false);
    if(id==='tower'&&mode!=='tower')lastView=cameraState();
    if(id==='tower'){
      if(city.landmarks.has(landmarkId||selected))isolated=landmarkId||selected;
      city.setMode('tower',isolated);
    }
    let next=preset(id);
    if(id==='houhai'&&mode==='tower'&&lastView?.id==='houhai'){next=lastView;lastView=null;}
    select(id==='tower'?isolated:null);
    fly(next,animate?1.24:0);
  }
  function placePose(p){
    const local=Math.abs(p.x)<1070 && p.z>-1000 && p.z<950;
    const model=landmarkById.get(p.id),isModel=!!model,dest=local?'houhai':'district';
    const angles={tencent:[-1.04,1.07],spring:[.63,1.19],tanglang:[2.27,1.23],xili:[.78,.98],talent:[.91,1.04],dasha:[-.65,1.03]};
    const [theta,phi]=model?[model.theta,Math.min(1.22,model.phi)]:angles[p.id]||[.28,.82];
    return {id:dest,target:V(p.x,surface(p.x,p.z)+(isModel?p.labelHeight*.37:Math.min(80,p.labelHeight*.38)),p.z),
      radius:fit(p.distance),theta,phi};
  }
  function focusPlace(id,fromTour=false){
    const p=byId.get(id);if(!p)return;
    if(measuring)setMeasuring(false);
    if(!fromTour)cancelByUser();
    select(id);fly(placePose(p),1.45);
  }
  const route=['tanglang','library','xili','dji','dasha','qianhai','seaarts','hex','tencent','stadium','talent','plaza','spring'];
  function goTour(){
    if(tourState!=='playing')return;
    const p=byId.get(route[tourIndex]);
    select(p.id);status('山海导览　'+(tourIndex+1)+' / '+route.length+'　'+p.name,2600);
    fly(placePose(p),1.9,()=>{
      if(tourState!=='playing')return;
      tourTimeout=setTimeout(()=>{
        if(tourIndex===route.length-1){tourState='idle';tourIndex=0;ui.setTour(false);status('导览结束，可自由浏览');}
        else{tourIndex++;goTour();}
      },3000);
    });
  }
  function toggleTour(){
    setOrbit(false);
    if(measuring)setMeasuring(false);
    if(tourState==='playing'){flight=null;pauseTour();status('导览已暂停');return;}
    if(tourState==='idle')tourIndex=0;
    tourState='playing';ui.setTour(true);goTour();
  }
  function zoom(factor){cancelByUser();const p=cameraState();p.radius=clamp(p.radius*factor,controls.minDistance,controls.maxDistance);fly(p,.33);}
  function pointerPick(e){
    if(navigation.moved(e.pointerId)||!down||down.id!==e.pointerId||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5||e.button!==0)return;
    if(measuring){measureClick(e);return;}
    if(mode==='tower')return;
    const box=canvas.getBoundingClientRect();
    ray.setFromCamera({x:(e.clientX-box.left)/box.width*2-1,y:1-(e.clientY-box.top)/box.height*2},camera);
    if(camera.position.distanceTo(controls.target)<4100){
      const candidates=[];
      city.layers.landmarks.traverseVisible(obj=>{if(obj.isMesh)candidates.push(obj)});
      const hit=ray.intersectObjects(candidates,false)[0];
      if(hit&&hit.distance<8000){
        const blockers=[];
        for(const layer of [city.layers.buildings,city.layers.terrain])layer.traverseVisible(obj=>{if(obj.isMesh)blockers.push(obj)});
        ray.far=hit.distance-.7;
        const hidden=ray.intersectObjects(blockers,false).length>0;
        ray.far=Infinity;
        if(hidden)return;
        let obj=hit.object;while(obj&&!city.landmarks.has(obj.userData.landmarkId))obj=obj.parent;
        if(obj)focusPlace(obj.userData.landmarkId);
      }
    }
  }
  const navigation=groundNavigation({camera,controls,canvas,ground:surface,start:cancelByUser,change:invalidate});
  const dragButtons=dragToolbar($('sz-navigation'),v=>navigation.setMode(v));
  dragFromLabels(labelRoot,canvas);
  let down=null;
  canvas.addEventListener('pointerdown',e=>{down=e.isPrimary?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;});
  canvas.addEventListener('pointerup',pointerPick);
  canvas.addEventListener('pointercancel',()=>{down=null;});
  controls.addEventListener('start',()=>{cancelByUser();invalidate();});
  controls.addEventListener('change',()=>{cameraMoving=true;invalidate();});
  $('place-list').addEventListener('click',e=>{const id=e.target.closest('[data-place]')?.dataset.place;if(id)focusPlace(id);});
  $('landmark-inspect').addEventListener('click',()=>mode==='tower'?focusPlace(isolated):setView('tower',true,selected));
  $('landmark-select').addEventListener('change',e=>setView('tower',false,e.target.value));
  $('landmark-orbit').addEventListener('click',()=>{
    if(mode!=='tower')return;
    if(flight){applyPose(flight.end);flight=null;controls.update();}
    setOrbit(!controls.autoRotate);
  });
  document.querySelectorAll('[data-look]').forEach(button=>button.addEventListener('click',()=>{
    const p=viewpoints[button.dataset.look];
    cancelByUser();setMeasuring(false,false);select(null);ui.toggleCatalog(false);
    fly({id:p.mode,target:V(p.x,p.elevation??(surface(p.x,p.z)+p.above),p.z),radius:viewRadius(p),theta:p.theta,phi:p.phi},1.4);
    status(p.name);
  }));
  document.querySelectorAll('button[data-view]').forEach(el=>el.addEventListener('click',()=>setView(el.dataset.view)));
  document.querySelectorAll('button[data-light]').forEach(el=>el.addEventListener('click',()=>setLight(el.dataset.light,true)));
  document.querySelectorAll('button[data-style]').forEach(el=>el.addEventListener('click',()=>{
    style=el.dataset.style;city.setStyle(style);ui.setStyle(style);
    for(const button of document.querySelectorAll('button[data-style]'))button.setAttribute('aria-pressed',String(button.dataset.style===style));
    invalidate();
  }));
  $('measure-btn')?.addEventListener('click',()=>{cancelByUser();setMeasuring(!measuring);});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&measuring)setMeasuring(false);});
  document.querySelectorAll('input[data-layer]').forEach(el=>el.addEventListener('change',()=>{
    const k=el.dataset.layer;layer[k]=el.checked;if(k==='contours')city.setContours?.(el.checked);
    else if(k!=='labels'&&k!=='birds')city.setLayer(k==='vegetation'?'trees':k,el.checked);
    invalidate();
  }));
  $('reset-btn').addEventListener('click',()=>{cancelByUser();lastView=null;select(mode==='tower'?isolated:null);fly(preset(mode));});
  $('zoom-in').addEventListener('click',()=>zoom(.68));$('zoom-out').addEventListener('click',()=>zoom(1/.68));
  $('compass-btn').addEventListener('click',()=>{cancelByUser();const p=cameraState();p.theta=0;fly(p,.65);});
  $('tour-btn').addEventListener('click',toggleTour);
  canvas.addEventListener('keydown',e=>{
    if(e.key==='+'||e.key==='='){e.preventDefault();zoom(.78);}
    if(e.key==='-'){e.preventDefault();zoom(1/.78);}
    if(e.key==='Home'){e.preventDefault();setView(mode);}
  });
  function markers(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!layer.labels||mode==='tower'){
      for(const pin of pins.values())pin.hidden=true;
      return;
    }
    const reserved=[];
    for(const id of ['catalog-panel','settings-panel','place-info']){
      const el=$(id);if(!el.hidden&&el.offsetWidth){const r=el.getBoundingClientRect();reserved.push([r.left-5,r.top-3,r.right+4,r.bottom+4]);}
    }
    const used=reserved.slice();
    const sorted=places.slice().sort((a,b)=>Number(b.id===selected)-Number(a.id===selected));
    const range=camera.position.distanceTo(controls.target);
    for(const p of sorted){
      const pin=pins.get(p.id);
      if(!layer.landmarks&&city.landmarks.has(p.id)){pin.hidden=true;continue;}
      const isLocal=city.landmarks.has(p.id)||(Math.abs(p.x)<1085 && p.z>-1030 && p.z<973);
      if((mode==='houhai' && !isLocal && range<4800)||(p.kind==='离岛'&&range<6000&&p.id!==selected)){pin.hidden=true;continue;}
      const mult=p.id==='spring'?.80:.65;
      vec.set(p.x,surface(p.x,p.z)+p.labelHeight*mult+6,p.z).project(camera);
      const left=(vec.x*.5+.5)*w+(p.id==='spring'?11:0),top=(.5-vec.y*.5)*h-12;
      const width=pin._size||(pin._size=(p.id==='spring'?132:Math.max(56,p.name.length*12+25)));
      const r=[left-2,top-2,left+width+5,top+27];
      if(vec.z < -1 || vec.z>1 || left<4||r[2]>w-6||top<(document.body.classList.contains('immersive')?9:73)||top>h-48 ||
        used.some(a=>r[0]<a[2]&&r[2]>a[0]&&r[1]<a[3]&&r[3]>a[1])){
        pin.hidden=true;continue;
      }
      pin.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';pin.hidden=false;used.push(r);
    }
  }
  function updateScale(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const d=controls.target.distanceTo(camera.position);
    const metres=d*2*Math.tan(camera.fov*Math.PI/360)/Math.max(1,h);
    const ideal=clamp(w*.085,58,110)*metres;const power=Math.pow(10,Math.floor(Math.log10(ideal)));
    const nice=([1,2,5,10].find(n=>n*power>=ideal*.62)||10)*power;
    ui.setScale(nice>=1000?Number((nice/1000).toFixed(1))+' 千米':Math.round(nice)+' 米',nice/metres);
    ui.setCompass(THREE.MathUtils.radToDeg(controls.getAzimuthalAngle()));
  }
  function frame(now){
    raf=0;if(disposed||document.hidden||!cityVisible())return;
    inFrame=true;const dt=lastClock?Math.min(.055,(now-lastClock)/1000):.016;lastClock=now;
    transition(now);
    const changed=(cameraMoving||flight||controls.autoRotate)?controls.update(dt):false;
    cameraMoving=!!(changed||flight||controls.autoRotate);
    if(mode!=='tower'&&!flight&&cameraMoving&&controls.maxPolarAngle>Math.PI/2){
      const minEye=surface(camera.position.x,camera.position.z)+2.5;
      if(camera.position.y<minEye){camera.position.y=minEye;camera.lookAt(controls.target);}
    }
    const dist=camera.position.distanceTo(controls.target);
    if(!flight&&tourState!=='playing'){
      if(mode==='houhai' && (dist>6500||Math.abs(controls.target.x)>1700||Math.abs(controls.target.z)>1700))setMode('district');
      else if(mode==='district' && dist<2750 && Math.abs(controls.target.x)<950 && Math.abs(controls.target.z)<930)setMode('houhai');
    }
    let pendingDetails=false;
    const animate=show.running&&(theme==='night'||(mode!=='tower'&&
      ((layer.water&&city.hasVisibleWater(camera))||(layer.birds&&flocks.inView(camera,mode)))));
    if(needsDraw||flight||changed||animate){
      camera.near=Math.max(.32,dist*.018);
      camera.far=Math.max(2800,dist*3.1+(mode==='district'?28000:5500));
      camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      sky.update(camera,mode);
      if(mode==='tower'){scene.fog.near=1150;scene.fog.far=5200;}
      else {scene.fog.near=Math.max(2300,dist*1.12);scene.fog.far=Math.max(11200,dist*2.6);}
      if(theme==='night')city.setShowTime(show.score());
      city.setWaterTime(show.elapsed());
      flocks.update(show.flightTime(),camera,mode,theme,layer.birds);
      pendingDetails=city.update(camera,controls.target);
      const changedModels=shadowRevision!==city.models.revision;shadowRevision=city.models.revision;
      updateShadows(camera,controls.target,mode,theme,pendingDetails||changedModels,layer,style);
      if(mode!=='tower'&&layer.water)city.reflectWater(renderer,scene,camera);
      renderer.render(scene,camera);
      if(theme==='night'&&style==='material')lightHalo();
      if(needsDraw||flight||changed){markers();drawMeasure();updateScale();}
    }
    needsDraw=false;inFrame=false;
    if(changed||flight||pendingDetails||controls.autoRotate)invalidate();
    else if(animate&&!raf)raf=requestAnimationFrame(frame);
  }
  function resize(){
    const {width,height}=stage.getBoundingClientRect();
    if(width<1||height<1)return;
    camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);invalidate();
  }
  const observer=new ResizeObserver(resize);observer.observe(stage);
  new MutationObserver(invalidate).observe(document.body,{attributes:true,attributeFilter:['class']});
  for(const id of ['catalog-panel','settings-panel','place-info']){
    new MutationObserver(invalidate).observe($(id),{attributes:true,attributeFilter:['hidden']});
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)setOrbit(false);
    if(document.hidden && tourState==='playing'){flight=null;pauseTour();}else invalidate();
  });
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status('图形设备暂时不可用，正在恢复场景',0);});
  canvas.addEventListener('webglcontextrestored',()=>{status('三维场景已恢复');invalidate();});
  resize();ui.setPlaces(places);ui.setLayers(layer);setLight('day');setMode('houhai');
  applyPose(preset('houhai'));controls.update();ui.setTour(false);select(null);
  if(new URLSearchParams(location.search).get('show')==='night')show.open();
  if(window.nanshanCapture&&new URLSearchParams(location.search).get('capture')==='1'){
    window.nanshanCapture.groundAt=(x,y)=>navigation.groundPoint(x,y);
    window.nanshanCapture.navigationCamera=()=>({eye:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov,flying:!!flight});
    window.nanshanCapture.waterfrontHeight=height=>{
      if(!Number.isFinite(height))throw Error('摄影机高度无效');
      const distance=1740,slope=THREE.MathUtils.degToRad(11);
      cancelByUser();setMode('houhai');flight=null;camera.fov=43;camera.updateProjectionMatrix();
      applyPose({target:V(-65,height-distance*Math.sin(slope),-115),radius:distance,theta:.56,phi:Math.PI/2-slope});
      controls.update();invalidate();
    };
  }
  document.documentElement.dataset.renderer='webgl';invalidate();
  return {setActive(active){
    if(!active){navigation.clear();pauseTour();flight=null;setOrbit(false);if(raf)cancelAnimationFrame(raf);raf=0;}
    else{lastClock=0;resize();invalidate();}
  }};
}

async function boot(){
  ui.setLandmarkCatalog(landmarkIndex,visualAsset);
  const status=$('map-status');status.textContent='正在打开本地沙盘…';
  let renderer=null;
  try{
    renderer=new THREE.WebGLRenderer({canvas:$('map-canvas'),antialias:true,alpha:false,powerPreference:'high-performance'});
  } catch(e) {
    document.documentElement.dataset.renderer='2d';status.textContent='';
    return createFallback(places,overview,atlas());
  }
  try {
    const data=await readCity();
    const view=createViewer(renderer,data);status.textContent='';return view;
  } catch(error) {
    console.error('城市沙盘载入失败',error);renderer.dispose();
    document.documentElement.dataset.renderer='2d';status.textContent='';
    return createFallback(places,overview,atlas());
  }
}
let shenzhen;
function syncCity(){
  const active=(document.documentElement.dataset.city||'shenzhen')==='shenzhen';
  if(active&&!shenzhen)shenzhen=boot();
  shenzhen?.then(view=>view?.setActive?.((document.documentElement.dataset.city||'shenzhen')==='shenzhen'));
}
window.addEventListener('atlas:city',syncCity);
syncCity();

