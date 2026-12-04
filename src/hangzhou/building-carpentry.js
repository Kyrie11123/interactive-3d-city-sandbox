import * as T from 'three';

const v=(x,z)=>new T.Vector2(x,z);
function inside(q,ring){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a.y>q.y)!==(b.y>q.y)&&q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
  }
  return hit;
}
const between=(a,b,t)=>v(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
export function roofPlan(row){
  const {outer,area,arch,height,roof}=row;
  let span=0,ax=1,az=0;
  for(let i=0;i<outer.length;i++){const a=outer[i],b=outer[(i+1)%outer.length],d=a.distanceTo(b);
    if(d>span){span=d;ax=(b.x-a.x)/d;az=(b.y-a.y)/d;}}
  let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity;
  for(const p of outer){const a=ax*p.x+az*p.y,b=-az*p.x+ax*p.y;lo=Math.min(lo,a);hi=Math.max(hi,a);left=Math.min(left,b);right=Math.max(right,b);}
  if(right-left>hi-lo){const old=ax;ax=-az;az=old;const before=[lo,hi];lo=left;hi=right;left=-before[1];right=-before[0];}
  const short=right-left,long=hi-lo,materialRoof=arch.roofShape;
  const logical=(arch.id===11||arch.id===12||arch.id===5&&height<18);
  const pitch=/gabled|hipped|half-hipped|pitched|pyramidal/.test(materialRoof)||!materialRoof&&logical&&height<26&&short<=28&&row.area<1600;
  const rise=pitch&&area>long*short*.61&&row.rings.length===1?Math.min(short*.255,height*.24,4.4):0;
  const mid=(right+left)/2,midA=(lo+hi)/2;
  return {ax,az,long,short,mid,midA,rise,
    cross:p=>-az*p.x+ax*p.y-mid,
    elevation:p=>roof-(rise?rise*Math.min(1,Math.abs(-az*p.x+ax*p.y-mid)/(short*.5)):0)};
}
function clip(points,cross,sign){
  const result=[];let a=points.at(-1),da=cross(a)*sign;
  for(const b of points){const db=cross(b)*sign;
    if((da<0)!==(db<0))result.push(between(a,b,da/(da-db)));
    if(db>=0)result.push(b);a=b;da=db;}
  return result;
}
export function roofTriangles(row,indices,send){
  const flat=row.rings.flat(),s=row.roofForm;
  for(const ids of indices){
    const q=ids.map(i=>flat[i]);
    if(!s.rise){send(q);continue;}
    for(const side of [1,-1]){
      const poly=clip(q,s.cross,side);
      for(let t=1;t+1<poly.length;t++)send([poly[0],poly[t],poly[t+1]]);
    }
  }
}
export function facadeSetback(row,a,b,nx,nz){
  const width=a.distanceTo(b);
  if((row.type!==1&&row.type!==0)||row.arch.id>=11||row.height<12||width<13||width>160||row.roofForm.rise)return null;
  const align=Math.abs((b.x-a.x)*row.roofForm.ax+(b.y-a.y)*row.roofForm.az)/width;
  if(row.type===1&&(align<.76||width<row.roofForm.long*.24))return null;
  const office=row.type===0,depth=office?(row.arch.id===2?.68:.40):Math.min(1.36,width*.047);
  const start=office?.027:.13,u=between(a,b,start),v_=between(a,b,1-start);
  const inward=[u.clone().addScaledVector(v(-nx,-nz),depth),v_.clone().addScaledVector(v(-nx,-nz),depth)];
  if(!inward.every(p=>inside(p,row.outer)&&!row.rings.slice(1).some(r=>inside(p,r))))return null;
  return {u,v:v_,p:inward[0],q:inward[1],depth};
}

// All details stay inside their surveyed envelope; pockets carry recessed
// glazing, sill returns and rails, with open air between the individual floors.
export function craft(rows,emit){
  for(const row of rows){
    if(row.plan[0]===8||row.record.landmark)continue;
    const {outer,rings,roofForm:s,roof,height,floor,arch,seed}=row;
    const roofCentre=v(s.ax*s.midA-s.az*s.mid,s.az*s.midA+s.ax*s.mid);
    const frame=(q,u,w)=>[q.x+u*s.ax-w*s.az,q.y+u*s.az+w*s.ax];
    const as=(a,y)=>[a[0],y,a[1]],quad=(a,b,c,d,m)=>emit([a,b,c,a,c,d],m,row);
    function bar(a,b,c,d,lo,hi,mat,cap=mat){
      const base=[a,b,c,d],up=base.map(p=>as(p,hi));
      for(let i=0;i<4;i++){const j=(i+1)%4;quad(as(base[i],lo),as(base[j],lo),up[j],up[i],mat);}
      quad(up[0],up[1],up[2],up[3],cap);
    }
    function rooftop(u,w,hw,hd,y,h,m,cap=m){
      const pts=[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([a,b])=>frame(roofCentre,u+a,w+b));
      if(!pts.every(([x,z])=>inside(v(x,z),outer)&&!rings.slice(1).some(r=>inside(v(x,z),r))))return;
      bar(...pts,y,y+h,m,cap);
    }
    const cw=T.ShapeUtils.isClockWise(outer)?-1:1;
    for(let i=0;i<outer.length;i++){
      const a=outer[i],b=outer[(i+1)%outer.length],length=a.distanceTo(b);if(length<2)continue;
      const tx=(b.x-a.x)/length,tz=(b.y-a.y)/length,nx=cw*tz,nz=-cw*tx;
      const xy=(u,depth)=>[a.x+tx*u-nx*depth,a.y+tz*u-nz*depth];
      const strip=(l,r,near,far,bottom,top,mat,cap=mat)=>bar(xy(l,near),xy(r,near),xy(r,far),xy(l,far),bottom,top,mat,cap);
      const pocket=facadeSetback(row,a,b,nx,nz);
      if(pocket&&row.type===0){
        // Curtain wall is inset inside its actual cadastral footprint. The space
        // between it and the perimeter contains fins, stone piers or sunshades.
        const start=.028*length,end=length-start;
        if(arch.id!==3){
          const pitch=[5.8,3.1,7.25][arch.id],count=Math.max(2,Math.round((end-start)/pitch));
          for(let j=1;j<count;j++){
            const pos=start+(end-start)*j/count,half=arch.id===2?.39:arch.id===1?.095:.085;
            strip(pos-half,pos+half,.025,pocket.depth-.01,floor+.45,roof-.15,arch.id===2?6:2);
          }
        }
        if(arch.id===3||arch.id===2||arch.id===0){
          const interval=arch.pitch*(arch.id===3?1:arch.id===2?4:7);
          for(let y=floor+interval;y<roof-.5;y+=interval)
            strip(start,end,.035,pocket.depth-.015,y-(arch.id===3?.15:.29),y+.06,arch.id===2?6:0,2);
        }
      }else if(pocket){
        const run=length*.74,bays=Math.max(1,Math.round(run/5.8));
        for(let y=floor+arch.pitch;y<roof-.8;y+=arch.pitch){
          for(let k=0;k<bays;k++){
            const start=length*.13+k*run/bays+.27,end=length*.13+(k+1)*run/bays-.27;
            strip(start,end,.015,pocket.depth-.035,y-.17,y+.06,0);
            const glass=arch.id===4||arch.id===7;
            const lo=y+.08,hi=y+(glass?.99:.88);
            quad(as(xy(start+.07,.095),lo),as(xy(end-.07,.095),lo),as(xy(end-.07,.095),hi),as(xy(start+.07,.095),hi),glass?3:1);
            strip(start+.04,end-.04,.065,.125,hi,hi+.045,2);
          }
        }
      }else if(!s.rise&&height>=11&&length>7&&arch.id!==10&&arch.id!==14){
        // Put a real parapet on the roof instead of painting a thick roof line.
        const r=.24;
        if(inside(v(...xy(length*.5,r)),outer))strip(.12,length-.12,.05,r,roof,roof+.57,1,0);
      }
    }
    if(s.rise||row.area<95||s.short<5||height<7)continue;
    const w=Math.min(s.long*.27,13),d=Math.min(s.short*.20,6);
    if(row.type===0||row.type===2||row.type===5){
      rooftop(-s.long*.11,0,w,d,roof,1.95,4,0);
      for(const k of [-1,1])rooftop(-s.long*.11+k*w*.45,0,w*.28,d*.65,roof+1.95,.52,4,2);
      if(s.long>26)rooftop(s.long*.23,s.short*.06,Math.min(3.5,s.long*.08),d*.64,roof,1.45,1,0);
    }else if(row.type===3){
      const count=Math.min(5,Math.max(2,Math.floor(s.long/12)));
      for(let k=0;k<count;k++)rooftop(s.long*((k+.5)/count-.5)*.73,0,s.long/count*.27,s.short*.24,roof,.72,4,5);
    }else{
      rooftop(-s.long*.19,0,Math.min(w*.66,4.4),Math.min(d,3.3),roof,Math.min(2.4,height*.09),1,0);
      if(row.type===1&&s.long>20&&(seed%3!==0))rooftop(s.long*.19,0,Math.min(w*.55,3.7),Math.min(d,2.65),roof,.62,4,5);
    }
  }
}
export const hardwarePalette=['#d4cfc2','#a7a49a','#9aa7a6','#687f80','#81908e','#638d9d','#b9a88b'];
