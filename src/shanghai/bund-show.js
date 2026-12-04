export const showChapters=[
  [0,'金岸启幕'],[11,'浦江蓝潮'],[23,'霓虹对岸'],[36,'万窗合奏']
];
export function chapterAt(t){return showChapters.findLast(([start])=>t>=start)?.[1]||showChapters[0][1];}
export function planLamp(x,z,t){
  const blend=(a,b,x)=>{const n=Math.max(0,Math.min(1,(x-a)/(b-a)));return n*n*(3-2*n);};
  const front=p=>{const n=p-Math.floor(p);return blend(.035,.18,n)*(1-blend(.30,.72,n));};
  const blue=blend(8.8,13,t)*(1-blend(20.7,25,t)),pink=blend(20.7,25,t)*(1-blend(33.7,38,t)),finale=blend(33.7,38,t)*(1-blend(45.4,48,t));
  const river=z*.0009-x*.00038+.22*Math.sin(z*.00107),cross=x*.00084+z*.00038+.25*Math.sin(z*.00073);
  const up=front(t/4-river/1.70+.13),across=front(t/3-cross/2.25+.34);
  const echo=front(t/4+river/1.64-.18*cross+.51),radius=Math.hypot((x*.001-.3)*.88,(z*.001+.2)*1.09);
  const ring=front(t/3-radius/2.13+.23),returning=front(t/3+radius/2.45+.34),opening=1-blue-pink-finale;
  const cyan=blue*(.085+1.36*across)+pink*.65*echo+opening*.26*(1-up)*across+finale*(.10+.97*ring);
  const gold=opening*(.22+1.40*up)+blue*.42*(1-across)*echo+pink*.24*(1-up)*across+finale*(.11+1.36*returning);
  const rose=pink*(.11+1.26*up)+opening*.09*echo,jade=blue*.48*echo+finale*.48*(1-returning);
  return 'rgb('+Math.round(43+gold*100+rose*110)+','+Math.round(47+gold*57+cyan*78+jade*76)+','+Math.round(59+rose*49+cyan*95+jade*37)+')';
}

