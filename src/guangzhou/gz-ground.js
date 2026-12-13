import * as T from 'three';

// 3-City-Grade Real Satellite Orthophoto Ground + Baked Urban Shadows + Full 6,784 OSM Streets
// with painted lane markings, waterfront promenades, elevated bridge piers, ~4,500 streetlamps
// & moving nighttime traffic headlights/taillights!

export function createGroundSampler(dem) {
  const { xMin, xMax, zMin, zMax, cols, rows, scale, elevDm } = dem;
  const invX = (cols - 1) / (xMax - xMin);
  const invZ = (rows - 1) / (zMax - zMin);
  return function groundAt(x, z) {
    const fc = (x - xMin) * invX;
    const fr = (z - zMin) * invZ;
    const c0 = Math.max(0, Math.min(cols - 2, Math.floor(fc)));
    const r0 = Math.max(0, Math.min(rows - 2, Math.floor(fr)));
    const wc = Math.max(0, Math.min(1, fc - c0));
    const wr = Math.max(0, Math.min(1, fr - r0));
    const k = r0 * cols + c0;
    const h00 = elevDm[k] * scale;
    const h10 = elevDm[k + 1] * scale;
    const h01 = elevDm[k + cols] * scale;
    const h11 = elevDm[k + cols + 1] * scale;
    return (h00 * (1 - wc) + h10 * wc) * (1 - wr) + (h01 * (1 - wc) + h11 * wc) * wr;
  };
}

export async function decodeEmbeddedImage(scriptId, mime = 'image/jpeg') {
  const el = document.getElementById(scriptId);
  if (!el) return null;
  const im = new Image();
  im.src = `data:${mime};base64,${el.textContent.trim()}`;
  await im.decode();
  return im;
}

