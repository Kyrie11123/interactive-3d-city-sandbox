import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import pack from './hinterland-data.json';

function values(text,Type){
  const raw=atob(text), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  const d=gunzipSync(bytes);
  return new Type(d.buffer,d.byteOffset,d.byteLength/Type.BYTES_PER_ELEMENT);
}

export function createHinterland(T,parent,heightAt){
  const xy=values(pack.xy,Int32Array), hm=values(pack.h,Int16Array);
  const idx=values(pack.i,Uint32Array);
  const positions=new Float32Array(hm.length*3);
  const horizontalScale=pack.xyScale||.1;
  for(let i=0;i<hm.length;i++){
    positions[i*3]=xy[i*2]*horizontalScale;
    positions[i*3+1]=hm[i]*.1;
    positions[i*3+2]=-xy[i*2+1]*horizontalScale;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(positions,3));
  g.setIndex(new T.BufferAttribute(idx,1));
  g.computeVertexNormals();g.computeBoundingSphere();
  // Vegetation is resolved as distant canopy colour. No city blocks or trees
  // are invented on the far side of the administrative boundary.
  const mat=new T.MeshStandardMaterial({roughness:1,color:0xffffff,transparent:true,depthWrite:true});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 hlPos;')
      .replace('#include <project_vertex>','hlPos=position;\n#include <project_vertex>');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 hlPos;
      float hlHash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float hlNoise(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(hlHash(i),hlHash(i+vec2(1,0)),f.x),mix(hlHash(i+vec2(0,1)),hlHash(i+1.),f.x),f.y);}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 loc=hlPos.xz;float h=hlPos.y;
        float broad=hlNoise(loc*.0046), woods=hlNoise(loc*.019+2.*broad);
        float grain=mix(hlNoise(loc*.065+broad),.5,smoothstep(.23,.9,max(fwidth(loc.x),fwidth(loc.y))*.065));
        float vegetation=smoothstep(22.,94.,h+22.*broad);
        vec3 low=mix(vec3(.32,.35,.275),vec3(.43,.44,.35),broad*.72+woods*.28);
        vec3 forest=mix(vec3(.036,.092,.065),vec3(.113,.196,.115),.53*broad+.32*woods+.15*grain);
        diffuseColor.rgb=mix(low,forest,vegetation);
        float haze=smoothstep(2600.,12800.,length(hlPos-cameraPosition))*.52;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.34,.33),haze);`);
  };
  mat.customProgramCacheKey=()=> 'nanshan-exterior-relief-1';
  const mesh=new T.Mesh(g,mat);mesh.name='区外地形 · 珠江口及新界';
  parent.add(mesh);
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  function update(camera,target){
    const range=camera.position.distanceTo(target);
    const above=Math.max(0,camera.position.y-heightAt(target.x,target.z));
    const alpha=(1-smooth(6500,12500,range))*(1-smooth(3600,8200,above));
    mat.opacity=alpha;
    mesh.visible=alpha>.003;
  }
  return {update,mesh};
}
