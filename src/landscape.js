import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import pack from './landscape-pack.json';
import {fitLandmarkTerrain} from './landmark-terrain.js';
import {installTrees} from './landscape-trees.js';
import {createWaterReflection,reflectedLightShader} from './night-reflections.js';
import {makeOceanGrid,makeInlandMesh,swellField,waveSurface} from './water-motion.js';

function unpack(encoded){
  const s=atob(encoded),u=new Uint8Array(s.length);
  for(let j=0;j<s.length;j++)u[j]=s.charCodeAt(j);
  return gunzipSync(u);
}

function texture(T,data,info,format){
  const tex=new T.DataTexture(data,info[2],info[3],format,T.UnsignedByteType);
  tex.unpackAlignment=1;tex.colorSpace=T.NoColorSpace;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}

// Every edge uses the same projected coordinates across packets. Shorelines and
// urban grades are unchanged by construction of the height residual.
export function detailTerrain(T,tile,relief){
  const geo=tile.mesh.geometry,src=geo.attributes.position,clr=geo.attributes.color,idx=geo.index.array;
  const pos=[],color=[],faces=[],edges=new Map();
  const {x:ox,z:oz}=tile.mesh.position;
  geo.computeBoundingBox();
  if(geo.boundingBox.max.y<27)return 0;
  const put=(x,y,z,r,g,b)=>{
    pos.push(x,y>=0?y+relief(x+ox,-z-oz):y,z);
    color.push(Math.round(r*255),Math.round(g*255),Math.round(b*255));
    return pos.length/3-1;
  };
  for(let i=0;i<src.count;i++)put(src.getX(i),src.getY(i),src.getZ(i),clr.getX(i),clr.getY(i),clr.getZ(i));
  function mid(a,b){
    if(a>b)[a,b]=[b,a];
    const k=a*src.count+b;
    if(edges.has(k))return edges.get(k);
    const j=put((src.getX(a)+src.getX(b))*.5,(src.getY(a)+src.getY(b))*.5,(src.getZ(a)+src.getZ(b))*.5,
      (clr.getX(a)+clr.getX(b))*.5,(clr.getY(a)+clr.getY(b))*.5,(clr.getZ(a)+clr.getZ(b))*.5);
    edges.set(k,j);return j;
  }
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2];
    if(Math.max(src.getY(a),src.getY(b),src.getY(c))<22 || Math.min(src.getY(a),src.getY(b),src.getY(c))<0){
      faces.push(a,b,c);continue;
    }
    const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
    faces.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
  }
  const model=new T.BufferGeometry();
  model.setAttribute('position',new T.Float32BufferAttribute(pos,3));model.setAttribute('color',new T.Uint8BufferAttribute(color,3,true));
  model.setIndex(faces);model.computeVertexNormals();model.computeBoundingSphere();
  tile.mesh.geometry=model;geo.dispose();
  return (faces.length-idx.length)/3;
}

const environmentGLSL=`
varying vec3 lsWorld;
uniform sampler2D lsFields;
uniform sampler2D lsGarden;
uniform sampler2D lsSlopes;
uniform sampler2D lsCanopy;
uniform vec4 lsRegion;
uniform vec4 lsLocal;
uniform float lsDusk;
vec2 lsXY(){return vec2(lsWorld.x,-lsWorld.z);}
vec2 lsUv(vec2 p,vec4 b){return (p-b.xy)/b.zw;}
float lsHash(vec2 p){
  vec3 s=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  s+=dot(s,s.yzx+33.33);return fract((s.x+s.y)*s.z);
}
float lsNoise(vec2 p){
  vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(lsHash(i),lsHash(i+vec2(1,0)),f.x),mix(lsHash(i+vec2(0,1)),lsHash(i+1.),f.x),f.y);
}
float lsFiltered(vec2 p,float footprint){
  return mix(lsNoise(p),.5,smoothstep(.24,1.,footprint));
}
float lsDecoded(float v){float n=(v*255.-128.)/2.08;return sign(n)*n*n;}
float lsLocalBlend(vec2 p){
  vec2 edge=min(p-lsLocal.xy,lsLocal.xy+lsLocal.zw-p);
  return smoothstep(1.,28.,min(edge.x,edge.y));
}
`;

