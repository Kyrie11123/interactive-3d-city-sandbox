import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {gunzipSync} from 'three/addons/libs/fflate.module.js';

const element=id=>typeof document==='undefined'?null:document.getElementById(id);
export const landmarkIndex=JSON.parse(element('landmark-index')?.textContent||'[]');
export const landmarkById=new Map(landmarkIndex.map(p=>[p.id,p]));
export function visualAsset(kind,id){
  const data=element('landmark-'+kind+'-'+id)?.textContent.trim();
  return data?'data:image/jpeg;base64,'+data:null;
}
function bytes(data){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data);
  const chars=atob(data),buffer=new Uint8Array(chars.length);
  for(let i=0;i<chars.length;i++)buffer[i]=chars.charCodeAt(i);
  return buffer;
}
async function readGlb(id,far){
  const el=element('landmark-'+(far?'far-':'model-')+id);
  if(!el)throw new Error('离线模型缺失 '+id);
  const packed=bytes(el.textContent.trim());
  if(typeof DecompressionStream==='function')return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const u=gunzipSync(packed);return u.buffer.slice(u.byteOffset,u.byteOffset+u.byteLength);
}

export function installLandmarks(T,parent,heightAt,{redraw=()=>{},environment=null,nightLighting=null}={}){
  const loader=new GLTFLoader(),groups=new Map(),records=[];
  const clay=new T.MeshStandardMaterial({color:'#e7e2d7',roughness:.94,side:T.DoubleSide});
  let mode='houhai',selected='spring',style='material',loading=0;
  let revision=0;
  const queue=[],frustum=new T.Frustum(),matrix=new T.Matrix4();
  for(const info of landmarkIndex){
    const root=new T.Group();root.name=info.name;root.userData.landmarkId=info.id;
    root.position.set(info.x,Number.isFinite(info.base)?info.base:heightAt(info.x,info.z),info.z);
    const center=new T.Vector3(...info.center).add(root.position);
    const full={state:'idle',meshes:[],object:null},far={state:'idle',meshes:[],object:null};
    const record={info,root,full,far,useFull:false,sphere:new T.Sphere(center,info.radius),bands:[true,true,true]};
    groups.set(info.id,root);records.push(record);parent.add(root);
  }
  function show(r){
    if(r.full.object)r.full.object.visible=r.useFull||!r.far.object;
    if(r.far.object)r.far.object.visible=!r.useFull||!r.full.object;
  }
  async function load(job){
    const {record,stage,far}=job;
    stage.state='loading';loading++;
    try{
      const result=await loader.parseAsync(await readGlb(record.info.id,far),'');
      const object=result.scene;
      object.traverse(child=>{
        if(!child.isMesh)return;
        let source=child;
        while(source&&!Number.isInteger(source.userData.band))source=source.parent;
        const band=Math.max(0,Math.min(2,source?.userData.band??0));
        child.castShadow=!far&&band===0;child.receiveShadow=true;
        const material=child.material;
        for(const mat of Array.isArray(material)?material:[material]){
          if(mat.isMeshStandardMaterial){
            mat.envMap=environment;mat.envMapIntensity=far?.20:.65;
            if(mat.map){mat.map.anisotropy=far?2:4;mat.map.needsUpdate=true;}
            nightLighting?.bind(mat,record.info.id,record.info.height,far,record.info);
            mat.needsUpdate=true;
          }
        }
        child.userData.landmarkId=record.info.id;
        child.visible=record.bands[band];if(style==='clay')child.material=clay;
        stage.meshes.push({object:child,material,band});
      });
      if(!stage.meshes.length)throw new Error('模型为空');
      record.root.add(object);stage.object=object;stage.state='ready';show(record);revision++;
      if(typeof document!=='undefined'){
        document.documentElement.dataset.modelsReady=records.filter(r=>r.full.state==='ready').map(r=>r.info.id).join(',');
        document.documentElement.dataset.proxiesReady=records.filter(r=>r.far.state==='ready').map(r=>r.info.id).join(',');
      }
    }catch(error){
      stage.state='failed';console.error('地标载入失败',record.info.id,error);
      const message=element('map-status');if(message)message.textContent=record.info.name+'载入失败，可打开实景对照查看。';
    }finally{loading--;pump();redraw();}
  }
  function pump(){
    while(loading<2&&queue.length){
      const job=queue.shift();
      if((mode==='tower'&&(job.record.info.id!==selected||job.far))||!job.record.root.visible||(!job.far&&!job.record.useFull)){
        job.stage.state='idle';continue;
      }
      load(job);
    }
  }
  function request(record,far,first=false){
    if(!record)return;
    const stage=far?record.far:record.full;
    if(stage.state==='ready'||stage.state==='failed'||stage.state==='loading')return;
    if(stage.state==='queued'){
      if(!first)return;
      queue.splice(queue.findIndex(j=>j.stage===stage),1);
    }
    stage.state='queued';const job={record,stage,far};if(first)queue.unshift(job);else queue.push(job);
  }
  function setMode(next,id){
    mode=next;selected=id;
    for(const r of records)r.root.visible=mode!=='tower'||r.info.id===selected;
    if(mode==='tower'){const r=records.find(r=>r.info.id===selected);if(r){r.useFull=true;show(r);request(r,false,true);pump();}}
  }
  function setStyle(next){
    style=next;
    for(const r of records)for(const stage of [r.far,r.full])for(const m of stage.meshes)m.object.material=style==='clay'?clay:m.material;
  }
  function update(camera){
    if(!parent.visible)return;
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(matrix);
    const visible=records.filter(r=>r.root.visible&&frustum.intersectsSphere(r.sphere));
    visible.sort((a,b)=>camera.position.distanceToSquared(a.sphere.center)-camera.position.distanceToSquared(b.sphere.center));
    const vh=typeof window==='undefined'?900:Math.max(260,window.innerHeight);
    const focal=vh/(2*Math.tan(T.MathUtils.degToRad(camera.fov)*.5));
    for(const r of visible){
      const distance=camera.position.distanceTo(r.sphere.center);
      const px=2*r.info.radius*focal/Math.max(1,distance);
      const small=r.info.radius<80;
      const fullPixelThreshold=small?(r.useFull?26:32):(r.useFull?72:88);
      const nearRange=small?600:Math.min(1500,r.info.radius*2.4);
      const full=mode==='tower'||px>fullPixelThreshold||distance<nearRange;
      r.useFull=full;show(r);
      request(r,!full);
      const medium=px>(r.bands[1]?48:58);
      const fine=px>(r.bands[2]?175:200);
      if(medium!==r.bands[1]||fine!==r.bands[2]){
        r.bands=[true,medium,fine];
        for(const m of r.full.meshes)m.object.visible=r.bands[m.band];
      }
    }
    pump();
  }
  return {groups,setMode,setStyle,update,get revision(){return revision;}};
}
