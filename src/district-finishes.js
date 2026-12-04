import * as T from 'three';

// Pair the wall system with the corresponding roof finish. Keep adjacent phases
// of an estate related; a change of street or building use can change materials.
const finishes={
  glass:[['#397184','#688085'],['#5e8d8b','#6e8180'],['#3b536a','#677888'],['#a3abb4','#889098'],['#89775f','#8f8a7a'],['#587d8f','#78888a']],
  housing:[['#decaa7','#958f84'],['#c58873','#695f59'],['#e0dace','#9b968d'],['#a6adb3','#6e757f'],['#b09270','#796c64'],['#d4b3a4','#7e7470'],['#b9c2b0','#6f7772']],
  shops:[['#d1b58a','#8d7e6c'],['#a57b63','#766e62'],['#9bada8','#737f81'],['#d8d1c0','#939285'],['#b7937e','#806e68']],
  campus:[['#b27460','#886d60'],['#cca581','#93816e'],['#d3d3be','#939e92'],['#aab5ac','#738782'],['#cfb9a2','#877c70']],
  brick:[['#a7644c','#68574e'],['#b88665','#776154'],['#8c6859','#515a5b'],['#c59d83','#796e64'],['#ab7d69','#755c56']],
  industry:[['#7294a0','#60899b'],['#a7aaa2','#818f8c'],['#b0aaa4','#a56f63'],['#8fadb0','#6d8d92'],['#c4bda7','#909d96']],
  stone:[['#d3c2a4','#806e60'],['#b9b1a0','#858077'],['#c1a990','#806f67'],['#e1d4bd','#8e8370'],['#a99c91','#726966']],
  plaster:[['#e3dfcc','#585e5b'],['#d6d4c5','#646865'],['#c4bfa9','#545851'],['#e6dacc','#5b5b59']],
};
const families=Object.keys(finishes);
export function districtFinish(family,x,z,seed){
  const options=finishes[families[family]],column=Math.floor(x/130),row=Math.floor(z/150);
  const block=Math.imul(column,1597334677)^Math.imul(row,3812015801);
  const parcel=(block^(block>>>16))>>>0;
  // Most properties on a block share its main material. Other buildings form
  // the second phase of the estate, or a separately developed infill parcel.
  const lot=(seed>>>15)%9;
  return options[(parcel%options.length+(lot<4?0:lot<6?1:(seed>>>8)%options.length))%options.length];
}
const materials={
  brick:'#aa725b',bricks:'#aa725b',glass:'#568699',granite:'#aba395',stone:'#c5b49a',
  sandstone:'#c8ad85',concrete:'#b6afa3',plaster:'#d9cfb5',metal:'#929fa4',steel:'#91a3ac',wood:'#90725d'
};
export function mappedFinish(value){return materials[String(value||'').trim().toLowerCase().split(';')[0]];}

// Read only pixels well inside large footprints. A ten-metre observation can
// inform the roof but does not provide the colour of a vertical wall.
export function roofObservation(geo){
  if(!geo?.orthophoto||typeof document==='undefined')return null;
  const im=geo.orthophoto,c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
  const width=c.width,height=c.height,buf=ctx.getImageData(0,0,width,height).data,[x0,z0,x1,z1]=geo.bounds;
  const dx=(x1-x0)/width,dz=(z1-z0)/height;
  const color=new T.Color();
  c.width=1;c.height=1;
  function inside(ring,x,z){
    let result=false;
    for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
      if((ring[i+1]>z)!==(ring[j+1]>z)&&x<(ring[j]-ring[i])*(z-ring[i+1])/(ring[j+1]-ring[i+1])+ring[i])result=!result;
    }return result;
  }
  return function sample(record,x,z,bounds,base){
    if(record.roofColour||!record.rings||bounds[2]-bounds[0]<dx*2.4||bounds[3]-bounds[1]<dz*2.4)return base;
    const samples=[];
    for(const [sx,sz] of [[0,0],[-1,0],[1,0],[0,-1],[0,1]]){
      const px=Math.floor((x-x0)/dx)+sx,py=Math.floor((z-z0)/dz)+sz;
      if(px<0||px>=width||py<0||py>=height)continue;
      const wx=x0+(px+.5)*dx,wz=z0+(py+.5)*dz;
      if(![[-.39,-.39],[.39,-.39],[-.39,.39],[.39,.39]].every(([ox,oz])=>inside(record.rings[0],wx+ox*dx,wz+oz*dz)))continue;
      if(record.rings.slice(1).some(r=>inside(r,wx,wz)))continue;
      const k=(py*width+px)*4,r=buf[k],g=buf[k+1],b=buf[k+2];
      if(r+g+b<140||g>r*1.18&&g>b*1.21)continue;
      samples.push([r,g,b]);
    }
    if(samples.length<2)return base;
    const mid=[0,1,2].map(i=>samples.map(p=>p[i]).sort((a,b)=>a-b)[samples.length>>1]/255);
    color.setRGB(mid[0],mid[1],mid[2],T.SRGBColorSpace);
    return base.clone().lerp(color,.58);
  };
}

