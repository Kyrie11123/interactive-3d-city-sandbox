import * as T from 'three';

// Multi-Altitude Soaring Pearl River Egret & Gull Flocks (v3 — Unmistakable in Every Preset View!)
// Directly modeled on estuary-flyways.js + flock-renderer.js:
//   - 12 scenic closed flight corridors (~168 birds) spanning BOTH high aerial sightlines (140–340m)
//     and low glistening waterfront corridors (34–115m) right across Pearl River, Canton Tower,
//     Haixinsha, Flower City Square, Ersha Island, Haixin Bridge & Liede Bridge!
//   - Distance-adaptive wing scale gain ensures crisp graceful silhouettes from panoramic views
//     without shrinking to invisible 1-pixel specks, while staying true-to-scale close up!
//   - Snowy-white plumage with dark primary wingtips & night city-upglow!

const TAU = Math.PI * 2;
const hash = (i) => { const a = Math.sin(i * 127.1 + 14.7) * 43296.315; return a - Math.floor(a); };

function makeMember(index, flock, isGull) {
  const key = flock * 211 + index * 19 + 3;
  const rank = Math.floor((index + 1) / 2);
  const side = index === 0 ? 0 : (index % 2 === 1 ? -1 : 1);
  return {
    trailing: rank * (isGull ? 9.5 : 11.5) + 3.2 * hash(key),
    across: side * rank * (isGull ? 4.4 : 5.4) + (hash(key + 1) - 0.5) * 3.0,
    rise: (hash(key + 2) - 0.5) * 9.0,
    phase: hash(key + 3) * TAU,
    cadence: (isGull ? 2.2 : 1.75) + hash(key + 4) * 0.65,
    glide: hash(key + 5) * TAU,
    scale: (isGull ? 1.95 : 2.35) + hash(key + 6) * 0.55,
    tone: hash(key + 7),
    egret: isGull ? 0.0 : 1.0,
  };
}

function buildOvalPoints(cx, y, cz, headingDeg, rx, rz, steps = 48) {
  const rad = (headingDeg * Math.PI) / 180;
  const cd = Math.cos(rad), sd = Math.sin(rad);
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const t = (i * TAU) / steps;
    const lx = rx * Math.cos(t);
    const lz = rz * Math.sin(t);
    const px = cx + lx * cd - lz * sd;
    const pz = cz + lx * sd + lz * cd;
    const py = y + 8.5 * Math.sin(t) + 4.0 * Math.sin(2 * t + 0.6);
    pts.push([px, py, pz]);
  }
  let total = 0;
  for (let i = 0; i < steps; i++) {
    const a = pts[i], b = pts[(i + 1) % steps];
    total += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return { points: pts, step: total / steps, length: total };
}

function pathAt(route, d, out) {
  const pts = route.points, n = pts.length;
  const u = d / route.step;
  const i = Math.floor(u), f = u - i;
  const j = ((i % n) + n) % n;
  const a = pts[(j + n - 1) % n], b = pts[j], c = pts[(j + 1) % n], e = pts[(j + 2) % n];
  let ddx = 0, ddz = 0;
  for (let k = 0; k < 3; k++) {
    const m = (c[k] - a[k]) * 0.5;
    const q = a[k] - 2.5 * b[k] + 2 * c[k] - 0.5 * e[k];
    const v = (e[k] - a[k]) * 0.5 + 1.5 * (b[k] - c[k]);
    out[k] = b[k] + f * (m + f * (q + f * v));
    out[k + 3] = m + f * (2 * q + 3 * f * v);
    if (k === 0) ddx = 2 * q + 6 * f * v;
    if (k === 2) ddz = 2 * q + 6 * f * v;
  }
  const h = Math.max(0.01, Math.hypot(out[3], out[5]));
  out[6] = (out[5] * ddx - out[3] * ddz) / (h * h * h);
  out[3] /= h; out[4] /= h; out[5] /= h;
}

