import {groundNavigation,dragToolbar,dragFromLabels} from '../map-navigation.js';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createSky} from '../sky.js';
import {createLandmarkEnvironment} from '../landmark-day-environment.js';
import {gradeGround,groundSampler,makeDistantTerrain,makeGround,makeRoads,makeWater} from './landscape.js';
import {regionalViews,tourStops} from './regions.js';
import {attachLandmarkLight,createNightEnvironment} from './illumination.js';
import {cityLightHalo} from './optics.js';
import {roofObservation} from '../district-finishes.js';
import {installDaylight} from './daylight.js';
import {makeParkGarden} from './park-garden.js';
import {inRing,makeBuildings,makeHorizonBuildings} from './urban-blocks.js';
import {makeTrees} from './arboretum.js';
import {estuaryBirds} from '../estuary-flyways.js';

const rads=T.MathUtils.degToRad;
const layerNames=['terrain','water','roads','buildings','trees','landmarks','birds'];
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const darkWater='#162d39',dayFog='#9bbbc4';

function contactFootprint(obj,box,x,z){
  // Project the actual lowest storey, including plinths, into world space.
  // A hull is used for grading only; display and picking retain all GLB holes.
  const pts=[],seen=new Set(),v=V(),cut=box.min.y+Math.min(4,Math.max(.9,(box.max.y-box.min.y)*.065));
  obj.updateMatrixWorld(true);
  obj.traverse(p=>{
    const pos=p.geometry?.getAttribute('position');if(!pos)return;
    for(let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/16000))){
      v.fromBufferAttribute(pos,i).applyMatrix4(p.matrixWorld);if(v.y>cut)continue;
      const east=Math.round((v.x+x)*2)/2,south=Math.round((v.z+z)*2)/2,k=east+':'+south;
      if(!seen.has(k)){seen.add(k);pts.push(new T.Vector2(east,south));}
    }
  });
  pts.sort((a,b)=>a.x-b.x||a.y-b.y);if(pts.length<3)return pts;
  const half=list=>{const stack=[];for(const p of list){while(stack.length>=2){
    const a=stack.at(-2),b=stack.at(-1);
    if((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>0)break;
    stack.pop();}stack.push(p);}stack.pop();return stack;};
  return [...half(pts),...half(pts.reverse())];
}

async function readModel(raw,loader,ground,uniforms){
  const info={...raw};
  const glb=info.glb;let result;
  if(ArrayBuffer.isView(glb))result=await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  else if(glb instanceof ArrayBuffer)result=await loader.parseAsync(glb,'');
  else if(typeof glb==='string')result=await loader.loadAsync(glb);
  else throw Error('缺少地标资料 · '+info.name);
  const obj=result.scene,box=new T.Box3().setFromObject(obj);
  if(box.isEmpty())throw Error('地标几何为空 · '+info.name);
  info.footprint=contactFootprint(obj,box,info.x,info.z);
  const levels=info.footprint.map(p=>ground(p.x,p.y)).sort((a,b)=>a-b);
  info.y=Number.isFinite(info.ground)?info.ground:(levels[Math.floor(levels.length*.45)]??ground(info.x,info.z));
  info.height=Number.isFinite(info.height)?info.height:box.max.y-box.min.y;
  info.envelope=[info.x+box.min.x,info.z+box.min.z,info.x+box.max.x,info.z+box.max.z];
  info.anchor=V(info.x+(box.min.x+box.max.x)*.5,info.y+box.max.y+7,info.z+(box.min.z+box.max.z)*.5);
  if(info.placement==='water'&&info.focusOffset)info.anchor.set(info.x+info.focusOffset[0],info.y+box.max.y+.7,info.z+info.focusOffset[2]);
  const aimRatio=info.height>155?.51:info.height>72?.45:.41;
  info.center=V(info.anchor.x,info.y+box.max.y*aimRatio,info.anchor.z);
  info.width=Math.max(box.max.x-box.min.x,box.max.z-box.min.z,info.height*1.15);
  obj.name=info.name;obj.position.set(info.x,info.y,info.z);obj.userData.landmarkId=info.id;
  const materials=new Set();
  obj.traverse(part=>{
    if(part.isMesh){
      part.userData.landmarkId=info.id;part.userData.originalMaterial=part.material;
      for(const m of Array.isArray(part.material)?part.material:[part.material]){
        if(!materials.has(m)){materials.add(m);attachLandmarkLight(m,info,uniforms);}
        if(m.map)m.map.anisotropy=4;
      }
    }
  });
  return {...info,obj,materials};
}