// Mid-scale elements survive aerial minification where a full-storey window is
// subpixel. Colour, reflectance and occlusion follow their architectural use.
export const streetElevationGLSL=`
vec3 streetElevation(vec3 paint,vec3 tint,vec2 uv,float height,float faceWidth,float kind,float seed,vec3 n,vec3 p,float pane){
  float glass=1.-step(.5,abs(kind)),res=1.-step(.5,abs(kind-1.));
  float stone=1.-step(.5,abs(kind-2.)),brick=1.-step(.5,abs(kind-7.));
  float factory=1.-step(.5,abs(kind-3.)),civic=1.-step(.5,abs(kind-6.));
  float h=clamp(uv.y/max(2.,height),0.,1.),bay=uv.x/(5.9+mod(seed,5.)*.85);
  float module=bBand(bay+.11,.26,fwidth(bay)),ribbon=bBand((uv.y+1.2)/12.4,.083,fwidth(uv.y/12.4));
  float base=1.-smoothstep(3.3,6.1,uv.y),parapet=smoothstep(.91,.979,h);
  float edge=min(max(0.,uv.x),max(0.,faceWidth-uv.x));
  float side=1.-smoothstep(1.,3.+fwidth(uv.x),edge);
  vec3 core=paint;
  if(glass>.5){
    vec3 ray=reflect(normalize(p-cameraPosition),n);
    float horizon=smoothstep(-.11,.17,ray.y+h*.37-.32+.11*sin(ray.x*9.+ray.z*7.));
    vec3 glazing=mix(tint*vec3(.23,.35,.44)+vec3(.006,.017,.023),
      tint*vec3(.71,.88,1.)+vec3(.037,.064,.082),horizon);
    float fins=bBand(bay*.55,.084,fwidth(bay*.55));
    core=mix(core,glazing,pane*.69);
    core=mix(core,tint*.84+vec3(.067,.066,.051),fins*.57+ribbon*.15);
    core*=.95+.07*module;
  }else if(stone>.5||brick>.5||civic>.5){
    float course=bBand(uv.y/(stone>.5?4.8:3.15)+.032,.095,fwidth(uv.y)/(stone>.5?4.8:3.15));
    float pier=bBand(bay+.19,.11,fwidth(bay));
    vec3 cream=stone>.5?tint*1.20+.046:mix(tint,vec3(.58,.45,.31),.27);
    core=mix(core,cream,pier*(.55+.35*(1.-base))*(1.-.3*pane));
    core*=1.-.27*course;core+=cream*(.089*ribbon+.13*parapet);
    core=mix(core,core*.59+.015,base*.53);
  }else if(res>.5){
    float living=bBand(bay*.59,.46,fwidth(bay*.59)),slab=bBand(uv.y/3.12+.08,.13,fwidth(uv.y/3.12));
    core*=1.-living*(.22+.20*slab);
    core=mix(core,tint*.70+vec3(.13,.119,.097),slab*.46*(1.-living*.40));
    core=mix(core,tint*.41+vec3(.022,.018,.014),base*.56);
    core=mix(core,tint*1.13,side*.16+parapet*.18);
  }else if(factory>.5){
    float clerestory=smoothstep(.52,.62,h)*(1.-smoothstep(.82,.89,h));
    core=mix(core,vec3(.062,.116,.141),clerestory*(.42+.27*module));
    core*=.88+.12*ribbon;
  }else{
    float shop=base*(1.-bBand(bay,.16,fwidth(bay)));
    core=mix(core,vec3(.052,.082,.081),shop*.59);core+=tint*ribbon*.10;
  }
  return core;
}`;