// Bake crisp 2048px directional cast-shadow map from all 6,170 buildings + 12 landmarks + 60,000 trees!
function bakeUrbanShadows(cityData, landmarkSpecs) {
  const [x0, z0, x1, z1] = cityData.bounds;
  const w = 2048;
  const h = Math.round((w * (z1 - z0)) / (x1 - x0));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.setTransform(w / (x1 - x0), 0, 0, h / (z1 - z0), (-x0 * w) / (x1 - x0), (-z0 * h) / (z1 - z0));

  function castFootprint(ring, height) {
    const dx = -0.44 * height;
    const dz = -0.52 * height;
    ctx.beginPath();
    ctx.moveTo(ring[0][0] + dx, ring[0][1] + dz);
    for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0] + dx, ring[i][1] + dz);
    ctx.closePath();
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[j][0], az = ring[j][1], bx = ring[i][0], bz = ring[i][1];
      ctx.moveTo(ax, az);
      ctx.lineTo(bx, bz);
      ctx.lineTo(bx + dx, bz + dz);
      ctx.lineTo(ax + dx, az + dz);
      ctx.closePath();
    }
    ctx.fill();
  }

  // R channel = building cast shadow (#8a8aff keeps G/B high while darkening R!)
  ctx.fillStyle = '#8e8eff';
  for (const b of cityData.buildings || []) {
    if (b.r && b.r.length >= 3) castFootprint(b.r, Math.min(180, Math.max(3, b.h)));
  }
  for (const lm of landmarkSpecs || []) {
    if (lm.id === 'liede_bridge' || lm.id === 'haixin_bridge') continue;
    const rad = Math.min(90, Math.max(18, lm.height * 0.22));
    castFootprint(
      [[lm.cx - rad, lm.cz - rad], [lm.cx + rad, lm.cz - rad], [lm.cx + rad, lm.cz + rad], [lm.cx - rad, lm.cz + rad]],
      Math.min(220, lm.height * 0.65)
    );
  }

  // B channel = tree canopy cast shadow (darken blend onto white/blue)
  ctx.globalCompositeOperation = 'darken';
  ctx.fillStyle = '#ffffa8';
  ctx.beginPath();
  const trees = cityData.streetTrees || [];
  for (let i = 0; i < trees.length; i++) {
    if (i && i % 3000 === 0) { ctx.fill(); ctx.beginPath(); }
    const [tx, , tz, r, th] = trees[i];
    const cx = tx - 0.34 * th;
    const cz = tz - 0.40 * th;
    ctx.moveTo(cx + r * 1.15, cz);
    ctx.ellipse(cx, cz, r * 1.15, r * 0.88, 0.72, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  const tex = new T.CanvasTexture(canvas);
  tex.flipY = false;
  tex.anisotropy = 4;
  return tex;
}

// Bake 2048px crisp OSM water cutout (R) + park/lawn green mask (G)
function bakeLandMask(cityData) {
  const [x0, z0, x1, z1] = cityData.bounds;
  const w = 2048;
  const h = Math.round((w * (z1 - z0)) / (x1 - x0));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);
  ctx.setTransform(w / (x1 - x0), 0, 0, h / (z1 - z0), (-x0 * w) / (x1 - x0), (-z0 * h) / (z1 - z0));

  // Green parks & lawns -> G channel
  ctx.fillStyle = '#00ff00';
  for (const ring of cityData.parks || []) {
    if (ring.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(ring[0][0], ring[0][1]);
    for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0], ring[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Pearl River & lakes (with Ersha/Haixinsha island holes via evenodd!) -> R channel
  ctx.fillStyle = '#ff0000';
  for (const wb of cityData.water || []) {
    ctx.beginPath();
    for (const ring of wb.rings || []) {
      if (ring.length < 3) continue;
      ctx.moveTo(ring[0][0], ring[0][1]);
      for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0], ring[i][1]);
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }

  const tex = new T.CanvasTexture(canvas);
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.minFilter = T.LinearFilter;
  return tex;
}

export function buildRealisticGuangzhouGround(cityData, landmarkSpecs, groundAt, uniforms, orthoImg, reliefImg) {
  const group = new T.Group();
  group.name = '云山珠水真实卫星地形';

  const { xMin, xMax, zMin, zMax, cols, rows } = cityData.dem;
  const pos = [];
  const norm = [];
  const idx = [];

  for (let r = 0; r < rows; r++) {
    const z = zMin + ((zMax - zMin) * r) / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const x = xMin + ((xMax - xMin) * c) / (cols - 1);
      const y = groundAt(x, z);
      pos.push(x, y, z);
      const e = 32.0;
      const hx = groundAt(x - e, z) - groundAt(x + e, z);
      const hz = groundAt(x, z - e) - groundAt(x, z + e);
      const l = Math.hypot(hx, 2 * e, hz) || 1;
      norm.push(hx / l, (2 * e) / l, hz / l);
      if (r + 1 < rows && c + 1 < cols) {
        const k = r * cols + c;
        idx.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
      }
    }
  }

  // 28m vertical edge skirts along all 4 outer borders -> watertight from every zoom & orbit angle!
  const edges = [
    Array.from({ length: cols }, (_, c) => c),
    Array.from({ length: cols }, (_, c) => (rows - 1) * cols + c).reverse(),
    Array.from({ length: rows }, (_, r) => r * cols).reverse(),
    Array.from({ length: rows }, (_, r) => r * cols + (cols - 1)),
  ];
  for (const edge of edges) {
    const base = pos.length / 3;
    for (let i = 0; i < edge.length; i++) {
      const v = edge[i];
      pos.push(pos[3 * v], pos[3 * v + 1] - 28.0, pos[3 * v + 2]);
      norm.push(0, 1, 0);
      if (i > 0) idx.push(edge[i - 1], edge[i], base + i, base + i, base + i - 1, edge[i - 1]);
    }
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const orthoTex = new T.Texture(orthoImg);
  orthoTex.flipY = false;
  orthoTex.colorSpace = T.SRGBColorSpace;
  orthoTex.minFilter = T.LinearMipmapLinearFilter;
  orthoTex.anisotropy = 6;
  orthoTex.needsUpdate = true;

  const reliefTex = new T.Texture(reliefImg);
  reliefTex.flipY = false;
  reliefTex.minFilter = T.LinearFilter;
  reliefTex.needsUpdate = true;

  const maskTex = bakeLandMask(cityData);
  const shadowTex = bakeUrbanShadows(cityData, landmarkSpecs);

  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      ...uniforms,
      uOrtho: { value: orthoTex },
      uRelief: { value: reliefTex },
      uMask: { value: maskTex },
      uShadow: { value: shadowTex },
      uBounds: { value: new T.Vector4(xMin, zMin, xMax - xMin, zMax - zMin) },
    },
    vertexShader: `
      varying vec3 vPos;
      varying vec3 vNorm;
      void main() {
        vPos = position;
        vNorm = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float night;
      uniform sampler2D uOrtho;
      uniform sampler2D uRelief;
      uniform sampler2D uMask;
      uniform sampler2D uShadow;
      uniform vec4 uBounds;
      varying vec3 vPos;
      varying vec3 vNorm;

      float hash2(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1,0)), f.x),
                   mix(hash2(i + vec2(0,1)), hash2(i + vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        return noise(p) * 0.55 + noise(p * 2.2) * 0.28 + noise(p * 4.7) * 0.17;
      }

      void main() {
        vec2 uv = clamp((vPos.xz - uBounds.xy) / uBounds.zw, vec2(0.001), vec2(0.999));
        vec2 layers = texture2D(uMask, uv).rg;
        // Clean cutout under Pearl River water polygons so ground never Z-fights water!
        if (layers.r > 0.45) discard;

        vec3 n = normalize(vNorm);
        vec3 ortho = texture2D(uOrtho, uv).rgb;
        vec3 rel = texture2D(uRelief, uv).rgb; // R=valley occ, G=ridge prominence, B=slope
        float dist = distance(cameraPosition, vPos);

        // Blend true photographed Guangzhou aerial orthophoto with rich lawn & mountain detail!
        float lawn = smoothstep(0.25, 0.70, layers.g);
        float mtn = smoothstep(12.0, 32.0, vPos.y);

        // Base color anchored by real satellite orthophoto (NEVER chalk white!)
        vec3 base = mix(vec3(0.20, 0.21, 0.19), ortho, 0.78);
        // Enhance park lawns subtly toward natural Lingnan emerald turf while keeping orthophoto paths/trees
        base = mix(base, mix(ortho, vec3(0.11, 0.20, 0.08), 0.42), lawn * (1.0 - mtn * 0.5));

        // Close-up procedural paving/soil/grass micro-grain so street level looks tactile!
        float close = 1.0 - smoothstep(45.0, 620.0, dist);
        float grain = fbm(vPos.xz * mix(0.22, 0.36, lawn));
        base *= mix(1.0, 0.80 + 0.36 * grain, close * 0.65);

        // Baiyun Mountain realistic multi-scale valley occlusion + ridge prominence + triplanar granite cliffs!
        if (mtn > 0.01) {
          float skyOcc = (1.0 - 0.34 * rel.r) * (0.82 + 0.38 * rel.g);
          vec3 wt = pow(abs(n), vec3(3.0));
          wt /= max(0.001, wt.x + wt.y + wt.z);
          float cliffGrain = fbm(vPos.zy * 0.025) * wt.x + fbm(vPos.xz * 0.022) * wt.y + fbm(vPos.xy * 0.025) * wt.z;
          float steep = smoothstep(0.32, 0.72, 1.0 - n.y) * smoothstep(28.0, 120.0, vPos.y);
          vec3 rockCol = mix(vec3(0.24, 0.23, 0.19), vec3(0.42, 0.39, 0.33), cliffGrain);
          vec3 mtnCol = mix(ortho * vec3(0.92, 1.06, 0.88), vec3(0.08, 0.16, 0.07), 0.24) * skyOcc;
          mtnCol = mix(mtnCol, rockCol, steep * 0.68);
          base = mix(base, mtnCol, mtn);
        }

        // Apply crisp baked building & tree cast shadows!
        vec3 sh = texture2D(uShadow, uv).rgb;
        float shadowFactor = sh.r * mix(1.0, sh.b, 0.72);
        vec3 sunDir = normalize(vec3(0.46, 0.74, 0.48));
        float sunDot = max(0.0, dot(n, sunDir));
        vec3 dayCol = base * mix(1.0, shadowFactor, 0.74) * (0.68 + 0.56 * sunDot);

        // Deep rich midnight urban ground with subtle warm street bounce & moonlit Baiyun silhouette
        vec3 nightCol = base * mix(vec3(0.075, 0.095, 0.125), vec3(0.095, 0.135, 0.165), mtn)
                      + vec3(0.004, 0.007, 0.013);
        nightCol *= mix(1.0, shadowFactor, 0.28);

        vec3 finalCol = mix(dayCol, nightCol, night);
        // Authentic atmospheric aerial distance perspective fog!
        float fogAmt = min(0.76, 1.0 - exp(-dist * mix(0.000038, 0.000056, night)));
        vec3 fogCol = mix(vec3(0.56, 0.68, 0.75), vec3(0.024, 0.040, 0.068), night);
        gl_FragColor = vec4(mix(finalCol, fogCol, fogAmt), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new T.Mesh(geom, mat);
  mesh.name = '广州卫星正射地形';
  group.add(mesh);

  return {
    group,
    orthoImg,
    dispose() {
      geom.dispose(); mat.dispose();
      orthoTex.dispose(); reliefTex.dispose(); maskTex.dispose(); shadowTex.dispose();
    },
  };
}

// Complete 6,784 OSM Streets Network (asphalt, lane markings, stone promenades, bridge piers,
// ~4,500 warm golden streetlamps & live flowing night traffic headlights/taillights!)
export function buildGuangzhouStreets(cityData, groundAt, uniforms) {
  const group = new T.Group();
  group.name = '全量精细路网、路灯与夜间车流';

  const pos = [];
  const uv = [];
  const spec = []; // (width, type: 0=major, 1=local, 2=promenade, lanes)
  const idx = [];
  const lamps = [];
  const piers = [];

  let roadIdx = 0;
  for (const rd of cityData.roads || []) {
    roadIdx++;
    const pts = rd.p;
    if (!pts || pts.length < 2) continue;
    const width = rd.w || 7.0;
    const rtype = rd.t || 0;
    const lanes = rd.l || 2;
    const isBridge = rd.b === 1;
    // Layered vertical micro-offset by road tier & index prevents Z-fighting at all road intersections!
    const tierLift = (rtype === 0 ? 0.40 : rtype === 1 ? 0.28 : 0.18) + (roadIdx % 7) * 0.005;

    const dists = [0];
    for (let i = 1; i < pts.length; i++) {
      dists.push(dists[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const totalLen = dists[dists.length - 1];
    if (totalLen < 1.0) continue;

    const startY = Math.max(2.25, groundAt(pts[0][0], pts[0][1]));
    const endY = Math.max(2.25, groundAt(pts[pts.length - 1][0], pts[pts.length - 1][1]));
    const bridgeLift = isBridge ? Math.min(8.5, Math.max(3.5, totalLen * 0.035)) : 0;

    const lampStep = rtype === 0 ? 44.0 : rtype === 2 ? 32.0 : 54.0;
    let nextLamp = 14.0 + (Math.abs(pts[0][0] * 0.13) % 24.0);
    let prev = -1;

    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const j = Math.max(0, i - 1);
      const l = Math.min(pts.length - 1, i + 1);
      const dx = pts[l][0] - pts[j][0];
      const dz = pts[l][1] - pts[j][1];
      const norm = Math.hypot(dx, dz) || 1;
      const rx = -dz / norm;
      const rz = dx / norm;
      const s = dists[i];
      const frac = s / totalLen;
      const deckY = startY + (endY - startY) * frac + bridgeLift * Math.sin(Math.PI * frac);

      const begin = pos.length / 3;
      for (const sgn of [-1, 1]) {
        const px = x + rx * width * 0.5 * sgn;
        const pz = z + rz * width * 0.5 * sgn;
        const py = (isBridge ? deckY : Math.max(2.25, groundAt(px, pz))) + tierLift;
        pos.push(px, py, pz);
        uv.push(sgn, s);
        spec.push(width, rtype, lanes);
      }
      if (prev >= 0) idx.push(prev, begin, prev + 1, prev + 1, begin, begin + 1);
      prev = begin;

      if (isBridge && totalLen > 90 && i > 0 && i + 1 < pts.length && Math.floor(dists[i - 1] / 55) < Math.floor(s / 55)) {
        piers.push([x, deckY, z, width]);
      }

      // Streetlamps along major avenues, waterfront promenades & secondary streets
      if (i + 1 < pts.length && (rtype === 0 || rtype === 2 || (rtype === 1 && width >= 7.5))) {
        const nextS = dists[i + 1];
        while (nextLamp < nextS) {
          const f = (nextLamp - s) / Math.max(0.01, nextS - s);
          if (f >= 0 && f <= 1) {
            const lx = x + (pts[i + 1][0] - x) * f + rx * width * 0.52;
            const lz = z + (pts[i + 1][1] - z) * f + rz * width * 0.52;
            const ly = Math.max(2.25, groundAt(lx, lz)) + (rtype === 0 ? 6.2 : 3.6);
            lamps.push(lx, ly, lz);
          }
          nextLamp += lampStep;
        }
      }
    }
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('aStreetUV', new T.Float32BufferAttribute(uv, 2));
  geom.setAttribute('aRoadSpec', new T.Float32BufferAttribute(spec, 3));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  // Exact Shanghai street shader: crisp dark asphalt, painted lane dashes, stone promenades,
  // warm streetlamp pools on wet night asphalt, and flowing headlights + red taillights!
  const streetMat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms,
    polygonOffset: true,
    polygonOffsetFactor: -1.6,
    polygonOffsetUnits: -2.0,
    vertexShader: `
      attribute vec2 aStreetUV;
      attribute vec3 aRoadSpec;
      varying vec2 vU;
      varying vec3 vSpec;
      varying vec3 vPos;
      void main() {
        vU = aStreetUV;
        vSpec = aRoadSpec;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float night;
      uniform float waterClock;
      varying vec2 vU;
      varying vec3 vSpec;
      varying vec3 vPos;

      float stripe(float x, float w) {
        return 1.0 - smoothstep(w * 0.5, w * 0.5 + max(fwidth(x), 0.03), abs(x));
      }
      void main() {
        float isRoad = 1.0 - step(1.5, vSpec.y);
        float isMajor = 1.0 - step(0.5, vSpec.y);
        float isProm = step(1.5, vSpec.y);
        float side = abs(vU.x);
        float d = distance(cameraPosition, vPos);
        float edge = (1.0 - side) * vSpec.x * 0.5;

        // Crisp dark charcoal asphalt vs warm jointed stone promenade
        float joints = step(0.92, fract(vU.y / 1.5)) + step(0.94, fract(vU.x * vSpec.x * 0.8 + floor(vU.y / 1.5) * 0.5));
        vec3 asphalt = mix(vec3(0.11, 0.125, 0.132), vec3(0.16, 0.17, 0.175), 1.0 - isMajor);
        vec3 promStone = vec3(0.36, 0.34, 0.31) * (0.95 - 0.08 * min(1.0, joints));
        vec3 col = mix(asphalt, promStone, isProm);

        // Crisp painted white/amber road lane dashes & double center median!
        float lanePos = abs(fract((vU.x * 0.5 + 0.5) * vSpec.z + 0.5) - 0.5) * vSpec.x / max(1.0, vSpec.z);
        float dashes = stripe(lanePos, 0.11) * step(0.45, fract(vU.y / 11.0)) * step(1.5, vSpec.z) * step(0.65, edge);
        float edgeLine = stripe(edge - 0.32, 0.11);
        float median = isMajor * stripe(vU.x * vSpec.x * 0.5, 0.18);
        float fadeMark = 1.0 - smoothstep(180.0, 950.0, d);
        col = mix(col, vec3(0.72, 0.69, 0.58), isRoad * max(dashes, edgeLine) * fadeMark);
        col = mix(col, vec3(0.82, 0.64, 0.24), median * fadeMark);

        // Nighttime wet-asphalt streetlamp pools + flowing streams of headlights & crimson taillights!
        float pool = pow(0.5 + 0.5 * cos(vU.y * 0.145), 5.0) * (0.22 + 0.78 * side);
        vec3 nightCol = col * 0.11 + vec3(0.005, 0.009, 0.014) + isRoad * pool * vec3(0.042, 0.026, 0.011);
        // Flowing night traffic streaks along major & secondary arteries!
        float head = abs(fract((vU.y + sign(vU.x) * waterClock * (isMajor > 0.5 ? 11.0 : 6.5)) / 128.0) - 0.5) * 128.0;
        float carDot = isRoad * stripe(side - 0.44, 0.085) * stripe(head, 4.2) * (0.45 + 0.55 * isMajor);
        nightCol += carDot * mix(vec3(0.95, 0.14, 0.06), vec3(1.05, 0.88, 0.62), step(0.0, vU.x));

        vec3 outCol = mix(col, nightCol, night);
        float fogAmt = min(0.76, 1.0 - exp(-d * mix(0.000038, 0.000056, night)));
        outCol = mix(outCol, mix(vec3(0.56, 0.68, 0.75), vec3(0.024, 0.040, 0.068), night), fogAmt);
        gl_FragColor = vec4(outCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  group.add(new T.Mesh(geom, streetMat));

  // Warm golden glowing city streetlamp arteries at night!
  if (lamps.length) {
    const lg = new T.BufferGeometry();
    lg.setAttribute('position', new T.Float32BufferAttribute(lamps, 3));
    const lm = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(1.3 + 480.0 / max(1.0, -mv.z), 1.4, 6.2);
        }
      `,
      fragmentShader: `
        uniform float night;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          float a = 1.0 - smoothstep(0.06, 0.50, r);
          gl_FragColor = vec4(1.0, 0.70, 0.34, a * night * 0.92);
        }
      `,
    });
    const lPts = new T.Points(lg, lm);
    lPts.name = '全城夜间路灯动脉';
    group.add(lPts);
  }

  if (piers.length) {
    const pm = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshStandardMaterial({ color: '#9c998e', roughness: 0.88 }),
      piers.length
    );
    const dummy = new T.Object3D();
    piers.forEach(([x, y, z, w], i) => {
      const h = Math.max(1, y - Math.min(0, groundAt(x, z) - 2));
      dummy.position.set(x, y - h * 0.5, z);
      dummy.scale.set(Math.min(w * 0.4, 3.8), h, 2.2);
      dummy.updateMatrix();
      pm.setMatrixAt(i, dummy.matrix);
    });
    pm.instanceMatrix.needsUpdate = true;
    group.add(pm);
  }

  return group;
}