// The incoming page owns the controls and toolbar. No render context, pointer
// handler, WebGL resource or animation clock leaks into another active city.
export async function mountHangzhou({canvas,container=canvas.parentElement,geography:g,landmarks:manifest,onReady,onState,onPick,onFrame,night:initialNight=false}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.96;
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,1,32000),controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true;controls.dampingFactor=.10;controls.enablePan=true;
  controls.maxPolarAngle=Math.PI*.493;controls.minDistance=14;controls.maxDistance=59200;
  controls.screenSpacePanning=false;controls.rotateSpeed=.60;controls.zoomSpeed=.81;
  const hemi=new T.HemisphereLight('#f2f8f5','#bdb397',1.65),key=new T.DirectionalLight('#fff2ce',2.22);
  key.position.set(-3700,5100,2300);scene.add(hemi,key);
  const sky=createSky(T,scene),environment=createLandmarkEnvironment(T,renderer),nightEnvironment=createNightEnvironment(renderer),halo=cityLightHalo(renderer);
  scene.environment=environment.texture;scene.fog=new T.FogExp2(dayFog,.000033);
  const layers=Object.fromEntries(layerNames.map(id=>[id,new T.Group()]));
  for(const [id,layer] of Object.entries(layers)){layer.name=id;scene.add(layer);}
  const uniforms={night:{value:0},seconds:{value:0},showSeconds:{value:0},clay:{value:0},blockVisibility:{value:1}};
  let ground=groundSampler(g);
  const loader=new GLTFLoader(),clayMat=new T.MeshStandardMaterial({color:'#e8e4d8',roughness:.88,metalness:0});
  const models=[];
  let water,landscape,trees,garden,birds,buildings;
  function freeScene(){
    const geometries=new Set(),materials=new Set([clayMat]),textures=new Set();
    const reflectionTextures=new Set();
    water?.traverse(o=>{const target=o.getRenderTarget?.();if(target)reflectionTextures.add(target.texture);});
    scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of [].concat(o.material))materials.add(m);});
    for(const model of models)for(const m of model.materials)materials.add(m);
    for(const m of materials){
      for(const value of Object.values(m))if(value?.isTexture&&value!==environment.texture)textures.add(value);
      for(const u of Object.values(m.uniforms||{}))if(u?.value?.isTexture&&u.value!==environment.texture&&!reflectionTextures.has(u.value))textures.add(u.value);
    }
    for(const geometry of geometries)geometry.dispose();
    for(const m of materials)m.dispose();for(const t of textures)t.dispose();
    if(water?.userData.disposeTargets)water.userData.disposeTargets();else water?.getRenderTarget?.()?.dispose();
    environment.dispose();nightEnvironment.dispose();halo.dispose();buildings?.dispose?.();controls.dispose();renderer.dispose();
  }
  try{
    const tasks=await Promise.allSettled(manifest.map(raw=>{
      const item={...raw,x:Number.isFinite(raw.x)?raw.x:(raw.lon-g.origin[0])*96265,z:Number.isFinite(raw.z)?raw.z:(g.origin[1]-raw.lat)*110852};
      return readModel(item,loader,ground,uniforms);
    }));
    for(const task of tasks){if(task.status==='fulfilled'){models.push(task.value);layers.landmarks.add(task.value.obj);}}
    const failed=tasks.find(t=>t.status==='rejected');if(failed)throw failed.reason;
    ground=gradeGround(ground,models);
    buildings=makeBuildings(g.buildings,ground,models,uniforms,roofObservation(g));layers.buildings.add(buildings.mesh);
    if(g.contextBuildings?.length&&g.contextTerrain)layers.buildings.add(makeHorizonBuildings(g,groundSampler({terrain:g.contextTerrain}),uniforms));
    landscape=makeGround(g,buildings.occluders,models,uniforms,ground);layers.terrain.add(landscape.mesh);
    const distant=makeDistantTerrain(g,uniforms);if(distant)layers.terrain.add(distant);
    water=makeWater(g,uniforms);layers.water.add(water);
    layers.roads.add(makeRoads(g,ground,uniforms).group);
    trees=makeTrees(g,ground,uniforms,models);layers.trees.add(trees.group);
    garden=await makeParkGarden(g,ground,uniforms,loader);layers.trees.add(garden.group);
  }catch(error){freeScene();throw error;}
  const daylight=installDaylight(renderer,scene,key,layers);
  const byId=new Map(models.map(m=>[m.id,m])),layerState=Object.fromEntries(layerNames.map(k=>[k,true]));
  let active=true,night=!!initialNight,labels=true,motion=true,tour=false,style='material',mode='overview',selected=null,ready=false,disposed=false;
  let raf=0,last=0,clock=0,routeTime=0,flight=null,tourCursor=0,dirty=true,manuallyRotated=false;
  const rendering={drawCalls:0,triangles:0};
  const groups={city:models.filter(m=>/市民|剧院|国际会议|来福士/.test(m.name)),lotus:models.filter(m=>/莲花|体育|游泳|网球/.test(m.name))};
  const counts={buildings:buildings.stats.drawn,showBuildings:buildings.stats.lit,showByUse:buildings.stats.litByUse,footprintsReplaced:buildings.stats.replaced,landmarks:models.length,trees:trees.count,roads:g.roads.length,water:g.water.length};
  counts.herbs=garden.count;
  counts.treesRemovedAtLandmarks=trees.removedAtLandmarks;
  function state(){return {active,night,motion,tour,labels,style,mode,selected,ready,flying:!!flight,layers:{...layerState},
    counts:{...counts,buildingTiles:buildings.stats.tiles,detailTiles:buildings.stats.detailTiles},rendering:{...rendering}};}
  function emit(){dirty=true;if(water)water.userData.freshReflection=true;onState?.(state());}
  const labelLayer=document.createElement('div');labelLayer.className='hz-label-layer';container.append(labelLayer);
  const buttons=new Map();
  for(const m of models){
    const b=document.createElement('button');b.type='button';b.className='hz-map-label';b.textContent=m.name;b.dataset.landmark=m.id;
    b.addEventListener('click',()=>{focus(m.id);onPick?.(m.id);});labelLayer.append(b);buttons.set(m.id,b);
  }
  const scratch=V(),axes=V(),raycaster=new T.Raycaster(),mouse=new T.Vector2();
  // Spatial index shared by the approach selector and the flight planner.
  const bin=96,tiles=new Map(),siteObstacles=models.filter(m=>m.id!=='santan').map(m=>({box:m.envelope,outer:m.footprint,height:m.y+m.height,base:m.y,id:m.id}));
  for(const obstacle of [...buildings.occluders,...siteObstacles]){
    const [x0,z0,x1,z1]=obstacle.box;
    for(let i=Math.floor(x0/bin);i<=Math.floor(x1/bin);i++)for(let j=Math.floor(z0/bin);j<=Math.floor(z1/bin);j++){
      const k=i+':'+j;if(!tiles.has(k))tiles.set(k,[]);tiles.get(k).push(obstacle);
    }
  }
  function ceiling(x,z,skipId){
    let ymax=ground(x,z);
    for(const b of tiles.get(Math.floor(x/bin)+':'+Math.floor(z/bin))||[]){
      if(skipId&&b.id===skipId)continue;
      const [x0,z0,x1,z1]=b.box;
      if(b.height>ymax&&x>=x0&&x<=x1&&z>=z0&&z<=z1&&inRing(x,z,b.outer))ymax=b.height;
    }
    return ymax;
  }
  birds=estuaryBirds('hangzhou',ceiling);layers.birds.add(birds.group);counts.birds=birds.count;
  function centerOf(list,fallback){return list.length?list.reduce((p,m)=>p.add(m.center),V()).multiplyScalar(1/list.length):fallback;}
  const central=centerOf(groups.city,V(-1110,35,-1430)),olympic=centerOf(groups.lotus,V(610,32,465));
  const midpoint=central.clone().lerp(olympic,.49);midpoint.x-=111;midpoint.z-=85;midpoint.y=55;
  const meta={...regionalViews(V,ground),overview:{target:midpoint,radius:3250,az:135,el:12},river:{target:central,radius:1740,az:136,el:11},olympic:{target:olympic,radius:1350,az:320,el:17}};
  function cameraFor(target,radius,az,el){
    const a=rads(az),h=rads(el),flat=Math.cos(h)*radius;
    return V(target.x+Math.sin(a)*flat,target.y+Math.sin(h)*radius,target.z-Math.cos(a)*flat);
  }
  function applyLayers(){
    controls.minDistance=selected==='santan'?3.5:14;
    navigation.setSingle(mode==='single');dragButtons.single(mode==='single');
    for(const k of layerNames)layers[k].visible=layerState[k]&&(mode!=='single'||k==='landmarks');
    uniforms.blockVisibility.value=+layers.buildings.visible;
    for(const m of models)m.obj.visible=mode!=='single'||m.id===selected;
  }
  function move(target,eye,{instant=false}={}){
    const travel=camera.position.distanceTo(eye),fromTarget=controls.target.clone(),fromEye=camera.position.clone();
    controls.autoRotate=false;manuallyRotated=false;
    controls.enableDamping=false;controls.update();controls.enableDamping=true;
    if(instant){flight=null;controls.target.copy(target);camera.position.copy(eye);camera.lookAt(target);controls.update();}
    else{
      const dx=eye.x-fromEye.x,dz=eye.z-fromEye.z,span=Math.max(1,Math.hypot(dx,dz));
      const bend=travel>380?Math.min(150,span*.06):0,bx=-dz/span*bend,bz=dx/span*bend;
      const samples=Math.max(48,Math.ceil(span/5));
      // Enter and leave low lakeside viewpoints smoothly below the cruising clearance.
      const gap=p=>T.MathUtils.clamp(p.y-ceiling(p.x,p.z),.45,5);
      const departing=gap(fromEye),arriving=gap(eye);
      let lift=Math.min(330,travel*.089);
      if(mode!=='single')for(let i=1;i<samples;i++){
        const u=i/samples,arc=Math.sin(Math.PI*u),x=fromEye.x+dx*u+bx*arc,z=fromEye.z+dz*u+bz*arc;
        const clearance=Math.min(T.MathUtils.lerp(departing,5,T.MathUtils.smoothstep(span*u,0,48)),
          T.MathUtils.lerp(arriving,5,T.MathUtils.smoothstep(span*(1-u),0,48)));
        const safe=Math.max(ceiling(x,z),ceiling(x+1.8,z),ceiling(x-1.8,z),ceiling(x,z+1.8),ceiling(x,z-1.8))+clearance;
        lift=Math.max(lift,(safe-T.MathUtils.lerp(fromEye.y,eye.y,u))/arc);
      }
      const look=(pos,at)=>new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(pos,at,camera.up));
      const fromRotation=look(fromEye,fromTarget),toRotation=look(eye,target);
      const across=span>1300?look(fromEye,fromEye.clone().add(V(dx/span,-.22,dz/span))):null;
      flight={fromEye,eye:eye.clone(),target:target.clone(),fromRange:fromEye.distanceTo(fromTarget),toRange:eye.distanceTo(target),
        fromRotation,toRotation,across,bx,bz,time:0,duration:T.MathUtils.clamp(1.19+travel*.00083,1.18,5.25),lift};
    }
    dirty=true;
  }
  function preset(name,options={}){
    mode=name;selected=null;tour=!!options.touring;
    const p=meta[name]||meta.overview;
    const eye=p.street?approach(p.target,p.radius,p.az,p.el,null):cameraFor(p.target,p.radius,p.az,p.el);
    move(p.target,eye,options);applyLayers();emit();
  }
  function approach(target,radius,az,elev,skipId){
    const clear=(p,last)=>p.y>ceiling(p.x,p.z,last?skipId:null)+3;
    let safest=null,score=-Infinity;
    for(const offset of [0,12,-12,24,-24,42,-42,68,-68,95,-95,135,180]){
      const e=cameraFor(target,radius,az+offset,elev);
      e.y=Math.max(ground(e.x,e.z)+6,e.y);
      if(!clear(e,false))continue;
      let open=0;
      for(const u of [.14,.28,.42,.56,.70,.84])if(clear(scratch.copy(e).lerp(target,u),true))open++;
      if(open===6)return e;
      if(open>score){safest=e;score=open;}
    }
    if(safest)return safest;
    const e=cameraFor(target,radius,az,elev);e.y=Math.max(e.y,ceiling(e.x,e.z)+7);return e;
  }
  function focusPoint(name,x,z,options={}){
    if(!Number.isFinite(x)||!Number.isFinite(z)||!String(name||'').trim())return false;
    const [x0,z0,x1,z1]=g.bounds;if(x<x0||x>x1||z<z0||z>z1)return false;
    const target=V(x,ground(x,z)+(options.height??9),z),az=options.azimuth??Math.atan2(camera.position.x-x,z-camera.position.z)*180/Math.PI;
    const radius=options.distance??(target.y>80?745:615),eye=approach(target,radius,az,options.elevation??17,null);
    selected=null;mode='place';tour=false;move(target,eye,options);applyLayers();emit();return true;
  }
  function focus(id,options={}){
    const m=byId.get(id);if(!m)return false;
    const keepTour=!!options.touring;
    selected=id;if(!keepTour)tour=false;mode=options.single?'single':'landmark';
    const view=(options.single?m.singleView:null)||m.view||{},ratio=1.16/Math.max(.38,Math.min(1.16,camera.aspect));
    const waterGroup=m.placement==='water'&&m.focusOffset;
    const radius=Math.max(Number(options.distance??(waterGroup?(options.group?91:7):view.distance))||m.width*1.58,m.height>155?m.height*1.93:0)*ratio;
    const target=m.center.clone();
    if(view.target&&Array.isArray(view.target))target.set(m.x+view.target[0],m.y+view.target[1],m.z+view.target[2]);
    if(waterGroup){
      const d=options.group?[0,1.05,0]:m.focusOffset;target.set(m.x+d[0],m.y+d[1],m.z+d[2]);
    }
    const elev=options.elevation??(waterGroup&&options.group?24:Number.isFinite(view.elevation)?view.elevation:12);
    const az=options.azimuth??(Number.isFinite(view.azimuth)?view.azimuth:145);
    const eye=mode==='single'||waterGroup?cameraFor(target,radius,az,elev):approach(target,radius,az,elev,id);
    if(waterGroup&&mode!=='single')eye.y=Math.max(eye.y,m.waterLevel+1);
    controls.minDistance=waterGroup?3.5:14;
    move(target,eye,options);applyLayers();emit();return true;
  }
  function setMode(next,options={}){
    if(next==='single'){if(selected||models.length)focus(selected||models[0].id,{...options,single:true});}
    else preset(meta[next]?next:'overview',options);
  }
  function setNight(on){
    if(on&&!night){uniforms.showSeconds.value=0;showPlaying=true;}
    night=!!on;uniforms.night.value=+night;sky.setTheme(night?'night':'day');
    hemi.color.set(night?'#a3bed4':'#f2f8f5');hemi.groundColor.set(night?'#414752':'#bdb397');hemi.intensity=night?.49:1.65;
    key.color.set(night?'#b4c5ef':'#fff2ce');key.intensity=night?.68:2.22;
    scene.environment=night?nightEnvironment.texture:environment.texture;scene.environmentIntensity=night?.84:.82;scene.background=new T.Color(night?darkWater:dayFog);scene.fog.color.copy(scene.background);emit();
  }
  function setStyle(s){
    style=s==='clay'?'clay':'material';uniforms.clay.value=+(style==='clay');
    for(const m of models)m.obj.traverse(o=>{if(o.isMesh)o.material=style==='clay'?clayMat:o.userData.originalMaterial;});
    emit();
  }
  function resize(){
    const rect=canvas.getBoundingClientRect(),w=Math.round(rect.width),h=Math.round(rect.height);
    if(w<1||h<1)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
  }
  const observer=new ResizeObserver(resize);observer.observe(container);
  function project(id){
    const m=byId.get(id);if(!m)return null;const v=scratch.copy(m.anchor).project(camera);
    return {x:(v.x+1)*.5*canvas.clientWidth,y:(1-v.y)*.5*canvas.clientHeight,visible:v.z>0&&v.z<1&&Math.abs(v.x)<1.02&&Math.abs(v.y)<.98};
  }
  function placeLabels(){
    labelLayer.hidden=!labels||!layers.landmarks.visible||mode==='single';
    if(labelLayer.hidden)return;
    const boxes=[],rank=models.slice().sort((a,b)=>a.id===selected?-1:b.id===selected?1:a.priority-b.priority||camera.position.distanceToSquared(a.center)-camera.position.distanceToSquared(b.center));
    const focal=mode==='landmark'?byId.get(selected):null;
    let subject=null;
    if(focal){
      const [x0,z0,x1,z1]=focal.envelope,rect=[Infinity,Infinity,-Infinity,-Infinity];
      for(const x of [x0,x1])for(const z of [z0,z1])for(const y of [focal.y,focal.y+focal.height]){
        const v=scratch.set(x,y,z).project(camera),sx=(v.x+1)*.5*canvas.clientWidth,sy=(1-v.y)*.5*canvas.clientHeight;
        rect[0]=Math.min(rect[0],sx);rect[1]=Math.min(rect[1],sy);rect[2]=Math.max(rect[2],sx);rect[3]=Math.max(rect[3],sy);
      }
      subject=rect;
    }
    for(const m of rank){
      const b=buttons.get(m.id),p=project(m.id),w=Math.max(76,m.name.length*13+21),h=24;
      const box=[p.x-w*.5,p.y-h,p.x+w*.5,p.y];
      const overlap=boxes.some(a=>!(a[2]+6<box[0]||a[0]-6>box[2]||a[3]+4<box[1]||a[1]-4>box[3]));
      const behind=focal&&m!==focal&&camera.position.distanceToSquared(m.center)>camera.position.distanceToSquared(focal.center);
      const coversSubject=behind&&box[2]>subject[0]&&box[0]<subject[2]&&box[3]>subject[1]&&box[1]<subject[3];
      b.hidden=!p.visible||overlap||coversSubject;if(b.hidden)continue;
      b.classList.toggle('selected',selected===m.id);
      b.style.transform='translate('+p.x.toFixed(1)+'px,'+p.y.toFixed(1)+'px) translate(-50%,-100%)';boxes.push(box);
    }
  }
  function advanceTour(){
    const id=tourStops[tourCursor++%tourStops.length];
    if(byId.has(id))focus(id,{touring:true});else preset(id,{touring:true});
    routeTime=0;
  }
  function setTour(on){tour=!!on;if(tour){tourCursor=0;advanceTour();}else emit();}
  function stopControl(){const notify=!!flight||tour;flight=null;tour=false;manuallyRotated=true;controls.autoRotate=false;if(notify)emit();dirty=true;}
  controls.addEventListener('start',stopControl);
  controls.addEventListener('change',()=>{dirty=true;});
  const navigation=groundNavigation({camera,controls,canvas,ground:(x,z)=>ground(x,z),start:stopControl,change:()=>{dirty=true;}});
  const dragButtons=dragToolbar(document.getElementById('hz-navigation'),v=>navigation.setMode(v));
  const releaseLabelDrag=dragFromLabels(labelLayer,canvas);
  let press=null;
  function down(e){press=[e.clientX,e.clientY];}
  function tap(e){
    if(navigation.moved(e.pointerId)||!active||!press||e.button!==0||Math.hypot(e.clientX-press[0],e.clientY-press[1])>5)return;
    const box=canvas.getBoundingClientRect();mouse.set((e.clientX-box.left)/box.width*2-1,1-(e.clientY-box.top)/box.height*2);
    if(!layers.landmarks.visible)return;raycaster.setFromCamera(mouse,camera);
    const hit=raycaster.intersectObjects(models.filter(m=>m.obj.visible).map(m=>m.obj),true).find(x=>x.object.userData.landmarkId);
    if(hit){const id=hit.object.userData.landmarkId;focus(id);onPick?.(id);}press=null;
  }
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointerup',tap);
  function tick(now){
    raf=0;if(!active||disposed)return;const elapsed=Math.max(0,last?(now-last)/1000:0),dt=Math.min(.05,elapsed);last=now;
    if(motion){clock+=Math.min(.5,elapsed);uniforms.seconds.value=clock;}
    if(night&&showPlaying&&motion)uniforms.showSeconds.value=(uniforms.showSeconds.value+elapsed)%48;
    if(tour&&!flight){routeTime+=dt;if(routeTime>3.8)advanceTour();}
    if(flight){
      flight.time+=dt;const u=Math.min(1,flight.time/flight.duration),ease=u*u*u*(10+u*(-15+6*u));
      const arc=Math.sin(Math.PI*ease);
      camera.position.lerpVectors(flight.fromEye,flight.eye,ease);
      camera.position.x+=arc*flight.bx;camera.position.y+=arc*flight.lift;camera.position.z+=arc*flight.bz;
      if(flight.across){
        if(ease<=.5)camera.quaternion.slerpQuaternions(flight.fromRotation,flight.across,T.MathUtils.smoothstep(ease,0,.5));
        else camera.quaternion.slerpQuaternions(flight.across,flight.toRotation,T.MathUtils.smoothstep(ease,.5,1));
      }else camera.quaternion.slerpQuaternions(flight.fromRotation,flight.toRotation,ease);
      const r=T.MathUtils.lerp(flight.fromRange,flight.toRange,ease);
      controls.target.copy(camera.position).add(axes.set(0,0,-r).applyQuaternion(camera.quaternion));
      if(u===1)controls.target.copy(flight.target);
      dirty=true;
      if(u===1){flight=null;emit();}
    }
    controls.autoRotate=mode==='single'&&motion&&!manuallyRotated&&!flight;
    controls.autoRotateSpeed=.82;controls.update(dt);
    const medGround=ground(camera.position.x,camera.position.z)+2.8;
    if(camera.position.y<medGround&&mode!=='single')camera.position.y=medGround;
    const range=camera.position.distanceTo(controls.target);
    camera.near=Math.max(.34,Math.min(8,range*.0014));camera.far=Math.max(62000,range+45000);camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);sky.update(camera,mode==='single'?'tower':'district');
    if(dirty||motion)birds.update(clock,camera,night,layers.birds.visible);
    if(layers.trees.visible){trees.update(camera.position,camera);garden.update(camera.position);}
    if(layers.terrain.visible)landscape.update?.(camera.position);
    const streamed=layers.buildings.visible&&buildings.update(camera.position,camera);if(streamed)dirty=true;
    daylight(camera,controls.target,mode,night?'night':'day',streamed,{buildings:layerState.buildings,vegetation:layerState.trees},style,!night);
    if(dirty||motion){renderer.render(scene,camera);rendering.drawCalls=renderer.info.render.calls;rendering.triangles=renderer.info.render.triangles;
      if(night&&style==='material'&&camera.position.y<12000)halo.render();
      if(dirty)placeLabels();onFrame?.(camera.position,controls.target,!!flight,clock,uniforms.showSeconds.value,showPlaying&&motion);dirty=false;}
    raf=requestAnimationFrame(tick);
  }
  function setActive(next){if(disposed)return;if(!next)navigation.clear();active=!!next;controls.enabled=active;last=0;
    if(raf){cancelAnimationFrame(raf);raf=0;}if(active){resize();dirty=true;raf=requestAnimationFrame(tick);}emit();}
  function setLayer(key,value){if(!(key in layerState))return;layerState[key]=!!value;applyLayers();emit();}
  function setMotion(on){
    motion=!!on;
    if(!motion){
      // OrbitControls keeps the last auto-rotation delta in its damping
      // buffer. Drain it while retaining the exact pose the viewer stopped.
      const eye=camera.position.clone(),target=controls.target.clone();
      controls.autoRotate=false;controls.enableDamping=false;controls.update();
      camera.position.copy(eye);controls.target.copy(target);controls.update();controls.enableDamping=true;
      if(layers.buildings.visible)buildings.settle(camera.position,camera);
    }
    emit();
  }
  function zoom(factor=1.25){
    if(!(factor>0))return;stopControl();axes.subVectors(camera.position,controls.target);const d=axes.length();
    axes.setLength(T.MathUtils.clamp(d/factor,controls.minDistance,controls.maxDistance));camera.position.copy(controls.target).add(axes);controls.update();dirty=true;
  }
  function dispose(){
    if(disposed)return;disposed=true;active=false;if(raf)cancelAnimationFrame(raf);
    if(window.hzCapture===capture)delete window.hzCapture;
    document.removeEventListener('visibilitychange',resetFrameClock);key.shadow.dispose();
    navigation.dispose();dragButtons.dispose();releaseLabelDrag();observer.disconnect();canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointerup',tap);
    labelLayer.remove();freeScene();renderer.forceContextLoss();
  }
  let showPlaying=true;
  const resetFrameClock=()=>{last=0;};document.addEventListener('visibilitychange',resetFrameClock);
  function seekShow(t){if(!Number.isFinite(t))return;uniforms.showSeconds.value=((t%48)+48)%48;water.userData.freshReflection=true;dirty=true;}
  function playShow(on){showPlaying=!!on;if(on&&!motion)setMotion(true);dirty=true;}
  resize();setNight(initialNight);preset('overview',{instant:true});ready=true;emit();raf=requestAnimationFrame(tick);
  const capture=new URLSearchParams(location.search).get('capture')==='1'?{
    time(t){if(!Number.isFinite(t))return;clock=t;uniforms.seconds.value=t;seekShow(t);},
    view(id){preset(id,{instant:true});},
    landmark(id,options={}){return focus(id,{...options,instant:true});},
    foundation(id){
      const m=byId.get(id);if(!m)return null;
      const ring=m.footprint;
      const sample=[[m.x,m.z]];
      for(const [index,p] of ring.entries()){
        const q=ring[(index+1)%ring.length];sample.push([p.x,p.y],[(p.x+q.x)*.5,(p.y+q.y)*.5]);
      }
      const meshes=[],down=V(0,-1,0),probe=new T.Raycaster();
      landscape.mesh.traverse(o=>{if(o.userData.groundSurface)meshes.push(o);});
      return {base:m.y,height:m.height,envelope:m.envelope,points:sample.map(([x,z])=>{
        probe.set(V(x,m.y+600,z),down);
        const hit=probe.intersectObjects(meshes,false)[0];return [x,z,ground(x,z),hit?.point.y??null];
      })};
    },
    pose(x,z,options={}){return focusPoint('取景',x,z,{...options,instant:true});},
    frame(target,eye){selected=null;mode='place';tour=false;move(V(...target),V(...eye),{instant:true});applyLayers();emit();},
    groundAt(x,y){return navigation.groundPoint(x,y);},
    camera(){return {target:controls.target.toArray(),eye:camera.position.toArray(),fov:camera.fov};},
    counts(){return {...counts};},
    eye(){return camera.position.toArray();}
  }:null;
  if(capture)window.hzCapture=capture;
  const api={setActive,setNight,setStyle,setLayer,setMode,setTour,seekShow,playShow,setLabels(v){labels=!!v;emit();},setMotion,
    focus,focusPoint,overview(options){preset('overview',options);},zoom,resize,dispose,state,project,landmarks:manifest};
  onReady?.(state());return api;
}
