import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import { gzScoreGLSL } from './gz-lightshow.js';

// 3-City-Grade Landmark Loader & Bespoke Day/Night Architectural Material Enhancer (v3)
// - Daytime: High-contrast museum PBR separation — crisp mirror glass with sky-Fresnel sheen & sun glint,
//   gleaming metallic diagrid/titanium trusses, tactile honed stone & red sandstone + full self-shadowing!
// - Nighttime: Bespoke per-landmark world-space architectural shader on EVERY material riding the 48s citywide wave!

export function unpackGzipBytes(scriptId) {
  const el = document.getElementById(scriptId);
  if (!el) throw new Error(`缺少离线内嵌资源槽: ${scriptId}`);
  const b64 = el.textContent.trim();
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(b64)
    : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return gunzipSync(bytes);
}

export function getEmbeddedDataUrl(scriptId, mime = 'image/jpeg') {
  const el = document.getElementById(scriptId);
  if (!el) return '';
  return `data:${mime};base64,${el.textContent.trim()}`;
}

const LANDMARK_ROLES = {
  canton_tower: 0,
  east_tower: 1,
  west_tower: 2,
  opera_house: 3,
  guangdong_museum: 4,
  gz_library: 5,
  haixinsha: 6,
  liede_bridge: 7,
  haixin_bridge: 8,
  tianhe_stadium: 9,
  pazhou_fair: 10,
  chigang_pagoda: 11,
};

