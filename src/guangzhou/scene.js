import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { groundNavigation, dragFromLabels } from '../map-navigation.js';
import { GZ_SHOW_DURATION } from './gz-lightshow.js';
import { createDayEnvironment, createNightEnvironment, createGuangzhouSky, createCityLightHalo } from './gz-atmosphere.js';
import { createGroundSampler, buildRealisticGuangzhouGround, buildGuangzhouStreets } from './gz-ground.js';
import { buildGuangzhouArboretumAndForest } from './gz-trees.js';
import { buildOrdinaryBuildings } from './gz-buildings.js';
import { buildPearlRiverAndQuays, buildPearlRiverBoats } from './gz-water.js';
import { buildPearlRiverEgrets } from './gz-ecology.js';
import { loadAllGuangzhouLandmarks } from './gz-landmarks.js';
import { installGuangzhouDaylightShadows } from './gz-shadows.js';

export const GZ_VIEWPOINTS = {
  panorama:     { id: 'panorama',     name: '珠江全景',       eye: [720, 440, 1260],    aim: [-440, 125, -360],   fov: 46 },
  north_baiyun: { id: 'north_baiyun', name: '北望白云山',     eye: [-520, 280, 1260],   aim: [-500, 165, -2600],  fov: 48 },
  towers_frame: { id: 'towers_frame', name: '三塔同框',       eye: [-1120, 210, 1120],  aim: [-485, 195, -240],   fov: 46 },
  liede_river:  { id: 'liede_river',  name: '猎德江景',       eye: [960, 140, 295],     aim: [-140, 92, -230],    fov: 46 },
  huacheng:     { id: 'huacheng',     name: '花城广场中轴',   eye: [-505, 195, -160],   aim: [-505, 115, -960],   fov: 46 },
  haixin:       { id: 'haixin',       name: '海心沙与海心桥', eye: [-1290, 145, 360],   aim: [-620, 70, -160],    fov: 46 },
  tianhe:       { id: 'tianhe',       name: '天河体育中心',   eye: [-160, 230, -2780],  aim: [-496, 30, -3198],   fov: 46 },
  pazhou:       { id: 'pazhou',       name: '琶洲广交会展馆', eye: [2690, 210, 390],    aim: [3168, 28, 925],     fov: 46 },
  chigang:      { id: 'chigang',      name: '赤岗古今双塔',   eye: [-930, 118, 1080],   aim: [-610, 140, 560],    fov: 46 },
};

const TOUR_ROUTE = [
  'panorama',
  'canton_tower',
  'haixin_bridge',
  'haixinsha',
  'opera_house',
  'guangdong_museum',
  'gz_library',
  'east_tower',
  'west_tower',
  'liede_bridge',
  'pazhou_fair',
  'tianhe_stadium',
  'chigang_pagoda',
  'north_baiyun',
];

