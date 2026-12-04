import roofRings from './landmark-plans.json';
import {districtRoutes,sampleDistrictLights} from './district-light-score.js';

export function createNightPlan(overview,places){
  const traces=[];
  for(const [index,line] of (overview.roads||[]).entries()){
    if(line.length<2)continue;
    const length=[0];
    for(let i=1;i<line.length;i++)length.push(length[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
    if(length.at(-1)<90)continue;
    const xs=line.map(p=>p[0]),zs=line.map(p=>p[1]);
    traces.push({line,length,index,bounds:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)]});
  }
  const anchors=new Map(places.map(p=>[p.id,p]));
  const roofs=Object.entries(roofRings).map(([id,rings])=>{
    const place=anchors.get(id),path=new Path2D();
    for(const ring of rings){
      ring.forEach(([x,z],i)=>i?path.lineTo(x,z):path.moveTo(x,z));path.closePath();
    }
    return {place,path,route:districtRoutes(place.x,place.z)};
  });
  const weights=[0,0,0,0];
  return (ctx,state,project,w,h,t)=>{
    const mpp=state.mpp,r=Math.hypot(w,h)*mpp*.62;
    ctx.save();ctx.globalCompositeOperation='lighter';
    if(state.layers.roads)for(const road of traces){
      const {index,length,line,bounds:[x0,z0,x1,z1]}=road;
      if(x1<state.cx-r||x0>state.cx+r||z1<state.cz-r||z0>state.cz+r)continue;
      const end=length.at(-1),spacing=Math.max(245,40*mpp);
      const passes=Math.max(1,Math.round(12*48/spacing));
      for(let d=((t/48*passes*spacing+index*47)%spacing);d<end;d+=spacing){
        let lo=0,hi=line.length-1;
        while(hi-lo>1){const k=(hi+lo)>>1;if(length[k]<d)lo=k;else hi=k;}
        const f=(d-length[lo])/Math.max(.1,length[hi]-length[lo]);
        const [a,b]=[line[lo],line[hi]],x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f;
        const [u,v]=project(x,z);
        if(u<0||v<0||u>w||v>h)continue;
        ctx.fillStyle=index%4?'#dcb879':'#dc865d';ctx.fillRect(u,v,Math.max(1,2.8/mpp),1.5);
      }
    }
    if(state.layers.landmarks&&state.style==='material')for(const {place,path,route} of roofs){
      const [x,y]=project(place.x,place.z),margin=360/mpp;
      if(x< -margin||x>w+margin||y< -margin||y>h+margin)continue;
      const [a,b,c,d]=sampleDistrictLights(route,t,weights);
      const red=Math.min(255,29*a+217*b+115*c+238*d),green=Math.min(240,180*a+69*b+88*c+150*d),blue=Math.min(255,215*a+71*b+199*c+58*d);
      ctx.save();ctx.translate(x,y);ctx.rotate(-state.bearing);ctx.scale(1/mpp,1/mpp);
      ctx.fillStyle=ctx.strokeStyle='rgb('+Math.round(red)+','+Math.round(green)+','+Math.round(blue)+')';
      ctx.globalAlpha=.71;ctx.fill(path,'evenodd');ctx.lineWidth=Math.min(mpp*1.3,3);ctx.stroke(path);ctx.restore();
    }
    if(state.layers.landmarks&&state.style==='material')for(const id of ['spring','stadium','tencent']){
      const p=anchors.get(id);if(!p)continue;
      const [x,y]=project(p.x,p.z),scale=Math.min(1.2,1/mpp);
      if(x< -260||x>w+260||y< -260||y>h+260)continue;
      ctx.save();ctx.translate(x,y);ctx.rotate(-state.bearing);
      ctx.lineCap='round';ctx.shadowBlur=4;
      if(id==='spring'){
        const pass=t<13?t/13:t>=38?(48-t)/10:0;
        const az=pass*Math.PI*3,r=Math.max(6,32*scale);
        ctx.strokeStyle=ctx.shadowColor='#80e6ed';ctx.globalAlpha=.25+.72*Math.sin(Math.PI*pass);
        ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(0,0,r,az,az+1.7);ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,r,az+Math.PI,az+Math.PI+1.7);ctx.stroke();
      }else if(id==='stadium'){
        const u=Math.max(0,Math.min(1,(t-12)/15));
        ctx.rotate(-.22);ctx.strokeStyle=ctx.shadowColor='#ec91a3';ctx.lineWidth=2;
        ctx.globalAlpha=.18+.8*Math.sin(Math.PI*u);
        for(const sign of [-1,1]){const angle=sign*u*Math.PI*1.9;ctx.beginPath();ctx.ellipse(0,0,Math.max(9,198*scale),Math.max(4,80*scale),0,angle-.45,angle+.45);ctx.stroke();}
      }else{
        const u=Math.max(0,Math.min(.9999,(t-25)/13)),cross=u*3%1;
        ctx.rotate(.35);ctx.strokeStyle=ctx.shadowColor='#f9ae69';ctx.globalAlpha=.19+.78*Math.sin(Math.PI*u);
        ctx.lineWidth=2;const span=Math.max(7,31*scale),v=(Math.floor(u*3)-1)*4;
        ctx.beginPath();ctx.moveTo(-span+span*1.55*cross,v);ctx.lineTo(-span*.57+span*1.55*cross,v);ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  };
}
