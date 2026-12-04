const tau=2*Math.PI;
const noise=i=>{const a=Math.sin(i*127.1+14.7)*43296.315;return a-Math.floor(a);};
export function makeMember(index,flock){
  const key=flock*211+index*17+1,rank=Math.floor((index+1)/2);
  const side=index===0?0:(index%2===1?-1:1);
  const split=rank>=5&&flock%3===0;
  return {
    trailing:rank*(6.9+2.7*noise(key))+(split?8:0),
    across:side*(rank*(2.4+.95*noise(key+1))+(split?2:0)),
    rise:(noise(key+2)-.5)*8, phase:noise(key+3)*tau,
    cadence:2.3+noise(key+4)*1.2, glide:noise(key+5)*tau,
    scale:.83+noise(key+6)*.26, featherTone:noise(key+7)
  };
}
// Periodic Catmull interpolation keeps the flight tangent continuous at every
// waypoint. Return coordinates, unit heading, climb and horizontal curvature.
function pathAt(route,d,out){
  const points=route.points,n=points.length,u=d/route.step;
  const i=Math.floor(u),f=u-i,j=(i%n+n)%n;
  const a=points[(j+n-1)%n],b=points[j],c=points[(j+1)%n],e=points[(j+2)%n];
  let ddx=0,ddz=0;
  for(let k=0;k<3;k++){
    const m=(c[k]-a[k])*.5,q=a[k]-2.5*b[k]+2*c[k]-.5*e[k],v=(e[k]-a[k])*.5+1.5*(b[k]-c[k]);
    out[k]=b[k]+f*(m+f*(q+f*v));out[k+3]=m+f*(2*q+3*f*v);
    if(k===0)ddx=2*q+6*f*v;
    if(k===2)ddz=2*q+6*f*v;
  }
  const h=Math.max(.01,Math.hypot(out[3],out[5]));
  out[6]=(out[5]*ddx-out[3]*ddz)/(h*h*h);
  out[3]/=h;out[4]/=h;out[5]/=h;
}
export function birdPose(route,bird,t,out){
  pathAt(route,route.start+t*route.speed-route.direction*bird.trailing,out);
  out[3]*=route.direction;out[4]*=route.direction;out[5]*=route.direction;
  const drift=Math.sin(t*.41+bird.phase)+.52*Math.sin(t*.67+bird.glide);
  const spread=bird.across*(1+.075*Math.sin(t*.16+route.phase))+1.45*drift;
  out[0]+=out[5]*spread;out[2]-=out[3]*spread;
  out[1]+=bird.rise+Math.sin(t*.54+bird.phase)*.82;
  out[6]=Math.max(-.62,Math.min(.62,out[6]*route.direction*route.speed*route.speed/9.81))+.055*drift;
  return out;
}
