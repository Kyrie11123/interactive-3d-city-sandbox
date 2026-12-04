import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import source from './surface-sentinel.json';

function bytes(s){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
  const raw=atob(s),out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}

// Apply to the terrain surface after installing the landscape materials.
// Source RGB is true-colour Sentinel-2. Classification and geometry exclude water and walls.
let pixels=null;
export function readSurfacePixels(){
  if(pixels)return pixels;
  const indices=gunzipSync(bytes(source.pixels)),pal=bytes(source.palette);
  const rgba=new Uint8Array(indices.length*4);
  for(let i=0;i<indices.length;i++){
    const id=indices[i],s=id*3,j=i*4;
    rgba[j]=id===255?113:pal[s];rgba[j+1]=id===255?119:pal[s+1];rgba[j+2]=id===255?109:pal[s+2];rgba[j+3]=id===255?0:255;
  }
  const [x,n,right]=source.bounds;
  pixels={rgba,w:source.w,h:source.h,x,n,step:(right-x)/source.w,rows:'south-to-north'};
  return pixels;
}

export function applySurfaceImagery(T,terrainMat){
  const {rgba}=readSurfacePixels();
  const tex=new T.DataTexture(rgba,source.w,source.h,T.RGBAFormat,T.UnsignedByteType);
  tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.anisotropy=4;tex.needsUpdate=true;
  const extent=new T.Vector4(...source.bounds);
  const original=terrainMat.onBeforeCompile,key=terrainMat.customProgramCacheKey(),gain={value:1};
  terrainMat.onBeforeCompile=shader=>{
    original.call(terrainMat,shader);
    shader.uniforms.nsSatellite={value:tex};
    shader.uniforms.nsSatelliteBounds={value:extent};
    shader.uniforms.nsSatelliteGain=gain;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 imgPoint;')
      .replace('#include <project_vertex>','imgPoint=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 imgPoint;uniform sampler2D nsSatellite;uniform vec4 nsSatelliteBounds;uniform float nsSatelliteGain;')
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        vec2 imgXY=vec2(imgPoint.x,-imgPoint.z);
        vec2 imgUV=(imgXY-nsSatelliteBounds.xy)/(nsSatelliteBounds.zw-nsSatelliteBounds.xy);
        vec2 imgEdge=min(imgXY-nsSatelliteBounds.xy,nsSatelliteBounds.zw-imgXY);
        vec4 measured=texture2D(nsSatellite,imgUV);
        float imgMask=measured.a*smoothstep(0.,120.,min(imgEdge.x,imgEdge.y))*smoothstep(-1.,-.15,imgPoint.y);
        vec3 imgNormal=cross(dFdx(imgPoint),dFdy(imgPoint));
        imgMask*=smoothstep(.16,.52,abs(imgNormal.y)/max(1e-5,length(imgNormal)));
        float imgGray=dot(measured.rgb,vec3(.2126,.7152,.0722));
        float wooded=max(smoothstep(.012,.084,measured.g-(measured.r+measured.b)*.5),
                         smoothstep(40.,200.,imgPoint.y));
        vec3 imgColour=mix(vec3(imgGray),measured.rgb,.84);
        // TCI is an interpreted colour image. Compress extreme brightness and retain ambient shading underneath.
        vec3 imgGain=clamp((imgColour+vec3(.04)) / vec3(.27,.28,.255),.26,1.8);
        vec3 imgRatio=diffuseColor.rgb*imgGain;
        vec3 imgObserved=imgColour*.81+vec3(.016,.018,.015);
        vec3 imgTarget=mix(imgObserved,imgRatio,.47);
        diffuseColor.rgb=mix(diffuseColor.rgb,imgTarget,imgMask*nsSatelliteGain*mix(.62,.31,wooded));`);
  };
  terrainMat.customProgramCacheKey=()=>key+'/sentinel-20261007';
  terrainMat.needsUpdate=true;
  return {setStrength(value){gain.value=T.MathUtils.clamp(value,0,1);},notice:source.notice,date:source.date};
}
