import * as T from 'three';

// The eight mapped vertices alternate between each face midpoint and its
// corner. The main tower is registered to that outline at plaza level.
const pigment=hex=>new T.Color(hex).toArray().map(v=>Math.round(v*255));
const glass=pigment('#96b5be'),shadowGlass=pigment('#7996a4'),aluminium=pigment('#b7bdba'),cap=pigment('#97a4a9');
export function magnoliaTower(row,vertex,indices){
  if(row.b.id!=='w442978949')return false;
  const raw=row.b.rings[0],plan=Array.from({length:8},(_,k)=>new T.Vector2(raw[k*2],raw[k*2+1]));
  const middle=plan.reduce((p,q)=>p.add(q),new T.Vector2()).multiplyScalar(1/8);
  const N=84,h=row.h,main=.938,phase=(row.seed%997)/997;
  // A shallow undulating crown grows continuously out of the four concave
  // facades. Seven unequal steel leaves surround the central landing deck.
  const crests=[1,.87,.94,.81,.91,.84,.96];
  function crown(theta){
    const a=((theta*7+.22)%7+7)%7,i=Math.floor(a),u=a-i;
    const mix=u<.5?crests[i]:crests[(i+1)%7];
    return main+.012+(.05*mix-.012)*(.5+.5*Math.cos(u*2*Math.PI));
  }
  const peak=Math.max(...Array.from({length:N},(_,i)=>crown(i/N)));
  function contour(i,y,outset=0){
    const side=(i%N)/N*4,k=Math.floor(side),s=side-k;
    const a=plan[(k*2+1)%8],m=plan[(k*2+2)%8],b=plan[(k*2+3)%8],t=y/h;
    const midX=.5*(a.x+b.x),midZ=.5*(a.y+b.y);
    const square=4*s*(1-s);
    const x=(1-s)*a.x+s*b.x+square*(m.x-midX),z=(1-s)*a.y+s*b.y+square*(m.y-midZ);
    const vx=x-middle.x,vz=z-middle.y,len=Math.hypot(vx,vz);
    const rounding=Math.exp(-Math.pow(Math.min(s,1-s)/.065,2))*.75;
    const taper=.007*t+.058*t**2.3;
    const concavity=(.25+3.75*t*t)*square;
    const radius=1-taper+(outset-rounding-concavity)/len;
    return [middle.x+vx*radius,row.base+y,middle.y+vz*radius];
  }
  function quad(p,paint,kind,us,vs,width){
    const n=new T.Vector3().fromArray(p[1]).sub(new T.Vector3().fromArray(p[0]))
      .cross(new T.Vector3().fromArray(p[2]).sub(new T.Vector3().fromArray(p[0]))).normalize();
    if(n.x*(p[0][0]-middle.x)+n.z*(p[0][2]-middle.y)<0)n.negate();
    if(kind===1&&Math.abs(n.y)>.7&&n.y<0)n.negate();
    const style=[0,phase,h,width];
    const ids=p.map((a,i)=>vertex(...a,n.x,n.y,n.z,paint,us[i],vs[i],kind,style));
    indices.push(ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]);
  }
  // The metallic horizontal shelves cantilever from every curtain-wall floor.
  function band(i,low,high,topA=high,topB=high,outset=0,paint=glass,kind=0){
    const a=contour(i,low,outset),b=contour(i+1,low,outset),c=contour(i+1,topB,outset),d=contour(i,topA,outset);
    const u0=(i%(N/4))*2.8,u1=u0+2.8;
    quad([a,b,c,d],paint,kind,[u0,u1,u1,u0],[low,low,topB,topA],60);
  }
  for(let i=0;i<N;i++){
    const topA=h*crown(i/N)/peak,topB=h*crown((i+1)/N)/peak;
    const crA=contour(i,topA),crB=contour(i+1,topB);
    for(let f=0;f<66;f++){
      const a=h*main*f/66,b=h*main*(f+1)/66;
      band(i,a,b,b,b,0,(i+2)%21<5?shadowGlass:glass);
      if(f>0)band(i,a-.18,a+.16,a+.16,a+.16,.29,aluminium,1);
    }
    band(i,h*main,topA,topA,topB,0,shadowGlass);
    const inner=(v,y,scale)=>[middle.x+(v[0]-middle.x)*scale,row.base+y,middle.y+(v[2]-middle.y)*scale];
    const innerA=inner(crA,topA-.18,.978),innerB=inner(crB,topB-.18,.978);
    quad([crA,crB,innerB,innerA],aluminium,1,[0,2,2,0],[topA,topB,topB,topA],60);
    const deck=h*.943;
    const a=inner(crA,deck,.86),b=inner(crB,deck,.86);
    quad([innerA,innerB,b,a],cap,1,[0,2,2,0],[topA,topB,deck,deck],60);
    const tip=[middle.x,row.base+deck,middle.y];
    quad([a,b,tip,tip],cap,1,[0,1,.5,.5],[deck,deck,deck,deck],60);
  }
  return true;
}