function birdPose(route, bird, t, out) {
  pathAt(route, route.start + t * route.speed - route.direction * bird.trailing, out);
  out[3] *= route.direction; out[4] *= route.direction; out[5] *= route.direction;
  const drift = Math.sin(t * 0.42 + bird.phase) + 0.5 * Math.sin(t * 0.68 + bird.glide);
  const spread = bird.across * (1 + 0.08 * Math.sin(t * 0.18 + route.phase)) + 1.8 * drift;
  out[0] += out[5] * spread;
  out[2] -= out[3] * spread;
  out[1] += bird.rise + Math.sin(t * 0.55 + bird.phase) * 1.1;
  out[6] = Math.max(-0.62, Math.min(0.62, (out[6] * route.direction * route.speed * route.speed) / 9.81)) + 0.05 * drift;
  return out;
}

function buildBirdGeometry() {
  const pos = [], parts = [], feather = [];
  function tri(a, b, c, part, tone) {
    for (const p of [a, b, c]) { pos.push(...p); parts.push(part); feather.push(tone); }
  }
  // Sculpted streamlined egret/gull fuselage, neck & golden beak
  const rings = [
    [-0.38, 0.030, 0.038, 0.0], [-0.20, 0.098, 0.088, 0.0], [0.0, 0.106, 0.098, 0.014],
    [0.16, 0.078, 0.080, 0.032], [0.30, 0.042, 0.048, 0.064], [0.42, 0.046, 0.052, 0.088],
    [0.52, 0.034, 0.034, 0.084],
  ];
  const pt = (r, j) => [Math.cos((j * Math.PI) / 4) * r[1], r[3] + Math.sin((j * Math.PI) / 4) * r[2], r[0]];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < 8; j++) {
      const a = pt(rings[i], j), b = pt(rings[i], j + 1), c = pt(rings[i + 1], j + 1), d = pt(rings[i + 1], j);
      tri(a, b, c, 0, 0.10); tri(a, c, d, 0, 0.10);
    }
  }
  for (let j = 0; j < 8; j++) tri(pt(rings.at(-1), j), pt(rings.at(-1), j + 1), [0, 0.068, 0.72], 3, 0.62);

  for (const s of [-1, 1]) {
    const p = (x, y, z) => [x * s, y, z];
    tri(p(0, 0.02, -0.18), p(0.06, 0.015, -0.52), p(0.16, 0.024, -0.46), 0, 0.24);
    tri(p(0.036, -0.01, -0.22), p(0.066, -0.032, -0.76), p(0.050, -0.028, -0.80), 2, 0.88);
    // Broad graceful gull/egret wings with overlapping dark primary wingtip feathers
    const st = [
      [0.05, 0.036, 0.14, -0.24], [0.30, 0.102, 0.23, -0.24], [0.56, 0.118, 0.21, -0.21],
      [0.78, 0.104, 0.11, -0.24], [0.98, 0.074, -0.02, -0.27], [1.16, 0.044, -0.16, -0.28],
      [1.32, 0.024, -0.28, -0.26],
    ];
    for (let i = 0; i < st.length - 1; i++) {
      const [x, y, l, bk] = st[i], [u, v, n, tl] = st[i + 1];
      const a = p(x, y, l), b = p(u, v, n), c = p(u, v - 0.042, tl), d = p(x, y - 0.042, bk);
      const tone = i < 2 ? 0.16 + i * 0.05 : 0.34 + (i - 2) * 0.18;
      tri(a, b, c, 1, tone); tri(a, c, d, 1, tone + 0.06);
    }
    for (let j = 0; j < 4; j++) {
      const x = 0.84 + 0.08 * j, z = -0.18 - 0.024 * j;
      tri(p(x, 0.062, z), p(x + 0.12, 0.036, z - 0.028), p(x + 0.13, 0.020, z - 0.12 + j * 0.012), 1, 0.68 + 0.08 * j);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('birdPart', new T.Float32BufferAttribute(parts, 1));
  g.setAttribute('feather', new T.Float32BufferAttribute(feather, 1));
  return g;
}

export function buildPearlRiverEgrets(uniforms) {
  // 12 Multi-Altitude Guangzhou Scenic Corridors: [cx, y, cz, headingDeg, rx, rz, count, isGull, speed, dir, startFrac]
  // Carefully framed so soaring flocks glide clearly across EVERY preset camera view!
  const specs = [
    // 1. Panorama Foreground Hero Soaring Flock (right between panorama camera & Canton Tower!)
    [160,  290,  520,  -38, 290, 145, 16, false, 22,  1, 0.10],
    // 2. Canton Tower <-> Haixinsha <-> East/West Towers Mid-Sky Flock
    [-420, 215,  140,   24, 340, 175, 16, false, 20, -1, 0.35],
    // 3. New Central Axis Foreground Flock (clearly visible in 北望白云山 view!)
    [-510, 225,  640,   12, 230, 140, 14, false, 19,  1, 0.52],
    // 4. Towers Frame Foreground Flock (clearly visible in 小蛮腰与东西塔同框 view!)
    [-760, 175,  660,  -25, 260, 130, 15, true,  18, -1, 0.18],
    // 5. Liede Bridge Pearl-Pylon Scenic Flock (right across 猎德大桥江景 view!)
    [460,   88,  -30,   18, 260, 120, 15, true,  16,  1, 0.64],
    // 6. Liede Bridge High Approach Soaring Flock
    [260,  155, -160,  -15, 310, 150, 13, false, 21, -1, 0.42],
    // 7. Haixin Bridge Low Pearl River Skimming Gulls
    [-950,  46,   55,   10, 240,  95, 14, true,  15,  1, 0.22],
    // 8. Haixinsha & Opera House Waterfront Circle
    [-540,  92, -260,   35, 270, 135, 14, false, 18,  1, 0.78],
    // 9. Ersha Island Park & South Channel Flock
    [-1620, 62,   60,  -12, 340, 140, 13, true,  16, -1, 0.15],
    // 10. Pearl River Main Channel Long Migratory Formation
    [-120, 132,  -40,    8, 560, 165, 14, false, 23,  1, 0.85],
    // 11. Pazhou Canton Fair Riverfront Flock
    [1380,  86,  140,   16, 360, 130, 12, true,  17, -1, 0.48],
    // 12. Chigang Pagoda & South Bank Soaring Flock
    [-680, 118,  760,   42, 220, 115, 12, false, 18,  1, 0.30],
  ];

  const routes = specs.map(([cx, y, cz, hd, rx, rz, count, isGull, speed, dir, startFrac], i) => {
    const geomPath = buildOvalPoints(cx, y, cz, hd, rx, rz, 56);
    return {
      ...geomPath,
      speed,
      direction: dir,
      start: geomPath.length * startFrac,
      phase: i * 1.43,
      birds: Array.from({ length: count }, (_, idx) => makeMember(idx, i, isGull)),
    };
  });

  const total = routes.reduce((n, r) => n + r.birds.length, 0);
  const geom = buildBirdGeometry();
  const rhythmAttr = new T.InstancedBufferAttribute(new Float32Array(total * 4), 4);
  const toneAttr = new T.InstancedBufferAttribute(new Float32Array(total * 2), 2);
  geom.setAttribute('birdRhythm', rhythmAttr);
  geom.setAttribute('birdTone', toneAttr);

  const mat = new T.ShaderMaterial({
    uniforms: {
      seconds: uniforms.waterClock,
      night: uniforms.night,
    },
    side: T.DoubleSide,
    vertexShader: `
      attribute float birdPart, feather;
      attribute vec4 birdRhythm;
      attribute vec2 birdTone;
      uniform float seconds;
      varying vec3 vWorld;
      varying float vPart, vFeather, vEgret, vIndiv;
      void main() {
        vec3 p = position;
        float egret = birdTone.x;
        if (birdPart > 1.5 && birdPart < 2.5) p.z = mix(-0.22, p.z, egret);
        if (birdPart > 0.5 && birdPart < 1.5) {
          float span = abs(p.x);
          float beats = seconds * birdRhythm.y * 6.283185 + birdRhythm.x;
          float env = smoothstep(-0.42, 0.46, sin(seconds * 0.72 + birdRhythm.z) + 0.30 * sin(seconds * 1.25 + birdRhythm.x));
          float stroke = mix(0.10, (sin(beats) + 0.14 * sin(2.0 * beats + 0.8)) * 0.88 + 0.12, env);
          float wrist = stroke + env * (0.38 * sin(beats - 0.85) - 0.22);
          float arm = clamp(span - 0.05, 0.0, 0.52);
          float hand = max(0.0, span - 0.57);
          p.x = sign(p.x) * (0.05 + arm * cos(stroke) + hand * cos(wrist));
          p.y += arm * sin(stroke) + hand * sin(wrist);
          p.z -= hand * (0.10 + 0.16 * env * (0.5 + 0.5 * cos(beats)));
        }
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vWorld = w.xyz;
        vPart = birdPart;
        vFeather = feather;
        vEgret = egret;
        vIndiv = birdTone.y;
        gl_Position = projectionMatrix * viewMatrix * w;
        if (abs(projectionMatrix[1][2]) > 0.0001) gl_Position = vec4(3.0, 3.0, 2.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform float night;
      varying vec3 vWorld;
      varying float vPart, vFeather, vEgret, vIndiv;
      void main() {
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        if (dot(n, cameraPosition - vWorld) < 0.0) n = -n;
        // High-contrast crisp white plumage with dark slate primary wingtips (super legible against bright sky & water!)
        float darkTip = smoothstep(0.46, 0.84, vFeather) * mix(1.0, 0.42, vEgret);
        vec3 col = mix(vec3(0.96, 0.97, 0.96), vec3(0.10, 0.13, 0.17), darkTip);
        col *= mix(0.90, 1.04, vIndiv);
        if (vPart > 2.5) col = vec3(0.88, 0.62, 0.18);
        else if (vPart > 1.5) col = vec3(0.14, 0.16, 0.18);

        float sun = max(0.0, dot(n, normalize(vec3(0.46, 0.74, 0.48))));
        vec3 day = col * (0.62 + 0.54 * sun + 0.12 * n.y);
        float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vWorld))), 1.8);
        // Luminous warm-gold & cyan Pearl River upglow illuminating gliding wings at night!
        vec3 nightCol = col * (0.34 + 0.32 * abs(n.y))
                      + mix(vec3(0.24, 0.62, 0.78), vec3(0.75, 0.56, 0.28), 0.35 + 0.35 * vIndiv) * (0.28 + 0.55 * rim);
        gl_FragColor = vec4(mix(day, nightCol, night), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new T.InstancedMesh(geom, mat, total);
  mesh.name = '珠江白鹭与江鸥迁飞群';
  mesh.frustumCulled = false;

  const dummy = new T.Object3D();
  dummy.rotation.order = 'YXZ';
  const pose = new Float64Array(7);

  let idx = 0;
  for (const r of routes) {
    for (const b of r.birds) {
      rhythmAttr.setXYZW(idx, b.phase, b.cadence, b.glide, 0);
      toneAttr.setXY(idx, b.egret, b.tone);
      idx++;
    }
  }
  rhythmAttr.needsUpdate = true;
  toneAttr.needsUpdate = true;

  function update(t, camera = null) {
    const eye = camera ? camera.position : null;
    let k = 0;
    for (const r of routes) {
      for (const b of r.birds) {
        birdPose(r, b, t, pose);
        dummy.position.set(pose[0], pose[1], pose[2]);
        dummy.rotation.set(-Math.asin(Math.max(-0.7, Math.min(0.7, pose[4]))), Math.atan2(pose[3], pose[5]), pose[6]);
        // Distance-adaptive scale boost (exact 3-city flock-renderer.js!) so flocks stay crisp & legible in panorama!
        const dist = eye ? dummy.position.distanceTo(eye) : 900;
        const boost = 1.0 + Math.min(2.6, dist / 520.0);
        dummy.scale.setScalar(b.scale * boost);
        dummy.updateMatrix();
        mesh.setMatrixAt(k++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  update(0, null);
  return { mesh, count: total, update };
}
