// Offline scene backend. Geographic meters are shared with the Blender sources.
// Web coordinates are east/up/south. All fine geometry is local to its tile.
import {createBuildings} from './building-city.js';
import {installLandscape} from './landscape.js';
import {installLandmarks,landmarkById,landmarkIndex} from './landmark-models.js';
import {finishStreets} from './streets.js';
import {createHinterland} from './hinterland.js';
import {addUrbanGround} from './urban-ground.js';
import {installLocalStreets} from './local-streets.js';
import {applySurfaceImagery} from './surface-imagery.js';
import {createNightShow} from './night-show.js';
const EAST = 102883.09038127749;
const NORTH = 110737.32513278464;
const LON = 113.94161089103632;
const LAT = 22.51778517713429;

const colors = [
  '#c6cdb8','#b4c1a7','#b0c39a','#95b08c','#74987a','#638773',
  '#8d9f8e','#647c72','#87b7b3','#77aaa7','#80a99d','#789777',
  '#d4d7cc','#d6d7cc','#d6d4c4','#f1efe4','#e6e7dd','#eee9d9',
  '#cad0c2','#a7b2ab','#b7ac88','#a6bb93','#c4ad94',
  '#94a99a','#b9b5ac','#97aba9','#bfbbab','#9ca89a','#79987a','#b8bcaa',
  '#74959e','#809ba3','#6a8893','#869fa4','#bdc5c5','#6f8387','#c7c9bb','#546e79',
];

function bin(data, Type) {
  const raw = atob(data);
  const buf = new Uint8Array(raw.length);
  for (let i=0;i<raw.length;i++) buf[i] = raw.charCodeAt(i);
  return new Type(buf.buffer);
}