const groundGLSL=`
vec2 gp=lsXY();
vec4 fields=texture2D(lsFields,lsUv(gp,lsRegion));
vec3 garden=texture2D(lsGarden,lsUv(gp,lsLocal)).rgb;
float localBlend=lsLocalBlend(gp);
vec2 slope=(texture2D(lsSlopes,lsUv(gp,lsRegion)).rg*255.-128.)/94.;
float steep=length(slope), alt=lsWorld.y;
float pixel=max(length(dFdx(gp)),length(dFdy(gp)));
float basin=lsFiltered(gp*.0067,pixel*.0067);
float forestFine=lsFiltered(gp*.086+basin*1.9,pixel*.086);
float mosaic=lsFiltered(gp*.022+vec2(basin,-basin)*1.9,pixel*.022);
float veg=max(fields.r,.72*smoothstep(60.,220.,alt));
vec3 canopy=texture2D(lsCanopy,gp/350.+vec2(basin,mosaic)*.08).rgb;
vec3 shadowGreen=vec3(.016,.061,.042),sunGreen=vec3(.116,.227,.092);
vec3 forestColor=mix(shadowGreen,sunGreen,clamp(.18+.43*basin+.27*mosaic+.21*forestFine+.13*slope.x,0.,1.));
forestColor*=.83+.20*mosaic+.12*forestFine;
forestColor*=mix(.52,1.48,canopy.r)*(.86+.21*canopy.g+.10*canopy.b);
float exposure=smoothstep(.35,.92,steep+basin*.20)*(.28+.42*mosaic)*smoothstep(26.,100.,alt);
vec3 granite=mix(vec3(.215,.237,.204),vec3(.38,.36,.293),basin*.67+forestFine*.33);
float terraces=dot(slope,normalize(vec2(-.68,.73)));
float landMask=smoothstep(-.3,1.1,alt);
float woodMix=clamp(pow(veg,.78)*(.89+.15*smoothstep(28.,110.,alt))*(1.-localBlend),0.,.995);
diffuseColor.rgb=mix(diffuseColor.rgb,mix(forestColor,granite,exposure),woodMix*landMask);
diffuseColor.rgb*=1.+landMask*smoothstep(24.,115.,alt)*clamp(terraces*.20,-.16,.16);
float localGrass=localBlend*smoothstep(.12,.38,garden.g);
vec3 grasses=mix(vec3(.215,.315,.153),vec3(.37,.435,.223),basin*.53+mosaic*.47);
diffuseColor.rgb=mix(diffuseColor.rgb,grasses,localGrass*.41);
diffuseColor.rgb*=1.-.20*garden.b*localBlend;
float bank=lsDecoded(mix(fields.g, garden.r, localBlend));
float shore=(1.-smoothstep(2.,18.,abs(bank)))*smoothstep(-2.,.4,-bank)*landMask;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.37,.27),shore*.32);
`;

