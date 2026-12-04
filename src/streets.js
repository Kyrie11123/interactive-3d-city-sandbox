import placement from './landmark-ground.json';
// Centre lines and viaduct piers use the same surveyed-way projection and
// display grade as the buffered Houhai roads. All distances here are metres.
export function finishStreets(T, layer, materials, data) {
  // Retain the contact occlusion shader. Only the darker asphalt vertex tones
  // receive the asphalt treatment; pedestrian paths keep their stone colour.
  for(const mat of [materials.hoRoads,materials.districtRoads]){
    const before=mat.onBeforeCompile, key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'/asphalt2';
    mat.onBeforeCompile=shader=>{
      before(shader);
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
        `#include <color_fragment>
        float nsPavement=1.-smoothstep(.47,.60,diffuseColor.g);
        vec3 nsAsphalt=mix(vec3(.18,.207,.205),vec3(.246,.251,.234),smoothstep(.43,.51,diffuseColor.r));
        diffuseColor.rgb=mix(diffuseColor.rgb,nsAsphalt,nsPavement*.86);`);
    };
  }
  const dummy=new T.Object3D();
  const concrete=new T.MeshStandardMaterial({color:'#a4a69c',roughness:.94});
  const omitted=new Set(placement.excludePierIndices||[]);
  const supports=data.piers.filter((p,i)=>!omitted.has(i));
  const piers=new T.InstancedMesh(new T.CylinderGeometry(1,1.12,1,8),concrete,supports.length);
  supports.forEach(([x,n,z,r],i)=>{
    const h=Math.max(.2,z-1.18);
    dummy.position.set(x,h*.5,-n);dummy.rotation.set(0,0,0);dummy.scale.set(r,h,r);
    dummy.updateMatrix();piers.setMatrixAt(i,dummy.matrix);
  });
  piers.name='桥墩';piers.computeBoundingSphere();layer.add(piers);
  const paint=new T.MeshBasicMaterial({color:'#c3c5aa',transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-5});
  const marks=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),paint,data.lanes.length);
  data.lanes.forEach(([x,n,u,v,h],i)=>{
    dummy.position.set((x+u)/2,h+.025,-(n+v)/2);
    dummy.rotation.set(0,Math.atan2(v-n,u-x),0);
    dummy.scale.set(Math.hypot(u-x,v-n),1,.30);dummy.updateMatrix();marks.setMatrixAt(i,dummy.matrix);
  });
  marks.name='车道分隔标线';marks.computeBoundingSphere();layer.add(marks);
  return (camera,target)=>{
    const d=camera.position.distanceTo(target),near=Math.hypot(target.x,target.z)<3200;
    piers.visible=near&&d<5800;
    paint.opacity=.58*(1-T.MathUtils.smoothstep(d,540,1900));
    marks.visible=near&&paint.opacity>.015;
  };
}
