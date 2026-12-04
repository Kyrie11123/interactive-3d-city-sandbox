// Quantized orthographic extents keep the depth texels fixed while orbiting
// the same block. The map is redrawn only when its actual casters or light move.
export function installSunShadows(T,renderer,scene,light,city){
  const mobile=matchMedia('(max-width: 680px)').matches;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  light.castShadow=true;scene.add(light.target);
  const shadow=light.shadow,cam=shadow.camera;
  const size=mobile?1024:2048;
  shadow.mapSize.set(size,size);shadow.bias=-.00012;shadow.normalBias=.58;
  cam.near=2;cam.far=10500;
  for(const key of ['terrain','roads','buildings','landmarks','trees']){
    city.layers[key].traverse(o=>{
      if(!o.isMesh)return;
      o.receiveShadow=!o.isInstancedMesh||key==='trees';
      o.castShadow=['buildings','landmarks','trees'].includes(key);
      if(key==='landmarks'&&['fine','mid'].includes(o.name))o.castShadow=false;
    });
  }
  city.layers.buildings.addEventListener('childadded',e=>{
    if(e.child.isMesh){e.child.castShadow=true;e.child.receiveShadow=true;}
  });
  const platform=scene.getObjectByName('地标观察台');
  platform?.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
  let previous='',previousBand=0;
  const shadowEye=new T.Vector3(Infinity,0,0);
  return (camera,target,mode,theme,loading,layerState,materialStyle,daylight=true)=>{
    const range=camera.position.distanceTo(target);
    const max=mobile?2350:4200;
    const active=daylight&&range<max;
    const band=range<420?420:range<900?850:range<1810?1510:2700;
    const step=band*.12;
    const x=Math.round(target.x/step)*step,y=Math.round(target.y/step)*step,z=Math.round(target.z/step)*step;
    const region=[active,mode,theme,band,x,y,z,layerState.buildings,layerState.vegetation,materialStyle].join('/');
    const casterMovement=mode!=='tower'&&active&&shadowEye.distanceToSquared(camera.position)>Math.pow(Math.max(50,range*.12),2);
    if(region===previous&&!loading&&!casterMovement)return;
    previous=region;
    shadowEye.copy(camera.position);
    light.castShadow=active;
    const lightDir=theme==='dusk'?[-.81,.42,-.47]:[-.59,.83,.30];
    light.target.position.set(x,y,z);light.position.set(x+3800*lightDir[0],y+3800*lightDir[1],z+3800*lightDir[2]);
    if(!active)return;
    if(band!==previousBand){
      cam.left=-band;cam.right=band;cam.top=band;cam.bottom=-band;cam.updateProjectionMatrix();
      previousBand=band;
    }
    renderer.shadowMap.needsUpdate=true;
  };
}
