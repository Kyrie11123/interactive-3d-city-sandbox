// 3-City-Grade 48-Second Synchronized Full-City Guangzhou Wavefront Light Show ("珠江光潮" v3)
// - EVERY SINGLE BUILDING across ALL 5 Guangzhou archetypes participates vibrantly in the flowing wave!
// - Keeps the acclaimed crisp architectural flow-light ("流灯") language:
//   pixel-antialiased eaves, vertical corners, spaced LED ribs, horizontal balcony/spandrel rails,
//   sweeping curtain bands & true-meter roof perimeter LED strips radiating through 5-pass Bloom!
// - Anti-flicker energy-conserving pixel filtering ensures zero sparkling/strobing at any camera angle!

export const GZ_SHOW_DURATION = 48.0;

export const GZ_ACTS = [
  { id: 0, start: 0,  end: 12, name: '珠水青潮', desc: '冰青与深海蓝光浪沿珠江自西向东全城接力推进' },
  { id: 1, start: 12, end: 24, name: '纤腰映江', desc: '广州塔螺旋光带升腾扩散，南北两岸万栋建筑隔江应和' },
  { id: 2, start: 24, end: 36, name: '木棉流金', desc: '暖琥珀金与木棉橙流光沿天河—花城广场新中轴全城南下' },
  { id: 3, start: 36, end: 48, name: '羊城合奏', desc: '全城光浪交汇海心沙冲顶后柔和回落万家灯火' },
];

export const gzScoreGLSL = `
float gzFront(float x) {
  float p = fract(x);
  return smoothstep(0.035, 0.19, p) * (1.0 - smoothstep(0.32, 0.78, p));
}

// Returns 4 jewel-toned full-city wavefront channel weights:
//   x = Electric Ice-Cyan (珠水冰青)
//   y = Royal Sapphire / Pearl Blue (深海蓝)
//   z = Kapok Amber-Gold (木棉琥珀金)
//   w = Canton Magenta-Coral / Crimson-Orange (珠光珊瑚霓虹)
vec4 gzShow(vec2 metres, float seconds) {
  float t = mod(mod(seconds, 48.0) + 48.0, 48.0);
  vec2 p = (metres - vec2(-517.6, -50.0)) * 0.001;
  vec2 fromTower = (metres - vec2(-517.6, 310.0)) * 0.001;
  vec2 fromHxs   = (metres - vec2(-517.6, -245.0)) * 0.001;

  float riverEast = dot(p, vec2(0.96, 0.25)) + 0.20 * sin(p.y * 0.90);
  float axisSouth = (metres.y + 3200.0) * 0.001 + 0.18 * sin(p.x * 1.00);
  float bankSign  = smoothstep(-0.32, 0.32, (metres.y + 60.0) * 0.001);
  float rTower = length(fromTower);
  float rHxs   = length(fromHxs);

  float act2 = smoothstep(10.5, 13.5, t) * (1.0 - smoothstep(22.5, 25.5, t));
  float act3 = smoothstep(22.5, 25.5, t) * (1.0 - smoothstep(34.5, 37.5, t));
  float act4 = smoothstep(34.5, 37.5, t) * (1.0 - smoothstep(45.8, 48.0, t));
  float act1 = max(0.0, 1.0 - act2 - act3 - act4);

  float wRiver  = gzFront(t * 0.30 - riverEast / 2.85 + 0.18);
  float wEcho   = gzFront(t * 0.26 + riverEast / 3.05 + 0.44);
  float wRing   = gzFront(t * 0.34 - rTower / 2.45 + 0.15);
  float bankAlt = 0.5 + 0.5 * cos(6.283185 * (t * 0.30) + bankSign * 3.14159);
  float wAxis   = gzFront(t * 0.28 - axisSouth / 2.75 + 0.16);
  float wConv   = gzFront(t * 0.32 + rHxs / 2.65 + 0.12);
  float climax  = smoothstep(35.5, 39.5, t) * (1.0 - smoothstep(43.0, 47.4, t));
  float calm    = 0.22 + 0.92 * climax;

  float bankA = smoothstep(0.18, 0.82, bankAlt);
  float bankB = 1.0 - bankA;
  float convA = smoothstep(0.18, 0.82, wConv);
  float convB = 1.0 - convA;

  float cyan  = act1 * (0.14 + 1.32 * wRiver)
              + act2 * (0.08 + 1.18 * wRing * bankA)
              + act4 * calm * (0.10 + 1.15 * convA);
  float blue  = act1 * (0.14 + 1.02 * wEcho)
              + act2 * (0.10 + 0.96 * wRing * bankA * 0.85)
              + act4 * calm * (0.08 + 0.65 * convA * wEcho);
  float gold  = act3 * (0.16 + 1.35 * wAxis)
              + act4 * calm * (0.10 + 1.18 * convB);
  float coral = act2 * (0.06 + 1.12 * wRing * bankB)
              + act3 * (0.06 + 0.68 * wEcho)
              + act4 * calm * (0.04 + 0.32 * convB * wEcho);

  return vec4(cyan, blue, gold, coral);
}

vec3 gzLight(vec4 q) {
  vec3 raw = q.x * vec3(0.04, 0.88, 1.46)
           + q.y * vec3(0.10, 0.42, 1.50)
           + q.z * vec3(1.54, 0.74, 0.16)
           + q.w * vec3(1.44, 0.18, 0.46);
  float pk = max(max(raw.r, raw.g), raw.b);
  return pk > 1.56 ? raw * (1.56 / pk) : raw;
}
`;

