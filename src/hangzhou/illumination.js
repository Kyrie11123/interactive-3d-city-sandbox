import * as T from 'three';
import {cityScoreGLSL,cityColourGLSL} from './city-show.js';

// Shared antialiasing for real glazing and room apertures.
export const riverScore = `
  float hzBand(float x,float duty){
    float w=clamp(fwidth(x),.018,5.),a=x-.5*w,b=x+.5*w;
    return clamp(((floor(b)-floor(a))*duty+min(fract(b),duty)-min(fract(a),duty))/w,0.,1.);
  }
  float hzRand(vec2 p){
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);
  }
  float hzPulse(float t,float spread){
    float x=fract(t+.5)-.5;return exp(-x*x/(spread*spread));
  }
  float hzOccupied(vec2 panes,vec2 grouping,vec2 address,float chance){
    vec2 p=panes/grouping,dx=max(fwidth(p),vec2(.008)),f=fract(p),i=floor(p);
    vec2 interp=smoothstep(vec2(.5)-min(dx,vec2(.98))*.5,vec2(.5)+min(dx,vec2(.98))*.5,f);
    float a=step(1.-chance,hzRand(i+address)),b=step(1.-chance,hzRand(i+vec2(1.,0.)+address));
    float c=step(1.-chance,hzRand(i+vec2(0.,1.)+address)),d=step(1.-chance,hzRand(i+1.+address));
    return mix(mix(mix(a,b,interp.x),mix(c,d,interp.x),interp.y),chance,smoothstep(.48,2.,max(dx.x,dx.y)));
  }`;

