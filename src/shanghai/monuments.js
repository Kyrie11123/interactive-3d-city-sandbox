import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {local,scoreGLSL} from './places.js';

const hues={hsbc:'#ffc27a',customs:'#ffcf90',peace:'#c79857',waibaidu:'#f0a662',pearl:'#ec5492',jinmao:'#ddc38b',swfc:'#63bbff',tower:'#99ddff'};
const rank={hsbc:0,customs:0,peace:0,waibaidu:1,pearl:2,jinmao:3,swfc:4,tower:5};
function dress(mat,m,uniforms){
  if(!mat.isMeshStandardMaterial)return;
  const name=mat.name.toUpperCase(),type=rank[m.id]??0,stone=/STONE_|BASE_|TRIM_|COPPER_|CLOCK_/.test(name);
  const glass=/GLASS_|GLOBE_|SKIN_/.test(name),metal=/FINS_|TRIM_|METAL_|STEEL_|RIB_|RAIL_/.test(name);
  const color=new T.Color(hues[m.id]||'#c7d4e3');
  mat.onBeforeCompile=s=>{
    s.uniforms.shNight=uniforms.night;s.uniforms.shTime=uniforms.show;s.uniforms.shClay=uniforms.clay;
    s.uniforms.shHue={value:color};s.uniforms.shSite={value:new T.Vector3(m.x,m.y,m.z)};s.uniforms.shH={value:m.height};
    s.vertexShader='varying vec3 shWorld;\n'+s.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nshWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 shWorld;uniform vec3 shHue,shSite;uniform float shNight,shTime,shClay,shH;\n'+scoreGLSL+'\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 shLocal=shWorld-shSite;float h=clamp(shLocal.y/shH,0.,1.);
      vec4 pulse=shShow(shWorld.xz,shTime);
      float shGround=.5+.5*cos(shLocal.x*.19+shLocal.z*.17);
      float mullion=abs(fract(shLocal.y/4.1)-.5),edge=1.-smoothstep(.005,.042+fwidth(mullion),mullion);
      vec2 pane=vec2(floor((shLocal.x*.89+shLocal.z*.51)/3.6),floor(shLocal.y/4.15));
      float bits=fract(sin(dot(pane,vec2(25.12,31.65)))*4359.17);
      float shaft=.45+.55*cos(6.28*(shLocal.x*.04+shLocal.z*.03));
      vec3 lit=vec3(0.);
      #if SH_ROLE == 0
        float relative=shLocal.y/max(shH,1.);
        float beamX=abs(fract((shLocal.z+shLocal.x*.21)/10.4+.5)-.5)*10.4;
        float level=mod(shLocal.y+1.4,13.5);
        float beam=exp(-beamX*beamX/(1.7+.40*level))*exp(-level*.079);
        float wash=(.11+.32*shGround+.71*beam)*(.74+.26*cos(6.28*h*3.3))*(.80+.29*pulse.y);
        lit+=shHue*${stone?'.80':glass?'.035':'.19'}*wash*mix(vec3(.29),diffuseColor.rgb,.78);
        lit+=shHue*${/CLOCK_|TRIM_/.test(name)?'.38':'.03'}*(.54+.46*h);
        lit+=vec3(.87,.46,.19)*${glass?'.64':'.0'}*smoothstep(.34,.83,bits)*(.48+.52*shaft);
      #elif SH_ROLE == 1
        lit+=mix(shHue,vec3(.60,.27,.65),pulse.z*.58)*(.045+${metal?'.52':'.23'}*(.5+.47*shGround)+pulse.y*.14);
      #else
        lit+=shHue*(${glass?'.019':'.027'}+.05*edge+.024*pulse.x);
        lit+=${glass?'.27':'.0'}*smoothstep(.64,.86,bits)*vec3(.81,.65,.47)*(1.-edge);
        #if SH_ROLE == 2
          lit+=mix(shHue,vec3(.64,.31,.90),pulse.z*.38)*${/GLOBE_|SKIN_|TRIM_/.test(name)?'.81':'.19'}*(.27+.55*shaft+.3*pulse.z);
        #elif SH_ROLE == 3
          lit+=shHue*${metal?'.56':'.23'}*(edge*.86+smoothstep(.73,.99,h)*.50)*(1.+pulse.y*.8);
        #elif SH_ROLE == 4
          lit+=shHue*${metal?'.51':'.12'}*(.46+smoothstep(.73,.97,h)*1.22+.35*pulse.x);
        #else
          float helix=pow(.5+.5*cos(atan(shLocal.z,shLocal.x)*3.+h*8.1),12.);
          lit+=mix(shHue,vec3(.12,.64,.72),pulse.w*.55)*(${metal?'.52':'.16'}*helix+.44*smoothstep(.94,.996,h))*(.67+.38*pulse.x);
        #endif
      #endif
      vec3 district=shLight(pulse);
      float az=atan(shLocal.z,shLocal.x)/6.2831853+.5;
      float run=shFront(shTime/4.-h*1.27-az*.41-shSite.z*.00043);
      #if SH_ROLE == 0
        float facade=shFront(shTime/6.-shWorld.z*.0053-h*.18);
        vec3 amber=mix(vec3(1.35,.65,.245)*dot(pulse,vec4(.69,.83,.62,.72)),district,.14);
        lit+=amber*facade*${stone?'.54':glass?'.15':'.27'}*(.34+.66*shGround);
      #elif SH_ROLE == 1
        float arch=shFront(shTime/3.-shLocal.z/127.-shLocal.x/180.);
        lit+=mix(shHue,district,.70)*arch*${metal?'1.42':'.23'};
      #elif SH_ROLE == 2
        lit+=mix(shHue,district,.66)*run*${/GLOBE_|SKIN_|TRIM_/.test(name)?'1.24':'.29'}*(.66+.34*shaft);
      #elif SH_ROLE == 3
        lit+=mix(shHue,district,.71)*run*(.29+.90*edge+.53*smoothstep(.66,.94,h));
      #elif SH_ROLE == 4
        float opening=smoothstep(.78,.97,h),sweep=shFront(shTime/3.-h*1.20);
        lit+=mix(shHue,district,.75)*sweep*(.24+.54*edge+.86*opening)*${metal?'1.44':'.69'};
      #else
        float spiral=pow(.5+.5*cos(6.2831853*(az*3.+h*1.65-shTime/8.)),5.);
        lit+=mix(shHue,district,.77)*(.16+1.30*spiral)*(run+.52*smoothstep(.83,.99,h))*${metal?'1.02':'.78'};
      #endif
      outgoingLight+=lit*shNight;
      outgoingLight=mix(outgoingLight,vec3(.62,.61,.56)*(.67+.3*max(0.,dot(normal,vec3(-.3,.72,.52)))),shClay*.92);
      #include <opaque_fragment>`);
    s.fragmentShader='#define SH_ROLE '+type+'\n'+s.fragmentShader;
  };
  mat.customProgramCacheKey=()=>m.id+'-'+name;mat.needsUpdate=true;
}
export async function loadMonuments(g,records,rawGround,uniforms){
  const loader=new GLTFLoader();
  return Promise.all(records.map(async file=>{
    const bytes=file.glb;const raw=bytes instanceof ArrayBuffer?bytes:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    const gltf=await loader.parseAsync(raw,''),root=gltf.scene;
    const [x,z]=Number.isFinite(file.x)&&Number.isFinite(file.z)?[file.x,file.z]:local(g,file.lon,file.lat);
    const bounds=new T.Box3().setFromObject(root),dim=bounds.getSize(new T.Vector3()),bridge=file.foundationType==='bridge'||file.id==='waibaidu';
    const y=bridge?(g.waterLevel||0):rawGround(x,z);
    const offset=bridge&&Number.isFinite(file.placementY)?file.placementY:y-bounds.min.y;
    root.position.set(x,offset,z);root.updateMatrixWorld(true);
    const world=new T.Box3().setFromObject(root),center=world.getCenter(new T.Vector3());
    const m={...file,x,z,y:world.min.y,height:dim.y,width:Math.max(dim.x,dim.z),box:[world.min.x,world.min.z,world.max.x,world.max.z],center,world,root,bridge};
    root.traverse(o=>{if(!o.isMesh)return;o.userData.place=file.id;
      for(const mat of new Set(Array.isArray(o.material)?o.material:[o.material]))if(mat.userData.shPrepared!==true){mat.userData.shPrepared=true;dress(mat,m,uniforms);}});
    return m;
  }));
}

