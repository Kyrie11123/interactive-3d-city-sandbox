import { gunzipSync, strFromU8 } from 'three/addons/libs/fflate.module.js';
import { mountGuangzhou, GZ_VIEWPOINTS } from './scene.js';
import { GZ_ACTS, GZ_SHOW_DURATION, currentActIndex } from './gz-lightshow.js';

const $ = (id) => document.getElementById('gz-' + id);

const LAYER_NAMES = {
  labels: '地标标注',
  motion: '场景动态',
  show: '全城灯光秀',
  landmarks: '地标建筑',
  buildings: '五类街区',
  trees: '山林行道树',
  water: '珠江水面',
  roads: '路网交通',
  boats: '珠江花船',
  birds: '白鹭江鸥',
};

const LANDMARK_GROUPS = [
  { label: '天河 · 珠江新城与新中轴', ids: ['east_tower', 'west_tower', 'opera_house', 'guangdong_museum', 'gz_library', 'tianhe_stadium'] },
  { label: '海珠 · 珠江南岸与琶洲', ids: ['canton_tower', 'chigang_pagoda', 'pazhou_fair'] },
  { label: '珠江 · 桥梁与江心岛', ids: ['haixinsha', 'haixin_bridge', 'liede_bridge'] },
];

const dataText = (id) => document.getElementById(id)?.textContent.trim();

function unpackGzip(id) {
  const str = dataText(id);
  if (!str) throw new Error('缺少广州本地资源 ' + id);
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(str)
    : Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
  return gunzipSync(bytes);
}

async function decodeImage(id, mime = 'image/jpeg') {
  const str = dataText(id);
  if (!str) return null;
  const img = new Image();
  img.src = `data:${mime};base64,${str}`;
  await img.decode();
  return img;
}

const imgDataUrl = (id) => `data:image/jpeg;base64,${dataText(id) || ''}`;

