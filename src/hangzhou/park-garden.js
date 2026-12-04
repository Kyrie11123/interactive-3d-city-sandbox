import * as T from 'three';

// Mapped hedges, benches and soil beds use the same world-space GLB as Blender.
// Short meadow plants only need to be streamed within the readable ground view.
export async function makeParkGarden(geo,ground,uniforms,loader){
  const group=new T.Group(),batches=[],fixtures=[],cells=new Map();
  if(!geo.parkGrowth)return {group,count:0,update(){}};
  const [catalog,furniture]=await Promise.all([geo.parkSpecies,geo.parkFixtures].map(raw=>loader.parseAsync(raw,'')));
  const plants=new DataView(geo.parkGrowth.buffer,geo.parkGrowth.byteOffset,geo.parkGrowth.byteLength);
  const size=64,limit=2350,count=plants.byteLength/6;
  const key=(i,j)=>(i+512)*2048+j+512;
  for(let i=0;i<count;i++){
    const offset=i*6,x=plants.getInt16(offset,true),z=plants.getInt16(offset+2,true),k=key(Math.floor(x/size),Math.floor(z/size));
    if(!cells.has(k))cells.set(k,[]);cells.get(k).push(offset);
  }
  const mats=new Set();
  function outdoor(material,wind){
    if(mats.has(material))return;mats.add(material);
    material.envMapIntensity=.03;
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_maps>','');
      shader.uniforms.hzNight=uniforms.night;shader.uniforms.hzClay=uniforms.clay;
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float hzNight,hzClay;')
        .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.605,.57),hzClay*.93);')
        .replace('#include <opaque_fragment>','outgoingLight *= mix(1.0,0.37,hzNight);\n#include <opaque_fragment>');
      if(wind){
        shader.uniforms.hzSeconds=uniforms.seconds;
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float hzSeconds;')
          .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sin(hzSeconds*1.35 + instanceMatrix[3].x*.18+instanceMatrix[3].z*.07)*position.y*position.y*.075;');
      }
    };
    material.customProgramCacheKey=()=>wind?'hz-herb-wind-1':'hz-garden-1';
  }
  catalog.scene.traverse(o=>{
    if(!o.isMesh)return;
    const k=Number(o.userData.plantClass||o.name.slice(-1));outdoor(o.material,true);
    const mesh=new T.InstancedMesh(o.geometry,o.material,limit);mesh.name=o.name;mesh.count=0;mesh.frustumCulled=false;
    mesh.userData.farTree=true;mesh.receiveShadow=true;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);batches[k]=mesh;group.add(mesh);
  });
  const box=new T.Box3();
  furniture.scene.traverse(o=>{
    if(!o.isMesh)return;outdoor(o.material,false);o.castShadow=true;o.receiveShadow=true;
    box.setFromObject(o);fixtures.push({mesh:o,box:box.clone()});
  });group.add(furniture.scene);
  const last=new T.Vector3(Infinity,0,0),next=new T.Vector3(),object=new T.Object3D();
  function update(eye){
    if(last.distanceToSquared(eye)<3.5)return;last.copy(eye);
    for(const f of fixtures)f.mesh.visible=f.box.distanceToPoint(eye)<570;
    const near=eye.y-ground(eye.x,eye.z)<105;
    for(const mesh of batches)if(mesh)mesh.count=0;
    if(!near)return;
    const radius=128,ix=Math.floor(eye.x/size),iz=Math.floor(eye.z/size),draw=[];
    for(let i=ix-2;i<=ix+2;i++)for(let j=iz-2;j<=iz+2;j++)for(const a of cells.get(key(i,j))||[]){
      const x=plants.getInt16(a,true),z=plants.getInt16(a+2,true),d=(x-eye.x)**2+(z-eye.z)**2;
      const seed=plants.getUint8(a+5),k=plants.getUint8(a+4),range=k===1?65:radius;
      if(d>range*range||(d>76*76&&seed%3))continue;
      draw.push({x,z,d,k,seed});
    }
    draw.sort((a,b)=>a.d-b.d);
    for(const {x,z,k,seed} of draw){
      const mesh=batches[k];if(!mesh||mesh.count===limit)continue;
      next.set(x,ground(x,z)+(k===5?.10:.013),z);
      object.position.copy(next);object.rotation.y=seed*Math.PI/128;object.scale.setScalar(.76+.49*seed/255);
      object.updateMatrix();mesh.setMatrixAt(mesh.count++,object.matrix);
    }
    for(const mesh of batches)if(mesh?.count)mesh.instanceMatrix.needsUpdate=true;
  }
  return {group,update,count};
}
