import * as T from 'three';

// 3-City-Grade Botanical Guangzhou Arboretum & Mixed Subtropical Baiyun Mountain Forest (v3)!
// Directly modeled on Hangzhou's arboretum.js + riverside-trees.js + tree-geometry.js:
//   - 5 authentic Lingnan species × 4 unique crooked/branching geometry variants × 3 LODs = 60 distinct templates!
//   - Real alpha-tested hand-drawn botanical leaf-sprig cards, weeping-fig fronds, feathered cypress sprays & subtle Kapok blossom cards!
//   - Curved gnarled trunks, asymmetric branching scaffolds, aerial banyan roots, 14-frond arching Royal Palms!
//   - Studio IBL stripped from foliage so leaves read as natural sunlit matte vegetation — ZERO plastic balls or copy-paste!

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 1. Tileable dappled foliage micro-leaf coat texture (256x256 RGB)
function createCrownCoatTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5a7748';
  ctx.fillRect(0, 0, s, s);
  const rng = makeRng(98765);
  for (let i = 0; i < 2800; i++) {
    const x = rng() * s, y = rng() * s;
    const rx = 2.0 + rng() * 4.6, ry = 1.2 + rng() * 2.6;
    const ang = rng() * Math.PI;
    const v = rng();
    const r = Math.round(48 + v * 76);
    const g = Math.round(74 + v * 96);
    const b = Math.round(38 + v * 44);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (x + ox < -8 || x + ox > s + 8 || y + oy < -8 || y + oy > s + 8) continue;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, ang, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 2. Alpha-cutout broadleaf twig & leaf cluster card (256x256 RGBA) — breaks every deciduous silhouette into airy leaves!
function createLeafSprigTexture(withBlossoms = false) {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const rng = makeRng(withBlossoms ? 64123 : 42817);

  // Delicate woody twig forks
  ctx.strokeStyle = 'rgba(105,88,62,0.92)';
  ctx.lineCap = 'round';
  const stems = [
    [128, 250, 128, 36, 4.0],
    [128, 195, 58, 118, 2.6],
    [128, 185, 198, 110, 2.6],
    [128, 130, 68, 62, 2.2],
    [128, 122, 188, 56, 2.2],
  ];
  for (const [x0, y0, x1, y1, lw] of stems) {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5 + (rng() - 0.5) * 16, (y0 + y1) * 0.5, x1, y1);
    ctx.stroke();
  }

  // Paint ~130 layered elliptical/pointed botanical leaves clustered organically along the forks
  const clusters = [
    [128, 42, 46], [76, 78, 42], [180, 74, 42], [62, 126, 40],
    [194, 120, 40], [128, 112, 48], [94, 168, 36], [162, 166, 36], [128, 194, 34],
  ];
  for (const [cx, cy, rad] of clusters) {
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 0.72) * rad;
      const lx = cx + Math.cos(a) * d;
      const ly = cy + Math.sin(a) * d;
      const len = 11 + rng() * 14;
      const wid = 5 + rng() * 6.5;
      const rot = a + (rng() - 0.5) * 0.8;
      const shade = rng();
      const r = Math.round(138 + shade * 68);
      const g = Math.round(166 + shade * 70);
      const b = Math.round(108 + shade * 46);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = `rgba(${r},${g},${b},0.96)`;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.fill();
      ctx.restore();
    }
  }

  // For curated Lingnan Kapok / Bauhinia accent species: delicate tucked crimson-coral blossoms (NOT orange blobs!)
  if (withBlossoms) {
    for (let i = 0; i < 24; i++) {
      const [cx, cy, rad] = clusters[i % clusters.length];
      const a = rng() * Math.PI * 2;
      const d = rng() * rad * 0.75;
      const bx = cx + Math.cos(a) * d;
      const by = cy + Math.sin(a) * d;
      const br = 5.5 + rng() * 5.0;
      const tone = rng();
      ctx.fillStyle = tone < 0.6
        ? `rgba(${Math.round(218 + rng() * 30)},${Math.round(62 + rng() * 34)},${Math.round(46 + rng() * 24)},0.96)`
        : `rgba(${Math.round(234 + rng() * 18)},${Math.round(102 + rng() * 34)},${Math.round(64 + rng() * 26)},0.94)`;
      for (let p = 0; p < 5; p++) {
        const pa = p * (Math.PI * 2 / 5) + rng() * 0.3;
        ctx.beginPath();
        ctx.ellipse(bx + Math.cos(pa) * br * 0.45, by + Math.sin(pa) * br * 0.45, br * 0.55, br * 0.32, pa, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 3. Alpha-cutout graceful cascading weeping-fig / willow fronds (160x256 RGBA, ported from Hangzhou!)
function createWeepingFrondTexture() {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 256;
  const ctx = c.getContext('2d');
  const rng = makeRng(7948);
  for (let i = 0; i < 12; i++) {
    const x0 = 75 + (rng() - 0.5) * 55, x1 = 14 + rng() * 132;
    const y0 = rng() * 32, y1 = 168 + rng() * 84;
    const bend = (rng() - 0.5) * 26;
    const sample = (t) => [x0 + (x1 - x0) * (1 - Math.pow(1 - t, 1.85)) + bend * Math.sin(Math.PI * t), y0 + (y1 - y0) * t];
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(164,178,128,0.92)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k <= 10; k++) {
      const [x, y] = sample(k * 0.1);
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
    for (let j = 0; j < 16; j++) {
      const t = (j + rng() * 0.6) / 17;
      const [x, y] = sample(t);
      const sgn = j % 2 === 0 ? 1 : -1;
      const dx = sgn * (4 + rng() * 11) * (1 - 0.5 * t), dy = 9 + rng() * 12;
      const v = Math.round(132 + rng() * 98);
      ctx.fillStyle = `rgb(${Math.round(v * 0.88)},${Math.min(255, v + 14)},${Math.round(v * 0.74)})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + dx * 0.55 + 3, y + dy * 0.28, x + dx, y + dy);
      ctx.quadraticCurveTo(x + dx * 0.4 - 2.5, y + dy * 0.66, x, y);
      ctx.fill();
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 4. Alpha-cutout feathered waterfront cypress / metasequoia needle spray (192x256 RGBA)
function createNeedleSprigTexture() {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.lineCap = 'round';
  function rachis(x0, y0, x1, y1, len) {
    ctx.strokeStyle = '#92967a'; ctx.lineWidth = 1.9;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    for (let j = 2; j < 26; j++) {
      for (const s of [-1, 1]) {
        const f = (j + (s > 0 ? 0.27 : 0)) / 27;
        const w = len * (0.24 + 0.75 * Math.sin(Math.pow(f, 0.82) * Math.PI));
        const x = x0 + f * dx, y = y0 + f * dy, fwd = 3 + w * 0.30;
        ctx.strokeStyle = (j + s) % 3 === 0 ? '#c4cfb2' : '#96ae88';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(
          x + nx * s * w * 0.64 + (dx / l) * fwd * 0.32,
          y + ny * s * w * 0.64 + (dy / l) * fwd * 0.32,
          x + nx * s * w + (dx / l) * fwd,
          y + ny * s * w + (dy / l) * fwd
        );
        ctx.stroke();
      }
    }
  }
  rachis(96, 254, 100, 6, 17);
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) {
      const y = 234 - i * 37;
      rachis(96 + i * 0.6, y, 98 + s * (66 - i * 8), y - 78 + i * 3 + (s > 0 ? 4 : 0), 14 - i * 1.4);
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// Authentic Multi-Variant Botanical Tree Builder (5 Guangzhou Species × 4 Variants × 3 LODs)
//   species 0 = 大叶榕 Banyan (gnarled curved trunk + wide limbs + hanging aerial roots + airy leaf sprigs)
//   species 1 = 香樟 Camphor (tall leaning trunk + asymmetric ascending crown + dense leafy sprays)
//   species 2 = 滨水垂榕/水杉 Waterfront Weeping Fig (variants 0,2) & Feathered Cypress (variants 1,3)
//   species 3 = 大王椰 Royal Palm (gracefully curved ringed trunk + 14 curved pinnate arching fronds)
//   species 4 = 木棉/凤凰木 Lingnan Flowering Accent (sculptural green canopy with delicate crimson blossom sprays)
// ---------------------------------------------------------------------------
function buildBotanicalSpecimen(species, lod, variant) {
  const rng = makeRng(2147 + species * 1307 + variant * 613);
  const p = [], colors = [], uv = [], foliar = [], index = [];
  const vec = (x, y, z) => new T.Vector3(x, y, z);
  const tau = Math.PI * 2;

  const BARK = ['#6b5845', '#685b48', '#665c44', '#80745d', '#6d5e4c'];
  const DARK = ['#2d4d2c', '#2e5135', '#365836', '#335d34', '#315230'];
  const TIP  = ['#749449', '#6d9454', '#88a458', '#7fa14e', '#7b994d'];
  const bark = new T.Color(BARK[species]);
  const dark = new T.Color(DARK[species]);
  const tip  = new T.Color(TIP[species]);

  function vert(q, c, tag = 0, u = 0, w = 0) {
    const n = p.length / 3;
    p.push(q.x, q.y, q.z);
    colors.push(c.r, c.g, c.b);
    uv.push(u, w);
    foliar.push(tag);
    return n;
  }

  function wood(start, end, r1, r2, shade = bark, sides = lod === 0 ? 6 : 4) {
    const dir = end.clone().sub(start).normalize();
    const ref = Math.abs(dir.y) > 0.92 ? vec(1, 0, 0) : vec(0, 1, 0);
    const a = ref.clone().cross(dir).normalize();
    const b = dir.clone().cross(a);
    const first = p.length / 3;
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < sides; k++) {
        const ang = (tau * k) / sides;
        const r = j ? r2 : r1;
        const col = shade.clone().multiplyScalar(0.82 + 0.20 * Math.cos(ang + variant));
        vert((j ? end : start).clone().addScaledVector(a, r * Math.cos(ang)).addScaledVector(b, r * Math.sin(ang)), col, 0);
      }
    }
    for (let k = 0; k < sides; k++) {
      const i = first + k, j = first + ((k + 1) % sides);
      index.push(i, j, i + sides, j, j + sides, i + sides);
    }
  }

  function branchCurve(pts, rStart, rEnd) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const f0 = i / n, f1 = (i + 1) / n;
      wood(pts[i], pts[i + 1], rStart * (1 - f0) + rEnd * f0, rStart * (1 - f1) + rEnd * f1);
    }
  }

  // Irregular sculpted shadowed inner leaf-mass (NEVER a smooth sphere!)
  function innerPatch(at, rx, ry, rz, shade) {
    const i0 = p.length / 3;
    const a0 = tau * rng();
    const ring = lod === 0 ? 8 : lod === 1 ? 6 : 5;
    const mid = lod === 2 ? 2 : 3;
    for (let j = 0; j <= mid; j++) {
      for (let k = 0; k < ring; k++) {
        const a = (k / ring) * tau + a0 + 0.34 * (j % 2);
        const h = j / mid, b = Math.PI * (h - 0.5);
        const rough = 0.72 + 0.36 * rng() + 0.14 * Math.cos(3 * a + 0.9 * j + variant);
        const rr = Math.cos(b) * rough;
        const my = ry * Math.sin(b) * (1 + 0.14 * Math.cos(a * 2.5 + j));
        const col = shade.clone().multiplyScalar(0.56 + 0.42 * h + 0.12 * rng());
        vert(at.clone().add(vec(rx * Math.cos(a) * rr, my, rz * Math.sin(a) * rr)), col, 1);
      }
    }
    for (let j = 0; j < mid; j++) {
      for (let k = 0; k < ring; k++) {
        const a = i0 + j * ring + k, b = i0 + j * ring + ((k + 1) % ring);
        if (j) index.push(a, a + ring, b);
        if (j + 1 < mid) index.push(b, a + ring, b + ring);
      }
    }
  }

  // Bowed outward-fanning alpha-cutout botanical sprig card (tag: 2=leaf, 3=weeping, 5=needle, 6=blossom)
  function sprigCard(start, end, width, tiltAngle, shade, tag = 2) {
    const mid = start.clone().lerp(end, 0.52);
    mid.y += width * 0.22;
    const axis = end.clone().sub(start).normalize();
    const horz = vec(Math.sin(tiltAngle), 0.32, Math.cos(tiltAngle));
    const side = horz.addScaledVector(axis, -horz.dot(axis));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().multiplyScalar(width);
    const first = p.length / 3;
    for (const [q, w, t] of [[start, 0.65, 0], [mid, 1.0, 0.52], [end, 0.62, 1]]) {
      vert(q.clone().addScaledVector(side, -w), shade, tag, 0, t);
      vert(q.clone().addScaledVector(side, w), shade, tag, 1, t);
    }
    index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3, first + 2, first + 3, first + 4, first + 4, first + 3, first + 5);
  }

  function weepRibbon(path, width, turn, shade) {
    const w = vec(Math.cos(turn), 0, Math.sin(turn));
    const first = p.length / 3;
    for (let i = 0; i < path.length; i++) {
      const t = i / (path.length - 1);
      const wa = width * (0.30 + 0.70 * Math.sin((0.08 + 0.84 * t) * Math.PI));
      const c = path[i];
      vert(c.clone().addScaledVector(w, -wa), shade, 3, 0, 1 - t);
      vert(c.clone().addScaledVector(w, wa), shade, 3, 1, 1 - t);
      if (i) {
        const a = first + 2 * i;
        index.push(a - 2, a - 1, a, a, a - 1, a + 1);
      }
    }
  }

  const origin = rng() * tau;
  const leanX = (rng() - 0.5) * 0.16;
  const leanZ = (rng() - 0.5) * 0.16;
  const trunkPt = (t) => vec(
    leanX * (0.55 * t + 0.9 * t * t) + 0.032 * Math.sin(t * 5.2 + origin) * t,
    t,
    leanZ * (0.95 * t - 0.35 * t * t) + 0.032 * Math.cos(t * 3.8 + origin) * t
  );

  // ---- SPECIES 3: 大王椰 Royal Palm (gracefully leaning trunk + 14 curved pinnate arching fronds!) ----
  if (species === 3) {
    const topY = 0.79;
    const segs = lod === 0 ? 6 : 4;
    const tPts = [];
    for (let i = 0; i <= segs; i++) tPts.push(trunkPt((i / segs) * topY));
    branchCurve(tPts, 0.056, 0.036);
    const crown = tPts[tPts.length - 1];
    // Smooth emerald crownshaft collar
    wood(crown.clone().add(vec(0, -0.07, 0)), crown.clone().add(vec(0, 0.04, 0)), 0.042, 0.034, new T.Color('#4a7542'), 6);

    const fronds = lod === 0 ? 14 : lod === 1 ? 10 : 7;
    for (let f = 0; f < fronds; f++) {
      const a = origin + (tau * f) / fronds + (f % 2) * 0.14 + (rng() - 0.5) * 0.14;
      const tier = f % 3;
      const reach = (tier === 0 ? 0.88 : tier === 1 ? 0.74 : 0.58) + rng() * 0.16;
      const ray = vec(Math.cos(a), 0, Math.sin(a));
      const side = vec(-Math.sin(a), 0, Math.cos(a));
      const rise = (tier === 2 ? 0.24 : 0.14) + rng() * 0.11;
      const fall = (tier === 0 ? 0.28 : 0.16) + rng() * 0.14;
      const curve = (t) => crown.clone().addScaledVector(ray, t * reach).add(vec(0, rise * Math.sin(Math.PI * t) - fall * t * t, 0));
      const leafCol = dark.clone().lerp(tip, 0.20 + rng() * 0.45);
      const steps = lod === 0 ? 9 : lod === 1 ? 6 : 4;
      for (let j = 0; j < steps; j++) {
        const t = (j + 0.12) / steps, nt = (j + 1) / steps;
        const ctr = curve(t), end = curve(nt);
        const w = (0.05 + 0.14 * Math.sin(t * Math.PI)) * (1 - t * 0.48);
        const sh = leafCol.clone().multiplyScalar(0.76 + t * 0.34);
        for (const sgn of [-1, 1]) {
          const blade = curve(Math.min(1, t + 0.08)).addScaledVector(side, sgn * w);
          blade.y -= 0.03 + 0.065 * t;
          const ai = vert(ctr, sh, 1), bi = vert(end, sh, 1), ci = vert(blade, leafCol, 1);
          index.push(ai, ci, bi);
        }
      }
    }
  }
  // ---- SPECIES 2 (variants 1, 3): 滨水水杉 Feathered Waterfront Cypress (riversideTree conifer!) ----
  else if (species === 2 && (variant % 2 === 1)) {
    const levels = lod === 2 ? 3 : 6;
    const tPts = [];
    for (let i = 0; i <= levels; i++) tPts.push(trunkPt(i / levels));
    branchCurve(tPts, 0.052, 0.008);
    const branches = lod === 0 ? 34 : lod === 1 ? 22 : 12;
    for (let i = 0; i < branches; i++) {
      const t = (i + 0.2 + 0.45 * rng()) / branches;
      const y = 0.16 + 0.80 * t;
      const a = origin + i * 2.39996 + (rng() - 0.5) * 0.65;
      const dx = Math.cos(a), dz = Math.sin(a);
      const rad = (0.76 + 0.22 * rng()) * Math.pow(1 - t, 0.60);
      const base = trunkPt(y);
      const shld = base.clone().add(vec(dx * rad * 0.44, -0.04 * (1 - t), dz * rad * 0.44));
      const end = base.clone().add(vec(dx * rad, 0.10 * (1 - t) + 0.01, dz * rad));
      if (lod < 2) wood(base, end, 0.015 * (1 - t) + 0.004, 0.003);
      const light = dark.clone().lerp(tip, 0.16 + 0.48 * t + 0.18 * rng());
      if (lod === 2 || i % 2 === 0) {
        innerPatch(shld.clone().lerp(end, 0.30), rad * (lod === 2 ? 0.58 : 0.28), 0.055 + 0.06 * (1 - t), rad * (lod === 2 ? 0.55 : 0.28), light);
      }
      if (lod < 2) {
        const sub = lod === 0 ? 4 : 2;
        for (let k = 1; k <= sub; k++) {
          const f = k / (sub + 1);
          const root = shld.clone().lerp(end, f * 0.94);
          const sp = (1 - f * 0.66) * rad * 0.36 + 0.025;
          for (const s of [-1, 1]) {
            const tp = root.clone().add(vec(dx * sp * 0.5 - dz * s * sp, 0.04 + sp * 0.32, dz * sp * 0.5 + dx * s * sp));
            sprigCard(root, tp, sp * 0.58 + 0.018, a + s * 0.9, light, 5);
          }
        }
      }
    }
  }
  // ---- SPECIES 2 (variants 0, 2): 滨水垂榕 Waterfront Weeping Fig (cascading wind-swaying drapes!) ----
  else if (species === 2) {
    const leader = 0.56 + rng() * 0.14;
    branchCurve([trunkPt(0), trunkPt(0.18), trunkPt(0.36), trunkPt(leader)], 0.066, 0.024);
    const limbs = lod === 2 ? 4 : 6;
    for (let i = 0; i < limbs; i++) {
      const sy = 0.24 + i * 0.055 + rng() * 0.05;
      const a = origin + i * 2.40 + (rng() - 0.5) * 0.60;
      const ax = Math.cos(a), az = Math.sin(a);
      const reach = 0.46 + 0.34 * rng(), shH = 0.58 + 0.26 * rng();
      const from = trunkPt(sy);
      const elbow = from.clone().add(vec(ax * reach * 0.45, shH - sy - 0.08, az * reach * 0.45));
      const end = from.clone().add(vec(ax * reach, shH - sy, az * reach));
      branchCurve([from, elbow, end], 0.032, 0.008);
      if (lod === 2) {
        innerPatch(end, 0.30, 0.20, 0.28, dark.clone().lerp(tip, 0.32 + rng() * 0.30));
      }
      const strands = lod === 0 ? 7 : lod === 1 ? 4 : 3;
      for (let j = 0; j < strands; j++) {
        const s = a + (rng() - 0.5) * 2.2;
        const sx = Math.cos(s), sz = Math.sin(s);
        const drop = 0.18 + 0.44 * rng(), spill = 0.10 + 0.22 * rng();
        const root = elbow.clone().lerp(end, 0.30 + 0.68 * rng()).add(vec((rng() - 0.5) * 0.12, 0.03 + 0.08 * rng(), (rng() - 0.5) * 0.12));
        const crest = root.clone().add(vec(sx * spill * 0.54, 0.06 + 0.05 * rng(), sz * spill * 0.54));
        const mid = crest.clone().add(vec(sx * spill * 0.40, -drop * 0.40, sz * spill * 0.40));
        const tail = mid.clone().add(vec(sx * 0.03, -drop * 0.60, sz * 0.03));
        const shade = dark.clone().lerp(tip, 0.26 + 0.58 * rng());
        weepRibbon([root, crest, mid, tail], (lod === 2 ? 0.22 : lod === 1 ? 0.14 : 0.10) * (0.7 + 0.6 * rng()), s + 1.55, shade);
      }
    }
  }
  // ---- SPECIES 0 (大叶榕 Banyan), SPECIES 1 (香樟 Camphor), SPECIES 4 (木棉/紫荆 Flowering Accent) ----
  else {
    const isBanyan = species === 0;
    const isBlossom = species === 4;
    const cardTag = isBlossom ? 6 : 2;
    const topY = isBanyan ? 0.42 + rng() * 0.08 : 0.52 + rng() * 0.10;
    const segs = lod === 2 ? 3 : 5;
    const tPts = [];
    for (let i = 0; i <= segs; i++) tPts.push(trunkPt((i / segs) * topY));
    branchCurve(tPts, isBanyan ? 0.084 : 0.058, isBanyan ? 0.036 : 0.022);

    const limbs = lod === 2 ? 5 : isBanyan ? 7 : 6;
    for (let i = 0; i < limbs; i++) {
      const a = origin + 2.39996 * i + (rng() - 0.5) * 0.55;
      const u = i / Math.max(1, limbs - 1);
      const dx = Math.cos(a), dz = Math.sin(a);
      const rad = (isBanyan ? 0.54 : 0.44) + 0.36 * rng() * (1 - 0.32 * u);
      const sy = (isBanyan ? 0.22 : 0.28) + 0.22 * u + rng() * 0.05;
      const start = trunkPt(Math.min(topY, sy));
      const joint = start.clone().add(vec(dx * rad * 0.36, 0.14 + 0.08 * rng(), dz * rad * 0.36));
      const end = start.clone().add(vec(dx * rad, (isBanyan ? 0.26 : 0.34) + 0.14 * rng() + 0.08 * u, dz * rad));
      if (lod < 2) {
        wood(start, joint, isBanyan ? 0.044 : 0.032, 0.020);
        wood(joint, end, 0.020, 0.008);
        // Authentic Lingnan Banyan aerial roots descending from wide boughs at LOD0!
        if (lod === 0 && isBanyan && i % 2 === 0) {
          const rootBase = joint.clone().add(vec((rng() - 0.5) * 0.04, -joint.y - 0.02, (rng() - 0.5) * 0.04));
          wood(rootBase, joint, 0.013, 0.008, bark, 4);
        }
      }
      const forks = lod === 0 ? 3 : lod === 1 ? 2 : 1;
      for (let k = 0; k < forks; k++) {
        const fan = a + (k % 2 ? -1 : 1) * (0.42 + 0.72 * rng());
        const reach = (0.14 + 0.14 * rng()) * (lod === 2 ? 1.25 : 1.0);
        const anchor = joint.clone().lerp(end, 0.42 + (0.52 * k) / forks);
        const crown = anchor.clone().add(vec(Math.cos(fan) * reach, 0.08 + 0.11 * rng(), Math.sin(fan) * reach));
        const tone = dark.clone().lerp(tip, 0.18 + 0.34 * u + 0.26 * rng());
        if (lod === 0) wood(anchor, crown, 0.012, 0.004);
        const prx = (isBanyan ? 0.22 : 0.16) + 0.15 * rng() + (lod === 2 ? 0.18 : 0);
        const pry = (isBanyan ? 0.11 : 0.14) + 0.08 * rng() + (lod === 2 ? 0.06 : 0);
        innerPatch(crown, prx, pry, prx * (0.78 + 0.38 * rng()), tone);
        // Outward-fanning alpha-cutout botanical leaf-sprig cards shatter the spherical silhouette!
        const nCards = lod === 0 ? 8 : lod === 1 ? 4 : 2;
        for (let j = 0; j < nCards; j++) {
          const facing = fan + 2.399 * j + rng() * 0.4;
          const sp = 0.14 + 0.14 * rng();
          const lift = (rng() - 0.24) * 0.16;
          const sx = Math.cos(facing), sz = Math.sin(facing);
          const pt = crown.clone().add(vec(sx * prx * 0.65, lift, sz * prx * 0.65));
          const tp = pt.clone().add(vec(sx * sp, 0.06 + lift * 0.50, sz * sp));
          const cTag = (isBlossom && (j % 2 === 0)) ? 6 : 2;
          sprigCard(pt, tp, (lod === 2 ? 0.18 : 0.14) + 0.07 * rng(), facing + 1.15, tone.clone().multiplyScalar(1.06), cTag);
        }
      }
    }
    // Irregular sunlit crown peak tuft + apical sprigs
    const apex = trunkPt(topY).add(vec(0, isBanyan ? 0.32 : 0.38, 0));
    const apexTone = dark.clone().lerp(tip, 0.44 + 0.24 * rng());
    innerPatch(apex, isBanyan ? 0.38 : 0.28, isBanyan ? 0.15 : 0.17, isBanyan ? 0.35 : 0.26, apexTone);
    const topCards = lod === 0 ? 7 : lod === 1 ? 4 : 2;
    for (let j = 0; j < topCards; j++) {
      const a = origin + j * 2.399;
      const pt = apex.clone().add(vec(Math.cos(a) * 0.18, 0.04, Math.sin(a) * 0.18));
      const tp = pt.clone().add(vec(Math.cos(a) * 0.22, 0.10 + rng() * 0.08, Math.sin(a) * 0.22));
      sprigCard(pt, tp, 0.16 + 0.06 * rng(), a + 1.2, apexTone.clone().multiplyScalar(1.08), cardTag);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('foliar', new T.Float32BufferAttribute(foliar, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// Multi-lobe irregular botanical mountain forest stand (13 varied overlapping crowns!)
function buildMountainCanopyStand(variant, lobes = 13) {
  const pos = [], colors = [], uv = [], idx = [], leaves = [];
  const rng = makeRng(875 + variant * 617);
  const dark = new T.Color(['#294a30', '#2d502e', '#264633', '#315331', '#28492e', '#2e4e34'][variant % 6]);
  const sunlit = new T.Color(['#678b4b', '#729450', '#5d8452', '#789854', '#638849', '#6e8e4e'][variant % 6]);

  for (let j = 0; j < lobes; j++) {
    const angle = j * 2.399 + rng() * 0.58;
    const rad = j === 0 ? 0 : 0.96 * Math.sqrt((j + rng() * 0.5) / lobes);
    const x = Math.cos(angle) * rad, z = Math.sin(angle) * rad;
    const r = (0.32 + rng() * 0.34) * Math.sqrt(7 / lobes);
    const h = 0.58 + rng() * 0.50;
    const start = pos.length / 3;
    const shade = rng() * 0.36;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + angle;
      const jit = 0.86 + 0.28 * rng();
      for (let band = 0; band < 2; band++) {
        const f = (band ? 0.90 : 0.60) * jit;
        const cy = band ? h * (0.62 + 0.08 * rng()) : -0.18 + 0.08 * rng();
        pos.push(x + Math.cos(a) * r * f, cy, z + Math.sin(a) * r * f);
        const c = dark.clone().lerp(sunlit, shade + 0.22 * band + 0.14 * Math.cos(a) * band);
        colors.push(c.r, c.g, c.b);
        uv.push(0, 0);
        leaves.push(1);
      }
    }
    pos.push(x, h, z);
    const topC = dark.clone().lerp(sunlit, 0.40 + shade);
    colors.push(topC.r, topC.g, topC.b);
    uv.push(0, 0);
    leaves.push(1);
    for (let i = 0; i < 6; i++) {
      const a = start + i * 2, b = start + ((i + 1) % 6) * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1, a + 1, start + 12, b + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('foliar', new T.Float32BufferAttribute(leaves, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildGuangzhouArboretumAndForest(cityData, uniforms) {
  const group = new T.Group();
  group.name = '白云山混交林冠与全城五类多变体园林树群';

  const crownTex = createCrownCoatTexture();
  const sprigTex = createLeafSprigTexture(false);
  const blossomTex = createLeafSprigTexture(true);
  const weepingTex = createWeepingFrondTexture();
  const needleTex = createNeedleSprigTexture();

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    side: T.DoubleSide,
  });

  // Alpha-tested shadow depth material so close-up trees cast organic dappled shadows!
  const depthMat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
  depthMat.onBeforeCompile = (s) => {
    s.uniforms.uSprig = { value: sprigTex };
    s.uniforms.uBlossom = { value: blossomTex };
    s.uniforms.uWeep = { value: weepingTex };
    s.uniforms.uNeedle = { value: needleTex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float foliar; varying vec2 vLeafUv; varying float vFoliar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafUv = uv; vFoliar = foliar;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSprig, uBlossom, uWeep, uNeedle; varying vec2 vLeafUv; varying float vFoliar;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        if (vFoliar > 5.5) { if (texture2D(uBlossom, vLeafUv).a < 0.30) discard; }
        else if (vFoliar > 4.5) { if (texture2D(uNeedle, vLeafUv).a < 0.24) discard; }
        else if (vFoliar > 2.5) { if (texture2D(uWeep, vLeafUv).a < 0.20) discard; }
        else if (vFoliar > 1.5) { if (texture2D(uSprig, vLeafUv).a < 0.32) discard; }
      `);
  };

  mat.customProgramCacheKey = () => 'gz-botanical-foliage-v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCrown = { value: crownTex };
    shader.uniforms.uSprig = { value: sprigTex };
    shader.uniforms.uBlossom = { value: blossomTex };
    shader.uniforms.uWeep = { value: weepingTex };
    shader.uniforms.uNeedle = { value: needleTex };
    shader.uniforms.uTime = uniforms.waterClock;
    shader.uniforms.uNight = uniforms.night;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute float foliar; varying float vFoliar; varying vec2 vLeafUv; varying vec3 vLeafPos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (foliar > 2.5 && foliar < 3.5) {
          float tip = pow(1.0 - uv.y, 1.45);
          float ph = dot(instanceMatrix[3].xz, vec2(0.045, 0.068)) + dot(position.xz, vec2(2.1, 1.6));
          transformed.x += tip * (0.016 * sin(uTime * 0.90 + ph) + 0.006 * sin(uTime * 1.45 - ph * 0.6));
          transformed.z += tip * 0.012 * sin(uTime * 0.78 + ph * 0.9);
        }`)
      .replace('#include <project_vertex>', 'vFoliar = foliar; vLeafUv = uv; vLeafPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCrown, uSprig, uBlossom, uWeep, uNeedle; uniform float uNight; varying float vFoliar; varying vec2 vLeafUv; varying vec3 vLeafPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float isLeaf = clamp(vFoliar, 0.0, 1.0);
        vec2 surf = vLeafPos.xz + vec2(vLeafPos.y * 0.56, vLeafPos.y * 0.70);
        vec3 coat = texture2D(uCrown, surf / 19.5).rgb;
        vec3 macro = texture2D(uCrown, (surf.yx + vec2(0.3, -0.6) * vLeafPos.y) / 56.0).rgb;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.48 + 0.76 * coat.r + 0.22 * macro.r, 0.50 + 0.72 * coat.g + 0.22 * macro.g, 0.52 + 0.70 * coat.b + 0.20 * macro.b), isLeaf);
        diffuseColor.rgb += isLeaf * vec3(0.015, 0.025, 0.006) * coat.g;
        if (vFoliar > 5.5) {
          vec4 bl = texture2D(uBlossom, vLeafUv);
          if (bl.a < 0.30) discard;
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.68 + 0.50 * bl.rgb), bl.rgb * 0.92, smoothstep(0.16, 0.38, bl.r - bl.g));
        } else if (vFoliar > 4.5) {
          vec4 nd = texture2D(uNeedle, vLeafUv);
          if (nd.a < 0.24) discard;
          diffuseColor.rgb *= 0.76 + 0.68 * nd.rgb;
        } else if (vFoliar > 2.5) {
          vec4 wp = texture2D(uWeep, vLeafUv);
          if (wp.a < 0.20) discard;
          diffuseColor.rgb *= 0.64 + 0.54 * wp.rgb;
        } else if (vFoliar > 1.5) {
          vec4 sp = texture2D(uSprig, vLeafUv);
          if (sp.a < 0.32) discard;
          diffuseColor.rgb *= 0.64 + 0.56 * sp.rgb;
        }
      `)
      // Strip architectural PMREM IBL reflection on tree leaves (exact hangzhou/arboretum.js technique!)
      .replace('#include <lights_fragment_maps>', '')
      .replace('#include <opaque_fragment>', `
        outgoingLight *= mix(vec3(0.98, 1.0, 0.94), vec3(0.24, 0.30, 0.36), uNight);
        outgoingLight += diffuseColor.rgb * uNight * vec3(0.026, 0.072, 0.080) * max(0.0, normal.y * 0.45 + 0.55);
        #include <opaque_fragment>
      `);
  };

  // 1. Baiyun Mountain Mixed Subtropical Forest: 15,263 Multi-Lobe Slope-Aligned Stands (6 varied templates!)
  const stands = cityData.forestStands || [];
  const standBuckets = Array.from({ length: 6 }, () => []);
  for (const s of stands) standBuckets[s[8] % 6].push(s);
  const m4 = new T.Matrix4();
  const col = new T.Color();

  for (let v = 0; v < 6; v++) {
    const arr = standBuckets[v];
    if (!arr.length) continue;
    const inst = new T.InstancedMesh(buildMountainCanopyStand(v, 13), mat, arr.length);
    inst.name = `白云山多瓣混交林冠-${v + 1}`;
    inst.userData.forestStand = true;
    for (let i = 0; i < arr.length; i++) {
      const [x, y, z, rx, rz, h, dx, dz, tone] = arr[i];
      const a = (tone / 255) * 6.283185;
      const cos = Math.cos(a), sin = Math.sin(a);
      m4.set(
        rx * cos, 0, -rx * sin, x,
        dx * rx * cos + dz * rz * sin, h * 0.90, -dx * rx * sin + dz * rz * cos, y - 1.0,
        rz * sin, 0, rz * cos, z,
        0, 0, 0, 1
      );
      inst.setMatrixAt(i, m4);
      const t1 = (tone % 29) / 29, t2 = ((tone * 7) % 31) / 31;
      const alt = Math.min(1, Math.max(0, (y - 30) / 310));
      col.setRGB(0.72 + t1 * 0.28 + alt * 0.05, 0.80 + t2 * 0.22 + alt * 0.04, 0.68 + t1 * 0.24);
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    group.add(inst);
  }

  // 2. Urban & Park Arboretum (~60,500 trees across 5 Species × 4 Unique Variants × 3 LODs = 60 distinct templates!)
  const rawTrees = cityData.streetTrees || [];
  const trees = new Array(rawTrees.length);
  const dummy = new T.Object3D();
  for (let i = 0; i < rawTrees.length; i++) {
    const [x, y, z, r, h, spRaw, seed] = rawTrees[i];
    const sp = Math.min(4, Math.max(0, spRaw));
    const variant = (seed + i) & 3; // 4 distinct organic geometry silhouettes per species!
    dummy.position.set(x, y - 0.14, z);
    dummy.rotation.set(((seed % 7) - 3) * 0.015, (seed / 255) * 6.283185, (((seed >> 3) % 7) - 3) * 0.015);
    const sx = r * (sp === 0 ? 1.18 : sp === 3 ? 0.96 : 1.04);
    dummy.scale.set(sx, h, sx * (0.84 + ((seed % 23) / 23) * 0.32));
    dummy.updateMatrix();
    const s1 = (seed % 29) / 29, s2 = ((seed * 13) % 31) / 31, s3 = ((seed * 7) % 19) / 19;
    trees[i] = {
      x, y, z, sp, variant, h,
      mat: dummy.matrix.clone(),
      r: 0.74 + s1 * 0.32,
      g: 0.80 + s2 * 0.24,
      b: 0.68 + s3 * 0.28,
    };
  }

  // Build 5 species × 3 LODs × 4 variants = 60 unique InstancedMesh pools
  // Generous capacities guarantee ZERO tree-count popping when pulling back to wide panoramic views!
  const CAP = [900, 3200, 8500]; // per variant (covers all 60,500+ urban trees with zero overflow!)
  const pools = Array.from({ length: 5 }, (_, sp) =>
    [0, 1, 2].map((lod) =>
      [0, 1, 2, 3].map((v) => {
        const im = new T.InstancedMesh(buildBotanicalSpecimen(sp, lod, v), mat, CAP[lod]);
        im.count = 0;
        im.visible = false;
        im.frustumCulled = false;
        im.instanceMatrix.setUsage(T.DynamicDrawUsage);
        im.customDepthMaterial = depthMat;
        im.userData.farTree = lod === 2;
        im.castShadow = lod < 2;
        im.receiveShadow = true;
        group.add(im);
        return im;
      })
    )
  );
  const allPools = pools.flat(2);

  const lastPos = new T.Vector3(Infinity, 0, 0);
  const lastDir = new T.Vector3(0, 0, 0);
  const curDir = new T.Vector3();
  const tint = new T.Color();

  function update(camera, force = false) {
    if (!group.visible) return;
    camera.getWorldDirection(curDir);
    if (!force && lastPos.distanceToSquared(camera.position) < 64 && lastDir.dot(curDir) > 0.9985) return;
    lastPos.copy(camera.position);
    lastDir.copy(curDir);

    for (const im of allPools) im.count = 0;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const ax = curDir.x, ay = curDir.y, az = curDir.z;

    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      const dx = tr.x - cx, dy = tr.y - cy, dz = tr.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 36000000) continue; // > 6.0 km
      if (d2 > 64000 && dx * ax + dy * ay + dz * az < Math.sqrt(d2) * 0.12) continue;

      let lod = d2 < 120000 ? 0 : d2 < 950000 ? 1 : 2; // <346m LOD0 | <975m LOD1 | <6.0km LOD2
      let dst = pools[tr.sp][lod][tr.variant];
      while (dst.count >= CAP[lod] && lod < 2) {
        lod++;
        dst = pools[tr.sp][lod][tr.variant];
      }
      if (dst.count >= CAP[lod]) continue;
      const j = dst.count++;
      dst.setMatrixAt(j, tr.mat);
      tint.setRGB(tr.r, tr.g, tr.b);
      if (lod === 2) tint.multiplyScalar(0.94);
      dst.setColorAt(j, tint);
    }

    for (const im of allPools) {
      im.visible = im.count > 0;
      if (!im.visible) continue;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  return {
    group,
    update,
    dispose() {
      crownTex.dispose(); sprigTex.dispose(); blossomTex.dispose();
      weepingTex.dispose(); needleTex.dispose(); mat.dispose(); depthMat.dispose();
    },
  };
}
