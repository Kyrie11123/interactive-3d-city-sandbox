import * as T from 'three';
import {installSunShadows} from '../sun-shadows.js';

// The Shenzhen renderer uses a stabilised, camera-centred sun depth map.
// Hangzhou also has custom shaders for terrain and OSM streets. Have them
// receive that same depth map before the material is tone-mapped.
function receiveDaylight(m){
  if(!m.isShaderMaterial||m.userData.cityDaylight||!m.fragmentShader.includes('#include <tonemapping_fragment>'))return;
  m.userData.cityDaylight=true;m.lights=true;
  m.uniforms={...T.UniformsUtils.clone(T.UniformsLib.lights),...m.uniforms};
  m.vertexShader='#include <shadowmap_pars_vertex>\n'+m.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/,s=>s+`
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 hzWorld=modelMatrix*vec4(position,1.);
    vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*(hzWorld+vec4(0.,.30,0.,0.));
    #endif
    `);
  m.fragmentShader='#include <packing>\n#include <shadowmap_pars_fragment>\n'+m.fragmentShader.replace('#include <tonemapping_fragment>',`
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    float hzLit=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,
      directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,
      directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
    gl_FragColor.rgb*=mix(vec3(.57,.63,.71),vec3(1.),hzLit);
    #endif
    #include <tonemapping_fragment>`);
  m.needsUpdate=true;
}
export function installDaylight(renderer,scene,light,layers){
  const update=installSunShadows(T,renderer,scene,light,{layers});
  function mark(o,kind){
    if(!o.isMesh)return;
    const mats=[].concat(o.material);
    if(kind==='trees'){
      if(o.userData.forestStand||o.userData.farTree)o.castShadow=false;
      return;
    }
    o.castShadow=kind==='buildings'||kind==='landmarks';
    o.receiveShadow=true;
    for(const m of mats)if(!m.transparent&&!o.isInstancedMesh)receiveDaylight(m);
  }
  function attach(o,kind){
    mark(o,kind);
    if(o.isGroup)o.addEventListener('childadded',e=>e.child.traverse(c=>attach(c,kind)));
  }
  for(const kind of ['terrain','roads','buildings','landmarks','trees'])layers[kind].traverse(o=>attach(o,kind));
  return update;
}
