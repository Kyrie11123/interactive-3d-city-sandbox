import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Living Pearl River (珠江前航道 + 二沙岛/海心沙水道):
// - Subdivided OSM multipolygon water mesh with Ersha & Haixinsha island holes preserved
// - Throttled planar mirror Reflector (1152x704, 82ms/155ms + invalidate() for ?capture=1)
// - fwidth-antialiased multi-directional flowing ripples & 3-tap soft reflection sampling
// - 6m deep granite stone embankment quay walls + instanced railings + warm additive shore lamps
// - Illuminated Pearl River double-decker night cruise boats & ferries with glowing V-wakes

const pearlRiverShader = {
  name: 'PearlRiverReflections',
  uniforms: {
    color: { value: new T.Color() },
    tDiffuse: { value: null },
    textureMatrix: { value: new T.Matrix4() },
    waterClock: { value: 0 },
    night: { value: 0 },
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    uniform float waterClock;
    attribute float channel;
    varying vec3 vWorld;
    varying vec4 vRefl;
    varying float vRiver;
    void main() {
      vec4 v = vec4(position, 1.0);
      vec3 w = (modelMatrix * v).xyz;
      vRiver = channel;
      float swell = 0.16 * sin(w.x * 0.026 + w.z * 0.015 - waterClock * 0.92)
                  + 0.09 * sin(w.z * 0.048 - w.x * 0.018 - waterClock * 1.18);
      v.z += swell * channel;
      vWorld = (modelMatrix * v).xyz;
      vRefl = textureMatrix * v;
      gl_Position = projectionMatrix * modelViewMatrix * v;
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float night;
    uniform float waterClock;
    varying vec3 vWorld;
    varying vec4 vRefl;
    varying float vRiver;

    float rnd(vec2 q) {
      vec3 v = fract(vec3(q.xyx) * 0.1031);
      v += dot(v, v.yzx + 31.1);
      return fract((v.x + v.y) * v.z);
    }
    float noise2(vec2 q) {
      vec2 i = floor(q), f = fract(q);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(rnd(i), rnd(i + vec2(1,0)), f.x),
                 mix(rnd(i + vec2(0,1)), rnd(i + vec2(1,1)), f.x), f.y);
    }
    float waveF(float u) {
      return cos(u) * (1.0 - smoothstep(0.75, 3.10, fwidth(u)));
    }

    void main() {
      float t = waterClock * (0.68 + 0.32 * vRiver);
      // Pearl River flows gently West -> East (+X)
      vec2 drift = vWorld.xz - vec2(1.05, 0.24) * t;
      float eddy = noise2(drift * 0.012);
      float along = dot(vWorld.xz, vec2(0.96, 0.26));
      float crossR = dot(vWorld.xz, vec2(-0.26, 0.96));
      float packet = 0.30 + 0.70 * pow(0.5 + 0.5 * cos(0.012 * along - 0.68 * t + 6.0 * eddy), 2.0);
      float lw = waveF(along * 0.095 - 0.96 * t + 5.2 * eddy);
      float cw = waveF(crossR * 0.18 + 0.82 * t + 3.1 * eddy);
      float rip = waveF(0.62 * along + 1.85 * t + noise2(drift * 0.08) * 4.5);
      float cap = waveF(0.52 * crossR - 2.25 * t + noise2(drift * 0.09) * 5.0);

      vec2 slope = (0.88 * vec2(0.78, 0.42) * lw + 0.52 * vec2(-0.38, 0.88) * cw) * (0.058 + 0.082 * packet)
                 + 0.032 * vec2(rip + cap, cap - rip);
      slope *= (0.55 + 0.45 * vRiver);
      vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
      vec3 viewDir = normalize(cameraPosition - vWorld);
      float dist = distance(vWorld, cameraPosition);
      float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 2.2);

      vec2 uv = vRefl.xy / max(0.0001, vRefl.w);
      vec2 distort = slope * (0.014 + 0.011 * (1.0 - smoothstep(100.0, 2400.0, dist)));
      vec2 q = clamp(uv + distort, vec2(0.004), vec2(0.996));
      // 3-tap soft mirror sampling eliminates sub-pixel shimmer on spire reflections!
      vec3 mirror = texture2D(tDiffuse, q).rgb * 0.66
                  + texture2D(tDiffuse, q + vec2(0.0010, 0.0022)).rgb * 0.17
                  + texture2D(tDiffuse, q - vec2(0.0010, 0.0022)).rgb * 0.17;

      float sed = 0.30 + 0.45 * noise2(drift * 0.002) + 0.15 * eddy;
      vec3 deepDay = mix(vec3(0.045, 0.145, 0.155), vec3(0.095, 0.165, 0.135), sed);
      vec3 deepNight = mix(vec3(0.009, 0.026, 0.042), vec3(0.016, 0.040, 0.058), eddy);
      vec3 deep = mix(deepDay, deepNight, night);

      // Night amplifies live mirror reflection of Canton Tower, East/West Towers & 48s light show!
      float reflW = mix(0.18 + 0.52 * fresnel, 0.46 + 0.48 * fresnel, night);
      vec3 surface = mix(deep, mirror * mix(0.95, 1.18, night), reflW);

      // Sun glitter in day + gentle cyan/gold water sparkle at night
      vec3 sunRefl = reflect(-viewDir, n);
      float glint = pow(max(0.0, dot(sunRefl, normalize(vec3(0.48, 0.58, 0.42)))), 68.0);
      surface += vec3(0.55, 0.50, 0.36) * glint * (1.0 - 0.94 * night);
      float crest = clamp(max(0.0, lw + cw - 1.48) * packet, 0.0, 0.22);
      surface += crest * mix(vec3(0.18, 0.22, 0.21), vec3(0.03, 0.07, 0.09), night);

      gl_FragColor = vec4(surface, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function buildPearlRiverAndQuays(cityData, groundAt, uniforms) {
  const pos = [];
  const channels = [];
  const indices = [];
  const quayPos = [];
  const quayUV = [];
  const quayIdx = [];
  const posts = [];
  const bulbs = [];

  const WATER_Y = 0.08;

  for (const body of cityData.water || []) {
    const rawRings = body.rings || [];
    if (!rawRings.length) continue;
    const contours = rawRings.map(r => r.map(([x, z]) => new T.Vector2(x, z)));
    const isPearl = body.kind === 'pearl';
    const joined = contours.flat();
    let tris;
    try {
      tris = T.ShapeUtils.triangulateShape(contours[0], contours.slice(1));
    } catch {
      continue;
    }
    const cache = new Map();
    function vIdx(pt) {
      const k = pt.x.toFixed(1) + ',' + pt.y.toFixed(1);
      if (cache.has(k)) return cache.get(k);
      const id = pos.length / 3;
      // Reflector geometry lies in XY before rotation.x = -PI/2 -> (x, -z, y)
      pos.push(pt.x, -pt.y, WATER_Y);
      channels.push(isPearl ? 1.0 : 0.22);
      cache.set(k, id);
      return id;
    }
    function split(a, b, c, depth) {
      const ab = a.distanceToSquared(b), bc = b.distanceToSquared(c), ca = c.distanceToSquared(a);
      const maxSq = Math.max(ab, bc, ca);
      const mx = (a.x + b.x + c.x) / 3, mz = (a.y + b.y + c.y) / 3;
      const d = Math.hypot(mx + 400, mz);
      const step = isPearl && d < 4600 ? 85 : isPearl ? 240 : 1e5;
      if (maxSq > step * step && depth < 7) {
        let p = a, q = b, r = c;
        if (maxSq === bc) { p = b; q = c; r = a; }
        else if (maxSq === ca) { p = c; q = a; r = b; }
        const mid = p.clone().lerp(q, 0.5);
        split(p, mid, r, depth + 1);
        split(mid, q, r, depth + 1);
      } else {
        indices.push(vIdx(a), vIdx(c), vIdx(b));
      }
    }
    for (const [a, b, c] of tris) split(joined[a], joined[b], joined[c], 0);

    if (!isPearl) continue;

    // 6m deep granite stone quay walls, riverside railings & warm shore lamps along Pearl River & island shores!
    for (const ring of contours) {
      const dir = Math.sign(T.ShapeUtils.area(ring)) || 1;
      let done = 0, nextPost = 4.0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const dx = b.x - a.x, dz = b.y - a.y, len = Math.hypot(dx, dz);
        if (len < 0.2 || len > 700) { done += len; continue; }
        const mx = 0.5 * (a.x + b.x), mz = 0.5 * (a.y + b.y);
        if (mx < -3600 || mx > 4600 || mz < -900 || mz > 1600) { done += len; continue; }

        const rx = (dir * dz) / len;
        const rz = (-dir * dx) / len;
        // Skip artificial inter-relation water seams (where open river exists on BOTH sides, e.g. x≈683..710 east of Liede Bridge!)
        const outGround = groundAt(mx + rx * 18.0, mz + rz * 18.0);
        const inGround = groundAt(mx - rx * 18.0, mz - rz * 18.0);
        if ((outGround < 0.2 && inGround < 0.2) || (mx > 645 && mx < 745 && mz > -310 && mz < 290 && Math.abs(dz) > Math.abs(dx) * 1.4)) {
          done += len;
          nextPost = done + 2.0;
          continue;
        }
        const ha = Math.max(2.45, groundAt(a.x + rx * 2.5, a.y + rz * 2.5) + 0.15);
        const hb = Math.max(2.45, groundAt(b.x + rx * 2.5, b.y + rz * 2.5) + 0.15);
        const j = quayPos.length / 3;
        for (const [p, h, u] of [[a, ha, done], [b, hb, done + len]]) {
          // 6m deep vertical granite stone quay wall + 1.5m promenade coping lip
          quayPos.push(
            p.x, h - 6.0, p.y,
            p.x, h, p.y,
            p.x + rx * 1.5, h + 0.04, p.y + rz * 1.5
          );
          quayUV.push(u, -6.0, u, 0.0, u, 1.5);
        }
        quayIdx.push(j, j + 1, j + 4, j, j + 4, j + 3, j + 1, j + 2, j + 5, j + 1, j + 5, j + 4);

        // Waterfront railings & shore lights along core Pearl River corridor!
        if (mx > -3100 && mx < 3800 && mz > -550 && mz < 780) {
          while (nextPost < done + len) {
            const f = (nextPost - done) / len;
            if (f >= 0 && f <= 1) {
              const x = a.x + dx * f + rx * 0.52;
              const z = a.y + dz * f + rz * 0.52;
              const y = ha + (hb - ha) * f;
              posts.push([x, y + 0.52, z]);
              if (Math.floor(nextPost / 4.2) % 5 === 0) {
                bulbs.push(x, y + 2.2, z);
              }
            }
            nextPost += 4.2;
          }
          // Top steel handrail ribbon
          const at = quayPos.length / 3;
          for (const [p, y, u] of [[a, ha, done], [b, hb, done + len]]) {
            quayPos.push(
              p.x + rx * 0.52, y + 0.90, p.y + rz * 0.52,
              p.x + rx * 0.52, y + 1.02, p.y + rz * 0.52
            );
            quayUV.push(u, 0.90, u, 1.02);
          }
          quayIdx.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
        } else {
          nextPost = done + len + 2.0;
        }
        done += len;
      }
    }
  }

  const waterGeom = new T.BufferGeometry();
  waterGeom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  waterGeom.setAttribute('channel', new T.Float32BufferAttribute(channels, 1));
  waterGeom.setIndex(indices);
  waterGeom.computeBoundingSphere();

  const water = new Reflector(waterGeom, {
    shader: pearlRiverShader,
    textureWidth: 1152,
    textureHeight: 704,
    multisample: 0,
    clipBias: 0.0014,
  });
  water.name = '珠江实时倒影水面';
  water.rotation.x = -Math.PI / 2;
  water.material.side = T.DoubleSide;
  water.material.uniforms.waterClock = uniforms.waterClock;
  water.material.uniforms.night = uniforms.night;

  // Throttled Reflector refresh (82ms moving / 155ms idle, instant via invalidate() for ?capture=1)
  const origRender = water.onBeforeRender.bind(water);
  let lastRenderMs = -1000;
  let invalid = true;
  const lastCamMat = new T.Matrix4();
  water.onBeforeRender = (renderer, scene, camera, ...rest) => {
    if (!camera.isPerspectiveCamera) return;
    const now = performance.now();
    const moved = !lastCamMat.equals(camera.matrixWorld);
    if (invalid || now - lastRenderMs > (moved ? 82 : 155)) {
      origRender(renderer, scene, camera, ...rest);
      lastCamMat.copy(camera.matrixWorld);
      lastRenderMs = now;
      invalid = false;
    }
  };

  // Granite stone quay walls + instanced railings + warm shore lamps
  const quays = new T.Group();
  quays.name = '珠江花岗岩驳岸与岸灯';
  if (quayIdx.length) {
    const qg = new T.BufferGeometry();
    qg.setAttribute('position', new T.Float32BufferAttribute(quayPos, 3));
    qg.setAttribute('uv', new T.Float32BufferAttribute(quayUV, 2));
    qg.setIndex(quayIdx);
    const stoneMat = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float night;
        varying vec2 vUv;
        void main() {
          float joint = min(fract(vUv.x / 1.8 + floor(vUv.y / 0.72) * 0.5), fract(vUv.y / 0.72));
          vec3 gran = mix(vec3(0.30, 0.30, 0.28), vec3(0.46, 0.45, 0.42), smoothstep(0.015, 0.065, joint));
          float rail = step(0.84, vUv.y) * step(vUv.y, 1.06);
          gran = mix(gran, vec3(0.16, 0.18, 0.20), rail);
          gran *= (0.72 + 0.28 * smoothstep(-3.2, 0.2, vUv.y));
          vec3 col = mix(gran, gran * 0.16 + vec3(0.08, 0.048, 0.018) * smoothstep(-1.4, 0.2, vUv.y), night);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    quays.add(new T.Mesh(qg, stoneMat));
  }

  if (posts.length) {
    const pm = new T.InstancedMesh(
      new T.CylinderGeometry(0.08, 0.11, 1.05, 5),
      new T.MeshStandardMaterial({ color: '#6b7278', roughness: 0.65 }),
      posts.length
    );
    const mat4 = new T.Matrix4();
    posts.forEach((p, i) => pm.setMatrixAt(i, mat4.makeTranslation(p[0], p[1], p[2])));
    pm.instanceMatrix.needsUpdate = true;
    quays.add(pm);
  }

  if (bulbs.length) {
    const bg = new T.BufferGeometry();
    bg.setAttribute('position', new T.Float32BufferAttribute(bulbs, 3));
    const bm = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        void main() {
          vec4 v = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(1.5 + 620.0 / max(1.0, -v.z), 1.6, 7.2);
        }
      `,
      fragmentShader: `
        uniform float night;
        void main() {
          float a = 1.0 - smoothstep(0.09, 0.48, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(1.0, 0.76, 0.40, a * night * 0.92);
        }
      `,
    });
    quays.add(new T.Points(bg, bm));
  }

  return {
    water,
    quays,
    invalidate() { invalid = true; },
    dispose() { water.getRenderTarget().dispose(); },
  };
}

// Pearl River Night Cruise Double-Decker Tourist Boats (珠江夜游双层花船) & Ferries!
function makeCruiseVessel(kind, uniforms) {
  // kind 0 = Pearl River double-decker Lingnan neon tourist boat (44m long, 8.6m tall — clears Haixin/Liede bridges cleanly!)
  // kind 1 = Pearl River water-bus ferry (26m long, 5.8m tall)
  const boat = new T.Group();
  const tour = kind === 0;
  const len = tour ? 44 : 26;
  const beam = tour ? 10.2 : 8.4;

  const hullMat = new T.MeshStandardMaterial({ color: tour ? '#1d3247' : '#1b505d', roughness: 0.45, metalness: 0.35 });
  const wallMat = new T.MeshStandardMaterial({ color: '#f3ebd8', roughness: 0.5 });
  const roofMat = new T.MeshStandardMaterial({ color: tour ? '#b53a2e' : '#2d7b8c', roughness: 0.45, metalness: 0.18 });
  const glassMat = new T.MeshStandardMaterial({ color: '#2b556e', roughness: 0.15, metalness: 0.65 });
  const trimGlow = new T.MeshStandardMaterial({
    color: tour ? '#ffe29c' : '#9cf4ff',
    emissive: tour ? '#ffae38' : '#28d6ff',
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  // Streamlined boat hull
  const shape = new T.Shape();
  const hullPts = [
    [0, len * 0.52], [-beam * 0.38, len * 0.36], [-beam * 0.5, len * 0.16],
    [-beam * 0.48, -len * 0.44], [-beam * 0.34, -len * 0.5],
    [beam * 0.34, -len * 0.5], [beam * 0.48, -len * 0.44],
    [beam * 0.5, len * 0.16], [beam * 0.38, len * 0.36],
  ];
  hullPts.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
  shape.closePath();
  const hGeo = new T.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false });
  hGeo.rotateX(-Math.PI / 2);
  const hMesh = new T.Mesh(hGeo, hullMat);
  hMesh.position.y = -0.5;
  boat.add(hMesh);

  function box(w, h, d, x, y, z, m) {
    const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    boat.add(b);
  }

  // Double-decker illuminated cabins + glowing Lingnan eaves trims
  const decks = tour ? 2 : 1;
  for (let d = 0; d < decks; d++) {
    const w = beam * (0.80 - d * 0.14);
    const dl = len * (tour ? 0.64 : 0.68) * (1 - d * 0.22);
    const by = 1.75 + d * 2.45;
    box(w, 1.9, dl, 0, by + 0.95, -1.2, wallMat);
    box(w + 0.1, 1.15, dl + 0.1, 0, by + 1.05, -1.2, glassMat);
    box(w + 0.9, 0.28, dl + 1.0, 0, by + 2.02, -1.2, roofMat);
    // Glowing neon trim band around each deck eaves!
    box(w + 0.98, 0.18, dl + 1.06, 0, by + 1.88, -1.2, trimGlow);
  }
  // Glowing bow lantern & mast
  box(0.2, 2.2, 0.2, 0, tour ? 7.3 : 4.8, len * 0.12, wallMat);
  box(0.45, 0.45, 0.45, 0, tour ? 8.5 : 6.0, len * 0.12, trimGlow);

  // Shimmering glowing V-shaped trailing water wake (depthWrite: false)
  const wPos = [], wIdx = [], wAlpha = [];
  for (let j = 0; j < 17; j++) {
    const f = j / 16;
    for (const s of [-1, 1]) {
      const w = beam * 0.36 + f * 17.5;
      const z = -len * 0.45 - f * 62.0;
      wPos.push(s * w, 0.18, z, s * (w + 1.2 + f * 2.2), 0.18, z);
      wAlpha.push((1 - f) * 0.42, 0);
    }
    if (j < 16) {
      for (let k = 0; k < 4; k += 2) {
        const i = j * 4 + k;
        wIdx.push(i, i + 4, i + 1, i + 1, i + 4, i + 5);
      }
    }
  }
  const wGeom = new T.BufferGeometry();
  wGeom.setAttribute('position', new T.Float32BufferAttribute(wPos, 3));
  wGeom.setAttribute('aInt', new T.Float32BufferAttribute(wAlpha, 1));
  wGeom.setIndex(wIdx);
  const wMat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: 'attribute float aInt; varying float vA; void main(){ vA = aInt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float night;
      varying float vA;
      void main() {
        vec3 col = mix(vec3(0.75, 0.84, 0.86), vec3(0.35, 0.82, 0.98), night);
        gl_FragColor = vec4(col, vA * mix(0.65, 1.0, night));
      }
    `,
  });
  boat.add(new T.Mesh(wGeom, wMat));
  return { boat, trimGlow };
}

function buildSplineLane(rawPts) {
  const pts = rawPts.map(([x, z]) => new T.Vector2(x, z));
  const dists = [0];
  for (let i = 1; i < pts.length; i++) dists.push(dists[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = dists[dists.length - 1];
  return {
    length: total,
    at(s, lateral = 0) {
      const d = Math.max(0, Math.min(total, s));
      let lo = 0, hi = dists.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (dists[mid] < d) lo = mid; else hi = mid;
      }
      const f = (d - dists[lo]) / Math.max(1e-5, dists[hi] - dists[lo]);
      const p = pts[lo].clone().lerp(pts[hi], f);
      const dir = pts[hi].clone().sub(pts[lo]).normalize();
      return p.addScaledVector(new T.Vector2(-dir.y, dir.x), lateral);
    },
  };
}

export function buildPearlRiverBoats(cityData, uniforms) {
  const group = new T.Group();
  group.name = '珠江夜游双层花船与轮渡';
  const mainLane = buildSplineLane(cityData.riverLanes.main);
  const ferryLane = buildSplineLane(cityData.riverLanes.ferry);

  const fleetSpec = [
    { lane: mainLane, kind: 0, phase: 0.14, dir:  1, offset: -26, speed: 9.2 },
    { lane: mainLane, kind: 0, phase: 0.42, dir: -1, offset:  26, speed: 8.5 },
    { lane: mainLane, kind: 0, phase: 0.68, dir:  1, offset: -20, speed: 7.8 },
    { lane: mainLane, kind: 0, phase: 0.88, dir: -1, offset:  22, speed: 8.8 },
    { lane: ferryLane, kind: 1, phase: 0.25, dir:  1, offset:   0, speed: 5.2 },
    { lane: ferryLane, kind: 1, phase: 0.75, dir: -1, offset:   8, speed: 5.0 },
  ];

  const boats = fleetSpec.map(cfg => {
    const { boat, trimGlow } = makeCruiseVessel(cfg.kind, uniforms);
    group.add(boat);
    return { ...cfg, obj: boat, trimGlow };
  });

  function update(t, nightVal) {
    for (const b of boats) {
      const cyc = ((t * b.dir * b.speed) / b.lane.length + b.phase * 2) % 2;
      const m = ((cyc % 2) + 2) % 2;
      const frac = 1 - Math.abs(1 - m);
      const step = 0.002 * (m < 1 ? 1 : -1);
      const p = b.lane.at(frac * b.lane.length, b.offset);
      const q = b.lane.at(Math.max(0, Math.min(1, frac + step)) * b.lane.length, b.offset);
      b.obj.position.set(p.x, 0.14 + 0.07 * Math.sin(t * 0.82 + b.phase * 18), p.y);
      b.obj.rotation.set(
        0.006 * Math.sin(t * 0.78 + b.phase * 10),
        Math.atan2(q.x - p.x, q.y - p.y),
        0.012 * Math.sin(t * 0.56 + b.phase * 10)
      );
      b.trimGlow.emissiveIntensity = 0.25 + 1.85 * nightVal;
    }
  }
  update(0, 0);
  return { group, update };
}
