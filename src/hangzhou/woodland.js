import * as T from 'three';
import {canopyStand} from '../forest-geometry.js';
import {canopyAtlas,onHillside} from './canopy-atlas.js';

// Summarise only planted woodland. Urban rows, wetland reeds and lake-edge
// willows retain their individual geometry. Both scales use the actual stands.
export function woodlandCanopies(geo,view,count,heightAt,group,material,removed,uniforms){
  const cover=geo.cover,mask=cover.bytes||Uint8Array.from(atob(cover.data),c=>c.charCodeAt(0));
  const [x0,z0,x1,z1]=geo.bounds,byTree=new Int32Array(count).fill(-1),fineMap=new Map(),fine=[];
  const broad=new Map(),fineSize=34,macroSize=102;
  const relief=canopyAtlas(geo,heightAt,group,uniforms,view,count,removed);
  const key=(i,j)=>i*65536+j;
  function box(){return {x0:Infinity,z0:Infinity,x1:-Infinity,z1:-Infinity,h:0,xs:0,zs:0,n:0};}
  function point(s,x,z,r,h){
    s.x0=Math.min(s.x0,x-r);s.z0=Math.min(s.z0,z-r);s.x1=Math.max(s.x1,x+r);s.z1=Math.max(s.z1,z+r);
    s.h=Math.max(s.h,h);s.xs+=x;s.zs+=z;s.n++;
  }
  for(let id=0;id<count;id++){
    if(removed.has(id))continue;
    const at=id*8,sp=view.getUint8(at+6);if(sp!==0&&sp!==3&&sp!==4)continue;
    const x=view.getInt16(at,true),z=view.getInt16(at+2,true);
    const col=Math.min(cover.nx-1,Math.max(0,Math.floor((x-x0)/(x1-x0)*cover.nx)));
    const row=Math.min(cover.nz-1,Math.max(0,Math.floor((z-z0)/(z1-z0)*cover.nz)));
    if(mask[row*cover.nx+col]!==10)continue;
    if(relief&&onHillside(x,z)){byTree[id]=-2;continue;}
    const index=key(Math.floor((x-x0)/fineSize),Math.floor((z-z0)/fineSize));
    let s=fineMap.get(index);
    if(!s){s=box();s.id=fine.length;s.seed=view.getUint8(at+7);fineMap.set(index,s);fine.push(s);}
    point(s,x,z,view.getUint8(at+5)*.1,view.getUint8(at+4)*.1);byTree[id]=s.id;
  }
  function locate(s){
    s.x=s.xs/s.n;s.z=s.zs/s.n;s.y=heightAt(s.x,s.z);
    s.dx=(heightAt(s.x+12,s.z)-heightAt(s.x-12,s.z))/24;
    s.dz=(heightAt(s.x,s.z+12)-heightAt(s.x,s.z-12))/24;
    s.rx=(s.x1-s.x0)*.53;s.rz=(s.z1-s.z0)*.53;
  }
  for(const s of fine){
    if(s.n<3)continue;
    locate(s);
    const tile=key(Math.floor((s.x-x0)/macroSize),Math.floor((s.z-z0)/macroSize));
    let c=broad.get(tile);if(!c){c=box();c.members=[];c.seed=s.seed;broad.set(tile,c);}
    c.members.push(s);
    c.x0=Math.min(c.x0,s.x0);c.x1=Math.max(c.x1,s.x1);c.z0=Math.min(c.z0,s.z0);c.z1=Math.max(c.z1,s.z1);
    c.h=Math.max(s.h,c.h);c.xs+=s.xs;c.zs+=s.zs;c.n+=s.n;
  }
  for(const c of broad.values())locate(c);
  const replaced=new Uint8Array(fine.length),clusters=[],matrix=new T.Matrix4(),direction=new T.Vector3(),tint=new T.Color();
  for(let i=0;i<8;i++){
    const m=new T.InstancedMesh(canopyStand(T,i,i<4?9:28),material,i<4?4200:900);
    m.name='顺坡混交林冠';m.count=0;m.frustumCulled=false;m.userData.forestStand=true;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);clusters.push(m);group.add(m);
  }
  function emit(s){
    const m=clusters[(s.members?4:0)+s.seed%4];if(m.count>=m.instanceMatrix.count)return false;
    const a=s.seed*.02464,sin=Math.sin(a),cos=Math.cos(a),rx=s.rx,rz=s.rz;
    matrix.set(rx*cos,0,-rx*sin,s.x, s.dx*rx*cos+s.dz*rz*sin,s.h*.84,-s.dx*rx*sin+s.dz*rz*cos,s.y-.4,
      rz*sin,0,rz*cos,s.z, 0,0,0,1);
    const i=m.count++;m.setMatrixAt(i,matrix);
    tint.setRGB(.48+(s.seed%23)*.007,.51+(s.seed%37)*.005,.44+(s.seed%17)*.008);m.setColorAt(i,tint);return true;
  }
  return {
    replaces(id,eye){const k=byTree[id];
      if(k===-2){const i=id*8,d=Math.hypot(view.getInt16(i,true)-eye.x,view.getInt16(i+2,true)-eye.z);
        return d>900;}
      return k>=0&&replaced[k]===1;},
    update(eye,camera){
      replaced.fill(0);for(const m of clusters)m.count=0;
      camera.getWorldDirection(direction);
      const eligible=[];
      for(const c of broad.values()){
        const dx=c.x-eye.x,dz=c.z-eye.z,dy=c.y-eye.y,d=Math.hypot(dx,dz,dy);
        if(d>8200||d>300&&dx*direction.x+dz*direction.z+dy*direction.y<d*.55-130)continue;
        eligible.push([d,c]);
      }
      eligible.sort((a,b)=>a[0]-b[0]);
      for(const [d,c] of eligible){
        if(d>3250&&c.members.length>=5&&emit(c)){for(const s of c.members)replaced[s.id]=1;continue;}
        for(const s of c.members){
          if(d<685&&Math.hypot(s.x-eye.x,s.z-eye.z,s.y-eye.y)<595)continue;
          if(emit(s))replaced[s.id]=1;
        }
      }
      for(const m of clusters){m.visible=m.count>0;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
    }
  };
}
