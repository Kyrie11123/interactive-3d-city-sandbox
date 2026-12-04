// World positions and wavelengths are in metres. The ocean grid is dense near
// the point of interest, then opens gradually out to the horizon.
export function makeOceanGrid(T){
  const half=[0];
  for(let d=4;d<=224;d+=4)half.push(d);
  let distance=224,spacing=4;
  while(distance<130000){spacing=Math.min(spacing*1.095,14000);distance+=spacing;half.push(distance);}
  const axis=half.slice(1).reverse().map(x=>-x).concat(half);
  const width=axis.length,positions=new Float32Array(width*width*3),triangles=[];
  for(let z=0;z<width;z++)for(let x=0;x<width;x++){
    const i=z*width+x;
    positions[i*3]=axis[x];positions[i*3+2]=axis[z];
    if(x+1<width&&z+1<width)triangles.push(i,i+width,i+1,i+1,i+width,i+width+1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));geometry.setIndex(triangles);
  geometry.computeBoundingSphere();return geometry;
}

// Bisect long edges of the mapped water surface. Shared edges split at the
// same world coordinates, including across tile boundaries. Bank outlines,
// islands and the original river-bed grading remain intact.
export function makeInlandMesh(T,original,maxEdge){
  const source=original.getAttribute('position');
  const position=Array.from(source.array),indices=[],midpoints=new Map();
  const maxSquared=maxEdge*maxEdge;
  function squared(a,b){
    const x=position[3*a]-position[3*b],z=position[3*a+2]-position[3*b+2];
    return x*x+z*z;
  }
  function divide(a,b,c){
    const ab=squared(a,b),bc=squared(b,c),ca=squared(c,a);
    if(Math.max(ab,bc,ca)<=maxSquared){indices.push(a,b,c);return;}
    if(bc>=ab&&bc>=ca){const start=a;a=b;b=c;c=start;}
    else if(ca>ab){const end=c;c=b;b=a;a=end;}
    const key=Math.min(a,b)*0x100000+Math.max(a,b);
    let mid=midpoints.get(key);
    if(mid===undefined){
      mid=position.length/3;midpoints.set(key,mid);
      for(let k=0;k<3;k++)position.push((position[a*3+k]+position[b*3+k])*.5);
    }
    divide(a,mid,c);divide(mid,b,c);
  }
  const face=original.index.array;
  for(let i=0;i<face.length;i+=3)divide(face[i],face[i+1],face[i+2]);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setIndex(indices);geometry.computeBoundingSphere();geometry.boundingSphere.radius+=2;
  return geometry;
}

// A small group of gravity waves advances from the open bay toward the west
// bank. Its envelope travels more slowly than individual peaks. The same phases
// shape the mesh and its reflection normals.
export const swellField=`
uniform float lsWaterTime;
const vec2 bayWind=vec2(-.913,.408),bayCross=vec2(-.73,.683);
float swellGroup(vec2 p){
  float envelope=cos(dot(p,bayWind)*.026-lsWaterTime*.345+.71*sin(dot(p,vec2(.003,-.006))));
  float companion=.5+.5*cos(dot(p,bayCross)*.011-lsWaterTime*.159+1.17);
  return smoothstep(-.43,.83,envelope)*(.55+.45*companion);
}
vec3 swellPhases(vec2 p){
  float s=dot(p,bayWind),a=dot(p,bayCross),crossShore=dot(p,vec2(.408,.913));
  return vec3(s*.153-lsWaterTime*1.22+.78*sin(crossShore*.025),
              a*.241-lsWaterTime*1.51+1.25+.71*sin(crossShore*.034+.31),
              s*.084-lsWaterTime*.90+2.24+.62*sin(a*.015));
}
vec3 swellHeights(float group){return vec3(.20+.42*group,.09+.19*group,.14+.25*group);}
const vec2 lakeWind=vec2(.835,.550),lakeCross=vec2(.573,.819);
float lakeGroup(vec2 p){
  float s=dot(p,lakeWind),u=dot(p,vec2(-.550,.835));
  float front=cos(s*.024-lsWaterTime*.26+1.15*sin(u*.016)+.62*sin(u*.031+s*.007));
  float gust=.50+.50*cos(s*.013+u*.019-lsWaterTime*.141);
  return smoothstep(-.68,.84,front)*(.51+.49*gust);
}
vec3 lakePhases(vec2 p){
  float s=dot(p,lakeWind),a=dot(p,lakeCross),u=dot(p,vec2(-.550,.835));
  return vec3(s*.148-lsWaterTime*1.19+.94*sin(u*.030)+.52*sin(u*.052+s*.012),
              a*.225-lsWaterTime*1.47+.73*sin(u*.051-s*.009)+1.7,
              s*.090-lsWaterTime*.94+.93*sin(u*.016)+3.4);
}
vec3 lakeAmplitudes(float group){
  return vec3(.26+.44*group,.12+.22*group,.13+.23*group);
}
float lakeFetch(float bank){return smoothstep(1.,42.,max(0.,bank));}
`;

