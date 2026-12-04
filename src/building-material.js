import {facadeFiltering,facadeSurfaces} from './architectural-surface.js';
import {districtScoreGLSL} from './district-light-score.js';

// Measurements are in metres. Derivative filtering keeps mullions and balcony
// rails from aliasing while a street facade shrinks into the district view.
const fragmentDeclarations = `
varying vec4 bMeta;
varying vec2 bFace;
varying vec2 bUv;
varying vec3 bPosition;
varying vec4 bNight;
varying vec2 bFacing;
varying vec4 bCityLight;
varying vec3 bEave;
uniform float bDusk;
uniform float bNightClock;
${facadeFiltering}
vec3 bDistrictColour(){
  return bCityLight.x*vec3(.035,1.05,1.30)+bCityLight.y*vec3(1.59,.16,.22)
    +bCityLight.z*vec3(.51,.32,1.19)+bCityLight.w*vec3(1.45,.62,.145);
}
float bMovingHead(float phase){
  float x=fract(phase);
  return smoothstep(.04,.20,x)*(1.-smoothstep(.27,.79,x));
}
vec3 bFacadeFixtures(vec2 lattice,vec2 pixel,float pane,float kind,float height){
  float seed=bMeta.y,h=clamp(bUv.y/max(1.,height),0.,1.);
  float variant=mod(seed,5.),pitch=bMeta.z;
  float faceX=clamp(bUv.x/max(bFace.x,7.),0.,1.);
  float width=max(.5,fwidth(bUv.y));
  float crown=1.-smoothstep(.25,.65+width,abs(height-bUv.y));
  float edgeX=min(faceX,1.-faceX)*max(7.,bFace.x);
  float corner=1.-smoothstep(.18,.80+min(2.,fwidth(bUv.x)),edgeX);
  // Related towers inherit the same rising front; illuminated facade elements
  // and a slight offset for the sides give the block height and a turning corner.
  float address=.00062*bPosition.x-.00039*bPosition.z;
  float ascent=bMovingHead(bNightClock*.25-address-h*.86-dot(bFacing,vec2(.045,.073)));
  float passage=bMovingHead(bNightClock*(8./48.)-.57*address-faceX*.62-h*.27);
  float rail=bBand(lattice.y-.04,.15,pixel.y);
  float rib=bBand(lattice.x/(3.+variant),.13,pixel.x/(3.+variant));
  float fixture=0.;
  if(kind==0.){
    float service=bBand(lattice.y/(5.+variant)+.02,.12,pixel.y/(5.+variant));
    if(variant<1.){
      fixture=rib*(.35+.91*ascent)+corner*.21+pane*.095*ascent;
    }else if(variant<2.){
      float swash=faceX*1.08-h*.85+bNightClock/12.+address*.73;
      float ribbon=bBand(swash,.19,max(.013,fwidth(swash)));
      fixture=ribbon*(.27+.75*pane+.25*rail)+corner*.16;
    }else if(variant<3.){
      fixture=service*(.37+.86*ascent)+rail*passage*.44+pane*ascent*.10;
    }else if(variant<4.){
      float blade=1.-smoothstep(.035,.15+min(.08,fwidth(faceX)),min(faceX,1.-faceX));
      fixture=blade*(.26+ascent*.82)*(.54+.46*pane)+corner*.36+service*.11;
    }else{
      float screen=bMovingHead(bNightClock/6.-h*1.58+.24*sin(faceX*4.2+address));
      float aperture=smoothstep(.04,.16,faceX)*(1.-smoothstep(.84,.96,faceX));
      fixture=pane*aperture*screen*(.33+.68*ascent)+rail*ascent*.18;
    }
    fixture+=crown*(variant==4.?.37:.76);
  }else if(kind==1.||kind==2.||kind==7.){
    float stairPosition=.16+.64*fract(seed*.0573);
    float stair=1.-smoothstep(.70,1.55+min(3.,fwidth(bUv.x)),abs(faceX-stairPosition)*max(7.,bFace.x));
    float balcony=bBand(lattice.y/(2.+mod(variant,3.)),.13,pixel.y/(2.+mod(variant,3.)));
    float stairPower=variant<2.?.97:.32,balconyPower=variant<2.?.26:.79;
    fixture=.67*crown+stairPower*stair*(.32+.67*ascent)+balconyPower*balcony*(.19+.72*passage)+pane*.10*ascent;
  }else if(kind==3.||kind==8.||kind==9.){
    float clerestory=smoothstep(.49,.73,h)*(1.-smoothstep(.87,1.,h));
    fixture=crown*.99+clerestory*(.14+.63*passage)*(.36+.64*pane)+corner*.26;
  }else{
    float cornice=1.-smoothstep(.18,1.10+width,abs(bUv.y-min(height*.55,1.12*pitch)));
    fixture=.75*crown+cornice*(.34+.74*passage)+rib*(.20+.50*ascent)+pane*.11*ascent;
  }
  return bDistrictColour()*fixture*(.68+.27*fract(seed*.0499));
}
vec3 bRoofFixtures(float kind){
  float edge=min(bEave.x,min(bEave.y,bEave.z));
  float metres=max(length(dFdx(bPosition.xz)),length(dFdy(bPosition.xz)));
  float halfPixel=clamp(.55*metres,.08,5.);
  float ledWidth=kind==3.?.67:kind==0.?.92:.49;
  float strip=1.-smoothstep(max(.02,ledWidth-halfPixel),ledWidth+halfPixel,edge);
  float aerial=smoothstep(2.5,24.,metres);
  // At high altitude a subpixel strip and its spill are integrated across the
  // roof footprint. Close to the roof, only the actual eave catches light.
  float spill=.11*exp(-edge/3.)+.27*aerial;
  return bDistrictColour()*(.77*strip+spill)*(.77+.23*fract(bMeta.y*.103));
}
// Integrate occupied rooms near their boundaries and along the optical footprint
// of a pixel. Large tenancy groups survive perspective after individual panes disappear.
float bOccupied(vec2 cell,vec2 footprint,vec2 address,float probability){
  vec2 extent=clamp(footprint,vec2(.025),vec2(1.));
  vec2 base=floor(cell-.5)+address;
  vec2 blend=smoothstep(.5-.5*extent,.5+.5*extent,fract(cell-.5));
  float low=mix(step(1.-probability,bHash(base)),step(1.-probability,bHash(base+vec2(1,0))),blend.x);
  float high=mix(step(1.-probability,bHash(base+vec2(0,1))),step(1.-probability,bHash(base+vec2(1))),blend.x);
  return mix(mix(low,high,blend.y),probability,smoothstep(.66,2.7,max(footprint.x,footprint.y)));
}
vec3 bNightWindows(vec2 lattice,vec2 footprint,float pane,float storey,float height,float bayCount){
  float occupancy=bNight.x,warmth=bNight.y,gain=bNight.z;
  float use=floor(bNight.w*255.+.5),seed=bMeta.y;
  float variety=fract(seed*.008713),shape=mod(seed,4.);
  float direction=floor(dot(bFacing,vec2(27.,39.))+.5);
  vec2 address=vec2(mod(seed,383.)+direction*7.,mod(floor(seed/131.),509.)+direction*3.);
  vec2 rooms=lattice+vec2(mod(seed,11.),0.);
  float fine=1.-smoothstep(.30,1.45,max(footprint.x,footprint.y));
  float roomTint=mix(warmth,bHash(floor(rooms/vec2(2,1))+address+79.),fine);
  float heightFraction=clamp(bUv.y/max(height,1.),0.,1.);
  float ground=1.-smoothstep(.86,1.25,storey);
  vec3 officeLight=mix(vec3(.33,.59,.71),vec3(.93,.70,.43),warmth);
  vec3 bedside=mix(vec3(.96,.36,.105),vec3(.93,.72,.44),roomTint);
  float light=0.;
  vec3 hue=officeLight;
  if(use==0.||use==11.){
    // Different lessees rent isolated floors, duplex suites, whole wings,
    // or small offices. They have distinct depths and face different streets.
    vec2 leaseSize=shape<1.?vec2(9.+variety*11.,1.):shape<2.?vec2(3.+variety*4.,3.):
                   shape<3.?vec2(5.,1.+floor(3.*variety)):vec2(3.+variety*3.,1.);
    float tenant=bOccupied(rooms/leaseSize,footprint/leaseSize,address,occupancy);
    float desk=bOccupied(rooms/vec2(2.3,1.),footprint/vec2(2.3,1.),address+61.,.66);
    light=tenant*(.28+.72*desk)*(.70+.30*roomTint);
    if(use==11.)light+=.14*bOccupied(rooms/vec2(8,2),footprint/vec2(8,2),address+13.,.42);
    if(use==0.&&shape==2.&&height>76.&&dot(bFacing,vec2(cos(seed),sin(seed)))>.66){
      // A lit lift cab crosses a narrow service core; its shaft remains dark.
      float shaftX=bayCount*(.24+.54*variety);
      float shaft=1.-smoothstep(.24,.65+footprint.x*.55,abs(lattice.x-shaftX));
      float floorCount=height/max(1.,bMeta.z);
      float cab=(.5-.44*cos(6.2831853*(bNightClock/48.+variety)))*floorCount;
      float landing=1.-smoothstep(.43,1.1+footprint.y*.45,abs(storey-cab));
      light+=.63*shaft*landing;
    }
  }else if(use==1.||use==2.||use==7.||use==10.){
    // Apartments share a light across two adjoining panes. Blackout curtains
    // and unoccupied vertical stacks interrupt the pattern at the scale of the block.
    vec2 unitSize=use==10.?vec2(1.3+variety,1.):vec2(1.4+2.9*variety,1.);
    float apartment=bOccupied(rooms/unitSize,footprint/unitSize,address,occupancy);
    vec2 wingSize=vec2(4.+4.*variety,4.+3.*shape);
    float shadedWing=bOccupied(rooms/wingSize,footprint/wingSize,address+37.,.30);
    light=apartment*(1.-.84*shadedWing)*(.38+.62*roomTint);
    hue=mix(bedside,vec3(.47,.65,.72),smoothstep(.79,.98,roomTint)*.87);
    if(use==2.)light+=ground*.31*bOccupied(rooms/vec2(3.,1.),footprint/vec2(3.,1.),address+5.,.40);
  }else if(use==3.||use==8.||use==9.){
    // Only working spans have clerestory lamps. Concentrate warm yard-door
    // lights at loading level and leave most industrial sheds in darkness.
    float span=bOccupied(rooms/vec2(4.,3.),footprint/vec2(4.,3.),address,occupancy);
    float clerestory=smoothstep(.47,.72,heightFraction);
    float door=ground*bOccupied(rooms/vec2(1.4,1.),footprint/vec2(1.4,1.),address+17.,occupancy+.075);
    light=.83*clerestory*span+.65*door;
    hue=mix(vec3(.32,.68,.69),vec3(1.13,.48,.14),door+.26*warmth);
  }else{
    // Shops favour the base; laboratories and civic buildings retain scattered
    // late working rooms. Their upper offices can be entirely closed.
    float tenant=bOccupied(rooms/vec2(3.+5.*variety,1.+shape),footprint/vec2(3.+5.*variety,1.+shape),address,occupancy);
    float entrance=bOccupied(rooms/vec2(2.6+2.*variety,1.),footprint/vec2(2.6+2.*variety,1.),address+21.,use==5.?.61:.27);
    light=.56*tenant+ground*entrance*(use==5.?.85:.52);
    hue=mix(officeLight,vec3(1.18,.51,.17),ground*(.56+.31*warmth));
  }
  float ceiling=smoothstep(.18,.80,fract(lattice.y));
  float curtain=smoothstep(.06,.60,fract(lattice.x));
  float dressing=mix(1.,.52+.48*curtain,(use==1.||use==10.)?roomTint:.20);
  float interior=mix(.82,(.46+.59*ceiling)*dressing,fine);
  return hue*pane*light*gain*interior;
}
${facadeSurfaces}
void bSkin(inout vec3 surface,out vec3 emission,out float glassness){
  emission=vec3(0.);
  glassness=0.;
  float kind=bMeta.x;
  float seed=bMeta.y;
  float pitch=bMeta.z;
  float height=bMeta.w;
  float style=mod(seed,5.);
  float salt=fract(seed*.00617);
  float flag=bFace.y;
  if(flag>.5) {
    cityRoofSkin(surface, glassness, kind, flag, bUv);
    if(bDusk>1.5&&kind==3.&&flag>4.5&&bNight.x>.12){
      // The roof monitors are modelled as actual glass openings.
      emission=vec3(.13,.27,.26)*bNight.z*.31;
    }
    if(bDusk>1.5&&flag<1.5)emission+=bRoofFixtures(kind);
    return;
  }
  vec2 lattice,footprint; float pane,lift,glassMix,bay,unique;
  float width=bFace.x;
  cityWallSkin(surface,glassness,bMeta,bFace,bUv,bPosition,lattice,footprint,pane,lift,glassMix,bay,unique);
  if(bDusk>1.5){
    // Moonlit exterior paint and unlit glass read separately from the interiors.
    surface*=mix(.87,.59,pane*.76);
    emission=bNightWindows(lattice,footprint,pane,lattice.y,height,max(1.,width/bay));
    // Low sky radiance in unlit glass still reveals the orientation and depth
    // of a tower. The reflected horizon turns with the glazing and the observer.
    vec3 ray=reflect(normalize(bPosition-cameraPosition),normalize(vec3(bFacing.x,0.,bFacing.y)));
    float openSky=smoothstep(-.09,.52,ray.y+.06*cos(ray.x*12.+ray.z*8.));
    float horizonGlow=exp(-abs(ray.y+.03)*5.)*(.5+.5*ray.z);
    vec3 skyline=mix(vec3(.003,.006,.010),vec3(.012,.021,.032),openSky);
    skyline+=vec3(.008,.004,.001)*horizonGlow;
    emission+=pane*glassMix*skyline*(.62+.38*lift);
    emission+=bFacadeFixtures(lattice,footprint,pane,kind,height);
    return;
  }
  // Office circuits illuminate groups of bays and adjacent floors together.
  // Filtering gradually replaces individual rooms with their mean luminance.
  bool offices=kind==0.||kind==5.;
  float occ=offices?.28:(kind==8.||kind==7.||kind==9.?.045:.17);
  vec2 roomSize=offices?vec2(6.+mod(seed,4.),2.):vec2(2.,1.);
  float circuit=bHash(floor((lattice+vec2(salt*4.,0.))/roomSize)+vec2(seed*.121,seed*.093));
  float selected=smoothstep(1.-occ-.085,1.-occ+.085,circuit);
  float filterRooms=1.-smoothstep(.18,1.25,max(footprint.x,footprint.y));
  float occupied=mix(occ,selected*(.78+.22*unique),filterRooms);
  vec3 lit=mix(vec3(.30,.16,.065),vec3(.255,.204,.12),float(offices)*.7);
  emission=bDusk*pane*occupied*lit*(.39+.22*filterRooms);
}`;