export function createCity(THREE, scene, asset, options={}) {
  const colorTable = colors.map(v=>new THREE.Color(v));
  // Quantized vertex-color ramp is spatially interpolated by the GPU. Blending
  // vegetation and elevation avoids square GLO-30 resampling cells on hills.
  const lowland=new THREE.Color('#c8ceb5'),woodland=new THREE.Color('#89a483'),ridge=new THREE.Color('#53755f');
  for(let i=0;i<24;i++){
    const u=i/23;
    colorTable.push(u<.56?lowland.clone().lerp(woodland,u/.56):woodland.clone().lerp(ridge,(u-.56)/.44));
  }
  const stage = new THREE.Group();
  stage.name = '深圳南山 / 模型';
  scene.add(stage);
  const layers = {};
  const active = {};
  for (const key of ['terrain','water','roads','buildings','trees','landmarks']) {
    layers[key]=new THREE.Group();
    layers[key].name=key;
    active[key]=true;
    stage.add(layers[key]);
  }
  const tiles=[];
  const mat = (props={})=> new THREE.MeshStandardMaterial({
    color:0xffffff, vertexColors:true, roughness:.93, metalness:0, flatShading:true,
    side:THREE.DoubleSide, ...props,
  });
  const terrainMat=mat();
  const blockMat=mat();
  const treeMat=mat({vertexColors:false});
  const materialMap={
    terrain: terrainMat, districtBuildings: blockMat, hoBuildings: blockMat,
    districtWater:mat({roughness:.65,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3}),
    hoWater:mat({roughness:.65,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}),
    hoGreen:mat({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}),
    districtRoads:mat({polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}),
    hoRoads:mat({polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-5}),
    seaInk:mat({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3}),
  };
  const contourUniform={value:0};
  const contactUniform={value:.31};
  const contacts=(asset.contacts||[]).map(s=>{
    const texture=new THREE.DataTexture(bin(s.mask,Uint8Array),s.w,s.h,THREE.RedFormat,THREE.UnsignedByteType);
    texture.colorSpace=THREE.NoColorSpace;
    texture.magFilter=THREE.LinearFilter;
    texture.minFilter=THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps=true;
    texture.anisotropy=4;
    texture.needsUpdate=true;
    return {texture,bounds:new THREE.Vector4(...s.bounds)};
  });
  function shadeGround(material,landform) {
    material.customProgramCacheKey=()=> 'nanshan-surface-v3/'+landform+'/'+contacts.length;
    material.onBeforeCompile=shader=>{
      shader.uniforms.nsContours=contourUniform;
      shader.uniforms.nsContactStrength=contactUniform;
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 nsWorld;');
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',
        'nsWorld=(modelMatrix*vec4(transformed,1.0)).xyz;\n#include <project_vertex>');
      let declarations='varying vec3 nsWorld;\nuniform float nsContours;\nuniform float nsContactStrength;\n';
      let shade='';
      if(contacts.length===2) {
        for(let i=0;i<2;i++){
          shader.uniforms['nsContact'+i]={value:contacts[i].texture};
          shader.uniforms['nsBounds'+i]={value:contacts[i].bounds};
          declarations+='uniform sampler2D nsContact'+i+';\nuniform vec4 nsBounds'+i+';\n';
        }
        shade=`vec2 nsXY=vec2(nsWorld.x,-nsWorld.z);
        vec2 nsUV0=(nsXY-nsBounds0.xy)/(nsBounds0.zw-nsBounds0.xy);
        vec2 nsUV1=(nsXY-nsBounds1.xy)/(nsBounds1.zw-nsBounds1.xy);
        vec2 nsD0=min(nsXY-nsBounds0.xy,nsBounds0.zw-nsXY);
        vec2 nsD1=min(nsXY-nsBounds1.xy,nsBounds1.zw-nsXY);
        float nsOccl0=texture2D(nsContact0,nsUV0).r*smoothstep(0.,90.,min(nsD0.x,nsD0.y));
        float nsBlend=smoothstep(0.,56.,min(nsD1.x,nsD1.y));
        float nsOccl=mix(nsOccl0,texture2D(nsContact1,nsUV1).r,nsBlend);
        diffuseColor.rgb*=1.-nsContactStrength*nsOccl;`;
      }
      if(landform) {
        shade+=`float nsGrad=max(0.25,fwidth(nsWorld.y));
        float nsPhase=abs(fract(nsWorld.y/35.+.5)-.5)*35.;
        float nsLine=1.-smoothstep(nsGrad*.18,nsGrad*1.02+.33,nsPhase);
        float nsMask=smoothstep(30.,60.,nsWorld.y)*(1.-smoothstep(6.,15.,nsGrad));
        diffuseColor.rgb*=1.-nsContours*.21*nsLine*nsMask;`;
      }
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+declarations);
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+shade);
    };
  }
  for(const m of [terrainMat,materialMap.hoGreen,materialMap.districtRoads,materialMap.hoRoads])shadeGround(m,m===terrainMat);
  const layerKey = {
    terrain:'terrain',hoGreen:'terrain',districtBuildings:'buildings',hoBuildings:'buildings',
    districtWater:'water',hoWater:'water',districtRoads:'roads',hoRoads:'roads',seaInk:'water',
  };
  function geometry(packet,scale,idx32) {
    const positions=bin(packet.pos,Int16Array);
    const p=new Float32Array(positions.length);
    for (let i=0;i<p.length;i++) p[i]=positions[i]*scale;
    const tones=bin(packet.tone,Uint8Array);
    // Store palette in linear RGB bytes, then let the renderer handle output color space.
    const rgb=new Uint8Array(tones.length*3);
    for(let i=0;i<tones.length;i++){
      const c=colorTable[tones[i]]||colorTable[0];
      rgb[3*i]=Math.round(255*c.r);rgb[3*i+1]=Math.round(255*c.g);rgb[3*i+2]=Math.round(255*c.b);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(p,3));
    geo.setAttribute('color',new THREE.BufferAttribute(rgb,3,true));
    geo.setIndex(new THREE.BufferAttribute(bin(packet.idx,idx32?Uint32Array:Uint16Array),1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
  for (const packet of asset.batches) {
    if(packet.kind==='districtBuildings'||packet.kind==='hoBuildings')continue;
    const mesh=new THREE.Mesh(geometry(packet,packet.s,packet.u32), materialMap[packet.kind]);
    mesh.name=packet.kind;
    mesh.position.set(packet.origin[0],0,packet.origin[1]);
    layers[layerKey[packet.kind]].add(mesh);
    const center=mesh.geometry.boundingSphere.center.clone().add(mesh.position);
    tiles.push({mesh,kind:packet.kind,center,radius:mesh.geometry.boundingSphere.radius});
  }

  // One continuous matte water surface under the cut land; no overlapping ocean tiles.
  const seaMat=new THREE.MeshStandardMaterial({color:'#9cbfbd',roughness:.96,metalness:0});
  const ocean=new THREE.Mesh(new THREE.CircleGeometry(110000,100),seaMat);
  ocean.geometry.rotateX(-Math.PI/2);
  ocean.position.set(-3000,-4,6000);
  layers.water.add(ocean);

  // A separate neutral plinth supports building inspection without painting over the city.
  const studio=new THREE.Group();
  studio.name='地标观察台';
  const plinth=new THREE.Mesh(new THREE.CylinderGeometry(91,95,3.2,100),
    new THREE.MeshStandardMaterial({color:'#bbc4bf',roughness:.94}));
  plinth.position.y=-1.61;
  studio.add(plinth);
  const studioGround=new THREE.Mesh(new THREE.CircleGeometry(9500,96),
    new THREE.MeshStandardMaterial({color:'#bac6c3',roughness:1}));
  studioGround.rotation.x=-Math.PI/2;studioGround.position.y=-3.24;studio.add(studioGround);
  scene.add(studio);studio.visible=false;

  const dummy = new THREE.Object3D();
  function forest(list,local) {
    const group=new THREE.Group();
    group.name=local?'后海乔木':'南山绿地树群';
    const crowns=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,local?1:0),
      treeMat,list.length);
    const trunks=local?new THREE.InstancedMesh(new THREE.CylinderGeometry(.7,1,1,5,1),
      new THREE.MeshStandardMaterial({color:'#7d8071',roughness:.95}),list.length):null;
    const hues=['#8ba37e','#8aa08a','#a0af8a'].map(h=>new THREE.Color(h));
    for(let i=0;i<list.length;i++){
      const v=list[i];
      const x=local?v[0]/5:v[0],n=local?v[1]/5:v[1],h=local?v[3]/10:v[3]*1.8;
      const r=local?v[2]/10:v[3],base=local?v[5]/10:v[2];
      dummy.position.set(x,base+h*.65,-n);dummy.rotation.set(.06*(i%3),i*.85,.055*(i%4));
      dummy.scale.set(r,r*1.10,r*.91);dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix);
      crowns.setColorAt(i,hues[v[4]%hues.length]);
      if(trunks) {
        dummy.position.set(x,base+h*.27,-n);dummy.rotation.set(0,0,0);
        dummy.scale.set(Math.max(.13,r*.08),h*.54,Math.max(.13,r*.08));dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
      }
    }
    crowns.computeBoundingSphere();group.add(crowns);
    let medium=null;
    if(local){
      medium=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),treeMat,list.length);
      medium.instanceMatrix=crowns.instanceMatrix;medium.instanceColor=crowns.instanceColor;
      medium.boundingSphere=crowns.boundingSphere.clone();
      group.add(medium);medium.visible=false;
    }
    if(trunks){trunks.computeBoundingSphere();group.add(trunks);}
    layers.trees.add(group);
    return {group,crowns,trunks,medium};
  }
  const localTrees=forest(asset.trees,true);
  const regionTrees=forest(asset.regionalTrees,false);
  const terrainInfo=asset.terrain;
  const hf=bin(terrainInfo.data,Int16Array);
  function heightAt(x,z) {
    const a=Math.max(0,Math.min(terrainInfo.w-1.0001,(x-terrainInfo.x)/terrainInfo.step));
    const b=Math.max(0,Math.min(terrainInfo.h-1.0001,(-z-terrainInfo.n)/terrainInfo.step));
    const ix=Math.floor(a),iy=Math.floor(b),u=a-ix,v=b-iy,base=iy*terrainInfo.w+ix,w=terrainInfo.w;
    return .5*((1-u)*(1-v)*hf[base]+u*(1-v)*hf[base+1]+(1-u)*v*hf[base+w]+u*v*hf[base+w+1]);
  }
  const worldAt=(lon,lat)=>{const x=(lon-LON)*EAST,z=-(lat-LAT)*NORTH;return new THREE.Vector3(x,heightAt(x,z),z);};
  let mode='district',lastTheme='day',style='material';
  const nightShow=createNightShow(THREE,layers,heightAt);
  const models=installLandmarks(THREE,layers.landmarks,heightAt,{...options,nightLighting:nightShow.lighting});
  const landmarks=models.groups;
  const buildings=createBuildings(THREE,layers.buildings,heightAt,{
    excludeIds:new Set([...landmarkIndex.flatMap(model=>model.exclude),...JSON.parse(typeof document==='undefined'?'[]':document.getElementById('landmark-exclusions')?.textContent||'[]')])
  });
  const landscape=installLandscape(THREE,{layers,asset,tiles,materialMap,ocean,localTrees,regionTrees,heightAt,nightClock:nightShow.clock});
  addUrbanGround(THREE,terrainMat);
  const surfaceImagery=applySurfaceImagery(THREE,terrainMat);
  const updateStreets=finishStreets(THREE,layers.roads,materialMap,asset.streetDetails);
  const hinterland=createHinterland(THREE,layers.terrain,heightAt);
  const localStreets=installLocalStreets(THREE,layers,heightAt);
  let isolated='spring',reflectionRevision=0;
  function setMode(m,id=isolated) {
    if(!['district','houhai','tower'].includes(m))return;
    reflectionRevision++;
    if(landmarks.has(id))isolated=id;
    mode=m;studio.visible=m==='tower';
    models.setMode(m,isolated);
    if(studio.visible && landmarks.has(isolated)){
      const info=landmarkById.get(isolated);
      studio.position.copy(landmarks.get(isolated).position);
      studio.position.x+=info.center[0];studio.position.z+=info.center[2];
      // Keep the inspection platform clear of the footprint, including wide low venues.
      const horizontal=info.footRadius || Math.sqrt(Math.max(15**2,info.radius**2-(info.height*.5)**2));
      const scale=Math.max(.31,horizontal*1.15/91);
      plinth.scale.set(scale,1,scale);
    }
    for(const key in layers)layers[key].visible=(m==='tower'?key==='landmarks':active[key]);
  }
  function setLayer(id,value) {
    if(id==='imagery'){surfaceImagery.setStrength(value?1:0);return;}
    if(!(id in active))return;
    active[id]=!!value;setMode(mode);
  }
  function setTheme(theme) {
    const night=theme==='dusk'||theme==='night'||theme==='twilight';
    lastTheme=theme==='night'?'night':night?'dusk':'day';
    nightShow.setNight(theme==='night');
    contactUniform.value=night ? .19 : .31;
    seaMat.color.set(night?'#607e85':'#9cbfbd');
    studioGround.material.color.set(theme==='night'?'#293642':night?'#6b8283':'#bac6c3');
    plinth.material.color.set(theme==='night'?'#435263':night?'#83938c':'#bbc4bf');
    for(const m of [materialMap.districtRoads,materialMap.hoRoads])m.emissive.set(theme==='night'?'#100e0a':night?'#272015':'#000000');
    landscape.setTheme(lastTheme);
    buildings.setTheme(lastTheme);
  }
  function setStyle(wanted) {
    if(wanted!=='clay'&&wanted!=='material')return;
    reflectionRevision++;
    style=wanted;
    buildings.setStyle(style);
    models.setStyle(style);
  }
  function hysteresis(group,distance,threshold) {
    group.visible=distance<(group.visible?threshold*1.14:threshold*.90);
  }
  function update(camera,target) {
    if(lastTheme==='night')nightShow.resize();
    const cam=camera.position;
    const range=cam.distanceTo(target);
    const viewHeight=typeof window==='undefined'?900:Math.max(320,window.innerHeight);
    const pixelScale=900/viewHeight*Math.tan(THREE.MathUtils.degToRad(camera.fov||46)/2)/.4245;
    models.update(camera);
    if(mode==='tower')return;
    const focusRadius=Math.max(4000,range*2.45);
    for(const {mesh,kind,center,radius} of tiles) {
      const reach=focusRadius+radius;
      // The camera's own frustum handles side edges. This additional limit keeps
      // distant district draw calls out of localized street and island inspections.
      mesh.visible=(Math.abs(center.x-target.x)<reach && Math.abs(center.z-target.z)<reach);
    }
    localTrees.group.visible=Math.hypot(target.x,target.z)<focusRadius+1400 && range<16600;
    hysteresis(localTrees.crowns,range*pixelScale,1200);
    localTrees.medium.visible=!localTrees.crowns.visible;
    if(localTrees.trunks)localTrees.trunks.visible=range*pixelScale<1450;
    regionTrees.group.visible=range>1850&&range<20500;
    landscape.update(camera,target,mode);
    updateStreets(camera,target);
    hinterland.update(camera,target);
    localStreets.update(camera,target);
    const pending=buildings.update(camera,target,mode);
    if(pending)reflectionRevision++;
    return pending;
  }
  const setContours=(on)=>{contourUniform.value=on?1:0;};
  function reflectWater(renderer,scene,camera){
    if(mode!=='tower'&&active.water)landscape.reflect(renderer,scene,camera,models.revision+reflectionRevision);
  }
  return {layers,landmarks,models,worldAt,heightAt,update,setMode,setLayer,setTheme,setStyle,setContours,reflectWater,
    setShowTime(t){nightShow.setTime(t);buildings.setNightTime(t);},
    setWaterTime:landscape.setWaterTime,hasVisibleWater:landscape.waterInView,
    get mode(){return mode;},get theme(){return lastTheme;},get style(){return style;},meta:asset.meta};
}
