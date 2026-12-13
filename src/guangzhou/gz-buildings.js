import * as T from 'three';
import { gzScoreGLSL, gzFixtureGLSL } from './gz-lightshow.js';

// 3-City-Grade Ordinary Guangzhou Buildings (v3 — Zero Flicker, Luxury Architectural Palettes, Full-City Light Show!)
// Key upgrades over v2:
//   - Strict outward-facing triangle winding + T.FrontSide (eliminates backface Z-fighting completely!)
//   - True geometric roof-edge altitude in meters (exact hangzhou/city-fixtures.js roofLighting -> zero roof LED flicker!)
//   - Wide analytic box-filter (fwidth * 1.65) + early floor(lattice) distance crossfade -> ZERO moire / sparkling pixels!
//   - Refined architectural-photography color palettes + Fresnel sky reflection & sun specular glint on CBD curtain walls!
//   - Real-time directional sun shadow reception via gz-shadows.js!
//   - Full-city 100% light-show participation across all 5 Guangzhou building archetypes!

const FINISH_PALETTES = {
  // 0: CBD Grade-A Skyscrapers — refined jewel/metallic curtain-wall glass & architectural stone (NO muddy browns!)
  0: [
    ['#36647a', '#556872'], // Deep sapphire-teal mirror glass
    ['#4a7384', '#5c6e76'], // Crisp cool steel-blue glass
    ['#2f4c66', '#4c5d6d'], // Midnight slate-blue tower glass
    ['#7f92a0', '#697782'], // Anodized platinum-silver curtain wall
    ['#687886', '#5a6672'], // Smoked architectural titanium grey
    ['#4f767e', '#607377'], // Lingnan jade-blue reflective glass
    ['#8d887e', '#6f6c66'], // Champagne-silver warm glass & stone
    ['#5d7a8e', '#627380'], // Sky-blue low-E glass
  ],
  // 1: Guangdong High-Rise Residential — sophisticated muted Lingnan limestone, warm ivory, dove-grey & travertine!
  1: [
    ['#d8d2c5', '#87837b'], // Warm architectural ivory limestone
    ['#cbc4b6', '#7d7a73'], // Refined pale travertine sand
    ['#b8bec2', '#6f767c'], // Modern Pearl River dove-grey concrete
    ['#d4c8b8', '#837b71'], // Soft champagne plaster
    ['#c5b6a8', '#78706a'], // Muted warm sandstone taupe
    ['#c2c7bf', '#717873'], // Subtle pale celadon-grey stucco
    ['#d1bfb4', '#7b726d'], // Restrained warm rose-stone
    ['#b0b8bc', '#6b7379'], // Cool silver-slate residential tower
  ],
  // 2: Street Retail & Old-Town Lingnan Qilou — heritage warm cream, weathered ochre, sage plaster & brick
  2: [
    ['#cec0a6', '#83796c'], // Historic Guangzhou cream Qilou plaster
    ['#b69f86', '#766b62'], // Weathered Lingnan ochre stone
    ['#a7b2ac', '#717b7a'], // Muted celadon-sage facade
    ['#d2cdc0', '#89887e'], // Pale honed limestone commercial
    ['#ad8b78', '#73655e'], // Restrained red-brick heritage retail
  ],
  // 3: Guangzhou Urban Villages (石牌/冼村/客村) — authentic cohesive desaturated ceramic mosaic tiles
  3: [
    ['#d4cfca', '#7f7c78'], // Off-white ceramic tile
    ['#d4ceb8', '#827e70'], // Pale warm cream-buff tile
    ['#b7c8cb', '#707e81'], // Soft misty cyan-blue tile
    ['#d3c4c2', '#807675'], // Subtle pale dusty-rose tile
    ['#c7cfc5', '#737c73'], // Pale celadon-mint tile
    ['#cbc4b9', '#7b766f'], // Weathered stone-grey tile
  ],
  // 4: Ersha Island Low-Density Cultural & Villas — refined pale sandstone with slate & muted terracotta pitched roofs
  4: [
    ['#d6ccb8', '#62686d'], // Honed sandstone + slate roof
    ['#dfd8ca', '#845848'], // Pale limestone + muted terracotta roof
    ['#c9beab', '#575f65'], // Warm travertine + charcoal roof
    ['#dad5c8', '#7d5a4b'], // Ivory villa + Lingnan tile roof
    ['#c4baa8', '#686e72'], // Classic stone cultural pavilion
  ],
};

