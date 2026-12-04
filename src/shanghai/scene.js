import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {groundNavigation,dragFromLabels} from '../map-navigation.js';
import {createSky} from '../sky.js';
import {createLandmarkEnvironment} from '../landmark-day-environment.js';
import {createNightEnvironment} from '../hangzhou/illumination.js';
import {installDaylight} from '../hangzhou/daylight.js';
import {makeTrees} from '../hangzhou/arboretum.js';
import {estuaryBirds} from '../estuary-flyways.js';
import {buildCityBlocks} from './blocks.js';
import {roofObservation} from '../district-finishes.js';
import {cityLightHalo} from '../hangzhou/optics.js';
import {bridgeApproach,createLand,createStreets} from './ground.js';
import {bundWalk,walkMesh} from './bund-walk.js';
import {makeRiver} from './river.js';
import {riverTraffic} from './traffic.js';
import {angleEye,heightSampler,presetPose,viewpoints,route} from './places.js';
import {loadMonuments} from './monuments.js';

export async function mountShanghai({canvas,container,geography:g,landmarks,onState=()=>{},onPick=()=>{},onFrame=()=>{}}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const halo=cityLightHalo(renderer);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(44,1,.7,64000),controls=new OrbitControls(cam,canvas);
  controls.enableDamping=true;controls.dampingFactor=.14;controls.maxPolarAngle=Math.PI*.72;controls.minDistance=9;controls.maxDistance=22000;
  const clock={value:0},u={clock,seconds:clock,show:{value:18},night:{value:1},clay:{value:0}};
  const rawGround=heightSampler(g.terrain),models=await loadMonuments(g,landmarks,rawGround,u);
  const byId=new Map(models.map(m=>[m.id,m])),monuments=new T.Group();for(const m of models)monuments.add(m.root);
  const terrainGround=bridgeApproach(byId.get('waibaidu'),(x,z)=>{for(const m of models){if(m.bridge)continue;
    const a=m.box,d=Math.max(0,a[0]-x,x-a[2],a[1]-z,z-a[3]);if(d<8){
      const f=T.MathUtils.smoothstep(d,0,8);return m.y+(rawGround(x,z)-m.y)*f;}}
    return rawGround(x,z);
  });
  const walk=bundWalk(g,terrainGround),ground=walk?.ground||terrainGround;
  ground.shApron=true;
  const land=createLand(g,terrainGround,u,models),blocks=buildCityBlocks(g.buildings,ground,models,u,roofObservation(g)),water=makeRiver(g,ground,u);
  if(walk)land.group.add(walkMesh(walk,u));
  const roads=createStreets(g,ground,u,byId.get('waibaidu'));
  if(!g.cover)g.cover={nx:1,nz:1,bytes:new Uint8Array([0])};
  const trees=makeTrees(g,ground,u);trees.group.name='上海行道树与公园树群';
  const birds=estuaryBirds('shanghai',(x,z)=>{
    let h=blocks.ceiling(x,z);
    for(const m of models)if(x>=m.box[0]&&x<=m.box[2]&&z>=m.box[1]&&z<=m.box[3])h=Math.max(h,m.world.max.y);
    return h;
  }),boats=riverTraffic(g),river=new T.Group();river.add(water.water,water.quays);
  const groups={terrain:land.group,water:river,buildings:blocks.group,roads,trees:trees.group,landmarks:monuments,birds:birds.group,boats:boats.group};
  for(const obj of Object.values(groups))scene.add(obj);
  const sky=createSky(T,scene),dayEnv=createLandmarkEnvironment(T,renderer),nightEnv=createNightEnvironment(renderer);
  const ambient=new T.HemisphereLight('#d3e4f1','#c9af91',1),key=new T.DirectionalLight('#ffe1ba',2.5);
  key.position.set(-390,730,-510);scene.add(ambient,key);scene.fog=new T.FogExp2('#8795a0',.000041);
  const sunlight=installDaylight(renderer,scene,key,groups);
  const flags={ready:true,mode:'bund',selected:null,night:true,motion:true,labels:true,style:'material',tour:false,showPlaying:true,dragMode:'pan',
    layers:Object.fromEntries(Object.keys(groups).map(k=>[k,true])),counts:{buildings:blocks.count,landmarks:models.length,trees:trees.count,birds:birds.count,boats:boats.count}};
  let active=false,disposed=false,raf=0,take=null,lastTick=0,lastLabel=0,lastScore=0,tourStep=0,tourClock=0,dirty=true;
  const state=()=>({...flags,flying:!!take,layers:{...flags.layers},counts:{...flags.counts},showTime:u.show.value});
  const notify=()=>onState(state());
  const layer=document.createElement('div');layer.className='sh-label-layer';container.append(layer);
  const pins=new Map(models.map(m=>{const b=document.createElement('button');b.className='sh-map-label';b.textContent=m.name;b.type='button';b.onclick=()=>pick(m.id);layer.append(b);return [m.id,b];}));
  const detachLabels=dragFromLabels(layer,canvas),project=new T.Vector3(),ray=new T.Raycaster();
  function annotations(){
    const w=canvas.clientWidth,h=canvas.clientHeight,used=[];layer.hidden=!flags.labels||!groups.landmarks.visible;
    if(layer.hidden){layer.style.visibility='hidden';return;}layer.style.visibility='';
    const priority=models.slice().sort((a,b)=>(b.id===flags.selected)-(a.id===flags.selected)||cam.position.distanceTo(a.center)-cam.position.distanceTo(b.center));
    for(const m of priority){
      const b=pins.get(m.id),dist=cam.position.distanceTo(m.center);
      project.copy(m.center);project.y=m.world.max.y+Math.max(3,m.height*.025);project.project(cam);
      let show=(flags.mode!=='single'||m.id===flags.selected)&&project.z<1&&project.z>-1&&dist<12500;
      const x=(project.x*.5+.5)*w,y=(.5-project.y*.5)*h,bw=Math.max(66,m.name.length*13+15),bh=24;
      const rect=[x-bw/2,y-bh-5,x+bw/2,y-5];show=show&&rect[0]>2&&rect[1]>8&&rect[2]<w-2&&rect[3]<h-8;
      if(show&&used.some(q=>q[0]<rect[2]+5&&q[2]>rect[0]-5&&q[1]<rect[3]+3&&q[3]>rect[1]-3))show=false;
      b.hidden=!show;if(show){used.push(rect);b.style.transform='translate('+x.toFixed(1)+'px,'+(y-5).toFixed(1)+'px) translate(-50%,-100%)';}
    }
  }
  function stopManual(){if(take||flags.tour){take=null;flags.tour=false;tourClock=0;notify();}}
  const nav=groundNavigation({camera:cam,controls,canvas,ground,start:stopManual,change:()=>{dirty=true;}});
  controls.addEventListener('start',stopManual);controls.addEventListener('change',()=>{dirty=true;});
  function pick(id){if(!flags.layers.landmarks)return;focus(id);onPick(id);}
  function hit(e){
    if(e.button!==0||nav.moved(e.pointerId)||!groups.landmarks.visible)return;
    const r=canvas.getBoundingClientRect(),p=new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
    ray.setFromCamera(p,cam);const hits=ray.intersectObjects(models.filter(m=>m.root.visible).map(m=>m.root),true);
    if(hits.length){const q=hits[0];if(!q.object.userData.place)return;
      if(flags.mode!=='single'){const seg=q.point.clone().sub(cam.position);for(let j=1;j<30;j++){
        project.copy(cam.position).addScaledVector(seg,j/30);if(blocks.ceiling(project.x,project.z)>project.y+.4)return;}}
      pick(q.object.userData.place);}
  }
  canvas.addEventListener('pointerup',hit);
  function theme(){const n=flags.night&&flags.style!=='clay';u.night.value=+n;u.clay.value=+(flags.style==='clay');
    sky.setTheme(n?'night':'day');scene.fog.color.set(n?'#3e5066':'#9aaab3');scene.fog.density=n?.000067:.000044;
    scene.environment=n?nightEnv.texture:dayEnv.texture;scene.environmentIntensity=n?.49:.90;
    ambient.color.set(n?'#829fcb':'#b5dcff');ambient.groundColor.set(n?'#493f46':'#c09e7e');ambient.intensity=n?.44:1.06;
    key.color.set(n?'#b4d4f0':'#ffe1b1');key.intensity=n?.48:2.74;renderer.toneMappingExposure=n?.96:.88;water.invalidate();dirty=true;}
  function syncLayers(){const solo=flags.mode==='single';
    land.shadows(flags.layers.buildings,flags.layers.trees);
    for(const [k,v] of Object.entries(groups))v.visible=flags.layers[k]&&(!solo||k==='landmarks');
    for(const m of models)m.root.visible=!solo||m.id===flags.selected;
    nav.setSingle(solo);dirty=true;annotations();water.invalidate();}
  const smooth=t=>t*t*(3-2*t);
  function pose(eye,aim){controls.target.copy(aim);cam.position.copy(eye);cam.lookAt(aim);cam.updateMatrixWorld(true);controls.update();dirty=true;}
  function travel(eye,aim,instant){
    take=null;const from=cam.position.clone(),at=controls.target.clone(),span=from.distanceTo(eye);
    const ramp=controls.enableDamping;controls.enableDamping=false;controls.update();controls.enableDamping=ramp;
    if(instant||!active||span<2){pose(eye,aim);notify();return;}
    let lift=0;
    if(flags.mode!=='single')for(let k=1;k<44;k++){const f=k/44,p=from.clone().lerp(eye,f),arch=4*f*(1-f);let top=blocks.ceiling(p.x,p.z);
      for(const m of models){if(m.world.containsPoint(new T.Vector3(p.x,m.center.y,p.z)))top=Math.max(top,m.world.max.y);}
      lift=Math.max(lift,(top+Math.min(18,2+span*.012)-p.y)/arch);}
    lift=T.MathUtils.clamp(lift,0,Math.max(60,Math.min(span*.35,1700)));
    take={from,at,eye:eye.clone(),aim:aim.clone(),lift,t:0,duration:T.MathUtils.clamp(1.1+span/4300,1.15,3.8)};notify();
  }
  const testCam=new T.PerspectiveCamera(),limit=new T.Vector3();
  function fit(p,targets=[]){
    if(!targets.length){
      p.eye.y=Math.max(p.eye.y,ground(p.eye.x,p.eye.z)+3,groups.buildings.visible?blocks.ceiling(p.eye.x,p.eye.z)+3:0);
      return p;
    }
    testCam.copy(cam,false);testCam.aspect=cam.aspect;testCam.updateProjectionMatrix();
    const offset=p.eye.clone().sub(p.aim),corners=[];
    for(const m of targets){
      const box=m.world;
      for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])corners.push(new T.Vector3(x,y,z));
    }
    for(let step=0;step<=42;step++){
      testCam.position.copy(p.aim).addScaledVector(offset,1+step*.064);testCam.lookAt(p.aim);testCam.updateMatrixWorld(true);
      if(corners.every(v=>{limit.copy(v).project(testCam);return Math.abs(limit.x)<.90&&Math.abs(limit.y)<.90&&limit.z<1;})||step===42){p.eye.copy(testCam.position);break;}
    }
    const floor=Math.max(g.waterLevel||0,ground(p.eye.x,p.eye.z),groups.buildings.visible?blocks.ceiling(p.eye.x,p.eye.z):0);
    p.eye.y=Math.max(p.eye.y,floor+3.1);
    return p;
  }
  function setMode(id,{instant=false,automatic=false}={}){if(!viewpoints[id])return false;
    if(!automatic)flags.tour=false;flags.mode=id;flags.selected=null;syncLayers();let p=presetPose(g,id);
    if(id==='bridge'){const bridge=byId.get('waibaidu');if(bridge){
      p={aim:bridge.center.clone(),eye:angleEye(bridge.center,bridge.view.distance,bridge.view.azimuth,12)};}}
    const visible={bund:['customs','pearl','jinmao','swfc','tower'],lujiazui:['pearl','jinmao','swfc','tower'],bridge:['waibaidu'],promenade:['customs','hsbc']};
    p=fit(p,(visible[id]||[]).map(k=>byId.get(k)).filter(Boolean));travel(p.eye,p.aim,instant);return true;}
  function focus(id,{instant=false,single=false,automatic=false}={}){const m=byId.get(id);if(!m)return false;
    if(!automatic)flags.tour=false;flags.selected=id;flags.mode=single?'single':'focus';flags.layers.landmarks=true;syncLayers();
    const v=m.view||{},a=Array.isArray(v.target)?new T.Vector3(m.x+v.target[0],m.y+v.target[1],m.z+v.target[2]):m.center.clone();
    const d=Math.max(+v.distance||m.width*1.65,m.height*1.42,42);let e=angleEye(a,d,v.azimuth??84,v.elevation??15);
    if(!single){if(['hsbc','customs','peace'].includes(id))e.y=ground(e.x,e.z)+10;const roof=blocks.ceiling(e.x,e.z);e.y=Math.max(e.y,roof+6);}
    const p=fit({eye:e,aim:a},[m]);travel(p.eye,a,instant);return true;
  }
  function resize(){const w=Math.max(2,container.clientWidth),h=Math.max(2,container.clientHeight);cam.aspect=w/h;cam.updateProjectionMatrix();renderer.setSize(w,h,false);dirty=true;}
  const observer=new ResizeObserver(resize);observer.observe(container);resize();theme();syncLayers();setMode('bund',{instant:true});
  function render(dt,elapsed=dt){
    if(flags.motion){u.clock.value+=Math.min(.5,elapsed);boats.update(u.clock.value);}
    if(flags.showPlaying&&flags.motion)u.show.value=(u.show.value+elapsed)%48;
    if(flags.tour&&!take){tourClock+=dt;if(tourClock>4.7){tourClock=0;const next=route[tourStep++%route.length];if(byId.has(next))focus(next,{automatic:true});else setMode(next,{automatic:true});}}
    if(take){const f=take;taking(f,dt);}else controls.update();
    const min=Math.max(g.waterLevel||0,ground(cam.position.x,cam.position.z))+1.5;if(cam.position.y<min){cam.position.y=min;cam.updateMatrixWorld(true);dirty=true;}
    cam.updateMatrixWorld(true);birds.update(u.clock.value,cam,flags.night,groups.birds.visible);
    sky.update(cam,'city');const streamed=groups.buildings.visible&&blocks.update(cam.position,cam);if(groups.trees.visible)trees.update(cam.position,cam);
    sunlight(cam,controls.target,flags.mode,flags.night?'night':'day',streamed,{buildings:groups.buildings.visible,vegetation:groups.trees.visible},flags.style,!u.night.value);
    const now=performance.now();if(dirty||now-lastLabel>220){annotations();lastLabel=now;dirty=false;}if(now-lastScore>100){onFrame(u.show.value);lastScore=now;}
    renderer.render(scene,cam);
    if(flags.night&&flags.style!=='clay'&&cam.position.y<14000)halo.render();
  }
  function taking(f,dt){f.t+=dt;const t=smooth(Math.min(1,f.t/f.duration)),e=f.from.clone().lerp(f.eye,t),a=f.at.clone().lerp(f.aim,t);
    const rise=f.lift*4*t*(1-t);e.y+=rise;a.y+=rise*.32;pose(e,a);if(f.t>=f.duration){take=null;notify();}}
  function tick(time){if(!active||disposed)return;raf=requestAnimationFrame(tick);const elapsed=lastTick?(time-lastTick)/1000:0;lastTick=time;render(Math.min(.16,elapsed),elapsed);}
  function setActive(value){if(disposed||active===!!value)return;active=!!value;if(active){resize();lastTick=0;raf=requestAnimationFrame(tick);}else{cancelAnimationFrame(raf);nav.clear();}}
  const api={state,setActive,setMode,focus,overview:o=>setMode('bund',o),
    setNight(v){flags.night=!!v;theme();notify();},setMotion(v){flags.motion=!!v;notify();},playShow(v=true){flags.showPlaying=!!v;if(v)flags.motion=true;notify();},
    seekShow(t){if(!Number.isFinite(+t))return;u.show.value=T.MathUtils.euclideanModulo(+t,48);water.invalidate();onFrame(u.show.value);notify();},
    setLabels(v){flags.labels=!!v;dirty=true;annotations();notify();},setStyle(v){flags.style=v==='clay'?'clay':'material';theme();notify();},
    setLayer(k,v){if(k in groups){flags.layers[k]=!!v;syncLayers();notify();}},setTour(v){flags.tour=!!v;tourStep=Math.max(0,route.indexOf(flags.selected||flags.mode)+1);tourClock=3;notify();},
    setDragMode(m){if(!['pan','orbit'].includes(m))return;flags.dragMode=m;nav.setMode(m);notify();},
    zoom(v){if(!(v>0))return;stopManual();const d=cam.position.clone().sub(controls.target);d.setLength(T.MathUtils.clamp(d.length()/v,controls.minDistance,controls.maxDistance));pose(controls.target.clone().add(d),controls.target);},
    dispose(){setActive(false);disposed=true;observer.disconnect();nav.dispose();detachLabels();controls.dispose();canvas.removeEventListener('pointerup',hit);layer.remove();halo.dispose();water.dispose();land.dispose();blocks.dispose();dayEnv.dispose();nightEnv.dispose();
      const geometries=new Set(),materials=new Set();scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of [].concat(o.material))materials.add(m);});for(const geo of geometries)geo.dispose();for(const m of materials)m.dispose();renderer.dispose();}
  };
  if(new URLSearchParams(location.search).has('capture'))window.shCapture={...api,camera:()=>({eye:cam.position.toArray(),aim:controls.target.toArray(),target:controls.target.toArray(),fov:cam.fov}),time(t){u.clock.value=t;boats.update(t);api.seekShow(t);},frame(){blocks.update(cam.position,cam,true);render(0);},
    view:(id,o={})=>setMode(id,{instant:true,...o}),landmark:(id,o={})=>focus(id,{instant:true,...o}),pose:(eye,aim)=>{take=null;pose(new T.Vector3(...eye),new T.Vector3(...aim));},groundAt:ground,groundPoint:nav.groundPoint,counts:flags.counts,
    project(x,y,z){const v=new T.Vector3(x,y,z).project(cam);return [(v.x*.5+.5)*canvas.clientWidth,(.5-v.y*.5)*canvas.clientHeight,v.z];},
    placement:()=>models.map(m=>({id:m.id,x:m.x,z:m.z,y:m.y,height:m.height,envelope:m.box,bridge:m.bridge})),
    stats:()=>({...renderer.info.render,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures})};
  return api;
}

