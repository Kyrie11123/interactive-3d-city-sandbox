import {readBuildingRecords} from './building-records.js';
import {districtRoutes,sampleDistrictLights} from './district-light-score.js';
import {landmarkIndex} from './landmark-models.js';

// Light is clipped to mapped roofs (with courtyard holes). Sub-pixel blocks
// never become symbols or spread out onto a road, park or water surface.
export function createPlanBuildingLight(){
  const exclusions=JSON.parse(document.getElementById('landmark-exclusions')?.textContent||'[]');
  const excluded=new Set([...exclusions,...landmarkIndex.flatMap(info=>info.exclude)].map(id=>String(id).replace(/^way[:/]/,'w').replace(/^relation[:/]/,'r')));
  const cells=new Map(),size=240;
  for(const [id,x,n,,top,,kind,seed,,,coords,rings] of readBuildingRecords().rows){
    if(excluded.has(id))continue;
    const z=-n,tx=Math.floor(x/size),tz=Math.floor(z/size),key=tx+':'+tz;
    if(!cells.has(key)){
      const cx=(tx+.5)*size,cz=(tz+.5)*size;
      cells.set(key,{x:cx,z:cz,extent:0,route:districtRoutes(cx,cz),roofs:[null,null,null]});
    }
    const tile=cells.get(key);
    const family=top>520||kind===0?2:kind===1||kind===3||seed%3===0?1:0;
    const path=tile.roofs[family]??=new Path2D();
    for(const ring of rings){
      for(let j=0;j<ring.length;j++){
        const i=ring[j],px=x+coords[i*2]*.1,pz=z-coords[i*2+1]*.1;
        if(j===0)path.moveTo(px,pz);else path.lineTo(px,pz);
        tile.extent=Math.max(tile.extent,Math.abs(px-tile.x),Math.abs(pz-tile.z));
      }
      path.closePath();
    }
  }
  const weights=[0,0,0,0],strength=[.42,.68,.95];
  return (ctx,state,project,w,h,t)=>{
    if(!state.layers.buildings||state.style!=='material')return;
    const [ox,oy]=project(state.cx,state.cz),m=state.mpp,r=Math.hypot(w,h)*m;
    ctx.save();ctx.translate(ox,oy);ctx.rotate(-state.bearing);ctx.scale(1/m,1/m);ctx.translate(-state.cx,-state.cz);
    ctx.globalCompositeOperation='lighter';
    for(const tile of cells.values()){
      if(Math.abs(tile.x-state.cx)>r+tile.extent||Math.abs(tile.z-state.cz)>r+tile.extent)continue;
      const [sx,sy]=project(tile.x,tile.z),margin=tile.extent*1.42/m+2;
      if(sx< -margin||sy< -margin||sx>w+margin||sy>h+margin)continue;
      const [a,b,c,d]=sampleDistrictLights(tile.route,t,weights);
      const red=Math.min(246,26*a+195*b+107*c+217*d),green=Math.min(228,167*a+53*b+63*c+129*d),blue=Math.min(248,201*a+63*b+181*c+44*d);
      ctx.fillStyle=ctx.strokeStyle='rgb('+Math.round(red)+','+Math.round(green)+','+Math.round(blue)+')';
      for(let j=0;j<3;j++){
        const path=tile.roofs[j];if(!path)continue;
        ctx.globalAlpha=strength[j];ctx.fill(path,'evenodd');
        if(m<3.5){ctx.globalAlpha=strength[j]*.57;ctx.lineWidth=Math.min(m*.85,1.2);ctx.stroke(path);}
      }
    }
    ctx.restore();
  };
}