export const gzFixtureGLSL = `
// FULL-CITY PARTICIPATION CIRCUIT: ALL 5 Guangzhou districts actively ride the sweeping wavefront!
float gzCircuit(float f, float seed, vec2 p, float seconds) {
  float fixture = fract(seed * 31.217 + 0.37);
  float load = 1.0;
  if (f < 0.5)      load = mix(0.84, 1.28, smoothstep(0.10, 0.80, fixture)); // CBD Skyscrapers
  else if (f < 1.5) load = mix(0.54, 0.92, smoothstep(0.12, 0.84, fixture)); // High-Rise Residences (vivid, non-blown-out!)
  else if (f < 2.5) load = mix(0.64, 1.02, fixture);                         // Street Retail & Qilou
  else if (f < 3.5) load = mix(0.48, 0.84, fixture);                         // Urban Village mosaic glow!
  else              load = mix(0.62, 0.98, fixture);                         // Ersha Cultural & Villas
  float relay = gzFront(seconds * 0.25 - p.x * 0.00088 - p.y * 0.00058 + 0.15 * sin(p.y * 0.0010) + 0.10 * fixture);
  return load * mix(0.24, 1.0, relay);
}

// Energy-conserving anti-aliased architectural line fitting -> ZERO sub-pixel strobing/flicker!
float gzFitting(float d, float width, float pixel) {
  float p = max(0.16, pixel * 1.25);
  float cov = 1.0 - smoothstep(max(0.0, width - p * 0.5), width + p * 0.65, d);
  return cov * clamp((width * 1.35) / max(width * 1.35, p * 0.75), 0.38, 1.0);
}

// Synchronized Full-City Architectural Flow-Light Fixtures (流灯设计):
// Every building across Guangzhou illuminates with crisp architectural lines riding the 48s citywide wave!
vec3 gzExterior(float f, float seed, vec2 uv, float len, float height, vec3 world, float pane, float seconds, vec4 cue) {
  vec3 light = gzLight(cue);
  float h = clamp(uv.y / max(height, 0.01), 0.0, 1.0);
  float x = uv.x / max(len, 1.0);
  float variant = mod(floor(seed * 997.0), 5.0);
  float dy = max(0.14, fwidth(uv.y) * 1.35);
  float dx = max(0.14, fwidth(uv.x) * 1.35);
  float eave = gzFitting(abs(height - uv.y - 0.55), 0.72, dy);
  float corner = gzFitting(min(uv.x, max(len - uv.x, 0.0)), 0.75, dx);
  float pitch = f < 0.5 ? 4.0 : 3.2;
  float railStep = pitch * (2.0 + mod(variant, 3.0));
  float rail = bBand((uv.y - 0.58) / railStep, 0.15, (dy * 1.2) / railStep);
  float ribStep = 6.0 + variant * 1.65;
  float ribs = bBand((uv.x + 0.6) / ribStep, 0.15, (dx * 1.2) / ribStep);
  float path = world.x * 0.00044 + world.z * 0.00028;
  float rise = gzFront(seconds * 0.25 - h * 1.20 - path);
  float passage = gzFront(seconds * 0.25 - path - x * 0.62 - h * 0.20);
  float marquee = gzFront(seconds * 0.25 - path * 0.68 - x * 0.60 - h * 0.58);
  float lamp = 0.0;

  if (f < 0.5) {
    // 0: CBD Grade-A Skyscrapers — 5 signature flowing facade light-show rigs!
    float screen = gzFront(seconds / 6.0 - h * 1.20 + x * 0.60 - path);
    if (variant < 1.0)      lamp = ribs * (0.36 + 1.18 * rise) + corner * 0.55 + rail * 0.28;
    else if (variant < 2.0) lamp = pane * (0.14 + screen * 0.96) + ribs * 0.24 + corner * 0.48;
    else if (variant < 3.0) lamp = rail * (0.44 + 1.34 * rise) + pane * 0.16 * screen + corner * 0.50;
    else if (variant < 4.0) lamp = gzFitting(abs(x - 0.30 - 0.18 * sin(h * 5.0 + seconds * 0.52 - path)), 0.12, max(0.02, fwidth(x) * 1.35)) * (0.30 + 1.15 * pane) + ribs * 0.26;
    else                    lamp = (corner * 0.90 + rail * 0.28) * (0.58 + 1.15 * passage) + pane * 0.48 * screen;
    lamp += eave * 0.82 + 0.26 * smoothstep(0.86, 0.97, h) * rise + marquee * 0.24 * (0.45 + 0.55 * pane);
  } else if (f < 1.5) {
    // 1: Guangdong High-Rise Residences — FULL citywide flowing light participation!
    // Flowing horizontal balcony/floor LED rails + vertical corner & stairwell chasers + radiant roofline crown!
    float stairs = gzFitting(abs(uv.x - len * mix(0.20, 0.78, seed)), 1.35, dx);
    lamp = eave * 0.88
         + corner * (0.42 + 0.75 * rise)
         + stairs * (0.32 + 0.82 * rise)
         + rail * (0.28 + 0.78 * passage)
         + marquee * (0.22 + 0.34 * rail + 0.16 * pane);
    // Keep 78% pure synchronized citywide light-show hue so residential towers sweep vibrantly with the riverfront!
    light = mix(light, vec3(1.42, 0.80, 0.32) * dot(cue, vec4(0.68, 0.72, 0.90, 0.68)), 0.22);
  } else if (f < 2.5) {
    // 2: Street Retail & Lingnan Qilou — lively flowing cornice, vertical ribs & glowing arcade!
    float shop = 1.0 - smoothstep(4.0, 8.2, uv.y);
    lamp = eave * 0.95
         + corner * (0.38 + 0.62 * passage)
         + ribs * (0.34 + 0.72 * rise)
         + rail * (0.24 + 0.56 * passage)
         + shop * pane * (0.28 + 0.65 * passage);
    light = mix(light, vec3(1.46, 0.78, 0.28) * dot(cue, vec4(0.65, 0.68, 0.90, 0.68)), 0.26);
  } else if (f < 3.5) {
    // 3: Guangzhou Urban Villages — synchronized rooftop edge ribbons, vertical corner strips & floor wave pulse!
    lamp = eave * 0.86
         + corner * (0.36 + 0.68 * passage)
         + rail * (0.18 + 0.52 * rise)
         + marquee * 0.24;
    light = mix(light, vec3(1.38, 0.76, 0.30) * dot(cue, vec4(0.66, 0.68, 0.88, 0.66)), 0.28);
  } else {
    // 4: Ersha Island Cultural & Villas — luminous eaves, colonnade washes & synchronized flowing sweep!
    float columns = bBand(uv.x / (5.2 + variant), 0.24, (dx * 1.2) / (5.2 + variant));
    lamp = (eave * 0.92 + corner * 0.45 + columns * (0.26 + 0.62 * (1.0 - h))) * (0.55 + 0.85 * passage) + marquee * 0.22;
    light = mix(light, vec3(1.44, 0.78, 0.30) * dot(cue, vec4(0.64, 0.70, 0.90, 0.64)), 0.34);
  }
  return light * lamp * (0.86 + 0.30 * seed) * gzCircuit(f, seed, world.xz, seconds);
}
`;

export function currentActIndex(seconds) {
  const t = ((seconds % 48) + 48) % 48;
  if (t < 12) return 0;
  if (t < 24) return 1;
  if (t < 36) return 2;
  return 3;
}
