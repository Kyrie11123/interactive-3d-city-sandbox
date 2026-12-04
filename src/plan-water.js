// Cartographic wind ripples, clipped to the same OSM shorelines as the base map.
// The moving texture is anchored in map space, including during zoom and rotation.
function glints(ctx,salt,sea){
  const tile=document.createElement('canvas');tile.width=tile.height=512;
  const ink=tile.getContext('2d');
  let seed=salt;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  ink.lineCap='round';
  for(let j=0;j<(sea?74:115);j++){
    const x=random()*512,y=random()*512,len=(sea?17:8)+random()*(sea?64:27);
    const bend=(random()-.35)*(sea?19:5),alpha=.25+random()*.48;
    ink.strokeStyle='rgba(201,239,237,'+alpha+')';ink.lineWidth=.85+random()*(sea?2.4:1.2);
    for(const dx of [-512,0,512])for(const dy of [-512,0,512]){
      ink.beginPath();ink.moveTo(x+dx,y+dy);ink.quadraticCurveTo(x+dx+len*.45,y+dy+bend,x+dx+len,y+dy+len*.085);ink.stroke();
    }
  }
  return ctx.createPattern(tile,'repeat');
}
export function createPlanWater(ctx,lakes,sea,farWater){
  const small=glints(ctx,2134,false),swell=glints(ctx,8063,true);
  const lakeCrests=document.createElement('canvas');lakeCrests.width=lakeCrests.height=512;
  const pen=lakeCrests.getContext('2d');pen.lineCap='round';
  // Each group has a curved nose and two progressively shorter trailing
  // crests. Break up the lines at the ends, as in the perspective view.
  for(const [x,y,length,angle] of [[44,66,78,-.54],[241,173,97,-.65],[408,62,61,-.49],[137,324,82,-.59],[385,434,93,-.70]]){
    for(const dx of [-512,0,512])for(const dy of [-512,0,512]){
      pen.save();pen.translate(x+dx,y+dy);pen.rotate(angle);
      for(let line=0;line<3;line++){
        const extent=length*(1-line*.20),offset=line*13;
        const shine=pen.createLinearGradient(0,0,extent,0);
        shine.addColorStop(0,'rgba(186,230,226,0)');shine.addColorStop(.42,'rgba(194,235,232,'+(.75-line*.16)+')');
        shine.addColorStop(1,'rgba(186,230,226,0)');
        pen.strokeStyle=shine;pen.lineWidth=3.6-line*.7;
        pen.beginPath();pen.moveTo(0,offset);pen.bezierCurveTo(extent*.27,offset-6,extent*.63,offset+10,extent,offset+5);pen.stroke();
      }
      pen.restore();
    }
  }
  const lakeSets=ctx.createPattern(lakeCrests,'repeat');
  return (state,anchorX,anchorY,width,height,t)=>{
    const m=state.mpp;
    if(m>20||!state.layers.water)return;
    const reach=Math.hypot(width,height)*m;
    ctx.save();ctx.translate(anchorX,anchorY);ctx.rotate(-state.bearing);
    ctx.scale(1/m,1/m);ctx.translate(-state.cx,-state.cz);
    function ink(path,brush,metres,shiftX,shiftY,alpha,rule='nonzero'){
      ctx.save();ctx.clip(path,rule);
      brush.setTransform(new DOMMatrix().translate(shiftX,shiftY).scale(metres));
      ctx.globalAlpha=alpha;ctx.fillStyle=brush;ctx.fillRect(state.cx-reach,state.cz-reach,reach*2,reach*2);ctx.restore();
    }
    const scale=Math.max(.45,m*.60),light=state.light==='night'?.68:1;
    const lake=state.mpp<10?lakes:farWater;
    ink(lake,small,scale,t*1.65,t*.93,.35*light);
    ink(lake,lakeSets,scale*1.28,t*3.2,t*1.8,(.43+.16*Math.sin(t*.26))*light);
    ink(sea,small,scale*1.35,-t*1.1,t*.8,.38*light,'evenodd');
    const set=Math.pow(.5+.5*Math.sin(t*.34-.7),3);
    ink(sea,swell,scale*1.52,-t*4.1,t*1.2,(.16+.52*set)*light,'evenodd');
    ctx.restore();
  };
}
