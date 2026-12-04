import * as T from 'three';
import {boxes,contains,highland} from './mountain-terrain.js';

// Terrain tiles share their outer vertices and get a short skirt where LODs meet.
// The local foundation lines follow the small historic footprints on sloping terrain.
export function terrainTiles(extent,material,sample,sites){
  const [xmin,zmin,xmax,zmax]=extent,tiles=[],group=new T.Group();
  const tileSize=1200;
  function meshGeometry(t,step){
    const {x,z,w,h}=t;
    function axis(start,length,extra){
      const count=Math.ceil(length/step),coords=Array.from({length:count+1},(_,i)=>start+length*i/count);
      coords.push(...extra.filter(v=>v>start&&v<start+length));coords.sort((a,b)=>a-b);
      return coords.filter((v,i)=>!i||v-coords[i-1]>.05||i===coords.length-1);
    }
    const xs=axis(x,w,t.linesX),zs=axis(z,h,t.linesZ),nx=xs.length,nz=zs.length;
    const positions=[],normals=[],indices=[];
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const px=xs[i],pz=zs[j];
      positions.push(px,sample(px,pz),pz);
      const n=new T.Vector3(sample(px-12,pz)-sample(px+12,pz),24,sample(px,pz-12)-sample(px,pz+12)).normalize();normals.push(n.x,n.y,n.z);
      const a=j*nx+i;if(i<nx-1&&j<nz-1&&(!t.cuts.length||!t.cuts.some(b=>contains(b,(px+xs[i+1])*.5,(pz+zs[j+1])*.5))))indices.push(a,a+nx,a+1,a+1,a+nx,a+nx+1);
    }
    const edges=[Array.from({length:nx},(_,i)=>i),Array.from({length:nx},(_,i)=>(nz-1)*nx+i),
      Array.from({length:nz},(_,j)=>nx*j),Array.from({length:nz},(_,j)=>nx*j+nx-1)];
    for(const edge of edges){
      const start=positions.length/3;
      for(const [i,k] of edge.entries()){
        positions.push(positions[k*3],positions[k*3+1]-Math.max(14,step*.55),positions[k*3+2]);normals.push(0,1,0);
        if(i)indices.push(edge[i-1],k,start+i,start+i,start+i-1,edge[i-1]);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setIndex(indices);g.computeBoundingSphere();return g;
  }
  for(let z=zmin;z<zmax;z+=tileSize)for(let x=xmin;x<xmax;x+=tileSize){
    const w=Math.min(tileSize,xmax-x),h=Math.min(tileSize,zmax-z),t={x,z,w,h,cx:x+w/2,cz:z+h/2};
    t.cuts=boxes.filter(b=>x<b[2]&&x+w>b[0]&&z<b[3]&&z+h>b[1]);
    t.highland=highland(t.cx,t.cz)||[[x,z],[x+w,z],[x,z+h],[x+w,z+h]].some(p=>highland(...p));
    t.linesX=[];t.linesZ=[];
    for(const site of sites){
      if(!site.heritage||site.id==='santan')continue;
      const [a,b,c,d]=site.envelope;
      if(a>x+w+7||c<x-7||b>z+h+7||d<z-7)continue;
      for(let v=a-6;v<=c+6;v+=3)t.linesX.push(v);
      for(let v=b-6;v<=d+6;v+=3)t.linesZ.push(v);
      for(const p of site.footprint){t.linesX.push(p.x);t.linesZ.push(p.y);}
    }
    t.permanent=sites.some(s=>!s.heritage&&x-340<s.x&&s.x<x+w+340&&z-340<s.z&&s.z<z+h+340);
    t.baseStep=t.permanent?20:t.highland?50:100;
    t.base=meshGeometry(t,t.baseStep);t.obj=new T.Mesh(t.base,material);t.obj.userData.groundSurface=true;t.detail=t.baseStep;group.add(t.obj);tiles.push(t);
  }
  group.name='杭州 · 分块近远景地形';
  let previous=new T.Vector3(Infinity,0,0);
  function update(eye){
    if(previous.distanceToSquared(eye)<180*180)return;previous.copy(eye);
    for(const t of tiles){
      if(t.permanent)continue;
      const dx=Math.max(0,Math.abs(eye.x-t.cx)-t.w*.5),dz=Math.max(0,Math.abs(eye.z-t.cz)-t.h*.5);
      const d=Math.hypot(dx,dz,eye.y*.66);
      const step=t.highland&&d<1400?12.5:t.highland&&d<7700?25:d<2400?20:d<5600?50:t.baseStep;if(step===t.detail)continue;
      if(t.obj.geometry!==t.base)t.obj.geometry.dispose();
      t.obj.geometry=step===t.baseStep?t.base:meshGeometry(t,step);t.detail=step;
    }
  }
  return {mesh:group,update};
}

export function coverImage(g){
  if(!g.cover)return null;
  const d=g.cover;
  if(!d.bytes)d.bytes=Uint8Array.from(atob(d.data),s=>s.charCodeAt(0));
  return d;
}
