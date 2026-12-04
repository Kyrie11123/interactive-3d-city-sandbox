import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import data from './urban-ground.json';

export function addUrbanGround(T,material){
  const raw=Uint8Array.from(atob(data.rgba),c=>c.charCodeAt(0));
  const tex=new T.DataTexture(gunzipSync(raw),data.w,data.h,T.RGBAFormat);
  tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'/urban-parcels';
  material.onBeforeCompile=shader=>{
    before.call(material,shader);
    shader.uniforms.urbanParcelMap={value:tex};
    shader.uniforms.urbanParcelBounds={value:new T.Vector4(data.x,data.n,data.w*data.step,data.h*data.step)};
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform sampler2D urbanParcelMap;uniform vec4 urbanParcelBounds;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 yardPos=vec2(nsWorld.x,-nsWorld.z);
      vec2 yardUV=(yardPos-urbanParcelBounds.xy)/urbanParcelBounds.zw;
      vec4 parcel=texture2D(urbanParcelMap,yardUV);
      float yardMask=step(0.,min(yardUV.x,yardUV.y))*step(max(yardUV.x,yardUV.y),1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,parcel.rgb,parcel.a*yardMask);`);
  };
  material.needsUpdate=true;
}
