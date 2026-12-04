import {flyways,birdPose} from './flock-tracks.js';

// Cartographic silhouettes are legible at park scale; on the district map
// they reduce to small moving formations whose spacing follows the projection.
const pose=new Float64Array(7);
export function drawPlanFlocks(ctx,state,project,w,h,t){
  if(state.view==='tower'||state.mpp>80)return;
  const night=state.light==='night',far=state.mpp>4;
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle=night?'rgba(192,205,213,.74)':state.light==='dusk'?'rgba(227,222,209,.84)':'rgba(57,72,74,.82)';
  for(const flock of flyways){
    const center=project(flock.center[0],flock.center[2]),extent=flock.radius/state.mpp+10;
    if(center[0]<-extent||center[1]<-extent||center[0]>w+extent||center[1]>h+extent)continue;
    const stride=far?Math.min(6,Math.ceil(state.mpp/4)):1;
    for(let j=0;j<flock.birds.length;j+=stride){
      const bird=flock.birds[j];birdPose(flock,bird,t,pose);
      const [x,y]=project(pose[0],pose[2]);
      if(x<-5||y<-5||x>w+5||y>h+5)continue;
      const heading=Math.atan2(pose[5],pose[3])-state.bearing;
      const span=Math.min(4.7,Math.max(.64,1.65/state.mpp))*bird.scale;
      const bend=.38+.19*Math.sin(t*bird.cadence*6.28+bird.phase);
      const sx=Math.cos(heading)*span,sy=Math.sin(heading)*span;
      ctx.lineWidth=Math.max(.52,span*.32);
      ctx.beginPath();ctx.moveTo(x-sy-.39*sx,y+sx-.39*sy);
      ctx.quadraticCurveTo(x-.50*sy+bend*sx,y+.50*sx+bend*sy,x,y);
      ctx.quadraticCurveTo(x+.50*sy+bend*sx,y-.50*sx+bend*sy,x+sy-.39*sx,y-sx-.39*sy);ctx.stroke();
    }
  }
  ctx.restore();
}