// Energy comes from actual glazing, mullions, eaves or roof petals. Paved
// plazas, field turf, seating and line markings keep their PBR material.
export function attachLandmarkLight(material,info,uniforms){
  if(!material.isMeshStandardMaterial)return;
  if(info.heritage){lightHistoricFabric(material,info,uniforms);return;}
  const name=material.name,role=name.startsWith('GLASS_')?1:name.startsWith('FINS_')?2:name.startsWith('TRIM_')?3:name.startsWith('SKIN_')?4:0;
  const site=['sun','moon','civic','raffles','lotus','tennis','gate'].indexOf(info.id);
  const hotelBand=/客房|连续窗带/.test(name),atrium=/中庭/.test(name),lowerPodium=/裙房|裙楼|门厅/.test(name);
  material.envMapIntensity=site===0?1.68:role===1?1.04:role===2?.88:.69;
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    Object.assign(shader.uniforms,{hzNight:uniforms.night,hzTime:uniforms.showSeconds||uniforms.seconds,hzSite:{value:site},hzRole:{value:role},
      hzHotelBand:{value:+hotelBand},hzAtrium:{value:+atrium},hzPodium:{value:+lowerPodium},hzLocation:{value:new T.Vector3(info.x,info.y,info.z)},hzHeight:{value:Math.max(5,info.height)}});
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 hzWorld;varying vec4 hzCue;uniform float hzNight,hzTime;
      ${cityScoreGLSL}`)
      .replace('#include <project_vertex>','#include <project_vertex>\nhzWorld=(modelMatrix*vec4(transformed,1.)).xyz;hzCue=hzNight>.5?hzScore(hzWorld.xz,hzTime):vec4(0.);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 hzWorld;varying vec4 hzCue;uniform float hzNight,hzTime,hzSite,hzRole,hzHotelBand,hzAtrium,hzPodium,hzHeight;uniform vec3 hzLocation;
      ${riverScore}
      ${cityColourGLSL}`).replace('#include <opaque_fragment>',`
      if(hzNight<.5&&hzSite<.5&&hzAtrium>.5){
        float level=clamp((hzWorld.y-hzLocation.y)/hzHeight,0.,1.);
        outgoingLight*=mix(vec3(.57,.55,.51),vec3(.98,.97,.94),smoothstep(.16,.86,level));
      }
      if(hzNight>.5&&hzRole>.5){
        vec3 loc=hzWorld-hzLocation;
        float h=clamp(loc.y/hzHeight,0.,1.),az=atan(loc.z,loc.x)/6.2831853+.5;
        vec3 norm=normalize(cross(dFdx(hzWorld),dFdy(hzWorld)));
        float wall=1.-smoothstep(.45,.94,abs(norm.y));
        float along=abs(norm.x)>abs(norm.z)?loc.z:loc.x;
        vec2 panes=vec2(along/2.85,loc.y/4.12);
        float glass=1.-step(.4,abs(hzRole-1.)),fin=1.-step(.4,abs(hzRole-2.)),trim=1.-step(.4,abs(hzRole-3.));
        float skin=1.-step(.4,abs(hzRole-4.));
        outgoingLight*=hzSite<.5?.86:mix(.46,.77,wall);
        vec2 adr=vec2(hzSite*19.,floor(dot(norm.xz,vec2(8.,12.))));
        float openings=hzBand(panes.x+.11,.67)*hzBand(panes.y+.05,.54)*wall;
        float suites=hzOccupied(panes,vec2(5.,1.),adr,.28)*(.43+.57*hzOccupied(panes,vec2(2.,1.),adr+31.,.64));
        vec3 lamp=vec3(1.13,.57,.20),moonlight=vec3(.25,.48,.61);
        vec3 cue=hzDistrictColour(hzCue);
        if(hzSite<.5){
          // Champagne titanium is a continuous reflective surface. A warm
          // architectural wash grazes it from the plaza; only glazing transmits.
          float beam=.5+.5*cos(az*18.85+.6);
          float graze=.023+.038*pow(beam,4.)+.025*pow(1.-h,2.);
          outgoingLight+=vec3(.85,.42,.105)*(skin*graze+fin*(.018+.018*beam)+trim*.066);
          float shell=smoothstep(.14,.26,h),flood=max(0.,dot(norm,normalize(vec3(-.68,.44,.58))));
          float shoulder=pow(max(0.,dot(reflect(-normalize(cameraPosition-hzWorld),norm),normalize(vec3(-.62,.15,.78)))),6.);
          outgoingLight+=skin*shell*vec3(1.05,.56,.16)*(.045+.23*flood+.19*shoulder);
          float floorGlow=hzHotelBand>.5?.041+.38*hzOccupied(panes,vec2(1.85,1.),vec2(83.,17.),.48):
            (h<.27?.055+.32*hzOccupied(panes,vec2(3.,2.),vec2(37.,3.),.59):.026+.10*suites);
          if(hzAtrium>.5){
            // The vertical atrium is one bronze curtain wall across storeys.
            // Reflect a continuous night-sky/shore gradient; suites belong
            // exclusively to the horizontal guest-room ribbons on either side.
            vec3 reflectedRay=reflect(-normalize(cameraPosition-hzWorld),norm);
            float horizon=exp(-abs(reflectedRay.y-.06)*5.7),sky=.5+.5*reflectedRay.y;
            float panel=hzBand(loc.y/3.5,.96)*hzBand(az*88.,.96);
            outgoingLight=outgoingLight*vec3(.63,.67,.71)*.72+
              vec3(.78,.50,.235)*(.026+.073*sky+.085*h+.078*horizon)*(.71+.29*panel);
          }else outgoingLight+=glass*lamp*floorGlow*(.18+.82*wall);
          float warmCue=dot(hzCue,vec4(.24,.30,.15,.65));
          outgoingLight+=vec3(.90,.44,.115)*warmCue*(trim*.31+fin*.036+glass*hzPodium*.09);
        }else if(hzSite<1.5){
          float rim=hzPulse(hzTime/12.-az-.12*h,.13),pearl=.35+.65*pow(max(0.,norm.y),.6);
          outgoingLight+=skin*pearl*vec3(.079,.098,.125)+trim*(vec3(.35,.48,.55)+cue*.34)*(.36+.64*rim)
            +glass*(vec3(.24,.39,.44)*(.14+.16*max(0.,h))+.19*lamp*openings*(.13+suites)) + fin*moonlight*.13;
        }else if(hzSite<3.5||hzSite>5.5){
          float gate=step(5.5,hzSite),civic=1.-step(2.5,hzSite);
          float ribChase=hzPulse(hzTime/6.-h*(.84+.17*sin(az*6.28))-az*.37,.17);
          float crown=smoothstep(.78,1.,h),lobby=1.-smoothstep(.06,.13,h);
          outgoingLight+=glass*(openings*(suites+.13*lobby)*mix(vec3(.56,.72,.70),lamp,.49)*.64
            +cue*.045*hzBand(panes.y/5.,.11)*wall);
          outgoingLight+=fin*(vec3(.064,.11,.125)+cue*(.10+.66*ribChase))*(.38+.62*crown);
          outgoingLight+=trim*(mix(vec3(.33,.21,.105),vec3(.21,.33,.43),gate)+cue*(.30+.55*ribChase));
          outgoingLight+=skin*(hzPodium>.5||h<.14?vec3(.042,.033,.022)*(.30+.70*wall):moonlight*.031)+civic*fin*lamp*.036;
          outgoingLight*=mix(.26,1.,wall);
        }else{
          float ring=hzPulse(hzTime/8.-az-h*.18,.11),tip=pow(h,1.65),ribSpot=.5+.5*cos(az*6.283185*14.);
          vec3 blossom=hzSite<4.5?vec3(.76,.36,.49):vec3(.42,.47,.78);
          outgoingLight+=skin*(mix(vec3(.105,.14,.18),blossom,.31*tip+.24*ring)*(.38+.33*tip)+cue*ring*.16)
            +trim*(vec3(.20,.28,.32)+blossom*ring*.47+cue*.22)
            +fin*(.065*moonlight+cue*ring*(.21+.46*pow(ribSpot,3.)))+glass*lamp*openings*(.16+.27*suites);
        }
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=> 'hangzhou-architectural-night-7';
}

function lightHistoricFabric(material,site,uniforms){
  const name=material.name;
  const stone=/石|砖|STONE|BRICK/.test(name),dark=/门洞|墨字|OPEN/.test(name);
  const metal=/鎏金|塔刹|GOLD/.test(name),tile=/筒瓦|瓦当|瓦面|TILE|EDGE/.test(name);
  const wash=dark?.045:metal?.40:stone?.34:tile?.15:.27;
  const colour=site.id==='santan'?[.90,.81,.66]:stone?[1.,.77,.53]:[1.,.65,.34];
  material.envMapIntensity=metal?.60:.35;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{hzHeritageNight:uniforms.night,hzHeritageT:uniforms.showSeconds,
      hzHeritageWash:{value:wash},hzHeritageColour:{value:new T.Color(...colour)},
      hzHeritagePhase:{value:Math.abs(site.x*.0017+site.z*.0021)%6.28}});
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 heritageWorld;')
      .replace('#include <project_vertex>','#include <project_vertex>\nheritageWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 heritageWorld;uniform float hzHeritageNight,hzHeritageT,hzHeritageWash,hzHeritagePhase;
      uniform vec3 hzHeritageColour;`).replace('#include <opaque_fragment>',`
      if(hzHeritageNight>.5){
        vec3 n=normalize(cross(dFdx(heritageWorld),dFdy(heritageWorld)));
        float graze=.18+.66*max(0.,dot(n,normalize(vec3(-.61,-.32,.72))))+.18*max(0.,n.y);
        float cue=.94+.06*cos(hzHeritageT*.1309+hzHeritagePhase);
        outgoingLight+=sqrt(max(diffuseColor.rgb,vec3(.001)))*hzHeritageColour*hzHeritageWash*graze*cue;
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=> 'hangzhou-heritage-wash-v1';
}

// Captured-like night environment for glossy surfaces: cooler upper sky, a
// broken dark skyline with warm and cool windows, and grazing quay illumination.
export function createNightEnvironment(renderer){
  const w=384,h=192,pixels=new Float32Array(w*h*4);
  const fract=v=>v-Math.floor(v),rand=(x,y)=>fract(Math.sin(x*17.71+y*51.93)*4324.51);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const a=(i+.5)/w,alt=(j+.5)/h-.5,bay=Math.floor(a*72),column=fract(a*72);
    const sky=.055+.12*Math.exp(-Math.abs(alt)*9),base=alt<0?.013:sky;
    let r=base*.45,g=base*.67,b=base*1.26;
    const skyline=.014+rand(bay,1)*.105;
    if(alt>-.04&&alt<skyline&&column>.055){
      const window=rand(Math.floor(a*w),Math.floor((alt+.08)*175)),stripe=fract((alt+.08)*173);
      const ink=window>.63&&stripe>.18&&stripe<.74?.42+1.35*window:0;
      const warm=rand(bay,5);r=.017+ink*(.47+.73*warm);g=.026+ink*(.66+.16*warm);b=.039+ink*(.89-.57*warm);
    }
    const glow=Math.exp(-Math.abs(alt+.06)*27)*(1.2*Math.pow(.5+.5*Math.cos(a*Math.PI*8+.81),8)+
      .7*Math.pow(.5+.5*Math.cos(a*Math.PI*14+1.36),12));
    const k=(j*w+i)*4;pixels[k]=r+glow*1.53;pixels[k+1]=g+glow*.94;pixels[k+2]=b+glow*.38;pixels[k+3]=1;
  }
  const image=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.FloatType);image.mapping=T.EquirectangularReflectionMapping;image.needsUpdate=true;
  const pmrem=new T.PMREMGenerator(renderer),target=pmrem.fromEquirectangular(image);pmrem.dispose();image.dispose();
  return target;
}