function makeLink(label, url) {
  const a = document.createElement('a');
  a.textContent = label;
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

export function createGuangzhouController() {
  const root = $('experience');
  const archive = $('archive');
  let active = false;
  let engine = null;
  let loading = null;
  let sites = [];
  let selected = null;
  let seeking = false;

  function panel(id, on) {
    $(id).hidden = !on;
    $(id === 'directory' ? 'index' : 'layers').setAttribute('aria-expanded', String(on));
  }

  function choose(id) {
    selected = id;
    const s = sites.find((m) => m.id === id);
    $('info').hidden = !s;
    if (s) {
      $('area').textContent = `${s.area || '广州'} · 约 ${s.height} 米`;
      $('name').textContent = s.name;
      $('description').textContent = s.summary || '';
    }
    for (const b of $('list').querySelectorAll('button')) {
      b.setAttribute('aria-current', String(b.dataset.place === id));
    }
  }

  function renderDirectory() {
    const q = $('search').value.trim().toLowerCase();
    const rows = [];
    for (const grp of LANDMARK_GROUPS) {
      const matches = grp.ids
        .map((id) => sites.find((s) => s.id === id))
        .filter(
          (s) =>
            s &&
            (!q || [s.name, s.shortName, s.en, s.area, s.aliases].join(' ').toLowerCase().includes(q))
        );
      if (!matches.length) continue;
      const heading = document.createElement('h3');
      heading.textContent = grp.label;
      rows.push(heading);
      for (const s of matches) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.place = s.id;
        b.setAttribute('aria-current', String(selected === s.id));
        const im = new Image();
        im.alt = '';
        im.src = imgDataUrl('gz-thumb-' + s.id);
        const textWrap = document.createElement('span');
        textWrap.textContent = s.shortName || s.name;
        const meta = document.createElement('small');
        meta.textContent = `${s.en} · ${s.height}m`;
        textWrap.append(meta);
        b.append(im, textWrap);
        b.onclick = () => {
          engine?.focus(s.id);
          choose(s.id);
          if (innerWidth < 700) panel('directory', false);
        };
        rows.push(b);
      }
    }
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.textContent = '未找到匹配的广州地标';
      rows.push(empty);
    }
    $('list').replaceChildren(...rows);
  }

  function drawScore(seconds, playing) {
    if (!Number.isFinite(seconds) || $('score').hidden) return;
    const t = ((seconds % GZ_SHOW_DURATION) + GZ_SHOW_DURATION) % GZ_SHOW_DURATION;
    const actIdx = currentActIndex(t);
    const act = GZ_ACTS[actIdx];
    const titleEl = $('score-title');
    const titleText = `第 ${actIdx + 1} 幕 · ${act.name}`;
    if (titleEl.textContent !== titleText) titleEl.textContent = titleText;
    const stampEl = $('score-time');
    const stampText = `${t.toFixed(1)} / 48 s`;
    if (stampEl.textContent !== stampText) stampEl.textContent = stampText;
    const slider = $('seek');
    if (!seeking && Math.abs(slider.valueAsNumber - t) > 0.08) slider.value = t.toFixed(1);
    const playBtn = $('play');
    const label = playing === false ? '播放' : '暂停';
    if (playBtn.textContent !== label) {
      playBtn.textContent = label;
      playBtn.setAttribute('aria-label', label + '灯光秀');
    }
    for (const pill of root.querySelectorAll('[data-gz-act]')) {
      pill.setAttribute('aria-pressed', String(Number(pill.dataset.gzAct) === actIdx));
    }
  }

  function sync(s) {
    if (!s) return;
    root.dataset.night = String(!!s.night);
    root.dataset.mode = s.mode;
    $('stage').setAttribute('aria-busy', String(!!s.flying));
    $('night').setAttribute('aria-pressed', String(!!s.night));
    $('night').querySelector('span').textContent = s.night ? '日景' : '夜景灯光秀';
    $('night').setAttribute('aria-label', s.night ? '切换到日景' : '观看珠江全城灯光秀');
    $('tour').setAttribute('aria-pressed', String(!!s.tour));
    $('score').hidden = !s.night;
    for (const b of root.querySelectorAll('[data-gz-view]')) {
      b.setAttribute('aria-pressed', String(b.dataset.gzView === s.mode));
    }
    for (const b of root.querySelectorAll('[data-gz-drag]')) {
      b.disabled = s.mode === 'single' && b.dataset.gzDrag === 'pan';
      b.setAttribute('aria-pressed', String(b.dataset.gzDrag === (s.mode === 'single' ? 'orbit' : s.dragMode || 'pan')));
    }
    for (const b of root.querySelectorAll('[data-gz-layer]')) {
      const k = b.dataset.gzLayer;
      b.checked = !!(k in s ? s[k] : s.layers?.[k]);
    }
    const camSel = $('camera');
    camSel.value = Array.from(camSel.options).some((o) => o.value === s.mode) ? s.mode : '';
    if (selected !== (s.selected ?? null)) choose(s.selected ?? null);
    $('single').textContent = s.mode === 'single' ? '回到街区' : '单体环绕';
  }

  function openArchive() {
    const s = sites.find((m) => m.id === selected);
    if (!s) return;
    $('archive-area').textContent = `${s.en} · 高度约 ${s.height} 米`;
    $('archive-name').textContent = s.name;
    $('archive-desc').textContent = s.summary || '';
    const tags = $('archive-tags');
    const quads = ['左上', '右上', '左下', '右下'];
    tags.replaceChildren(
      ...(s.materials || []).map((mat, i) => {
        const chip = document.createElement('span');
        chip.className = 'gz-mat-chip';
        chip.textContent = `${quads[i] || ''}：${mat}`;
        return chip;
      })
    );
    const primary = $('primary');
    primary.hidden = !s.photo?.url;
    if (s.photo?.url) primary.href = s.photo.url;

    const figures = [];
    for (const [kind, label] of [
      ['photo', '建筑实景参考'],
      ['elevations', 'Blender 模型 · 三视图核验'],
      ['views', 'Seedream 5.5 · 外观多视图'],
      ['materials', 'Seedream 5.5 · 四分区专属材质'],
    ]) {
      if (!dataText(`gz-${kind}-${s.id}`)) continue;
      const fig = document.createElement('figure');
      const img = new Image();
      const cap = document.createElement('figcaption');
      img.src = imgDataUrl(`gz-${kind}-${s.id}`);
      img.alt = `${s.name} · ${label}`;
      cap.textContent = label;
      if (kind === 'photo' && s.photo) {
        cap.append(
          ' · ',
          makeLink(s.photo.author || 'Wikimedia Commons', s.photo.url),
          ' · ',
          makeLink(s.photo.license || 'CC', s.photo.licenseUrl || s.photo.url)
        );
      }
      fig.append(img, cap);
      figures.push(fig);
    }
    $('media').replaceChildren(...figures);
    archive.showModal();
    archive.scrollTop = 0;
  }

  async function load() {
    $('status').textContent = '正在打开广州云山珠水沙盘…';
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const [cityBytes, orthoImg, reliefImg] = await Promise.all([
      Promise.resolve(unpackGzip('gz-city-data')),
      decodeImage('gz-ortho', 'image/jpeg'),
      decodeImage('gz-relief', 'image/png'),
    ]);
    const cityData = JSON.parse(strFromU8(cityBytes));
    sites = JSON.parse(dataText('gz-manifest'));
    renderDirectory();

    const st = cityData.stats || {};
    $('source-stats').textContent =
      `涵盖白云山摩星岭至珠江新城、海珠与琶洲核心区：12 座 Blender 精模地标 · ${(st.buildings || 0).toLocaleString('zh-CN')} 栋五类建筑 · ${(st.roads || 0).toLocaleString('zh-CN')} 条路网 · ${(st.streetTrees || 0).toLocaleString('zh-CN')} 株多分支行道树与 ${(st.forestStands || 0).toLocaleString('zh-CN')} 处白云山混交林冠。`;

    engine = await mountGuangzhou({
      canvas: $('canvas'),
      container: $('stage'),
      cityData,
      orthoImg,
      reliefImg,
      landmarkSpecs: sites,
      onState: sync,
      onPick: choose,
      onFrame: drawScore,
    });

    if (new URLSearchParams(location.search).get('show') === 'night') {
      engine.setNight(true, true);
    }
    root.dataset.renderer = 'webgl';
    root.dataset.ready = 'true';
    $('status').textContent = '';
    engine.setActive(active);
    sync(engine.state());
  }

  function activate(show) {
    active = show;
    root.hidden = !show;
    if (!show && archive.open) archive.close();
    if (engine) {
      engine.setActive(show);
    } else if (show && !loading) {
      loading = load().catch((e) => {
        loading = null;
        console.error('广州沙盘载入失败', e);
        $('status').textContent = '广州加载失败 · 点击重试';
        $('status').style.pointerEvents = 'auto';
        $('status').onclick = () => {
          $('status').style.pointerEvents = 'none';
          activate(true);
        };
      });
    }
  }

  // Wire UI controls
  $('index').onclick = () => {
    const show = $('directory').hidden;
    panel('directory', show);
    if (show) {
      panel('settings', false);
      $('search').focus();
    }
  };
  $('search').oninput = renderDirectory;
  $('search').onkeydown = (e) => {
    if (e.key === 'Enter') $('list').querySelector('button')?.click();
  };
  $('layers').onclick = () => {
    const show = $('settings').hidden;
    panel('settings', show);
    if (show && innerWidth < 700) panel('directory', false);
  };
  root.querySelector('[data-gz-close="info"]').onclick = () => {
    $('info').hidden = true;
  };
  root.querySelector('[data-gz-close="settings"]').onclick = () => panel('settings', false);
  root.querySelector('[data-gz-close="archive"]').onclick = () => archive.close();
  archive.addEventListener('click', (e) => {
    if (e.target === archive) {
      const r = archive.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) archive.close();
    }
  });

  $('file').onclick = openArchive;
  $('single').onclick = () => {
    if (selected && engine) engine.focus(selected, { single: engine.state().mode !== 'single' });
  };
  const goView = (id) => {
    if (!GZ_VIEWPOINTS[id]) return;
    engine?.setMode(id);
    choose(null);
  };
  $('home').onclick = () => goView('panorama');
  root.querySelectorAll('[data-gz-view]').forEach((b) => {
    b.onclick = () => goView(b.dataset.gzView);
  });
  $('camera').onchange = (e) => {
    if (e.target.value) goView(e.target.value);
  };
  root.querySelectorAll('[data-gz-drag]').forEach((b) => {
    b.onclick = () => engine?.setDragMode(b.dataset.gzDrag);
  });
  $('in').onclick = () => engine?.zoom(1.3);
  $('out').onclick = () => engine?.zoom(1 / 1.3);
  $('night').onclick = () => {
    if (engine) engine.setNight(!engine.state().night);
  };
  $('tour').onclick = () => {
    if (engine) engine.setTour(!engine.state().tour);
  };
  $('play').onclick = () => {
    if (engine) engine.playShow(engine.state().showPlaying === false);
  };
  $('seek').onpointerdown = () => {
    seeking = true;
  };
  for (const ev of ['pointerup', 'pointercancel', 'blur']) {
    window.addEventListener(ev, () => {
      seeking = false;
    });
  }
  $('seek').oninput = (e) => engine?.seekShow(e.target.valueAsNumber);
  root.querySelectorAll('[data-gz-act]').forEach((b) => {
    b.onclick = () => engine?.seekShow(Number(b.dataset.gzT));
  });

  for (const [key, label] of Object.entries(LAYER_NAMES)) {
    const l = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = true;
    box.dataset.gzLayer = key;
    box.onchange = () => {
      if (key === 'motion') engine?.setMotion(box.checked);
      else if (key === 'labels') engine?.setLabels(box.checked);
      else if (key === 'show') engine?.setShowEnabled(box.checked);
      else engine?.setLayer(key, box.checked);
    };
    l.append(label, box);
    $('switches').append(l);
  }

  const setImmersive = (on) => {
    root.classList.toggle('gz-immersive', on);
    $('restore').hidden = !on;
  };
  $('hide').onclick = () => setImmersive(true);
  $('restore').onclick = () => setImmersive(false);

  document.addEventListener('keydown', (e) => {
    if (!active || archive.open || document.getElementById('atlas-chooser')?.open) return;
    if (e.key === 'Escape') {
      setImmersive(false);
      panel('directory', false);
      panel('settings', false);
    }
    if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
      e.preventDefault();
      setImmersive(false);
      panel('directory', true);
      $('search').focus();
    }
  });

  return { activate };
}