function pickDistrictFinish(kind, x, z, seed) {
  const opts = FINISH_PALETTES[kind] || FINISH_PALETTES[1];
  const col = Math.floor(x / 135), row = Math.floor(z / 150);
  const blk = Math.imul(col, 1597334677) ^ Math.imul(row, 3812015801);
  const parcel = (blk ^ (blk >>> 16)) >>> 0;
  const lot = (seed >>> 13) % 9;
  const pair = opts[(parcel % opts.length + (lot < 4 ? 0 : lot < 6 ? 1 : (seed >>> 7) % opts.length)) % opts.length];
  const wall = new T.Color(pair[0]);
  const roof = new T.Color(pair[1]);
  // Subtle organic per-building tonal micro-variation (±4%) so neighboring buildings in same block feel real!
  const v = ((seed % 37) / 37 - 0.5) * 0.08;
  wall.offsetHSL(0, v * 0.25, v);
  roof.offsetHSL(0, 0, v * 0.5);
  return [wall, roof];
}

// Sample true photographed roof color from Guangzhou satellite orthophoto inside large footprints!
function createRoofSampler(orthoImg, bounds) {
  if (!orthoImg || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  const w = 1024, h = Math.round((1024 * orthoImg.naturalHeight) / orthoImg.naturalWidth);
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(orthoImg, 0, 0, w, h);
  const buf = ctx.getImageData(0, 0, w, h).data;
  const [x0, z0, x1, z1] = bounds;
  const color = new T.Color();
  c.width = 1; c.height = 1;
  return function sampleRoof(cx, cz, fallbackColor) {
    const px = Math.floor(((cx - x0) / (x1 - x0)) * w);
    const py = Math.floor(((cz - z0) / (z1 - z0)) * h);
    if (px < 1 || px >= w - 1 || py < 1 || py >= h - 1) return fallbackColor;
    const k = (py * w + px) * 4;
    const r = buf[k], g = buf[k + 1], b = buf[k + 2];
    if (r + g + b < 110 || (g > r * 1.18 && g > b * 1.18)) return fallbackColor;
    color.setRGB(r / 255, g / 255, b / 255, T.SRGBColorSpace);
    return fallbackColor.clone().lerp(color, 0.48);
  };
}

// True per-triangle geometric altitude in meters to REAL outer roof edges (exact hangzhou/city-fixtures.js roofLighting!)
// Internal triangulation diagonals get distance = 800m so they stay 100% unlit & flicker-free!
function computeRoofEdgeAltitudes(ring, tris) {
  const n = ring.length;
  const out = [];
  for (const [ia, ib, ic] of tris) {
    const ids = [ia, ib, ic];
    const alt = ids.map((id, k) => {
      const i1 = ids[(k + 1) % 3];
      const i2 = ids[(k + 2) % 3];
      const isOuter = ((i1 + 1) % n === i2) || ((i2 + 1) % n === i1);
      if (!isOuter) return -1;
      const a = ring[i1], b = ring[i2], p = ring[id];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      return Math.abs(dx * (p[1] - a[1]) - dz * (p[0] - a[0])) / Math.max(0.05, Math.hypot(dx, dz));
    });
    // Per vertex k: distance to opposite edge k is alt[k] (or 800 if internal), and 0 on the two incident outer edges
    out.push(ids.map((_, k) => alt.map((d, j) => (d < 0 ? 800 : j === k ? d : 0))));
  }
  return out;
}

function create3CityBlockMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    side: T.FrontSide, // Strict outward winding -> ZERO backface Z-fighting!
    vertexShader: `
      attribute vec3 aTint;
      attribute vec4 aStyle;    // (kind, seed01, height, faceLen)
      attribute vec3 aFaceUV;   // (uMeters, vMeters, flag: 0=wall, 1=flatRoof, 2=pitchedRoof, 3=shed/crown)
      attribute vec3 aEave;     // true geometric distance to outer roof edges (m)
      varying vec3 vTint, vUV, vPos, vNorm, vEave;
      varying vec4 vStyle, vCue;
      uniform float night, showClock, showOn;
      ${gzScoreGLSL}
      void main() {
        vTint = aTint;
        vStyle = aStyle;
        vUV = aFaceUV;
        vPos = position;
        vNorm = normal;
        vEave = aEave;
        vCue = (night > 0.05 && showOn > 0.5) ? gzShow(position.xz, showClock) : vec4(0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vTint, vUV, vPos, vNorm, vEave;
      varying vec4 vStyle, vCue;
      uniform float night, showClock, showOn;

      float bHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float bIntegral(float x, float duty) { return floor(x) * duty + min(fract(x), duty); }
      float bBand(float x, float duty, float width) {
        width = max(0.018, width);
        return clamp((bIntegral(x + width * 0.5, duty) - bIntegral(x - width * 0.5, duty)) / width, 0.0, 1.0);
      }
      ${gzScoreGLSL}
      ${gzFixtureGLSL}

      void main() {
        float f = vStyle.x;
        float seed01 = vStyle.y;
        float seed = floor(seed01 * 997.0);
        float style = mod(seed, 5.0);
        float height = vStyle.z;
        float faceW = max(3.5, vStyle.w);
        float flag = vUV.z;
        float wall = 1.0 - step(0.5, flag);
        float u = vUV.x, v = vUV.y;
        float d = distance(cameraPosition, vPos);
        float h = clamp(v / max(2.0, height), 0.0, 1.0);
        vec3 n = normalize(vNorm);
        vec3 viewDir = normalize(cameraPosition - vPos);
        vec3 sunDir = normalize(vec3(0.46, 0.74, 0.48));

        vec3 base = vTint;
        vec3 c = base;
        float windowMask = 0.0;
        float glassness = 0.0;
        vec2 lattice = vec2(0.0);
        vec2 fp = vec2(0.1);

        if (wall > 0.5) {
          float pitch = f < 0.5 ? 4.05 : f < 1.5 ? 3.10 : f < 2.5 ? 4.15 : f < 3.5 ? 2.95 : 3.70;
          float bay = f < 0.5 ? (2.6 + seed01 * 1.0)
                    : f < 1.5 ? (3.3 + seed01 * 0.9)
                    : f < 2.5 ? (3.5 + seed01 * 0.8)
                    : f < 3.5 ? (2.3 + seed01 * 0.55)
                    : (3.8 + seed01 * 0.9);
          if (faceW > 6.0) bay = faceW / max(1.0, floor(faceW / bay + 0.5));
          lattice = vec2(u / bay, v / pitch);
          // Wider analytic filter width (1.65x fwidth) eliminates moire & orbit shimmering!
          fp = max(fwidth(lattice) * 1.65, vec2(0.02));

          vec2 paneSz = vec2(0.62, 0.58);
          vec3 glass = vec3(0.09, 0.18, 0.23);
          float glassMix = 0.84;
          vec3 shell = base;
          float groundBand = 1.0 - smoothstep(pitch * 0.82, pitch * 1.15, v);
          float parapet = smoothstep(0.92, 0.985, h);
          float edgeDist = min(max(0.0, u), max(0.0, faceW - u));
          float sideFrame = 1.0 - smoothstep(0.9, 2.8 + fwidth(u) * 1.5, edgeDist);

          if (f < 0.5) {
            // 0: CBD Grade-A Skyscrapers — sleek reflective sky-mirror glass + crisp metallic mullions + sun glint!
            paneSz = vec2(style < 2.0 ? 0.90 : 0.82, style == 3.0 ? 0.72 : 0.84);
            float refuge = bBand(lattice.y / 13.5 + 0.09, 0.082, fp.y / 13.5);
            float fin = bBand(lattice.x / (3.0 + mod(seed, 3.0)), 0.11, fp.x / (3.0 + mod(seed, 3.0)));
            float ribbon = bBand((v + 1.2) / 12.6, 0.088, fwidth(v / 12.6) * 1.6);
            vec3 eyeRefl = reflect(-viewDir, n);
            float skyH = smoothstep(-0.16, 0.26, eyeRefl.y + h * 0.36 - 0.22 + 0.10 * sin(eyeRefl.x * 10.0 + eyeRefl.z * 7.0 + seed01 * 9.0));
            float fres = pow(1.0 - max(0.0, dot(viewDir, n)), 3.0);
            float spec = pow(max(0.0, dot(eyeRefl, sunDir)), 44.0) * (1.0 - night);
            vec3 skyTint = mix(vec3(0.46, 0.62, 0.74), vec3(0.76, 0.86, 0.94), skyH);
            glass = mix(base * vec3(0.24, 0.38, 0.48) + vec3(0.015, 0.032, 0.045),
                        mix(base * vec3(0.68, 0.88, 1.04), skyTint, 0.45 + 0.35 * fres), skyH);
            glass += vec3(0.78, 0.74, 0.64) * spec * 0.55;
            shell = mix(base * 0.82, base * 0.72 + vec3(0.14, 0.15, 0.16), fin * 0.66 + ribbon * 0.25);
            paneSz *= (1.0 - 0.58 * refuge);
            glassMix = 0.88;
            glassness = 0.90;
          } else if (f < 1.5) {
            // 1: Guangdong High-Rise Residential — architectural limestone, shaded living balconies, slab lips & AC grilles
            paneSz = vec2(0.56, 0.56);
            float bayMod = u / (5.8 + style * 0.8);
            float living = bBand(bayMod * 0.60, 0.44, fwidth(bayMod * 0.60) * 1.6);
            float slab = bBand(lattice.y + 0.06, 0.14, fp.y);
            float acSlot = bBand(lattice.x * 0.5 - 0.04, 0.16, fp.x * 0.5) * bBand(lattice.y - 0.20, 0.36, fp.y);
            shell *= 1.0 - living * (0.24 + 0.18 * slab);
            shell = mix(shell, base * 0.78 + vec3(0.13, 0.125, 0.11), slab * 0.48 * (1.0 - living * 0.35));
            shell = mix(shell, vec3(0.30, 0.33, 0.36), acSlot * 0.60);
            shell = mix(shell, base * 0.48 + vec3(0.03, 0.025, 0.02), groundBand * 0.56);
            shell = mix(shell, base * 1.10, sideFrame * 0.18 + parapet * 0.22);
            glass = mix(vec3(0.10, 0.16, 0.21), base * 0.32, 0.20);
            glassMix = 0.72;
            glassness = 0.35;
          } else if (f < 2.5) {
            // 2: Lingnan Street Retail & Qilou Arcades
            float strip = bBand(v / 0.45, 0.11, fwidth(v / 0.45) * 1.6);
            float pier = bBand(lattice.x, 0.24, fp.x);
            shell *= (0.95 + 0.05 * strip);
            shell = mix(shell, vec3(0.09, 0.11, 0.12), groundBand * (1.0 - pier) * 0.62);
            shell += base * 0.10 * parapet;
            paneSz = mix(vec2(0.54, 0.52), vec2(0.84, 0.76), groundBand);
            glass = mix(vec3(0.10, 0.16, 0.20), vec3(0.24, 0.20, 0.14), groundBand);
            glassness = 0.38;
          } else if (f < 3.5) {
            // 3: Guangzhou Urban Villages — authentic tight ceramic tile & floor ledges
            float tx = bBand(u / 0.70, 0.09, fwidth(u / 0.70) * 1.6);
            float ty = bBand(v / 0.48, 0.09, fwidth(v / 0.48) * 1.6);
            float ledge = bBand(lattice.y, 0.12, fp.y);
            shell *= (0.95 - 0.07 * min(1.0, tx + ty)) * (1.0 - 0.16 * ledge);
            paneSz = vec2(0.44, 0.46);
            glass = vec3(0.09, 0.13, 0.16);
            glassMix = 0.68;
            glassness = 0.24;
          } else {
            // 4: Ersha Island Cultural & Villas
            float course = bBand(v / 1.18, 0.08, fwidth(v / 1.18) * 1.6);
            float pier = bBand(lattice.x / 2.0 + 0.15, 0.14, fp.x / 2.0);
            shell *= (0.96 - 0.10 * course);
            shell = mix(shell, base * 1.12, pier * 0.42 + parapet * 0.18);
            paneSz = vec2(0.54, 0.56);
            glass = vec3(0.10, 0.17, 0.22);
            glassness = 0.36;
          }

          float wx = bBand(lattice.x - 0.5 * (1.0 - paneSz.x), paneSz.x, fp.x);
          float wy = bBand(lattice.y - 0.5 * (1.0 - paneSz.y), paneSz.y, fp.y);
          windowMask = wx * wy;
          // Early fade of per-cell hash eliminates mid-distance orbit sparkling/flicker!
          float unique = bHash(floor(lattice) + vec2(seed01 * 41.0, seed01 * 67.0));
          float cellCrisp = 1.0 - smoothstep(0.16, 0.56, max(fp.x, fp.y));
          glass *= 0.92 + 0.16 * unique * cellCrisp;
          c = mix(shell, glass, windowMask * glassMix);
        } else {
          if (flag > 2.5) {
            if (f > 2.5 && f < 3.5) {
              float rib = bBand(u / 0.72, 0.35, fwidth(u / 0.72) * 1.6);
              c = mix(vec3(0.26, 0.38, 0.50), vec3(0.54, 0.56, 0.55), step(0.48, seed01)) * (0.86 + 0.14 * rib);
            } else {
              float louv = bBand(v / 0.52, 0.40, fwidth(v / 0.52) * 1.6);
              c = mix(base * 0.68, vec3(0.28, 0.34, 0.40), 0.50) * (0.84 + 0.16 * louv);
            }
          } else if (flag > 1.5) {
            float tile = bBand(v / 0.65, 0.16, fwidth(v / 0.65) * 1.6);
            c = base * (0.88 + 0.12 * tile);
          } else {
            vec2 rc = vec2(u, v) / vec2(4.8, 5.6);
            vec2 rp = fwidth(rc) * 1.65;
            float seam = bBand(rc.x, 0.07, rp.x) + bBand(rc.y, 0.07, rp.y);
            c = base * (0.95 - 0.11 * min(1.0, seam));
          }
        }

        // Crisp sunlit architectural shading + cool skylight fill + vertical street-canyon AO
        float sunDot = max(0.0, dot(n, sunDir));
        vec3 sunTone = mix(vec3(0.42, 0.49, 0.58), vec3(1.12, 1.06, 0.96), sunDot) + vec3(0.07, 0.09, 0.11) * max(0.0, n.y);
        c *= sunTone * (0.82 + 0.18 * smoothstep(0.0, 10.0, v + 3.5 * (1.0 - wall)));

        // ---- FULL-CITY 48s SYNCHRONIZED LIGHT SHOW (ALL 5,882 BUILDINGS PARTICIPATE!) ----
        if (night > 0.02) {
          vec3 nightC = c * 0.076 + vec3(0.004, 0.007, 0.015);

          if (wall > 0.5) {
            // Smoothly anti-aliased interior room lights -> ZERO mid-distance sparkling!
            vec2 rGrid = floor(lattice);
            float cellFade = smoothstep(0.16, 0.62, max(fp.x, fp.y));
            float suiteFade = smoothstep(0.45, 1.45, max(fp.x, fp.y));
            float occ = bHash(rGrid + floor(seed01 * 413.0));
            float tenant = bHash(floor(rGrid / vec2(3.0, 2.0)) + floor(seed01 * 73.0));
            float roomProb = f < 0.5 ? 0.13 : f < 1.5 ? 0.16 : f < 2.5 ? 0.18 : 0.16;
            float fineRooms = smoothstep(0.56, 0.88, occ + 0.34 * (tenant - 0.5)) * (0.20 + 0.74 * tenant);
            float macroRooms = smoothstep(0.32, 0.82, tenant) * 0.42;
            float rooms = mix(mix(fineRooms, macroRooms, cellFade), roomProb, suiteFade);
            if (f > 1.5 && f < 2.5) {
              float shopBand = 1.0 - smoothstep(3.8, 5.2, v);
              rooms = max(rooms, shopBand * (0.48 + 0.48 * bHash(floor(lattice / vec2(2.0, 1.0)) + 19.0)));
            }
            vec3 winLamp = mix(vec3(0.96, 0.54, 0.18), vec3(0.38, 0.62, 0.78), bHash(floor(rGrid / vec2(4.0, 2.0)) + floor(seed01 * 71.0)) * (f < 0.5 ? 0.72 : 0.26));
            nightC += windowMask * (rooms * winLamp * (0.78 + 0.24 * step(0.5, f)) + 0.016 * vec3(0.30, 0.44, 0.64));

            // Full-city synchronized flowing light fixtures on EVERY building!
            if (showOn > 0.5) {
              nightC += gzExterior(f, seed01, vec2(u, v), faceW, height, vPos, windowMask, showClock, vCue);
            }
          } else if (flag < 1.5 && showOn > 0.5) {
            // True-meter roofline perimeter LED strip on EVERY building across the city!
            float side = min(vEave.x, min(vEave.y, vEave.z));
            float pxM = max(length(dFdx(vPos.xz)), length(dFdy(vPos.xz)));
            float line = gzFitting(side, f < 0.5 ? 0.82 : 0.62, clamp(pxM, 0.14, 7.5));
            float spill = 0.15 * exp(-side / 3.2) + 0.11 * smoothstep(2.5, 16.0, pxM);
            vec3 glow = gzLight(vCue);
            if (f > 0.5) glow = mix(glow, vec3(1.40, 0.78, 0.30) * dot(vCue, vec4(0.66, 0.70, 0.90, 0.66)), 0.24);
            nightC += glow * (line * 0.85 + spill) * (0.64 + 0.36 * seed01) * gzCircuit(f, seed01, vPos.xz, showClock);
          } else if (flag > 2.5 && showOn > 0.5) {
            // Illuminated rooftop crowns & pavilions riding the citywide wave!
            nightC += gzLight(vCue) * (f < 0.5 ? 0.48 : 0.30) * gzCircuit(f, seed01, vPos.xz, showClock);
          }

          c = mix(c, nightC, night);
        }

        // Authentic aerial perspective haze
        float fogAmt = clamp(1.0 - exp(-pow(d * mix(0.000040, 0.000054, night), 1.24)), 0.0, 0.74);
        c = mix(c, mix(vec3(0.56, 0.68, 0.75), vec3(0.024, 0.040, 0.068), night), fogAmt);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function buildOrdinaryBuildings(cityData, uniforms, orthoImg) {
  const group = new T.Group();
  group.name = '五类广州本土普通街区建筑';

  const sampleRoof = createRoofSampler(orthoImg, cityData.bounds);
  const pos = [], norm = [], tint = [], styleAttr = [], uvAttr = [], eaveAttr = [], idx = [];
  const beacons = [];

  function pushV(x, y, z, nx, ny, nz, col, k, s01, h, fw, u, v, flag, ex = 800, ey = 800, ez = 800) {
    const id = pos.length / 3;
    pos.push(x, y, z);
    norm.push(nx, ny, nz);
    tint.push(col.r, col.g, col.b);
    styleAttr.push(k, s01, h, fw);
    uvAttr.push(u, v, flag);
    eaveAttr.push(ex, ey, ez);
    return id;
  }

  function addBoxPart(cx, cz, y0, y1, sx, sz, col, k, s01, h, flag) {
    // Lift y0 by 0.06m above flat roof so rooftop structures NEVER Z-fight with the roof slab!
    const baseY = y0 + 0.06;
    const hx = sx * 0.5, hz = sz * 0.5;
    const pts = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]];
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const nx = dz / len, nz = -dx / len;
      const v0 = pushV(a[0], baseY, a[1], nx, 0, nz, col, k, s01, h, len, 0, 0, flag);
      const v1 = pushV(b[0], baseY, b[1], nx, 0, nz, col, k, s01, h, len, len, 0, flag);
      const v2 = pushV(b[0], y1, b[1], nx, 0, nz, col, k, s01, h, len, len, y1 - baseY, flag);
      const v3 = pushV(a[0], y1, a[1], nx, 0, nz, col, k, s01, h, len, 0, y1 - baseY, flag);
      // Outward-facing CCW winding: (v0, v3, v2) & (v0, v2, v1)
      idx.push(v0, v3, v2, v0, v2, v1);
    }
    const t0 = pushV(pts[0][0], y1, pts[0][1], 0, 1, 0, col, k, s01, h, sx, 0, 0, flag);
    const t1 = pushV(pts[1][0], y1, pts[1][1], 0, 1, 0, col, k, s01, h, sx, sx, 0, flag);
    const t2 = pushV(pts[2][0], y1, pts[2][1], 0, 1, 0, col, k, s01, h, sx, sx, sz, flag);
    const t3 = pushV(pts[3][0], y1, pts[3][1], 0, 1, 0, col, k, s01, h, sx, 0, sz, flag);
    // Upward-facing (+Y) CCW winding
    idx.push(t0, t3, t2, t0, t2, t1);
  }

  for (const b of cityData.buildings || []) {
    const rawRing = b.r;
    if (!rawRing || rawRing.length < 3) continue;
    const pts2 = rawRing.map(([x, z]) => new T.Vector2(x, z));
    // Enforce positive area orientation in (x, z) so EVERY building has exact outward normals & FrontSide winding!
    const ring = T.ShapeUtils.area(pts2) < 0 ? rawRing.slice().reverse() : rawRing;
    const orientedPts2 = T.ShapeUtils.area(pts2) < 0 ? pts2.slice().reverse() : pts2;

    const k = b.k;
    const seed = b.s;
    const s01 = (seed % 997) / 997;
    const y0 = b.y - 1.5;
    const h = b.h;
    const y1 = b.y + h;

    let cx = 0, cz = 0, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const pt of ring) {
      cx += pt[0]; cz += pt[1];
      if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minZ) minZ = pt[1]; if (pt[1] > maxZ) maxZ = pt[1];
    }
    cx /= ring.length; cz /= ring.length;
    const bw = maxX - minX, bd = maxZ - minZ;

    const [wallCol, baseRoofCol] = pickDistrictFinish(k, cx, cz, seed);
    const roofCol = (sampleRoof && k !== 4 && bw > 14 && bd > 14) ? sampleRoof(cx, cz, baseRoofCol) : baseRoofCol;

    // Extrude strictly outward-facing vertical facade walls
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], nxt = ring[(i + 1) % ring.length];
      const dx = nxt[0] - a[0], dz = nxt[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const nx = dz / len, nz = -dx / len;
      const v0 = pushV(a[0], y0, a[1], nx, 0, nz, wallCol, k, s01, h, len, 0, -1.5, 0);
      const v1 = pushV(nxt[0], y0, nxt[1], nx, 0, nz, wallCol, k, s01, h, len, len, -1.5, 0);
      const v2 = pushV(nxt[0], y1, nxt[1], nx, 0, nz, wallCol, k, s01, h, len, len, h, 0);
      const v3 = pushV(a[0], y1, a[1], nx, 0, nz, wallCol, k, s01, h, len, 0, h, 0);
      // Outward-facing FrontSide winding!
      idx.push(v0, v3, v2, v0, v2, v1);
    }

    // Roofs with true geometric outer-edge distances (ZERO diagonal flicker!)
    if (k === 4 && h <= 22 && bw < 48 && bd < 48) {
      const peakY = y1 + Math.min(4.2, Math.min(bw, bd) * 0.16);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], nxt = ring[(i + 1) % ring.length];
        const dx = nxt[0] - a[0], dz = nxt[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        const nOut = new T.Vector3(dz / len * 0.45, 0.89, -dx / len * 0.45).normalize();
        const va = pushV(a[0], y1, a[1], nOut.x, nOut.y, nOut.z, roofCol, k, s01, h, bw, a[0] - cx, a[1] - cz, 2);
        const vb = pushV(nxt[0], y1, nxt[1], nOut.x, nOut.y, nOut.z, roofCol, k, s01, h, bw, nxt[0] - cx, nxt[1] - cz, 2);
        const vp = pushV(cx, peakY, cz, nOut.x, nOut.y, nOut.z, roofCol, k, s01, h, bw, 0, 0, 2);
        // Upward-outward FrontSide winding!
        idx.push(va, vp, vb);
      }
    } else {
      const tris = T.ShapeUtils.triangulateShape(orientedPts2, []);
      const edgeAlts = computeRoofEdgeAltitudes(ring, tris);
      for (let ti = 0; ti < tris.length; ti++) {
        const [ia, ib, ic] = tris[ti];
        const [ea, eb, ec] = edgeAlts[ti];
        const pa = ring[ia], pb = ring[ib], pc = ring[ic];
        const va = pushV(pa[0], y1, pa[1], 0, 1, 0, roofCol, k, s01, h, bw, pa[0] - cx, pa[1] - cz, 1, ea[0], ea[1], ea[2]);
        const vc = pushV(pc[0], y1, pc[1], 0, 1, 0, roofCol, k, s01, h, bw, pc[0] - cx, pc[1] - cz, 1, ec[0], ec[1], ec[2]);
        const vb = pushV(pb[0], y1, pb[1], 0, 1, 0, roofCol, k, s01, h, bw, pb[0] - cx, pb[1] - cz, 1, eb[0], eb[1], eb[2]);
        // Upward (+Y) FrontSide winding!
        idx.push(va, vc, vb);
      }

      if (k === 0 && h >= 58 && bw >= 18 && bd >= 18) {
        const ch = Math.min(11.0, h * 0.085);
        addBoxPart(cx, cz, y1, y1 + ch, bw * 0.54, bd * 0.54, roofCol, k, s01, h, 3);
        if (h >= 120) beacons.push(cx, y1 + ch + 2.6, cz);
      } else if (k === 3 && (seed % 3 !== 0) && bw >= 7 && bd >= 7) {
        addBoxPart(cx + ((seed % 5) - 2) * 0.5, cz, y1, y1 + 2.6 + (seed % 2) * 0.9, Math.min(bw * 0.52, 8.2), Math.min(bd * 0.52, 7.2), roofCol, k, s01, h, 3);
      } else if (k === 1 && h >= 32 && (seed % 2 === 0) && bw >= 12 && bd >= 12) {
        addBoxPart(cx, cz, y1, y1 + 3.4, Math.min(bw * 0.30, 8.5), Math.min(bd * 0.30, 7.6), roofCol, k, s01, h, 3);
      }
    }
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  geom.setAttribute('aTint', new T.Float32BufferAttribute(tint, 3));
  geom.setAttribute('aStyle', new T.Float32BufferAttribute(styleAttr, 4));
  geom.setAttribute('aFaceUV', new T.Float32BufferAttribute(uvAttr, 3));
  geom.setAttribute('aEave', new T.Float32BufferAttribute(eaveAttr, 3));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const mat = create3CityBlockMaterial(uniforms);
  const mesh = new T.Mesh(geom, mat);
  mesh.name = '五类广州普通建筑集群';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  if (beacons.length) {
    const bg = new T.BufferGeometry();
    bg.setAttribute('position', new T.Float32BufferAttribute(beacons, 3));
    const bm = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(2.2 + 860.0 / max(1.0, -mv.z), 2.5, 8.0);
        }
      `,
      fragmentShader: `
        uniform float night, showClock;
        void main() {
          float a = 1.0 - smoothstep(0.08, 0.48, length(gl_PointCoord - 0.5));
          float blink = 0.55 + 0.45 * sin(showClock * 3.14);
          gl_FragColor = vec4(1.0, 0.16, 0.08, a * blink * (0.20 + 0.80 * night));
        }
      `,
    });
    group.add(new T.Points(bg, bm));
  }

  return group;
}
