import * as T from 'three';

// 3-City-Grade Quantized Real-Time Directional Sun Shadows (ported from sun-shadows.js + hangzhou/daylight.js!)
// - Quantizes orthographic shadow frustum steps so shadow texels NEVER swim while orbiting!
// - Injects shadow-map reception seamlessly into custom ShaderMaterials (buildings, terrain, streets)
//   so all 12 landmarks and 5,882 buildings cast dramatic architectural depth shadows in daylight!

function attachShaderShadowReceiver(mat) {
  if (!mat || !mat.isShaderMaterial || mat.userData.gzDaylightShadow) return;
  if (!mat.fragmentShader || !mat.fragmentShader.includes('#include <tonemapping_fragment>')) return;
  mat.userData.gzDaylightShadow = true;
  mat.lights = true;
  mat.uniforms = { ...T.UniformsUtils.clone(T.UniformsLib.lights), ...mat.uniforms };
  mat.vertexShader = '#include <shadowmap_pars_vertex>\n' + mat.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/, (s) => s + `
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 gzShadowWorld = modelMatrix * vec4(position, 1.0);
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * (gzShadowWorld + vec4(0.0, 0.35, 0.0, 0.0));
    #endif
  `);
  mat.fragmentShader = '#include <packing>\n#include <shadowmap_pars_fragment>\n' + mat.fragmentShader.replace('#include <tonemapping_fragment>', `
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    float gzSunVis = getShadow(
      directionalShadowMap[0],
      directionalLightShadows[0].shadowMapSize,
      directionalLightShadows[0].shadowIntensity,
      directionalLightShadows[0].shadowBias,
      directionalLightShadows[0].shadowRadius,
      vDirectionalShadowCoord[0]
    );
    gl_FragColor.rgb *= mix(vec3(0.62, 0.68, 0.76), vec3(1.0), mix(1.0, gzSunVis, 1.0 - night));
    #endif
    #include <tonemapping_fragment>
  `);
  mat.needsUpdate = true;
}

export function installGuangzhouDaylightShadows(renderer, scene, sunLight, groups) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  sunLight.castShadow = true;
  scene.add(sunLight.target);
  const shadow = sunLight.shadow;
  const sCam = shadow.camera;
  shadow.mapSize.set(2048, 2048);
  shadow.bias = -0.00018;
  shadow.normalBias = 0.65;
  sCam.near = 10;
  sCam.far = 11000;

  for (const [key, grp] of Object.entries(groups)) {
    if (!grp) continue;
    grp.traverse((o) => {
      if (!o.isMesh) return;
      if (key === 'trees') {
        if (o.userData.forestStand || o.userData.farTree) o.castShadow = false;
        return;
      }
      o.castShadow = key === 'buildings' || key === 'landmarks';
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m && !m.transparent && !o.isInstancedMesh) attachShaderShadowReceiver(m);
      }
    });
  }

  let prevKey = '';
  let prevBand = 0;
  const sunDir = new T.Vector3(0.46, 0.74, 0.48).normalize();

  return function updateShadows(camera, target, nightVal, force = false) {
    const active = nightVal < 0.35;
    const range = camera.position.distanceTo(target);
    const band = range < 550 ? 520 : range < 1200 ? 1050 : range < 2400 ? 1850 : 3000;
    const step = band * 0.14;
    const x = Math.round(target.x / step) * step;
    const y = Math.round(target.y / step) * step;
    const z = Math.round(target.z / step) * step;
    const key = `${active}/${band}/${x}/${y}/${z}`;
    if (!force && key === prevKey) return;
    prevKey = key;

    sunLight.castShadow = active;
    sunLight.target.position.set(x, y, z);
    sunLight.position.set(x + 4200 * sunDir.x, y + 4200 * sunDir.y, z + 4200 * sunDir.z);
    if (!active) return;

    if (band !== prevBand) {
      sCam.left = -band;
      sCam.right = band;
      sCam.top = band;
      sCam.bottom = -band;
      sCam.updateProjectionMatrix();
      prevBand = band;
    }
    renderer.shadowMap.needsUpdate = true;
  };
}
