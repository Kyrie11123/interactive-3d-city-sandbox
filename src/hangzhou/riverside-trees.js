import * as T from 'three';

// Metre-normalised specimens. Scale X/Z by the recorded crown radius and Y by
// measured/inferred height. Forks and terminal sprays grow from shared joints.
export function riversideTree(species,lod,variant){
  const p=[],colors=[],uv=[],foliar=[],index=[];
  let seed=32681+1237*variant+997*species;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const v=(x,y,z)=>new T.Vector3(x,y,z),tau=Math.PI*2;
  const conifer=species===1||species===4,pine=species===4;
  const bark=new T.Color(['#827664','#866952','#71714d','#857768','#75644a'][species]);
  const green=new T.Color(['#405939','#55724a','#778348','#5e7139','#455f48'][species]);
  const top=new T.Color(['#91a55e','#9ba96a','#b9b96c','#b3a459','#829568'][species]);
  const origin=rnd()*tau,leanX=(rnd()-.5)*.155,leanZ=(rnd()-.5)*.17;
  const trunk=t=>v(leanX*t+.036*Math.sin(t*5+origin)*t,t,leanZ*t+.035*Math.cos(t*3.1+origin)*t);
  function vertex(q,c,tag=0,u=0,w=0){
    const n=p.length/3;p.push(q.x,q.y,q.z);colors.push(c.r,c.g,c.b);uv.push(u,w);foliar.push(tag);return n;
  }
  function wood(start,end,r1,r2){
    const direction=end.clone().sub(start).normalize(),a=v(0,0,1).cross(direction).normalize(),b=direction.clone().cross(a);
    const sides=lod===0?6:4,first=p.length/3;
    for(let j=0;j<2;j++)for(let k=0;k<sides;k++){
      const angle=tau*k/sides,r=j?r2:r1;
      const color=bark.clone().multiplyScalar(.84+.18*Math.cos(angle+origin));
      vertex((j?end:start).clone().addScaledVector(a,r*Math.cos(angle)).addScaledVector(b,r*Math.sin(angle)),color);
    }
    for(let k=0;k<sides;k++){const i=first+k,j=first+(k+1)%sides;index.push(i,j,i+sides,j,j+sides,i+sides);}
  }
  function spray(start,end,width,angle,shade){
    const middle=start.clone().lerp(end,.52);middle.y+=width*.23;
    const axis=end.clone().sub(start).normalize(),horizontal=v(Math.sin(angle),.35,Math.cos(angle));
    const side=horizontal.addScaledVector(axis,-horizontal.dot(axis)).normalize().multiplyScalar(width);
    const first=p.length/3,tag=conifer?5:2;
    for(const [q,w,t] of [[start,.62,0],[middle,1,.52],[end,.57,1]]){
      vertex(q.clone().addScaledVector(side,-w),shade,tag,0,t);
      vertex(q.clone().addScaledVector(side,w),shade,tag,1,t);
    }
    index.push(first,first+1,first+2,first+2,first+1,first+3,first+2,first+3,first+4,first+4,first+3,first+5);
  }
  // Interior shadowed leaf mass. Irregular patches close gaps between sprays
  // without making the silhouette into a stack of lathed disks.
  function patch(at,rx,ry,rz,shade){
    const i0=p.length/3,a0=tau*rnd(),ring=lod===0?9:6,mid=lod===2?2:3;
    for(let j=0;j<=mid;j++)for(let k=0;k<ring;k++){
      const a=k/ring*tau+a0+.31*(j%2),h=j/mid,b=Math.PI*(h-.5);
      const rough=.78+.28*rnd()+.12*Math.cos(3*a+.8*j);
      const rr=Math.cos(b)*rough,midY=ry*Math.sin(b)*(1+.11*Math.cos(a*2.3+j));
      const pigment=shade.clone().multiplyScalar(.59+.38*h+.13*rnd());
      vertex(at.clone().add(v(rx*Math.cos(a)*rr,midY,rz*Math.sin(a)*rr)),pigment,1);
    }
    for(let j=0;j<mid;j++)for(let k=0;k<ring;k++){const a=i0+j*ring+k,b=i0+j*ring+(k+1)%ring;
      if(j)index.push(a,a+ring,b);if(j+1<mid)index.push(b,a+ring,b+ring);}
  }
  const terminal=conifer?1:.58,levels=lod===2?3:6;
  for(let j=0;j<levels;j++){
    const a=j/levels*terminal,b=(j+1)/levels*terminal;
    wood(trunk(a),trunk(b),(.056-a*.044)*.76,(.056-b*.044)*.76);
  }
  if(conifer){
    const branches=lod===0?45:lod===1?31:14;
    for(let i=0;i<branches;i++){
      const t=(i+.22+.45*rnd())/branches,y=(pine?.28:.14)+(pine?.68:.82)*t;
      const a=origin+i*2.39996+(rnd()-.5)*.72,dx=Math.cos(a),dz=Math.sin(a);
      const radius=(.82+.22*rnd())*Math.pow(1-t,.59)*(pine?(i%6===0?1.14:.91):1);
      const base=trunk(y),shoulder=base.clone().add(v(dx*radius*.43,-.055*(1-t),dz*radius*.43));
      const end=base.clone().add(v(dx*radius,(pine?.05:.11)*(1-t)+.009,dz*radius));
      if(lod<2){wood(base,shoulder,.017*(1-t)+.005,.008);wood(shoulder,end,.008,.002);}
      const light=green.clone().lerp(top,.15+.46*t+.18*rnd());
      if(lod===2||i%2===0){
        const at=shoulder.clone().lerp(end,.28);
        patch(at,radius*(lod===2?.63:.30),.058+.065*(1-t),radius*(lod===2?.59:.30),light);
      }
      if(lod<2)for(let k=1;k<=(lod===0?6:3);k++){
        const f=k/(lod===0?7:4),root=shoulder.clone().lerp(end,f*.95),spread=(1-f*.69)*radius*.32+.02;
        for(const s of [-1,1]){
          const tip=root.clone().add(v(dx*spread*.49-dz*s*spread,.036+spread*(pine?.15:.36),dz*spread*.49+dx*s*spread));
          spray(root,tip,spread*.49+.014,a+s*.9,light);
        }
      }
    }
  }else{
    const limbs=lod===2?6:8;
    for(let i=0;i<limbs;i++){
      const a=origin+2.39996*i+(rnd()-.5)*.54,u=i/(limbs-1);
      const dx=Math.cos(a),dz=Math.sin(a),radius=(.49+.43*rnd())*(1-.4*u);
      const y=.23+.28*u+rnd()*.055,start=trunk(y);
      const joint=start.clone().add(v(dx*radius*.29,.11+.09*rnd(),dz*radius*.29));
      const end=start.clone().add(v(dx*radius,.31+.12*rnd()+.09*u,dz*radius));
      wood(start,joint,.045-.018*u,.026);wood(joint,end,.028,.011);
      const forks=lod===0?4:lod===1?3:1;
      for(let k=0;k<forks;k++){
        const angle=a+(k%2?-1:1)*(.48+.73*rnd()),reach=(.12+.12*rnd())*(lod===2?1.2:1);
        const anchor=joint.clone().lerp(end,.42+.52*k/forks);
        const crown=anchor.clone().add(v(Math.cos(angle)*reach,.10+.10*rnd(),Math.sin(angle)*reach));
        const tone=green.clone().lerp(top,.20+.31*u+.26*rnd());
        if(lod<2)wood(anchor,crown,.015,.004);
        patch(crown,.13+.15*rnd()+(lod===2?.2:0),.10+.09*rnd(),.15+.15*rnd()+(lod===2?.15:0),tone);
        if(lod<2)for(let j=0;j<(lod===0?9:4);j++){
          const facing=angle+2.4*j,spread=.11+.10*rnd(),lift=(rnd()-.28)*.16;
          const sx=Math.cos(facing),sz=Math.sin(facing);
          const point=crown.clone().add(v(sx*spread*.73,lift,sz*spread*.73));
          const tip=point.clone().add(v(sx*spread,.06+lift*.52,sz*spread));
          spray(point,tip,.105+.055*rnd(),facing+1.12,tone);
        }
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('foliar',new T.Float32BufferAttribute(foliar,1));geo.setIndex(index);geo.computeVertexNormals();return geo;
}

// Feathered deciduous-conifer sprays; transparent space between individual
// needles remains visible at pedestrian distance. Colour comes from vertex light.
export function needleStrokes(){
  const strokes=[];
  function rachis(x0,y0,x1,y1,len){
    strokes.push(['#9c9c83',1.95,[x0,y0,x1,y1]]);
    const dx=x1-x0,dy=y1-y0,l=Math.hypot(dx,dy),nx=-dy/l,ny=dx/l;
    for(let j=2;j<27;j++)for(const s of [-1,1]){
      const f=(j+(s>0?.27:0))/28,w=len*(.25+.74*Math.sin(Math.pow(f,.83)*Math.PI))*(.92+.1*Math.cos(j*2+s));
      const x=x0+f*dx,y=y0+f*dy,forward=3+w*.31;
      strokes.push([(j+s)%3===0?'#cbd1b9':'#a4b699',2.7,[x,y,x+nx*s*w*.64+dx/l*forward*.32,y+ny*s*w*.64+dy/l*forward*.32,x+nx*s*w+dx/l*forward,y+ny*s*w+dy/l*forward]]);
    }
  }
  rachis(96,255,100,4,17);
  for(let i=0;i<5;i++)for(const s of [-1,1]){const y=235-i*37;
    rachis(96+i*.7,y,98+s*(67-i*8),(y-79+i*3)+(s>0?4:0),14-i*1.4);}
  return strokes;
}
export function needleSprig(){
  const c=document.createElement('canvas');c.width=192;c.height=256;
  const ctx=c.getContext('2d');ctx.lineCap='round';
  for(const [color,width,points] of needleStrokes()){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...points.slice(0,2));
    if(points.length===4)ctx.lineTo(...points.slice(2));else ctx.quadraticCurveTo(...points.slice(2));
    ctx.stroke();
  }
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
