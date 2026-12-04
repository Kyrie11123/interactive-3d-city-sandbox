import {districtRoutes,districtScoreGLSL,sampleDistrictLights} from '../district-light-score.js';

export const SHOW_DURATION=48;
export const showSections=[
  {id:'tide',title:'潮起钱塘',start:0,end:12},
  {id:'relay',title:'两岸应答',start:12,end:25},
  {id:'lanterns',title:'运河金灯',start:25,end:38},
  {id:'reunion',title:'万家合奏',start:38,end:48}
];
export const showTime=t=>((t%SHOW_DURATION)+SHOW_DURATION)%SHOW_DURATION;
const ease=(a,b,x)=>{const s=Math.max(0,Math.min(1,(x-a)/(b-a)));return s*s*(3-2*s);};

// Express Hangzhou in Shenzhen's carrier-front coordinates. Axis one follows
// the Qiantang from Binjiang to Xiasha; north of West Lake it bends toward
// the Grand Canal. The field is continuous across both banks and the suburbs.
export function hangzhouRoutes(x,z){
  const east=x+1055,south=z+1083,along=.826*east-.564*south,across=.564*east+.826*south;
  const bend=(east+6100)/6600,canal=ease(1800,8500,-south)*Math.exp(-bend*bend);
  return districtRoutes(along*.61+390*Math.sin(across*.00024)-canal*south*.21,
    across*.64+310*Math.sin(along*.00019)+canal*east*.13);
}
export function sampleHangzhouLights(route,seconds,out=[0,0,0,0]){
  const t=showTime(seconds);sampleDistrictLights(route,t,out);
  const finale=ease(36.5,39.2,t)*(1-ease(45.4,48,t));
  const crest=.5+.5*Math.cos(2*Math.PI*(t/3.-route[0]/3.8));
  const lift=1+finale*(.23+.70*crest*crest);
  const banks=.5+.5*Math.cos(2*Math.PI*(t/4.-route[1]/2.50));
  const canal=.5+.5*Math.cos(2*Math.PI*(t/6.+route[2]/2.95));
  out[0]*=lift*(.82+.54*banks);out[1]*=lift*(.80+.55*canal);
  out[2]*=lift*(.84+.58*(1.-banks));out[3]*=lift*(.97+.49*canal);
  const answer=ease(.17,.80,.5+.5*Math.cos(2*Math.PI*(t/6.+route[1]/.91+.16*Math.sin(route[2]*2.))));
  const violet=ease(10.7,14.1,t)*(1-ease(23.1,27.5,t)),amber=ease(23.1,27.5,t)*(1-ease(36.9,40.7,t));
  const alternate=(1-answer)*(.52*violet+.38*amber);
  out[1]*=.37+.63*answer;out[2]*=.62+.38*answer;out[3]*=1-amber*.58*(1-answer);
  out[0]+=alternate;out[3]+=(1-answer)*.25*(1-amber)*(.56+.44*canal);
  return out;
}
export function hangzhouChannels(x,z,t,out){return sampleHangzhouLights(hangzhouRoutes(x,z),t,out);}

export const cityScoreGLSL=`
  ${districtScoreGLSL}
  vec4 hzScore(vec2 point,float seconds){
    float t=mod(mod(seconds,48.)+48.,48.);
    vec2 land=point+vec2(1055.,1083.);
    float along=dot(land,vec2(.826,-.564)),across=dot(land,vec2(.564,.826));
    float zone=(land.x+6100.)/6600.;
    float canal=smoothstep(1800.,8500.,-land.y)*exp(-zone*zone);
    vec2 p=vec2(along*.61+390.*sin(across*.00024)-canal*land.y*.21,
      across*.64+310.*sin(along*.00019)+canal*land.x*.13);
    vec4 cue=nsDistrictChannels(p,t);
    float finale=smoothstep(36.5,39.2,t)*(1.-smoothstep(45.4,48.,t));
    float crest=.5+.5*cos(6.2831853*(t/3.-length(p)*.001/3.8));
    vec2 km=p*.001;
    float upstream=dot(km,vec2(.84,.39))+.33*sin(km.y*.64);
    float opposing=dot(km,vec2(-.54,.86))+.44*sin(km.x*.57);
    float banks=.5+.5*cos(6.2831853*(t/4.-upstream/2.50));
    float canalBeat=.5+.5*cos(6.2831853*(t/6.+opposing/2.95));
    cue*= (1.+finale*(.23+.70*crest*crest))*vec4(.82+.54*banks,.80+.55*canalBeat,.84+.58*(1.-banks),.97+.49*canalBeat);
    float answer=smoothstep(.17,.80,.5+.5*cos(6.2831853*(t/6.+upstream/.91+.16*sin(opposing*2.))));
    float violet=smoothstep(10.7,14.1,t)*(1.-smoothstep(23.1,27.5,t));
    float amber=smoothstep(23.1,27.5,t)*(1.-smoothstep(36.9,40.7,t));
    cue.y*=.37+.63*answer;cue.z*=.62+.38*answer;cue.w*=1.-amber*.58*(1.-answer);
    cue.x+=(1.-answer)*(.52*violet+.38*amber);cue.w+=(1.-answer)*.25*(1.-amber)*(.56+.44*canalBeat);
    return cue;
  }`;

export const cityColourGLSL=`
  vec3 hzDistrictColour(vec4 cue){return cue.x*vec3(.027,1.05,1.33)+cue.y*vec3(1.55,.13,.33)
    +cue.z*vec3(.46,.31,1.25)+cue.w*vec3(1.56,.70,.17);}`;
