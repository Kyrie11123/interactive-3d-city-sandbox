import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import {mountShanghai} from './scene.js';
import {mountShanghaiPlan} from './plan.js';
import {viewpoints} from './places.js';
import {chapterAt} from './bund-show.js';

const $=id=>document.getElementById('sh-'+id);
const layerNames={labels:'地标标注',motion:'场景动态',terrain:'地面',water:'河流',roads:'道路',buildings:'普通建筑',landmarks:'地标建筑',trees:'绿化',boats:'船舶',birds:'飞鸟'};
const west=['hsbc','customs','peace','waibaidu'];
const alias={hsbc:'浦发银行 汇丰银行大楼 外滩12号',customs:'上海海关 钟楼 外滩13号',peace:'华懋饭店 沙逊大厦 外滩20号',waibaidu:'花园桥 苏州河',pearl:'东方明珠电视塔 广播电视塔',jinmao:'金茂 88层',swfc:'环球 开瓶器',tower:'上海中心 上海第一高楼'};
const data=id=>document.getElementById(id)?.textContent.trim();
function unpack(id){
  const str=data(id);if(!str)throw Error('缺少本地资源 '+id);
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(str):Uint8Array.from(atob(str),c=>c.charCodeAt(0));
  return gunzipSync(bytes);
}
async function picture(id){
  const src=data(id);if(!src)return null;
  const img=new Image();img.src='data:image/jpeg;base64,'+src;await img.decode();return img;
}
const imgUrl=id=>'data:image/jpeg;base64,'+data(id);
function openLink(label,url){
  const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener';return a;
}
export function createShanghaiController(){
  const root=$('experience'),archive=$('archive'),params=new URLSearchParams(location.search);
  const districts=document.createElement('optgroup');districts.label='城区天际线';
  for(const [id,v] of Object.entries(viewpoints))if(v.extent)districts.append(new Option(v.name,id));
  $('camera').insertBefore(districts,$('camera').options[1]);
  let active=false,engine=null,loading=null,sites=[],selected=null,plan=false,seeking=false;
  function panel(id,on){
    $(id).hidden=!on;$(id==='directory'?'index':'layers').setAttribute('aria-expanded',String(on));
  }
  function choose(id){
    selected=id;const s=sites.find(m=>m.id===id);
    $('info').hidden=!s;
    if(s){$('name').textContent=s.name;$('area').textContent=west.includes(id)?'浦西 · 外滩':'浦东 · 陆家嘴';$('description').textContent=s.description||'';}
    $('single').hidden=plan;
    for(const b of $('list').querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.place===id));
  }
  function directory(){
    const q=$('search').value.trim().toLowerCase(),rows=[];
    for(const [isWest,name] of [[true,'浦西 · 外滩'],[false,'浦东 · 陆家嘴']]){
      const matches=sites.filter(m=>west.includes(m.id)===isWest&&[m.name,alias[m.id],m.area,name].join(' ').toLowerCase().includes(q));
      if(!matches.length)continue;
      const title=document.createElement('h3');title.textContent=name;rows.push(title);
      for(const s of matches){
        const b=document.createElement('button');b.type='button';b.dataset.place=s.id;
        const im=new Image();im.alt='';im.src=imgUrl('sh-thumb-'+s.id);
        const label=document.createElement('span');label.textContent=s.name; b.append(im,label);
        b.setAttribute('aria-current',String(selected===s.id));
        b.onclick=()=>{engine?.focus(s.id);choose(s.id);if(innerWidth<700)panel('directory',false);};rows.push(b);
      }
    }
    if(!rows.length){const note=document.createElement('p');note.textContent='未找到匹配的地标';rows.push(note);}
    $('list').replaceChildren(...rows);
  }
  function sync(s){
    if(!s)return;root.dataset.night=String(!!s.night);root.dataset.mode=s.mode;root.dataset.style=s.style;
    $('stage').setAttribute('aria-busy',String(!!s.flying));
    $('night').setAttribute('aria-pressed',String(!!s.night));$('night').querySelector('span').textContent=s.night?'日景':'夜景';
    $('tour').setAttribute('aria-pressed',String(!!s.tour));$('score').hidden=!s.night||s.style==='clay';
    $('play').textContent=s.showPlaying===false?'播放':'暂停';$('play').setAttribute('aria-label',$('play').textContent+'灯光秀');
    for(const b of root.querySelectorAll('[data-sh-view]'))b.setAttribute('aria-pressed',String(b.dataset.shView===s.mode));
    for(const b of root.querySelectorAll('[data-sh-style]'))b.setAttribute('aria-pressed',String(b.dataset.shStyle===s.style));
    for(const b of root.querySelectorAll('[data-sh-drag]')){
      b.disabled=s.mode==='single'&&b.dataset.shDrag==='pan';
      b.setAttribute('aria-pressed',String(b.dataset.shDrag===(s.mode==='single'?'orbit':s.dragMode||'pan')));
    }
    for(const b of root.querySelectorAll('[data-sh-layer]')){const k=b.dataset.shLayer;b.checked=!!(s[k]??s.layers?.[k]);}
    $('camera').value=Array.from($('camera').options).some(o=>o.value===s.mode)?s.mode:'';
    if(selected!==(s.selected??null))choose(s.selected??null);
    $('single').textContent=s.mode==='single'?'回到街区':'单体环绕';
  }
  function photoArchive(){
    const s=sites.find(m=>m.id===selected);if(!s)return;
    $('archive-name').textContent=s.name;$('archive-area').textContent=$('area').textContent;$('archive-desc').textContent=s.description;
    $('primary').href=s.sourceUrl||s.photo.url;
    const figures=[];
    for(const [kind,label] of [['photo','建筑实景'],['elevations','Blender 模型 · 三视图'],['views','Seedream 5.5 · 外观参考'],['materials','Seedream 5.5 · 专属材质']]){
      if(!data('sh-'+kind+'-'+s.id))continue;
      const fig=document.createElement('figure'),img=new Image(),cap=document.createElement('figcaption');
      img.src=imgUrl('sh-'+kind+'-'+s.id);img.alt=s.name+' '+label;cap.textContent=label;
      if(kind==='photo'){cap.append(' · ',openLink(s.photo.author,s.photo.url),' · ',openLink(s.photo.license,s.photo.licenseUrl||s.photo.url));}
      if(kind==='views'&&s.id==='customs')cap.append('。生成图压低了两翼，模型沿街窗列和钟亭高度依实景校正。');
      if(kind==='views'&&s.id==='pearl')cap.append('。生成图添加了交叉杆件，模型按实景保留混凝土支筒。');
      fig.append(img,cap);figures.push(fig);
    }
    $('media').replaceChildren(...figures);archive.showModal();archive.scrollTop=0;
  }
  async function load(){
    $('status').textContent='正在打开上海外滩…';
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const geo=JSON.parse(new TextDecoder().decode(unpack('sh-geography')));
    sites=JSON.parse(data('sh-manifest'));directory();
    $('source-stats').textContent='外滩为中心，详图区约 28 × 22 公里，'+geo.buildings.length.toLocaleString('zh-CN')+' 个地图建筑面。楼高优先采用建筑记录和地图标注，缺失部分按遥感、楼层或类型估算。灯光秀为沙盘创作编排。';
    const sourceList=JSON.parse(data('sh-attribution')||'[]');
    $('source-links').replaceChildren(...sourceList.map(s=>{const p=document.createElement('p');p.append(openLink(s.label,s.url));return p;}));
    const c={container:$('stage'),canvas:$('canvas'),geography:geo,landmarks:sites,onState:sync,onPick:choose,
      onFrame:time=>{if(Number.isFinite(time)){
        if(!seeking)$('seek').value=String(time%48);const label=$('score').querySelector('label'),chapter=chapterAt(time%48);
        if(label.textContent!==chapter)label.textContent=chapter;
      }}};
    const force=params.get('sh-renderer')==='2d';
    geo.orthophoto=await picture('sh-ortho');
    if(!force)try{
      geo.groundMaterialImage=await picture('hz-ground-materials');
      if(data('sh-trees'))geo.plantings=unpack('sh-trees');
      const models=sites.map(s=>({...s,glb:unpack('sh-model-'+s.id)}));
      engine=await mountShanghai({...c,landmarks:models});
    }catch(error){console.warn('上海三维绘制不可用，切换平面地图',error);}
    if(!engine){
      const newCanvas=c.canvas.cloneNode(false);c.canvas.replaceWith(newCanvas);plan=true;
      engine=mountShanghaiPlan({...c,canvas:newCanvas});$('single').hidden=true;
    }
    root.dataset.renderer=plan?'2d':'webgl';root.dataset.ready='true';$('status').textContent='';engine.setActive(active);sync(engine.state());
  }
  function activate(show){
    active=show;root.hidden=!show;
    if(!show&&archive.open)archive.close();
    if(engine)engine.setActive(show);
    else if(show&&!loading)loading=load().catch(e=>{loading=null;console.error(e);$('status').textContent='上海加载失败 · 点击重试';$('status').onclick=()=>activate(true);});
  }
  $('index').onclick=()=>{const show=$('directory').hidden;panel('directory',show);if(show){panel('settings',false);$('search').focus();}};
  $('search').oninput=directory;$('search').onkeydown=e=>{if(e.key==='Enter')$('list').querySelector('button')?.click();};
  $('layers').onclick=()=>{const show=$('settings').hidden;panel('settings',show);if(show&&innerWidth<700)panel('directory',false);};
  root.querySelector('[data-sh-close="info"]').onclick=()=>{$('info').hidden=true;};
  root.querySelector('[data-sh-close="settings"]').onclick=()=>panel('settings',false);
  root.querySelector('[data-sh-close="archive"]').onclick=()=>archive.close();
  $('file').onclick=photoArchive;
  $('single').onclick=()=>{if(selected&&!plan)engine.focus(selected,{single:engine.state().mode!=='single'});};
  function view(id){engine?.setMode(id);choose(null);}
  $('home').onclick=()=>view('bund');
  root.querySelectorAll('[data-sh-view]').forEach(b=>b.onclick=()=>view(b.dataset.shView));$('camera').onchange=e=>{if(e.target.value)view(e.target.value);};
  root.querySelectorAll('[data-sh-style]').forEach(b=>b.onclick=()=>engine?.setStyle(b.dataset.shStyle));
  root.querySelectorAll('[data-sh-drag]').forEach(b=>b.onclick=()=>engine?.setDragMode(b.dataset.shDrag));
  $('in').onclick=()=>engine?.zoom(1.3);$('out').onclick=()=>engine?.zoom(1/1.3);
  $('night').onclick=()=>engine?.setNight(!engine.state().night);$('tour').onclick=()=>engine?.setTour(!engine.state().tour);
  $('play').onclick=()=>engine?.playShow(engine.state().showPlaying===false);
  $('seek').onpointerdown=()=>{seeking=true;};
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{seeking=false;});
  $('seek').oninput=e=>engine?.seekShow(e.target.valueAsNumber);
  for(const [key,label] of Object.entries(layerNames)){
    const l=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=true;box.dataset.shLayer=key;
    box.onchange=()=>{if(key==='motion')engine?.setMotion(box.checked);else if(key==='labels')engine?.setLabels(box.checked);else engine?.setLayer(key,box.checked);};
    l.append(label,box);$('switches').append(l);
  }
  const immersive=on=>{root.classList.toggle('sh-immersive',on);$('restore').hidden=!on;};
  $('hide').onclick=()=>immersive(true);$('restore').onclick=()=>immersive(false);
  document.addEventListener('keydown',e=>{if(!active||archive.open||document.getElementById('atlas-chooser').open)return;
    if(e.key==='Escape'){immersive(false);panel('directory',false);panel('settings',false);}
    if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(e.target.tagName)){e.preventDefault();immersive(false);panel('directory',true);$('search').focus();}
  });
  return {activate};
}