export function facadeMaterial(THREE, dusk, nightClock) {
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85,metalness:.025});
  material.customProgramCacheKey=()=> 'nanshan-district-relay-facades';
  material.onBeforeCompile=shader=>{
    shader.uniforms.bDusk=dusk;
    shader.uniforms.bNightClock=nightClock;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec4 buildingData;
      attribute vec4 nightUse;
      attribute vec2 faceData;
      attribute vec2 facadeUV;
      attribute vec3 eaveDistance;
      uniform float bDusk; uniform float bNightClock;
      varying vec4 bMeta; varying vec2 bFace; varying vec2 bUv; varying vec3 bPosition;
      varying vec4 bNight; varying vec2 bFacing; varying vec4 bCityLight; varying vec3 bEave;
      ${districtScoreGLSL}`);
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      bMeta=buildingData; bFace=faceData; bUv=facadeUV;
      bNight=nightUse;bFacing=normal.xz;
      bPosition=(modelMatrix*vec4(transformed,1.)).xyz;
      bCityLight=bDusk>1.5?nsDistrictChannels(bPosition.xz,bNightClock):vec4(0.);
      bEave=eaveDistance*.02;
      #include <project_vertex>`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+fragmentDeclarations);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 buildingLight; float glassSurface; bSkin(diffuseColor.rgb,buildingLight,glassSurface);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.38,glassSurface);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=buildingLight;`);
  };
  return material;
}