export async function mountGuangzhou({
  canvas,
  container,
  cityData,
  orthoImg,
  reliefImg,
  landmarkSpecs,
  onState = () => {},
  onPick = () => {},
  onFrame = () => {},
}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.outputColorSpace = T.SRGBColorSpace;

  const scene = new T.Scene();
  scene.fog = new T.FogExp2('#96a8b2', 0.000038);

  const camera = new T.PerspectiveCamera(46, 1, 4.5, 36000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.492;
  controls.minDistance = 36;
  controls.maxDistance = 10500;

  const uniforms = {
    night: { value: 0.0 },
    showClock: { value: 5.5 },
    waterClock: { value: 0.0 },
    showOn: { value: 1.0 },
  };

  const dayEnv = createDayEnvironment(renderer);
  const nightEnv = createNightEnvironment(renderer);
  const sky = createGuangzhouSky(scene, uniforms);
  const halo = createCityLightHalo(renderer);

  const sunLight = new T.DirectionalLight('#ffe4bc', 2.65);
  sunLight.position.set(1600, 2600, 1500);
  scene.add(sunLight);

  const fillLight = new T.DirectionalLight('#b2d4f4', 0.68);
  fillLight.position.set(-1400, 1100, -1200);
  scene.add(fillLight);

  const hemiLight = new T.HemisphereLight('#c2e0fa', '#b69c82', 1.02);
  scene.add(hemiLight);

  const groundAt = createGroundSampler(cityData.dem);
  const groundSys = buildRealisticGuangzhouGround(cityData, landmarkSpecs, groundAt, uniforms, orthoImg, reliefImg);
  const streetsGroup = buildGuangzhouStreets(cityData, groundAt, uniforms);
  const treeSys = buildGuangzhouArboretumAndForest(cityData, uniforms);
  const buildingsGroup = buildOrdinaryBuildings(cityData, uniforms, orthoImg);
  const riverSys = buildPearlRiverAndQuays(cityData, groundAt, uniforms);
  const riverGroup = new T.Group();
  riverGroup.name = '珠江水系与驳岸';
  riverGroup.add(riverSys.water, riverSys.quays);
  const boatSys = buildPearlRiverBoats(cityData, uniforms);
  const egretSys = buildPearlRiverEgrets(uniforms);
  const landmarkSys = await loadAllGuangzhouLandmarks(landmarkSpecs, groundAt, uniforms);

  const groups = {
    terrain: groundSys.group,
    roads: streetsGroup,
    trees: treeSys.group,
    buildings: buildingsGroup,
    water: riverGroup,
    boats: boatSys.group,
    birds: egretSys.mesh,
    landmarks: landmarkSys.group,
  };
  for (const obj of Object.values(groups)) scene.add(obj);

  const updateShadows = installGuangzhouDaylightShadows(renderer, scene, sunLight, {
    terrain: groundSys.group,
    roads: streetsGroup,
    buildings: buildingsGroup,
    landmarks: landmarkSys.group,
    trees: treeSys.group,
  });

  // Precompute bounding boxes & centers for each landmark for crisp single-object framing & labels
  const models = landmarkSys.entries.map((entry) => {
    const sp = entry.spec;
    entry.root.updateMatrixWorld(true);
    const worldBox = new T.Box3().setFromObject(entry.root);
    const size = new T.Vector3();
    const center = new T.Vector3();
    worldBox.getSize(size);
    worldBox.getCenter(center);
    const radius = Math.max(18, Math.hypot(size.x, size.y, size.z) * 0.5);
    const isBridge = sp.id === 'liede_bridge' || sp.id === 'haixin_bridge';
    const pinY = isBridge ? sp.height + 16 : Math.max(2.2, groundAt(sp.cx, sp.cz)) + sp.height + 18;
    return {
      ...entry,
      id: sp.id,
      name: sp.shortName || sp.name.replace(/（.*）/, ''),
      worldBox,
      size,
      center,
      radius,
      pinPos: new T.Vector3(sp.cx, pinY, sp.cz),
    };
  });
  const byId = new Map(models.map((m) => [m.id, m]));

  const captureMode = new URLSearchParams(location.search).get('capture') === '1';

  const flags = {
    ready: true,
    mode: 'panorama',
    selected: null,
    night: false,
    motion: true,
    labels: true,
    show: true,
    showPlaying: true,
    tour: false,
    dragMode: 'pan',
    layers: Object.fromEntries(Object.keys(groups).map((k) => [k, true])),
    stats: cityData.stats || {},
  };

  let targetNight = 0.0;
  let active = false;
  let disposed = false;
  let raf = 0;
  let lastTick = 0;
  let lastLabelMs = 0;
  let lastHudMs = 0;
  let dirty = true;
  let flyAnim = null;
  let tourStep = 0;
  let tourClock = 0;

  const state = () => ({
    ...flags,
    flying: !!flyAnim,
    layers: { ...flags.layers },
    showTime: uniforms.showClock.value,
  });
  const notify = () => onState(state());

  // Floating 3D Landmark Pin Layer inside container (supports drag-through via dragFromLabels!)
  const labelLayer = document.createElement('div');
  labelLayer.className = 'gz-label-layer';
  container.append(labelLayer);

  const pinMap = new Map(
    models.map((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gz-map-label';
      btn.textContent = m.name;
      btn.title = m.spec.name;
      btn.onclick = (e) => {
        e.stopPropagation();
        pick(m.id);
      };
      labelLayer.append(btn);
      return [m.id, btn];
    })
  );
  const detachLabels = dragFromLabels(labelLayer, canvas);
  const projV = new T.Vector3();
  const ray = new T.Raycaster();

  function updatePins() {
    const showLayer = flags.labels && groups.landmarks.visible;
    labelLayer.hidden = !showLayer;
    if (!showLayer) {
      labelLayer.style.visibility = 'hidden';
      return;
    }
    labelLayer.style.visibility = '';
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) return;
    const used = [];
    const ordered = models
      .slice()
      .sort(
        (a, b) =>
          Number(b.id === flags.selected) - Number(a.id === flags.selected) ||
          camera.position.distanceTo(a.pinPos) - camera.position.distanceTo(b.pinPos)
      );
    for (const m of ordered) {
      const btn = pinMap.get(m.id);
      if (flags.mode === 'single' && m.id !== flags.selected) {
        btn.hidden = true;
        continue;
      }
      projV.copy(m.pinPos).project(camera);
      const sx = (projV.x * 0.5 + 0.5) * w;
      const sy = (-projV.y * 0.5 + 0.5) * h;
      const bw = Math.max(60, btn.textContent.length * 13 + 18);
      const bh = 24;
      const rect = [sx - bw * 0.5, sy - bh - 4, sx + bw * 0.5, sy - 4];
      let show =
        projV.z < 1 &&
        projV.z > -1 &&
        rect[0] > 8 &&
        rect[1] > 68 &&
        rect[2] < w - 8 &&
        rect[3] < h - 56;
      if (
        show &&
        used.some((u) => u[0] < rect[2] + 6 && u[2] > rect[0] - 6 && u[1] < rect[3] + 4 && u[3] > rect[1] - 4)
      ) {
        show = false;
      }
      btn.hidden = !show;
      btn.setAttribute('aria-current', String(m.id === flags.selected));
      if (show) {
        used.push(rect);
        btn.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%)`;
      }
    }
  }

  function applyAtmosphere(nightVal) {
    uniforms.night.value = nightVal;
    const isNight = nightVal > 0.5;
    scene.environment = isNight ? nightEnv.texture : dayEnv.texture;
    scene.environmentIntensity = isNight ? 0.45 : 1.05;
    scene.fog.color.set(isNight ? '#26384e' : '#96a8b2');
    const solo = flags.mode === 'single';
    scene.fog.density = solo ? 0.000008 : isNight ? 0.000054 : 0.000038;
    sunLight.intensity = 2.75 * (1 - nightVal) + 0.42 * nightVal;
    sunLight.color.setHex(isNight ? 0x9fc2e8 : 0xffe4bc);
    fillLight.intensity = 0.72 * (1 - nightVal) + 0.24 * nightVal;
    hemiLight.intensity = 1.06 * (1 - nightVal) + 0.36 * nightVal;
    hemiLight.color.setHex(isNight ? 0x6f8fc2 : 0xc2e0fa);
    hemiLight.groundColor.setHex(isNight ? 0x262834 : 0xb69c82);
    renderer.toneMappingExposure = 0.94 * (1 - nightVal) + 1.04 * nightVal;
  }

  function syncLayers() {
    const solo = flags.mode === 'single';
    for (const [k, obj] of Object.entries(groups)) {
      obj.visible = !!flags.layers[k] && (!solo || k === 'landmarks');
    }
    for (const m of models) {
      m.root.visible = !solo || m.id === flags.selected;
    }
    controls.minDistance = solo ? 24 : 36;
    controls.maxDistance = solo ? 2800 : 10500;
    nav.setSingle(solo);
    applyAtmosphere(uniforms.night.value);
    riverSys.invalidate();
    dirty = true;
    updatePins();
  }

  function stopManual() {
    if (flyAnim || flags.tour) {
      flyAnim = null;
      flags.tour = false;
      tourClock = 0;
      notify();
    }
  }

  const nav = groundNavigation({
    camera,
    controls,
    canvas,
    ground: (x, z) => Math.max(0, groundAt(x, z)),
    start: stopManual,
    change: () => {
      dirty = true;
    },
  });
  controls.addEventListener('start', stopManual);
  controls.addEventListener('change', () => {
    dirty = true;
  });

  function pick(id) {
    if (!flags.layers.landmarks || !byId.has(id)) return;
    focus(id);
    onPick(id);
  }

  function onPointerUp(e) {
    if (e.button !== 0 || nav.moved(e.pointerId) || !groups.landmarks.visible) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2
    );
    ray.setFromCamera(ndc, camera);
    const targets = models.filter((m) => m.root.visible).map((m) => m.root);
    const hits = ray.intersectObjects(targets, true);
    if (hits.length) {
      const lid = hits[0].object.userData.landmarkId;
      if (lid) pick(lid);
    }
  }
  canvas.addEventListener('pointerup', onPointerUp);

  function flyTo(eye, aim, fov = 46, instant = false, durationMs = 1050) {
    if (captureMode || instant || !active || durationMs <= 0) {
      flyAnim = null;
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.position.set(eye[0], eye[1], eye[2]);
      controls.target.set(aim[0], aim[1], aim[2]);
      controls.update();
      treeSys.update(camera, true);
      riverSys.invalidate();
      dirty = true;
      notify();
      return;
    }
    flyAnim = {
      start: performance.now(),
      dur: durationMs,
      fromEye: camera.position.clone(),
      toEye: new T.Vector3(eye[0], eye[1], eye[2]),
      fromAim: controls.target.clone(),
      toAim: new T.Vector3(aim[0], aim[1], aim[2]),
      fromFov: camera.fov,
      toFov: fov,
    };
    notify();
  }

  function setMode(id, { instant = false, automatic = false } = {}) {
    const p = GZ_VIEWPOINTS[id];
    if (!p) return false;
    if (!automatic) flags.tour = false;
    flags.mode = p.id;
    flags.selected = null;
    syncLayers();
    flyTo(p.eye, p.aim, p.fov, instant);
    return true;
  }

  function focus(id, { instant = false, single = false, automatic = false } = {}) {
    const m = byId.get(id);
    if (!m) return false;
    if (!automatic) flags.tour = false;
    flags.selected = id;
    flags.mode = single ? 'single' : 'focus';
    flags.layers.landmarks = true;
    syncLayers();
    if (single) {
      const sp = m.spec;
      const aim = [m.center.x, m.center.y, m.center.z];
      const baseEye = new T.Vector3(...sp.camera.eye);
      const dir = baseEye.sub(m.center).normalize();
      if (dir.lengthSq() < 0.01) dir.set(0.65, 0.35, 0.65).normalize();
      const dist = Math.max(95, m.radius * 2.35);
      const eye = [m.center.x + dir.x * dist, Math.max(m.center.y + m.radius * 0.28, m.center.y + dir.y * dist), m.center.z + dir.z * dist];
      flyTo(eye, aim, 44, instant, 850);
    } else {
      flyTo(m.spec.camera.eye, m.spec.camera.aim, 44, instant, 950);
    }
    return true;
  }

  function setNight(on, instant = false) {
    flags.night = !!on;
    targetNight = flags.night ? 1.0 : 0.0;
    if (instant || captureMode || !active) {
      applyAtmosphere(targetNight);
      riverSys.invalidate();
    }
    dirty = true;
    notify();
  }

  function resize() {
    const w = Math.max(2, container.clientWidth);
    const h = Math.max(2, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    riverSys.invalidate();
    dirty = true;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  applyAtmosphere(0.0);
  setMode('panorama', { instant: true });
  treeSys.update(camera, true);
  boatSys.update(uniforms.waterClock.value, uniforms.night.value);
  egretSys.update(uniforms.waterClock.value, camera);

  function renderFrame(forceShadow = false) {
    sky.update(camera);
    updateShadows(camera, controls.target, uniforms.night.value, forceShadow);
    renderer.render(scene, camera);
    if (uniforms.night.value > 0.35 && camera.position.y < 14000) {
      halo.render();
    }
  }

  function step(now) {
    if (!active || disposed) return;
    raf = requestAnimationFrame(step);
    if (captureMode) return;

    const dt = lastTick ? Math.min(0.08, Math.max(0, (now - lastTick) * 0.001)) : 0.016;
    lastTick = now;

    if (Math.abs(uniforms.night.value - targetNight) > 0.002) {
      const nextN = uniforms.night.value + (targetNight - uniforms.night.value) * Math.min(1, dt * 4.5);
      applyAtmosphere(nextN);
      riverSys.invalidate();
      dirty = true;
    } else if (uniforms.night.value !== targetNight) {
      applyAtmosphere(targetNight);
      riverSys.invalidate();
      dirty = true;
    }

    if (flags.motion) {
      uniforms.waterClock.value += dt;
      if (flags.showPlaying) {
        uniforms.showClock.value = (uniforms.showClock.value + dt) % GZ_SHOW_DURATION;
      }
    }

    if (flags.tour && !flyAnim) {
      tourClock += dt;
      if (tourClock > 4.8) {
        tourClock = 0;
        const nextId = TOUR_ROUTE[tourStep++ % TOUR_ROUTE.length];
        if (byId.has(nextId)) {
          focus(nextId, { automatic: true });
          onPick(nextId);
        } else {
          setMode(nextId, { automatic: true });
          onPick(null);
        }
      }
    }

    if (flyAnim) {
      const u = Math.min(1, (now - flyAnim.start) / flyAnim.dur);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      camera.position.lerpVectors(flyAnim.fromEye, flyAnim.toEye, e);
      controls.target.lerpVectors(flyAnim.fromAim, flyAnim.toAim, e);
      camera.fov = flyAnim.fromFov + (flyAnim.toFov - flyAnim.fromFov) * e;
      camera.updateProjectionMatrix();
      dirty = true;
      if (u >= 1) {
        flyAnim = null;
        notify();
      }
    } else {
      controls.update();
    }

    if (flags.mode !== 'single') {
      const minY = Math.max(2.0, groundAt(camera.position.x, camera.position.z) + 2.5);
      if (camera.position.y < minY) {
        camera.position.y = minY;
        camera.updateMatrixWorld(true);
      }
    }

    if (groups.trees.visible) treeSys.update(camera, false);
    if (groups.boats.visible) boatSys.update(uniforms.waterClock.value, uniforms.night.value);
    if (groups.birds.visible) egretSys.update(uniforms.waterClock.value, camera);

    if (dirty || now - lastLabelMs > 180) {
      updatePins();
      lastLabelMs = now;
      dirty = false;
    }
    if (now - lastHudMs > 100) {
      onFrame(uniforms.showClock.value, flags.showPlaying);
      lastHudMs = now;
    }

    renderFrame(false);
  }

  function setActive(value) {
    if (disposed || active === !!value) return;
    active = !!value;
    if (active) {
      resize();
      lastTick = 0;
      treeSys.update(camera, true);
      boatSys.update(uniforms.waterClock.value, uniforms.night.value);
      egretSys.update(uniforms.waterClock.value, camera);
      riverSys.invalidate();
      updatePins();
      onFrame(uniforms.showClock.value, flags.showPlaying);
      renderFrame(true);
      raf = requestAnimationFrame(step);
    } else {
      cancelAnimationFrame(raf);
      raf = 0;
      flyAnim = null;
      nav.clear();
    }
  }

  const api = {
    state,
    setActive,
    setMode,
    focus,
    overview: (o) => setMode('panorama', o),
    setNight,
    setMotion(v) {
      flags.motion = !!v;
      notify();
    },
    playShow(v = true) {
      flags.showPlaying = !!v;
      if (v) flags.motion = true;
      onFrame(uniforms.showClock.value, flags.showPlaying);
      notify();
    },
    seekShow(t) {
      if (!Number.isFinite(+t)) return;
      uniforms.showClock.value = ((+t % GZ_SHOW_DURATION) + GZ_SHOW_DURATION) % GZ_SHOW_DURATION;
      riverSys.invalidate();
      onFrame(uniforms.showClock.value, flags.showPlaying);
      if (captureMode) renderFrame(true);
      notify();
    },
    setShowEnabled(v) {
      flags.show = !!v;
      uniforms.showOn.value = flags.show ? 1.0 : 0.0;
      riverSys.invalidate();
      notify();
    },
    setLabels(v) {
      flags.labels = !!v;
      dirty = true;
      updatePins();
      notify();
    },
    setLayer(k, v) {
      if (!(k in groups)) return;
      flags.layers[k] = !!v;
      syncLayers();
      notify();
    },
    setTour(v) {
      flags.tour = !!v;
      tourStep = Math.max(0, TOUR_ROUTE.indexOf(flags.selected || flags.mode) + 1);
      tourClock = 3.2;
      notify();
    },
    setDragMode(m) {
      if (!['pan', 'orbit'].includes(m)) return;
      flags.dragMode = m;
      nav.setMode(m);
      notify();
    },
    zoom(factor) {
      if (!(factor > 0)) return;
      stopManual();
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(T.MathUtils.clamp(offset.length() / factor, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(offset);
      camera.lookAt(controls.target);
      controls.update();
      dirty = true;
    },
    dispose() {
      setActive(false);
      disposed = true;
      observer.disconnect();
      nav.dispose();
      detachLabels();
      controls.dispose();
      canvas.removeEventListener('pointerup', onPointerUp);
      labelLayer.remove();
      sky.dispose();
      halo.dispose();
      riverSys.dispose();
      treeSys.dispose();
      dayEnv.dispose();
      nightEnv.dispose();
      const geometries = new Set();
      const materials = new Set();
      scene.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        if (o.material) for (const m of [].concat(o.material)) materials.add(m);
      });
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      renderer.dispose();
    },
  };

  if (captureMode) {
    window.gzCapture = {
      ...api,
      presets: Object.values(GZ_VIEWPOINTS),
      landmarks: landmarkSpecs,
      setNight(on) {
        setNight(!!on, true);
        boatSys.update(uniforms.waterClock.value, uniforms.night.value);
        egretSys.update(uniforms.waterClock.value, camera);
        riverSys.invalidate();
        renderFrame(true);
      },
      view(id) {
        setMode(id, { instant: true });
        treeSys.update(camera, true);
        egretSys.update(uniforms.waterClock.value, camera);
        updatePins();
        renderFrame(true);
      },
      landmark(id, o = {}) {
        focus(id, { instant: true, ...o });
        treeSys.update(camera, true);
        egretSys.update(uniforms.waterClock.value, camera);
        updatePins();
        renderFrame(true);
      },
      time(showSec, waterSec = showSec) {
        uniforms.showClock.value = ((showSec % GZ_SHOW_DURATION) + GZ_SHOW_DURATION) % GZ_SHOW_DURATION;
        uniforms.waterClock.value = waterSec;
        boatSys.update(waterSec, uniforms.night.value);
        egretSys.update(waterSec, camera);
        onFrame(uniforms.showClock.value, flags.showPlaying);
        riverSys.invalidate();
        renderFrame(true);
      },
      camera: () => ({
        eye: camera.position.toArray(),
        aim: controls.target.toArray(),
        fov: camera.fov,
      }),
    };
  }

  return api;
}