// The wave travels in metres along the river, across to the historic bank,
// then out along two separate citywide axes. The head, wash and trailing
// window bands are resolved on real facades by the fixtures below.
export const scoreGLSL=`
float shFront(float x){
  float phase=fract(x);
  return smoothstep(.035,.18,phase)*(1.-smoothstep(.30,.72,phase));
}
vec4 shShow(vec2 metres,float seconds){
  float t=mod(seconds,48.);vec2 p=metres*.001;
  float river=p.y*.90-p.x*.38+.22*sin(p.y*1.07);
  float crossRiver=p.x*.84+p.y*.38+.25*sin(p.y*.73);
  float radial=length((p-vec2(.3,-.2))*vec2(.88,1.09));
  float blue=smoothstep(8.8,13.,t)*(1.-smoothstep(20.7,25.,t));
  float rose=smoothstep(20.7,25.,t)*(1.-smoothstep(33.7,38.,t));
  float finale=smoothstep(33.7,38.,t)*(1.-smoothstep(45.4,48.,t));
  float gold=1.-blue-rose-finale;
  float upstream=shFront(t/4.-river/1.70+.13);
  float across=shFront(t/3.-crossRiver/2.25+.34);
  float echo=shFront(t/4.+river/1.64-.18*crossRiver+.51);
  float ring=shFront(t/3.-radial/2.13+.23),returning=shFront(t/3.+radial/2.45+.34);
  return vec4(blue*(.085+1.36*across)+rose*.65*echo+gold*.26*(1.-upstream)*across+finale*(.10+.97*ring),
              gold*(.22+1.40*upstream)+blue*.42*(1.-across)*echo+rose*.24*(1.-upstream)*across+finale*(.11+1.36*returning),
              rose*(.11+1.26*upstream)+gold*.09*echo,
              blue*.48*echo+finale*.48*(1.-returning));
}
vec3 shLight(vec4 q){
  return q.x*vec3(.038,.61,1.45)+q.y*vec3(1.52,.61,.13)+q.z*vec3(1.32,.085,.43)+q.w*vec3(.04,.99,.60);
}
`;
export const fixtureGLSL=`
float shCircuit(float f,float seed,vec2 p,float seconds){
  float fixture=fract(seed*31.217+.37),load=1.;
  if(f<.5)load=mix(.39,1.16,smoothstep(.20,.76,fixture));
  else if(f<1.5)load=mix(.058,.81,smoothstep(.28,.86,fixture));
  else if(f>3.5&&f<5.5)load=mix(.046,.62,smoothstep(.31,.88,fixture));
  else load=mix(.47,1.,fixture);
  float relay=shFront(seconds/4.-p.x*.00105-p.y*.00067+.16*sin(p.y*.00107)+.11*fixture);
  return load*mix(.13,1.,relay);
}
float shFitting(float d,float width,float pixel){
  return 1.-smoothstep(max(0.,width-pixel*.48),width+max(.11,pixel*.55),d);
}
vec3 shExterior(float f,float seed,vec2 uv,float len,float height,vec3 world,float pane,float seconds,vec4 cue){
  vec3 light=shLight(cue);float h=clamp(uv.y/max(height,.01),0.,1.),x=uv.x/max(len,1.);
  float variant=mod(floor(seed*997.),5.),dy=max(.10,fwidth(uv.y)),dx=max(.10,fwidth(uv.x));
  float eave=shFitting(abs(height-uv.y-.5),.60,dy);
  float corner=shFitting(min(uv.x,max(len-uv.x,0.)),.65,dx);
  float pitch=3.4+step(2.5,f)*.60;
  float rail=bBand((uv.y-.58)/(pitch*(2.+mod(variant,3.))),.13,dy/(pitch*(2.+mod(variant,3.))));
  float ribs=bBand((uv.x+.6)/(6.2+variant*1.72),.13,dx/(6.2+variant*1.72));
  float path=world.x*.00048+world.z*.00029;
  float rise=shFront(seconds*.25-h*1.28-path),passage=shFront(seconds/4.-path-x*.66-h*.20);
  float lamp;
  if(f<.5){
    float screen=shFront(seconds/6.-h*1.24+x*.64-path);
    if(variant<1.)lamp=ribs*(.31+1.18*rise)+corner*.51+rail*.25;
    else if(variant<2.)lamp=pane*(.13+screen*.98)+ribs*.19+corner*.43;
    else if(variant<3.)lamp=rail*(.43+1.39*rise)+pane*.14*screen+corner*.49;
    else if(variant<4.)lamp=shFitting(abs(x-.30-.18*sin(h*5.+seconds*.52-path)),.12,fwidth(x))*(.26+1.22*pane)+ribs*.23;
    else lamp=(corner*.88+rail*.22)*(.58+1.18*passage)+pane*.50*screen;
    lamp+=eave*.68+.23*smoothstep(.87,.97,h)*rise;
  }else if(f<1.5){
    float stairs=shFitting(abs(uv.x-len*mix(.19,.76,seed)),1.36,dx);
    lamp=stairs*(.28+.92*rise)+rail*(.19+.54*passage)+eave*(.54+.35*seed)+pane*.13*rise;
    light=mix(light,vec3(1.38,.79,.33)*dot(cue,vec4(.68,.78,.58,.67)),.33+.46*step(2.,variant));
  }else if(f>5.5){
    float columns=bBand(uv.x/(5.4+variant),.25,dx/(5.4+variant));
    float sill=bBand((uv.y-.20)/5.1,.13,dy/5.1);
    float angle=.5+.5*cos(6.28*(x*2.-seconds/6.-path));
    lamp=(eave*.97+sill*.58+columns*(.19+.52*(1.-h)))*(.50+1.07*passage)+.22*angle;
    light=mix(vec3(1.42,.71,.27)*dot(cue,vec4(.64,.90,.68,.55)),light,.23);
  }else if(f>3.5&&f<4.5){
    lamp=eave*.73+corner*.23+rail*.22+pane*.27*passage;
    light=mix(light,vec3(1.20,.54,.20)*dot(cue,vec4(.67,.85,.66,.63)),.55);
  }else if(f>4.5){
    float clerestory=smoothstep(.50,.71,h)*(1.-smoothstep(.83,.97,h));
    lamp=eave*.84+clerestory*(.27+.77*passage)+corner*.21;
  }else{
    float shop=1.-smoothstep(4.,8.,uv.y);
    lamp=eave*.91+shop*pane*(.18+.66*passage)+ribs*(.33+.70*rise)+rail*.29;
  }
  return light*lamp*(.82+.36*seed)*shCircuit(f,seed,world.xz,seconds);
}
`;
