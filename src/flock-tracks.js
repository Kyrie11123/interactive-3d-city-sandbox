import {makeMember} from './flock-motion.js';
export {birdPose} from './flock-motion.js';
import routes from './flock-paths.json';

// Speed is metres per second, phase is distance along an arc-length sampled
// flyway. Individual birds follow that bend independently, including the tail.
const specs=[
  ['lake',16,13.2,.385,1],['lake',9,-11.8,.64,0],
  ['bay',21,15.8,.095,0],['bay',12,13.6,.66,1],
  ['marsh',19,14,.22,1],['river',13,14.7,.16,1],
  ['reservoir',18,13.4,.37,1],['shekou',17,16,.19,0],
  ['estuary',20,15.4,.31,0],['qianhai',14,14.5,.25,0]
];
export const flyways=specs.map(([id,count,speed,start,egret],i)=>{
  const path=routes[id],points=path.points,length=points.length*path.step;
  const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  for(const p of points)for(let k=0;k<3;k++){low[k]=Math.min(low[k],p[k]);high[k]=Math.max(high[k],p[k]);}
  const center=low.map((v,k)=>(v+high[k])*.5);
  const radius=Math.max(...points.map(p=>Math.hypot(...p.map((v,k)=>v-center[k]))))+60;
  return {points,length,step:path.step,id,center,radius,egret,speed,direction:Math.sign(speed),start:start*length,phase:i*1.17,
    birds:Array.from({length:count},(_,j)=>makeMember(j,i))};
});