function dressGuangzhouLandmark(mat, spec, baseY, uniforms) {
  if (!mat || !mat.isMeshStandardMaterial) return;
  const name = (mat.name || '').toUpperCase();
  const roleId = LANDMARK_ROLES[spec.id] ?? 0;

  const isGlass  = /GLASS_/.test(name);
  const isFins   = /FINS_|METAL_/.test(name);
  const isTrim   = /TRIM_/.test(name);
  const isSkin   = /SKIN_/.test(name);
  const isStone  = /STONE_|BRICK_|TILE_|GOLD_/.test(name);
  const isBase   = /BASE_|TURF_|DECK_/.test(name);
  const isSignal = /SIGNAL_/.test(name);

  // High-contrast luxury PBR separation: landmarks gleam crisply under PMREM skybox & directional sun!
  mat.envMapIntensity = isGlass ? 2.15 : isFins ? 1.55 : isSkin ? 0.96 : isTrim ? 1.25 : isStone ? 0.44 : 0.34;
  if (isGlass) {
    mat.roughness = Math.min(mat.roughness, 0.08);
    mat.metalness = Math.max(mat.metalness, 0.48);
  }
  if (mat.normalScale) mat.normalScale.set(1.15, 1.15);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.gzNight = uniforms.night;
    shader.uniforms.gzTime = uniforms.showClock;
    shader.uniforms.gzShowOn = uniforms.showOn;
    shader.uniforms.gzSite = { value: new T.Vector3(spec.cx, baseY, spec.cz) };
    shader.uniforms.gzH = { value: Math.max(10.0, spec.height) };

    shader.vertexShader = 'varying vec3 gzWorld;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\ngzWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );

    shader.fragmentShader = `
      varying vec3 gzWorld;
      uniform float gzNight, gzTime, gzShowOn, gzH;
      uniform vec3 gzSite;
      ${gzScoreGLSL}
      float gzWake(float rail, float head, float frontW, float tailW) {
        float d = fract(head - rail + 0.5) - 0.5;
        float sig = mix(frontW, tailW, smoothstep(-frontW * 0.35, frontW * 0.35, d));
        sig = max(sig, min(0.06, 0.65 * fwidth(rail)));
        float q = d / sig;
        return exp(-q * q);
      }
      float gzAper(float x, float duty) {
        float w = max(fwidth(x) * 1.55, 0.028);
        float l = x - w * 0.5, r = x + w * 0.5;
        return clamp(((floor(r) - floor(l)) * duty + min(fract(r), duty) - min(fract(l), duty)) / w, 0.0, 1.0);
      }
      float gzHash2(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
    ` + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 loc = gzWorld - gzSite;
      float h = clamp(loc.y / gzH, 0.0, 1.0);
      vec3 wn = normalize(cross(dFdx(gzWorld), dFdy(gzWorld)));
      float wall = 1.0 - smoothstep(0.45, 0.92, abs(wn.y));
      float across = abs(wn.x) > abs(wn.z) ? loc.z : loc.x;
      float isG = ${isGlass ? '1.0' : '0.0'};
      float isF = ${isFins ? '1.0' : '0.0'};
      float isT = ${isTrim ? '1.0' : '0.0'};
      float isK = ${isSkin ? '1.0' : '0.0'};
      float isS = ${isStone ? '1.0' : '0.0'};
      float isSig = ${isSignal ? '1.0' : '0.0'};

      // Daytime bespoke luxury sheen: crisp sky-horizon Fresnel & sun glint on landmark glass/steel + subtle mullion depth!
      if (gzNight < 0.98) {
        vec3 vDir = normalize(cameraPosition - gzWorld);
        vec3 nFix = dot(wn, vDir) < 0.0 ? -wn : wn;
        vec3 rDir = reflect(-vDir, nFix);
        float fres = pow(1.0 - max(0.0, dot(vDir, nFix)), 2.8);
        float skyGrad = smoothstep(-0.15, 0.32, rDir.y + h * 0.25);
        float sunSpec = pow(max(0.0, dot(rDir, normalize(vec3(0.46, 0.74, 0.48)))), 56.0);
        float dayW = 1.0 - gzNight;
        if (isG > 0.5) {
          float spandrel = 1.0 - gzAper(loc.y / 4.2, 0.78);
          float mullion = 1.0 - gzAper(across / 3.0, 0.88);
          vec3 skyMirror = mix(vec3(0.14, 0.28, 0.40), vec3(0.76, 0.88, 0.98), skyGrad);
          outgoingLight = mix(outgoingLight, skyMirror, (0.28 + 0.42 * fres) * dayW);
          outgoingLight *= mix(1.0, 0.76, max(spandrel, mullion * 0.7) * wall * dayW);
          outgoingLight += vec3(0.95, 0.90, 0.78) * sunSpec * 0.65 * dayW;
        } else if (isF > 0.5 || isK > 0.5) {
          // Subtle sunlit rim sheen on sculpted terracotta ribs, titanium diagrid & white tensile sails
          outgoingLight += vec3(0.24, 0.26, 0.28) * fres * (0.22 + 0.35 * skyGrad) * dayW;
          outgoingLight += vec3(0.70, 0.66, 0.58) * sunSpec * 0.22 * dayW;
        }
      }

      if (gzNight > 0.02) {
        float az = atan(loc.z, loc.x) / 6.2831853 + 0.5;
        float angle = atan(loc.z, loc.x);
        outgoingLight *= mix(1.0, ${isBase ? '0.15' : '0.17'}, gzNight);

        vec4 pulse = gzShowOn > 0.5 ? gzShow(gzWorld.xz, gzTime) : vec4(0.16, 0.12, 0.18, 0.05);
        vec3 distCol = gzLight(pulse);
        float t = mod(gzTime, 48.0);
        vec3 lit = vec3(0.0);

        // Smoothly anti-aliased interior office/foyer windows on GLASS materials
        vec2 winGrid = vec2(across / 3.4, loc.y / 4.1);
        float paneMask = gzAper(winGrid.x + 0.12, 0.72) * gzAper(winGrid.y - 0.04, 0.54) * wall;
        float wFade = smoothstep(0.22, 0.75, max(fwidth(winGrid.x), fwidth(winGrid.y)));
        float suiteSeed = gzHash2(floor(winGrid / vec2(3.0, 1.0)) + float(${roleId}) * 17.0);
        float officeOn = mix(smoothstep(0.42, 0.76, suiteSeed), 0.34, wFade);
        vec3 officeGlow = mix(vec3(0.48, 0.72, 0.86), vec3(1.12, 0.68, 0.28), suiteSeed) * paneMask * officeOn;

        #if GZ_LM == 0
          // 01 广州塔 (Canton Tower): Dual ascending scalloped helical waves + crisp steel diagrid!
          float path = (h + 0.10 * sin(angle * 2.0 + h * 4.5)) / 1.15;
          float lead = t / 5.5;
          float w1 = gzWake(path, lead, 0.042, 0.15);
          float fil = gzWake(path, lead, 0.015, 0.036);
          float w2 = gzWake(path + 0.08 * sin(angle - h * 5.0), lead - 0.32, 0.036, 0.13);
          float spiral = pow(0.5 + 0.5 * cos(angle * 4.0 + h * 16.0 - t * 2.2), 3.0);
          float deckRings = gzAper(loc.y / 14.0, 0.16);
          vec3 coreCol = mix(distCol, vec3(0.10, 1.12, 1.55), 0.35);
          vec3 pearlCol = vec3(1.22, 1.46, 1.60);
          vec3 accentCol = mix(vec3(1.48, 0.24, 0.82), vec3(1.58, 0.78, 0.16), smoothstep(22.0, 34.0, t));
          lit += isT * (coreCol * (0.56 + 1.30 * w1 + 0.68 * spiral) + pearlCol * fil * 0.90 + accentCol * w2 * 0.82);
          lit += isF * (coreCol * (0.18 + 0.68 * w1 + 0.34 * deckRings) + accentCol * w2 * 0.42 + pearlCol * smoothstep(0.72, 0.78, h) * 0.46);
          lit += isG * (coreCol * (0.26 + 0.60 * spiral + 0.52 * w1) + officeGlow * 0.35);
          lit += isSig * vec3(1.8, 0.22, 0.12) * (0.65 + 0.35 * sin(t * 3.14));
        #elif GZ_LM == 1
          // 02 广州东塔 (East Tower CTF): Vertical glazed terracotta fin chases + glowing helical setback crowns!
          float rise = gzFront(t * 0.28 - h * 1.25 - az * 0.25);
          float stepCrowns = smoothstep(0.50, 0.53, h) * (1.0 - smoothstep(0.53, 0.56, h))
                           + smoothstep(0.71, 0.74, h) * (1.0 - smoothstep(0.74, 0.77, h))
                           + smoothstep(0.86, 0.89, h) * (1.0 - smoothstep(0.89, 0.92, h))
                           + smoothstep(0.95, 1.00, h);
          lit += isG * (officeGlow * 0.78 + distCol * 0.16 * rise);
          lit += isF * (vec3(0.08, 0.14, 0.20) + distCol * (0.22 + 0.88 * rise + 0.95 * stepCrowns));
          lit += isT * (distCol * (0.95 + 1.42 * rise) + vec3(1.2, 1.4, 1.5) * stepCrowns * 0.88);
          lit += isS * vec3(0.85, 0.62, 0.32) * 0.26 * (1.0 - h);
        #elif GZ_LM == 2
          // 03 广州西塔 (West Tower IFC): Helical diamond diagrid light waves + glowing slanted helipad!
          float diag = pow(0.5 + 0.5 * cos(6.283185 * (az * 6.0 + h * 3.2 - t * 0.18)), 4.0)
                     + pow(0.5 + 0.5 * cos(6.283185 * (az * 6.0 - h * 3.2 + t * 0.18)), 4.0);
          float run = gzFront(t * 0.26 - h * 1.15);
          float crown = smoothstep(0.94, 1.0, h);
          lit += isG * (officeGlow * 0.74 + distCol * (0.12 + 0.28 * diag));
          lit += isF * (vec3(0.08, 0.14, 0.22) + distCol * (0.24 + 0.78 * run + 0.65 * diag));
          lit += isT * (distCol * (0.90 + 1.25 * run) + vec3(1.1, 1.4, 1.55) * crown * 1.08);
          lit += isS * vec3(0.45, 0.58, 0.75) * 0.16;
        #elif GZ_LM == 3
          // 04 广州大剧院 (Opera House): Warm amber foyer + sculptural uplight on twin granite pebbles!
          float sweep = gzWake((loc.x * 0.65 + loc.z * 0.55) / 180.0, t / 14.0, 0.06, 0.18);
          vec3 warmFoyer = mix(vec3(1.38, 0.76, 0.28), distCol, 0.32);
          lit += isG * warmFoyer * (0.58 + 0.62 * paneMask + 0.45 * sweep);
          lit += isS * mix(vec3(0.95, 0.72, 0.45), distCol, 0.35) * (0.08 + 0.32 * pow(1.0 - h, 1.5) * (0.5 + 0.5 * sweep));
          lit += isT * warmFoyer * (1.10 + 0.85 * sweep);
        #elif GZ_LM == 4
          // 05 广东省博物馆 (Guangdong Museum): Clean dark roof + glowing vermilion-gold openwork sides!
          float wave = gzFront(t * 0.22 - (loc.x + loc.z) * 0.004);
          vec3 crimsonGold = mix(vec3(1.48, 0.36, 0.14), vec3(1.52, 0.82, 0.22), 0.45 + 0.35 * wave);
          lit += isT * mix(crimsonGold, distCol, 0.26) * (0.85 + 0.90 * wave) * wall;
          lit += isG * vec3(1.32, 0.74, 0.28) * (0.52 + 0.48 * paneMask);
          lit += isF * mix(vec3(0.45, 0.16, 0.10), distCol, 0.24) * (0.12 + 0.26 * wave) * wall;
        #elif GZ_LM == 5
          // 06 广州图书馆 (Guangzhou Library): Warm luminous stacked-book tiers + backlit limestone louvers!
          float tierWave = gzFront(t * 0.22 - h * 0.95 - loc.x * 0.004);
          vec3 bookGold = mix(vec3(1.40, 0.86, 0.40), distCol, 0.32);
          lit += isG * vec3(1.28, 0.82, 0.42) * (0.50 + 0.55 * paneMask + 0.35 * tierWave);
          lit += isF * bookGold * (0.16 + 0.46 * tierWave);
          lit += isT * bookGold * (1.05 + 0.90 * tierWave);
          lit += isS * vec3(0.92, 0.68, 0.38) * 0.16 * (1.0 - h * 0.5);
        #elif GZ_LM == 6
          // 07 海心沙亚运公园 (Haixinsha): Radiant 4 LED Wind-Sails + glowing curved white grandstand canopies!
          float sailWave = gzFront(t * 0.34 - (loc.z * 0.006 + h * 0.75));
          lit += isT * (distCol * (1.25 + 1.60 * sailWave) + vec3(0.35, 0.65, 0.85) * 0.32);
          lit += isK * mix(vec3(0.85, 0.94, 1.0), distCol, 0.62) * (0.24 + 0.68 * sailWave);
          lit += isF * distCol * (0.30 + 0.60 * sailWave);
          lit += isS * vec3(0.42, 0.54, 0.68) * 0.14;
        #elif GZ_LM == 7
          // 08 猎德大桥 (Liede Bridge): Sweeping jewel-toned wavefront climbing 126m pearl-shell pylon & cables!
          float archWave = gzFront(t * 0.32 - abs(loc.z) * 0.0022 - h * 0.72);
          lit += isT * (distCol * (1.25 + 1.50 * archWave) + vec3(0.65, 0.88, 1.0) * 0.28);
          lit += isK * mix(vec3(0.88, 0.95, 1.0), distCol, 0.58) * (0.28 + 0.78 * archWave);
          lit += isF * distCol * (0.48 + 0.88 * archWave);
          lit += isS * vec3(0.82, 0.62, 0.34) * 0.16;
        #elif GZ_LM == 8
          // 09 海心桥 (Haixin Bridge): Silk-like luminous ribbon gliding across soaring snow-white inclined arch!
          float silk = gzFront(t * 0.30 - (loc.x + loc.z) * 0.0032);
          lit += isT * distCol * (1.30 + 1.45 * silk);
          lit += isK * mix(vec3(0.92, 0.96, 1.0), distCol, 0.52) * (0.34 + 0.72 * silk);
          lit += isG * mix(vec3(1.25, 0.86, 0.44), distCol, 0.45) * 0.48;
        #elif GZ_LM == 9
          // 10 天河体育中心 (Tianhe Stadium): Luminous twin saddle canopy rims & stadium glow!
          float rim = gzFront(t * 0.25 - az * 1.5);
          lit += isT * mix(vec3(1.45, 0.82, 0.26), distCol, 0.48) * (1.15 + 1.05 * rim);
          lit += isK * mix(vec3(0.92, 0.94, 0.96), distCol, 0.45) * (0.22 + 0.52 * rim);
          lit += isS * vec3(0.88, 0.68, 0.40) * 0.18 * (1.0 - h * 0.5);
        #elif GZ_LM == 10
          // 11 琶洲广交会展馆 (Pazhou Fair): Rolling luminous ocean-wave crests along all 5 silver vaulted roofs!
          float crest = gzFront(t * 0.30 - loc.x * 0.0028);
          lit += isT * distCol * (1.25 + 1.45 * crest);
          lit += isK * mix(vec3(0.70, 0.88, 1.0), distCol, 0.58) * (0.18 + 0.56 * crest);
          lit += isG * mix(vec3(1.05, 0.78, 0.42), distCol, 0.35) * (0.38 + 0.45 * paneMask);
          lit += isF * distCol * (0.22 + 0.48 * crest);
        #else
          // 12 赤岗古塔 (Chigang Pagoda): Authentic Ming heritage warm amber-gold grazing uplight wash!
          float graze = 0.28 + 0.72 * max(0.0, dot(wn, normalize(vec3(-0.55, -0.35, 0.75)))) + 0.22 * (1.0 - h);
          float breath = 0.90 + 0.10 * cos(t * 0.26);
          vec3 heritageGold = vec3(1.42, 0.82, 0.30);
          lit += isS * sqrt(max(diffuseColor.rgb, vec3(0.02))) * heritageGold * 0.58 * graze * breath;
          lit += isT * vec3(1.55, 0.92, 0.32) * (1.25 * breath);
        #endif

        outgoingLight += lit * gzNight;
      }
      #include <opaque_fragment>`
    );
    shader.fragmentShader = `#define GZ_LM ${roleId}\n` + shader.fragmentShader;
  };

  mat.customProgramCacheKey = () => `gz-lm-v3-${spec.id}-${name}`;
  mat.needsUpdate = true;
}

export async function loadAllGuangzhouLandmarks(specs, groundAt, uniforms) {
  const loader = new GLTFLoader();
  const group = new T.Group();
  group.name = '十二座广州标志性建筑';
  const entries = [];

  for (const sp of specs) {
    const gzBytes = unpackGzipBytes(`gz-model-${sp.id}`);
    const gltf = await new Promise((resolve, reject) => loader.parse(gzBytes.buffer, '', resolve, reject));
    const root = gltf.scene;
    root.name = sp.name;

    const isBridge = sp.id === 'liede_bridge' || sp.id === 'haixin_bridge';
    const baseY = isBridge ? 0.0 : Math.max(2.2, groundAt(sp.cx, sp.cz));
    root.position.set(sp.cx, baseY, sp.cz);
    root.rotation.y = sp.yaw || 0;

    const seenMats = new Set();
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.userData.landmarkId = sp.id;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seenMats.has(m)) continue;
        seenMats.add(m);
        dressGuangzhouLandmark(m, sp, baseY, uniforms);
      }
    });

    group.add(root);
    entries.push({ spec: sp, root, baseY });
  }

  return { group, entries };
}