function applyGround(mat,uniforms){
  const former=mat.onBeforeCompile,formerKey=mat.customProgramCacheKey();
  mat.flatShading=false;
  mat.onBeforeCompile=shader=>{
    former.call(mat,shader);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 lsWorld;')
      .replace('#include <project_vertex>','lsWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+environmentGLSL)
      .replace('#include <roughnessmap_fragment>',groundGLSL+'\n#include <roughnessmap_fragment>');
  };
  mat.customProgramCacheKey=()=>formerKey+'/landscape-6';
  mat.needsUpdate=true;
}

function waterMaterial(T,uniforms,sea){
  // Opaque surfaces keep depth writes stable beside bridges and promenades.
  const sizes=pack.silhouettes.map(v=>new T.Vector4(...v));
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms, lsSea:{value:sea?1:0},lsBuildings:{value:sizes}},
    side:T.DoubleSide,polygonOffset:!sea,polygonOffsetFactor:-2,polygonOffsetUnits:-4,
    vertexShader:swellField+`varying vec3 lsWorld;
    ${sea?'':'attribute float lsLakeFetch;'}
    void main(){vec4 w=modelMatrix*vec4(position,1.);
      vec2 p=vec2(w.x,-w.z);
      float range=distance(w.xyz,cameraPosition);
      ${sea?`float group=swellGroup(p);
      w.y+=dot(sin(swellPhases(p)),swellHeights(group))*(1.-smoothstep(1100.,3450.,range));`:
      `w.y+=dot(sin(lakePhases(p)),lakeAmplitudes(lakeGroup(p)))
        *lsLakeFetch*(1.-smoothstep(1200.,2200.,range));`}
      lsWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:environmentGLSL+swellField+waveSurface+reflectedLightShader+`
    uniform float lsSea;
    uniform float lsFar;
    uniform vec4 lsBuildings[7];
    void main(){
      vec2 p=lsXY(),uv=lsUv(p,lsRegion);
      vec4 data=texture2D(lsFields,uv);
      float blend=lsLocalBlend(p);
      float bank=lsDecoded(mix(data.g,texture2D(lsGarden,lsUv(p,lsLocal)).r,blend));
      float river=(1.-lsSea)*smoothstep(.10,.75,data.b);
      float px=max(length(dFdx(p)),length(dFdy(p)));
      vec3 eye=normalize(cameraPosition-lsWorld);
      float fetch=mix(.65,1.,lsSea);
      float swell=lsFiltered(p*.0045,px*.0045);
      float drift=lsFiltered(p*.026+vec2(swell*2.,0),px*.026);
      float eyeDistance=distance(cameraPosition,lsWorld);
      float nearWaves=1.-smoothstep(1850.,6700.,eyeDistance);
      float group=lsSea>.5?swellGroup(p):lakeGroup(p);
      vec3 field=waterSurface(p,lsSea,bank,px,group)*nearWaves;
      vec2 slope=field.xy;
      vec3 norm=normalize(vec3(-slope.x,1.,slope.y));
      float foam=(lsSea>.5?breakingFoam(p,bank,px,group,field.z):lakeShallows(p,bank,px,group)*.38)*nearWaves;
      float skyFacing=clamp(dot(slope,vec2(-1.5,.87)),-.57,.57);
      float cosine=clamp(dot(eye,norm),0.,1.);
      float fres=.065+.44*pow(1.-cosine,3.3);
      vec3 deep=mix(vec3(.036,.107,.092),vec3(.021,.105,.124),lsSea);
      vec3 shallow=mix(vec3(.13,.219,.145),vec3(.093,.215,.223),lsSea);
      deep=mix(deep,vec3(.104,.196,.141),river);shallow=mix(shallow,vec3(.24,.307,.183),river);
      float shelf=1.-smoothstep(1.,mix(17.,100.,lsSea),max(0.,bank));
      vec3 base=mix(deep,shallow,shelf*(.68+.18*swell));
      vec3 sky=mix(vec3(.25,.40,.46),vec3(.55,.63,.63),pow(1.-cosine,2.));
      sky=mix(sky,vec3(.37,.40,.48)+vec3(.25,.085,.01)*pow(1.-cosine,3.),lsDusk);
      vec3 water=mix(base*(.86+.15*swell+.095*drift),sky,fres);
      if(nsMirrorReady<.5 && blend>.01 && lsSea<.5 && eyeDistance<3200.){
        // Spatial proxy for skipped screen-space reflection, clipped to actual tower coordinates.
        vec2 ray=normalize(vec2(-eye.x,eye.z)+vec2(.00001));
        vec2 ripple=slope*vec2(39.,32.);
        float reflected=0.;
        for(int i=0;i<7;i++){
          vec4 building=lsBuildings[i];vec2 offset=building.xy-p+ripple;
          float t=dot(offset,ray),perp=abs(offset.x*ray.y-offset.y*ray.x);
          float hitH=t*eye.y/max(.035,length(eye.xz));
          float profile=i==0?mix(1.,.18,pow(clamp(hitH/building.w,0.,1.),2.8)):1.;
          float width=building.z*profile;
          float hit=smoothstep(-3.,3.,t)*(1.-smoothstep(width*.72,width+2.+px,perp));
          hit*=1.-smoothstep(building.w-3.,building.w+7.+px,hitH);
          reflected=max(reflected,hit);
        }
        water=mix(water,vec3(.127,.22,.218),reflected*(.22+.18*(1.-cosine))*(1.-smoothstep(1800.,3200.,eyeDistance)));
      }
      vec4 mirror=nsWaterReflection(eye,bank,eyeDistance,slope);
      water=mix(water,mirror.rgb,mirror.a*.90);
      vec3 solar=normalize(mix(vec3(-.55,.56,.30),vec3(-.83,.10,-.44),lsDusk));
      vec3 halfVector=normalize(eye+solar);
      float gleam=pow(max(dot(norm,halfVector),0.),mix(87.,155.,cosine));
      float litFacet=nsMirrorReady<.5?1.:smoothstep(.10,.49,dot(mirror.rgb,vec3(.22,.62,.16)));
      water+=mix(vec3(1.,.89,.70),vec3(1.,.59,.30),lsDusk)*gleam*mix(.26,.73,lsDusk)*nearWaves*litFacet;
      // Wind-facing facets pick up cool sky; lee sides reveal more water colour.
      water+=skyFacing*mix(vec3(.095,.142,.151),vec3(.139,.179,.186),lsSea)
        +vec3(.012,.018,.019)*field.z;
      float waveShoulder=nearWaves*(.31+.69*group)
        *(smoothstep(.12,.90,field.z)-.72*smoothstep(.08,.84,-field.z));
      water+=mix(vec3(.040,.063,.061),vec3(.045,.074,.066),lsSea)*waveShoulder;
      float caplets=lsSea<.5?lakeCaplets(p,px,group,field.z)*nearWaves:0.;
      water+=mix(vec3(.064,.086,.085),vec3(.105,.126,.125),lsDusk)*caplets;
      water=mix(water,vec3(.60,.69,.65),foam*.85);
      water*=mix(vec3(1.),vec3(.61,.70,.81),lsDusk);
      if(lsSea>.5){
        vec3 sunDirection=normalize(mix(vec3(-.55,.56,.30),vec3(-.83,.10,-.44),lsDusk));
        float towards=max(0.,dot(-eye,sunDirection));
        vec3 skyline=mix(vec3(.66,.78,.80),vec3(.60,.39,.30),lsDusk);
        skyline+=mix(vec3(.22,.175,.10),vec3(.51,.25,.075),lsDusk)*pow(towards,15.);
        skyline+=vec3(.89,.65,.37)*smoothstep(.9992,.9998,towards);
        float grazing=1.-smoothstep(.025,.25,abs(eye.y));
        float air=max(smoothstep(4300.,28000.,eyeDistance)*grazing,smoothstep(48000.,89000.,eyeDistance));
        float eyeDepth=-(viewMatrix*vec4(lsWorld,1.)).z;
        air=max(air,smoothstep(.42,.92,eyeDepth/lsFar)*(1.-smoothstep(.15,.35,abs(eye.y))));
        water=mix(water,skyline,air);
      }
      if(nsWaterNight>.5){
        vec3 dark=mix(vec3(.004,.012,.021),vec3(.009,.024,.034),shelf);
        dark=mix(dark,vec3(.034,.055,.087),pow(1.-cosine,3.));
        dark+=vec3(.007,.017,.023)*(.60+skyFacing*3.25)
          +vec3(.002,.006,.011)*field.z+vec3(.010,.021,.024)*waveShoulder;
        dark+=max(vec3(0.),mirror.rgb-vec3(.008,.012,.018))*mirror.a;
        if(lsSea<.5){
          vec3 lunarHalf=normalize(eye+normalize(vec3(-.44,.38,-.80)));
          float moon=pow(max(dot(norm,lunarHalf),0.),118.);
          dark+=vec3(.024,.033,.044)*caplets+
            vec3(.059,.079,.097)*moon*caplets*nearWaves;
        }
        dark=mix(dark,vec3(.117,.19,.22),foam*.74);
        if(lsSea>.5){
          float horizon=(1.-smoothstep(.02,.22,abs(eye.y)))*smoothstep(4300.,24000.,eyeDistance);
          dark=mix(dark,vec3(.025,.043,.070),horizon);
        }
        water=dark;
      }
      gl_FragColor=vec4(max(water,vec3(.0)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  return material;
}

export function installLandscape(T,options){
  const {tiles,ocean,materialMap}=options,fields=unpack(pack.fields),[x0,n0,w,h,step]=pack.region;
  const bounds=info=>new T.Vector4(info[0]-info[4]/2,info[1]-info[4]/2,info[2]*info[4],info[3]*info[4]);
  // RGB8 textures lack a portable sized internal format on a few ANGLE paths.
  const gardenRGB=unpack(pack.garden),gardenRGBA=new Uint8Array(gardenRGB.length/3*4);
  for(let i=0,j=0;i<gardenRGB.length;i+=3,j+=4){
    gardenRGBA[j]=gardenRGB[i];gardenRGBA[j+1]=gardenRGB[i+1];gardenRGBA[j+2]=gardenRGB[i+2];gardenRGBA[j+3]=255;
  }
  const atlas=texture(T,unpack(pack.canopy),[0,0,384,384],T.RGBAFormat);
  atlas.wrapS=T.RepeatWrapping;atlas.wrapT=T.RepeatWrapping;
  const uniforms={
    lsFields:{value:texture(T,fields,pack.region,T.RGBAFormat)},lsSlopes:{value:texture(T,unpack(pack.slopes),pack.region,T.RGFormat)},
    lsGarden:{value:texture(T,gardenRGBA,pack.local,T.RGBAFormat)},lsRegion:{value:bounds(pack.region)},
    lsLocal:{value:bounds(pack.local)},lsDusk:{value:0},lsCanopy:{value:atlas},lsFar:{value:120000},
    nsWaterNight:{value:0},nsWaterClock:options.nightClock||{value:0},lsWaterTime:{value:0},
    nsMirrorMap:{value:null},nsMirrorPV:{value:new T.Matrix4()},nsMirrorReady:{value:0}
  };
  function shoreField(x,n){
    const [lx,ln,lw,lh,ls]=pack.local,c=Math.round((x-lx)/ls),r=Math.round((n-ln)/ls);
    if(c>=0&&r>=0&&c<lw&&r<lh)return gardenRGB[(r*lw+c)*3];
    const col=Math.round((x-x0)/step),row=Math.round((n-n0)/step);
    return col>=0&&row>=0&&col<w&&row<h?fields[(row*w+col)*4+1]:0;
  }
  const waterAt=(x,n)=>shoreField(x,n)>128;
  const bodies=[];
  const down=new T.Raycaster();down.ray.direction.set(0,-1,0);
  function datumAt(x,n){
    const z=-n,hits=[];down.ray.origin.set(x,2200,z);
    for(const b of bodies){
      if(x<b.x0||x>b.x1||z<b.z0||z>b.z1)continue;
      down.intersectObject(b.datumMesh,false,hits);
    }
    return hits.length?Math.max(...hits.map(v=>v.point.y)):-4;
  }
  const reflect=createWaterReflection(T,uniforms,options.layers,waterAt,options.heightAt,datumAt);
  function reliefAt(x,n){
    const a=Math.max(0,Math.min(w-1.001,(x-x0)/step)),b=Math.max(0,Math.min(h-1.001,(n-n0)/step));
    const i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,k=(j*w+i)*4+3,up=k+w*4;
    return (((1-u)*fields[k]+u*fields[k+4])*(1-v)+((1-u)*fields[up]+u*fields[up+4])*v-128)/3;
  }
  for(const material of [materialMap.terrain,materialMap.hoGreen])applyGround(material,uniforms);
  const inland=waterMaterial(T,uniforms,false);ocean.material=waterMaterial(T,uniforms,true);
  ocean.geometry.dispose();ocean.geometry=makeOceanGrid(T);
  let addedFaces=0;
  for(const tile of tiles){
    if(tile.kind==='terrain')addedFaces+=detailTerrain(T,tile,reliefAt);
    if(tile.kind==='hoWater'||tile.kind==='districtWater')tile.mesh.material=inland;
  }
  fitLandmarkTerrain(T,tiles);
  for(const {kind,mesh} of tiles){
    if(kind!=='hoWater'&&kind!=='districtWater')continue;
    const coarse=mesh.geometry,pos=mesh.position;
    coarse.computeBoundingBox();const b=coarse.boundingBox;
    const detail=makeInlandMesh(T,coarse,kind==='hoWater'?9:28);
    // The shoreline distance constrains height at islets, piers and banks.
    // Only the close mesh carries the displacement; the original surface is
    // a cheap distance LOD and supplies the fixed still-water reflection datum.
    const v=detail.getAttribute('position'),fetch=new Uint8Array(v.count);
    for(let i=0;i<v.count;i++){
      const encoded=Math.max(0,(shoreField(v.getX(i)+pos.x,-v.getZ(i)-pos.z)-128)/2.08);
      const u=Math.max(0,Math.min(1,(encoded*encoded-1)/41));
      fetch[i]=Math.round(255*u*u*(3-2*u));
    }
    detail.setAttribute('lsLakeFetch',new T.Uint8BufferAttribute(fetch,1,true));
    coarse.setAttribute('lsLakeFetch',new T.Uint8BufferAttribute(coarse.getAttribute('position').count,1,true));
    const datumMesh=new T.Mesh(coarse,inland);datumMesh.position.copy(pos);datumMesh.updateMatrixWorld();
    bodies.push({mesh,coarse,detail,datumMesh,x0:b.min.x+pos.x,x1:b.max.x+pos.x,z0:b.min.z+pos.z,z1:b.max.z+pos.z});
  }
  const bytes=unpack(pack.stands),stands=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
  const twig=texture(T,unpack(pack.twig),[0,0,256,256],T.RGBAFormat);
  const forest=installTrees(T,options,stands,reliefAt,atlas,twig);
  return {
    reflect:reflect.capture,waterInView:reflect.waterInView,
    setWaterTime(seconds){uniforms.lsWaterTime.value=seconds;},
    update(camera,target){
      uniforms.lsFar.value=camera.far;forest.update(camera);
      ocean.position.x=Math.round(target.x/16)*16;ocean.position.z=Math.round(target.z/16)*16;
      const eye=camera.position;
      for(const b of bodies){
        const dx=Math.max(0,b.x0-eye.x,eye.x-b.x1),dz=Math.max(0,b.z0-eye.z,eye.z-b.z1);
        b.mesh.geometry=dx*dx+dz*dz+eye.y*eye.y<2400*2400?b.detail:b.coarse;
      }
    },
    setTheme(theme){uniforms.lsDusk.value=theme==='dusk'?1:0;uniforms.nsWaterNight.value=theme==='night'?1:0;uniforms.nsMirrorReady.value=0;},
    treeCount:forest.treeCount,addedFaces,reliefAt
  };
}
