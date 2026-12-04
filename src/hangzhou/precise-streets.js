import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Vector4} from 'three';

export async function attachPreciseStreets(geo,bytes,metadata){
  const data=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  data.scene.name='杭州实测街段 · 路缘、慢行与街具';
  data.scene.traverse(o=>{
    if(!o.isMesh)return;
    o.receiveShadow=true;
    o.castShadow=/灯片|镀锌钢|石墨金属|站牌/.test(o.name);
  });
  const sites=Object.values(metadata.sites);
  geo.preciseStreets={group:data.scene,sites,indices:new Map(sites.flatMap((s,i)=>s.wayIds.map(id=>[id,i+1]))),
    bounds:sites.map(s=>new Vector4(...s.bounds))};
}