// Resolve capillary chop on top of the travelling gravity waves. Each
// frequency fades into its average as its projected size drops below a pixel.
export const waveSurface=`
vec3 waterSurface(vec2 p,float sea,float bank,float px,float group){
  vec2 wind=mix(lakeWind,bayWind,sea);
  vec2 side=vec2(-wind.y,wind.x);
  float along=dot(p,wind),across=dot(p,side);
  float windPatch=lsFiltered((p-wind*lsWaterTime*.88)*.022,px*.022);
  float bend=lsFiltered(vec2(along*.021,across*.051)-vec2(lsWaterTime*.019,0.),px*.051)-.5;
  float bendFine=lsFiltered(vec2(along*.035,across*.125)+vec2(3.,lsWaterTime*.034),px*.125)-.5;
  float wave1=along*mix(.46,.55,sea)-lsWaterTime*mix(.91,1.84,sea)
    +2.52*bend+2.15*bendFine+.73*sin(across*.033+along*.029);
  float wave2=(along*.80+across*.36)*mix(.79,1.15,sea)-lsWaterTime*mix(1.35,2.71,sea)
    +7.5*bend+4.7*bendFine+.62*sin(across*.097-along*.05);
  float wave3=(along*.63-across*.43)*2.14-lsWaterTime*mix(2.36,3.45,sea)
    +2.11*sin(across*.24+along*.08);
  float r1=cos(wave1)*(1.-smoothstep(.52,3.,fwidth(wave1)));
  float r2=cos(wave2)*(1.-smoothstep(.52,3.,fwidth(wave2)));
  float r3=cos(wave3)*(1.-smoothstep(.52,3.,fwidth(wave3)));
  float fetch=mix(.37,.90+.33*sea,smoothstep(0.,mix(42.,125.,sea),max(0.,bank)));
  float chop=fetch*(.23+1.23*smoothstep(.13,.85,windPatch));
  vec2 slope=(wind*(r1*.070+r2*.050+r3*.031)+side*(r2*.055-r3*.049))*chop;
  float ridge=0.;
  if(sea>.5){
    // Small chops have a single prevailing wind. An advected, stretched noise
    // field avoids the regular diamonds produced by crossing sine trains.
    vec2 small=vec2(along*.34-lsWaterTime*.64+1.7*bend+.52*bendFine,across*.086+bend*.41);
    float tuft=lsFiltered(small,px*.34)*2.-1.;
    float tail=lsFiltered(small*2.07+vec2(9.7,3.3),px*.71)*2.-1.;
    float lean=lsFiltered(small*1.30+vec2(2.5,7.4),px*.45)*2.-1.;
    float shortPhase=along*.88-lsWaterTime*1.83+5.15*bendFine+2.02*bend+.98*sin(across*.12+along*.046);
    float shortRipple=cos(shortPhase)*(1.-smoothstep(.66,3.1,fwidth(shortPhase)));
    slope=(wind*(tuft*.078+tail*.030+shortRipple*.047*smoothstep(.28,.78,windPatch))+side*lean*.035)*chop;
    vec3 phase=swellPhases(p),heights=swellHeights(group);
    vec3 filtered=1.-smoothstep(vec3(.61),vec3(3.1),fwidth(phase));
    vec3 derivative=cos(phase)*heights*vec3(.153,.241,.084)*filtered;
    slope+=bayWind*(derivative.x+derivative.z)+bayCross*derivative.y;
    ridge=dot(sin(phase)*filtered,vec3(.54,.30,.16));
  }else{
    vec3 phase=lakePhases(p),height=lakeAmplitudes(group);
    vec3 filtered=1.-smoothstep(vec3(.65),vec3(3.),fwidth(phase));
    vec3 derivative=cos(phase)*height*vec3(.148,.225,.09)*filtered;
    float exposed=lakeFetch(bank);
    slope*=mix(.70,1.04,group);
    slope+=(lakeWind*(derivative.x+derivative.z)+lakeCross*derivative.y)*exposed;
    ridge=dot(sin(phase)*filtered,vec3(.56,.29,.15))*exposed;
  }
  return vec3(slope,ridge);
}
float lakeShallows(vec2 p,float bank,float px,float group){
  // Refracted wavelets spend their last metres approximately parallel to
  // the shoreline. On sheltered banks the small glints die out before land.
  float shore=smoothstep(.25,4.2,bank)*(1.-smoothstep(7.,24.,bank));
  vec2 moving=p-lakeWind*lsWaterTime*.93;
  float fleck=lsFiltered(moving*.065,px*.065);
  float entering=bank*.48+lsWaterTime*1.47+.86*sin(dot(p,vec2(.052,-.025)))+1.45*fleck;
  float lip=smoothstep(.69,.97,cos(entering))*(1.-smoothstep(.50,2.6,fwidth(entering)));
  return shore*lip*smoothstep(.28,.74,fleck)*(.25+.75*group);
}
// A little wind riffles the exposed shoulders of the waves. Only broken
// segments catch the sun or moon; protected water remains comparatively dark.
float lakeCaplets(vec2 p,float px,float group,float ridge){
  vec2 side=vec2(-lakeWind.y,lakeWind.x);
  vec2 w=vec2(dot(p,lakeWind),dot(p,side));
  float breakup=lsFiltered(w*vec2(.058,.16)-vec2(lsWaterTime*.074,0.),px*.16);
  float phase=w.x*.97-lsWaterTime*2.47+2.06*sin(w.y*.081+w.x*.023)+2.65*breakup;
  float lip=smoothstep(.44,.92,cos(phase))*(1.-smoothstep(.72,2.8,fwidth(phase)));
  float pieces=smoothstep(.35,.73,breakup)*(.31+.69*group);
  return lip*pieces*smoothstep(.04,.74,ridge);
}
float breakingFoam(vec2 p,float bank,float px,float group,float ridge){
  // A breaking front curves around the OSM land/water contact. Behind its
  // curling lip the water retains fragile, irregular rafts of foam.
  float wet=max(0.,bank);
  float nearBank=(1.-smoothstep(13.,57.,wet))*smoothstep(-8.,2.,bank);
  if(px>17.)return 0.;
  vec2 moving=p-bayWind*lsWaterTime*1.7;
  float wetPatch=lsFiltered(moving*.079,px*.079),cells=lsFiltered((p-bayWind*lsWaterTime*.96)*.36,px*.36);
  float along=dot(p,vec2(.408,.913));
  float phase=wet*.262+lsWaterTime*1.46+.62*sin(along*.063)+.92*sin(along*.029)
    +1.45*(wetPatch-.5)+.58*(cells-.5);
  float cap=cos(phase)*(1.-smoothstep(.46,2.8,fwidth(phase)));
  float outer=smoothstep(.31,.86,cap),inner=smoothstep(.80,.97,cap);
  float envelope=smoothstep(.055,.79,group)*(.24+.76*smoothstep(.19,.70,wetPatch));
  float breaker=nearBank*envelope*(.63*inner+.37*outer*smoothstep(.23,.71,cells));
  float backwash=nearBank*envelope*.17*smoothstep(.18,.73,cap)*smoothstep(.51,.75,cells);
  vec3 gravity=swellPhases(p);
  float face=gravity.x+.35*sin(gravity.y);
  float curl=smoothstep(.72,.97,sin(face))*(1.-smoothstep(.61,2.8,fwidth(face)));
  vec2 windCoords=vec2(dot(moving,bayWind),along);
  float ends=lsFiltered(windCoords*vec2(.024,.066),px*.066);
  float crests=curl*smoothstep(.33,.76,group)*smoothstep(.46,.78,ends)
    *smoothstep(.02,.60,ridge)*(.29+.71*smoothstep(.30,.68,cells));
  float detail=1.-smoothstep(.18,.8,px);
  float bubbles=lsFiltered(moving*1.32+cells,px*1.32);
  float strands=1.-smoothstep(.055,.24,abs(bubbles-.50+(cells-.50)*.22));
  float froth=mix(.75,.25+.75*strands,detail);
  return (breaker+backwash+.81*crests)*froth*(1.-smoothstep(4.,17.,px));
}
`;
