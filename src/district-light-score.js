// Local map coordinates are east / south, in metres. The carrier fronts span
// kilometres. Their wakes and each facade's fixtures are evaluated separately.
export function districtRoutes(x,z){
  const east=x*.001,south=z*.001;
  const radius=Math.hypot(east,south);
  return [radius,east*.84+south*.39+.33*Math.sin(south*.64),
    -east*.54+south*.86+.44*Math.sin(east*.57),east*.91-south*.29+.30*Math.sin(south*.91)];
}

function ease(lo,hi,x){
  const v=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));
  return v*v*(3-2*v);
}
function front(phase){
  const wave=phase-Math.floor(phase);
  // The broad tail leaves an illuminated district behind a sharp advancing edge.
  return ease(.03,.20,wave)*(1-ease(.24,.87,wave));
}
export function sampleDistrictLights(route,t,out=[0,0,0,0]){
  const coral=ease(10.7,14.1,t)*(1-ease(23.1,27.5,t));
  const copper=ease(23.1,27.5,t)*(1-ease(36.9,40.7,t));
  const reunion=ease(36.9,40.7,t)*(1-ease(45.1,48,t));
  const tide=1-coral-copper-reunion;
  const [radius,eastward,opposing,diagonal]=route;
  // Sixteen opening fronts in one 48 s loop ensure a seamless wrap even at a pause.
  const offshore=front(t/3-radius/3.80+.16);
  const aurora=front(t*.235-eastward/3.25+.08);
  const violet=front(t*.210-opposing/4.42+.58);
  const gold=front(t*.272-diagonal/4.10+.28);
  const returning=front(t*.30+radius/3.35+.19);
  out[0]=tide*(.060+.94*offshore)+reunion*(.080+.72*returning);
  out[1]=coral*(.045+.92*aurora);
  out[2]=coral*(.048+.72*violet)+tide*.13*(1-offshore);
  out[3]=copper*(.072+1.04*gold)+reunion*(.14+.86*(1-returning));
  return out;
}
export function districtChannels(x,z,t){return sampleDistrictLights(districtRoutes(x,z),t);}

// Evaluated per vertex, never per room/pixel. Interpolation is in world space
// on the actual sides and roofs, so nearby buildings share a visible wavefront.
export const districtScoreGLSL=`
float nsDistrictFront(float phase){
  float x=fract(phase);
  return smoothstep(.03,.20,x)*(1.-smoothstep(.24,.87,x));
}
vec4 nsDistrictChannels(vec2 metres,float t){
  vec2 p=metres*.001;
  float radius=length(p);
  float eastward=dot(p,vec2(.84,.39))+.33*sin(p.y*.64);
  float opposing=dot(p,vec2(-.54,.86))+.44*sin(p.x*.57);
  float diagonal=dot(p,vec2(.91,-.29))+.30*sin(p.y*.91);
  float coral=smoothstep(10.7,14.1,t)*(1.-smoothstep(23.1,27.5,t));
  float copper=smoothstep(23.1,27.5,t)*(1.-smoothstep(36.9,40.7,t));
  float reunion=smoothstep(36.9,40.7,t)*(1.-smoothstep(45.1,48.,t));
  float tide=1.-coral-copper-reunion;
  float offshore=nsDistrictFront(t/3.-radius/3.80+.16);
  float aurora=nsDistrictFront(t*.235-eastward/3.25+.08);
  float violet=nsDistrictFront(t*.210-opposing/4.42+.58);
  float gold=nsDistrictFront(t*.272-diagonal/4.10+.28);
  float returning=nsDistrictFront(t*.30+radius/3.35+.19);
  return vec4(tide*(.060+.94*offshore)+reunion*(.080+.72*returning),
    coral*(.045+.92*aurora),coral*(.048+.72*violet)+tide*.13*(1.-offshore),
    copper*(.072+1.04*gold)+reunion*(.14+.86*(1.-returning)));
}
`;
