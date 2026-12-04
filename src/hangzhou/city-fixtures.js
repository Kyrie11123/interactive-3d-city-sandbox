// Shenzhen's five tower fixtures, residential stair/rail fittings, industrial
// clerestories and roof-edge kernel from building-material.js. Explicit inputs
// replace Shenzhen material varyings so that both Hangzhou LODs share one rig.
export const cityFixturesGLSL=`
float hzRigIntegral(float x,float duty){return floor(x)*duty+min(fract(x),duty);}
float hzRigBand(float x,float duty,float width){width=max(.012,width);return clamp((hzRigIntegral(x+width*.5,duty)-hzRigIntegral(x-width*.5,duty))/width,0.,1.);}
vec3 hzFixtureColor(vec4 cue,float kind,float seed){
  vec3 light=hzDistrictColour(cue);
  // Some residential lantern and cove fittings have fixed warm-white emitters.
  // They ride the common dimmer cue while adjacent RGB rails keep its hue.
  if(kind==1.||kind==2.||kind==7.){
    float fixedWhite=.21+.58*smoothstep(.34,.84,fract(seed*.08413+.214));
    light=mix(light,vec3(1.22,.67,.29)*dot(cue,vec4(.65,.76,.56,.88)),fixedWhite);
  }else if(kind==3.||kind==6.){
    light=mix(light,vec3(.31,.65,.66)*dot(cue,vec4(.75,.79,.68,.83)),.27);
  }
  return light;
}
float hzRigHead(float phase){
  float x=fract(phase);
  return smoothstep(.04,.20,x)*(1.-smoothstep(.27,.79,x));
}
float hzStreetCircuit(float kind,float seed,vec2 world,float time){
  float fixture=fract(seed*.1271+.286),capacity=mix(.42,1.15,smoothstep(.18,.82,fixture));
  if(kind==1.||kind==2.||kind==7.)capacity=mix(.065,.87,smoothstep(.25,.87,fixture));
  else if(kind==3.||kind==8.||kind==9.)capacity=mix(.055,.68,smoothstep(.24,.87,fixture));
  float block=world.x*.00083-world.y*.00094+.15*sin(world.y*.00083);
  float wave=hzRigHead(time/4.-block+.12*fixture);
  return capacity*mix(.16,1.,wave);
}
vec3 hzFacadeFixtures(vec2 lattice,vec2 pixel,float pane,float kind,float height,vec2 uv,float faceWidth,float seed,float pitch,vec2 facing,vec2 world,float time,vec4 cue){
  float h=clamp(uv.y/max(1.,height),0.,1.);
  float variant=mod(seed,5.);
  float faceX=clamp(uv.x/max(faceWidth,7.),0.,1.);
  float width=max(.5,fwidth(uv.y));
  float crown=1.-smoothstep(.25,.65+width,abs(height-uv.y));
  float edgeX=min(faceX,1.-faceX)*max(7.,faceWidth);
  float corner=1.-smoothstep(.18,.80+min(2.,fwidth(uv.x)),edgeX);
  // Related towers inherit the same rising front; illuminated facade elements
  // and a slight offset for the sides give the block height and a turning corner.
  float address=.00062*world.x-.00039*world.y;
  float ascent=hzRigHead(time*.25-address-h*.86-dot(facing,vec2(.045,.073)));
  float passage=hzRigHead(time*(8./48.)-.57*address-faceX*.62-h*.27);
  float rail=hzRigBand(lattice.y-.04,.15,pixel.y);
  float rib=hzRigBand(lattice.x/(3.+variant),.13,pixel.x/(3.+variant));
  float fixture=0.;
  if(kind==0.){
    float service=hzRigBand(lattice.y/(5.+variant)+.02,.12,pixel.y/(5.+variant));
    if(variant<1.){
      fixture=rib*(.35+.91*ascent)+corner*.21+pane*.095*ascent;
    }else if(variant<2.){
      float swash=faceX*1.08-h*.85+time/12.+address*.73;
      float ribbon=hzRigBand(swash,.19,max(.013,fwidth(swash)));
      fixture=ribbon*(.27+.75*pane+.25*rail)+corner*.16;
    }else if(variant<3.){
      fixture=service*(.37+.86*ascent)+rail*passage*.44+pane*ascent*.10;
    }else if(variant<4.){
      float blade=1.-smoothstep(.035,.15+min(.08,fwidth(faceX)),min(faceX,1.-faceX));
      fixture=blade*(.26+ascent*.82)*(.54+.46*pane)+corner*.36+service*.11;
    }else{
      float screen=hzRigHead(time/6.-h*1.58+.24*sin(faceX*4.2+address));
      float aperture=smoothstep(.04,.16,faceX)*(1.-smoothstep(.84,.96,faceX));
      fixture=pane*aperture*screen*(.33+.68*ascent)+rail*ascent*.18;
    }
    fixture+=crown*(variant==4.?.37:.76);
  }else if(kind==1.||kind==2.||kind==7.){
    float stairPosition=.16+.64*fract(seed*.0573);
    float stair=1.-smoothstep(.70,1.55+min(3.,fwidth(uv.x)),abs(faceX-stairPosition)*max(7.,faceWidth));
    float balcony=hzRigBand(lattice.y/(2.+mod(variant,3.)),.13,pixel.y/(2.+mod(variant,3.)));
    float stairPower=variant<2.?.97:.32,balconyPower=variant<2.?.26:.79;
    float primary=.42+.58*smoothstep(-.12,.51,dot(facing,vec2(.73,.68))*sign(fract(seed*.173)-.49));
    float roofline=variant<2.?.27:variant<4.?.54:.83;
    fixture=roofline*crown+primary*(stairPower*stair*(.32+.67*ascent)+balconyPower*balcony*(.19+.72*passage))+pane*.10*ascent;
  }else if(kind==3.||kind==8.||kind==9.){
    float clerestory=smoothstep(.49,.73,h)*(1.-smoothstep(.87,1.,h));
    fixture=crown*.99+clerestory*(.14+.63*passage)*(.36+.64*pane)+corner*.26;
  }else{
    float cornice=1.-smoothstep(.18,1.10+width,abs(uv.y-min(height*.55,1.12*pitch)));
    fixture=.75*crown+cornice*(.34+.74*passage)+rib*(.20+.50*ascent)+pane*.11*ascent;
  }
  // A contiguous light front stays legible across the whole side of a block.
  // Which architectural surface receives it depends on that block's use.
  float marquee=hzRigHead(time/4.-address*.65-faceX*.63-h*.63);
  float lightShelf=.20+.80*hzRigBand(lattice.y/(3.+mod(variant,3.)),.29,pixel.y/(3.+mod(variant,3.)));
  if(kind==0.)fixture+=marquee*(.21+.76*lightShelf)*(.48+.52*pane);
  else if(kind==1.||kind==2.||kind==7.)fixture+=.34*marquee*(rail+lightShelf*.29)+.14*crown;
  else fixture+=marquee*(.15+.45*lightShelf+.14*corner);
  return hzFixtureColor(cue,kind,seed)*fixture*(.93+.32*fract(seed*.0499))*hzStreetCircuit(kind,seed,world,time);
}
vec3 hzRoofFixtures(float kind,vec3 eave,vec3 world,float seed,vec4 cue,float time){
  float edge=min(eave.x,min(eave.y,eave.z));
  float metres=max(length(dFdx(world.xz)),length(dFdy(world.xz)));
  float halfPixel=clamp(.55*metres,.08,5.);
  float ledWidth=kind==3.?.67:kind==0.?.92:.49;
  float strip=1.-smoothstep(max(.02,ledWidth-halfPixel),ledWidth+halfPixel,edge);
  float aerial=smoothstep(2.5,24.,metres);
  // At high altitude a subpixel strip and its spill are integrated across the
  // roof footprint. Close to the roof, only the actual eave catches light.
  float spill=.10*exp(-edge/3.)+.115*aerial;
  float canopy=1.;
  if(kind==1.||kind==2.||kind==7.)canopy=mix(.21,.94,smoothstep(.15,.84,fract(seed*.3874+.22)));
  return hzFixtureColor(cue,kind,seed)*(.74*strip+spill)*canopy*(.77+.23*fract(seed*.103))*hzStreetCircuit(kind,seed,world.xz,time);
}
`;

// Per-triangle distances to *real* exterior/courtyard edges. Internal roof
// triangulation diagonals stay unlit. Distances interpolate in metres.
export function roofLighting(rings,points,triangles,emit){
  const next=new Int32Array(points.length);let start=0;
  for(const ring of rings){for(let i=0;i<ring.length;i++)next[start+i]=start+(i+1)%ring.length;start+=ring.length;}
  for(const tri of triangles){
    const altitude=tri.map((id,k)=>{
      const ia=tri[(k+1)%3],ib=tri[(k+2)%3];
      if(next[ia]!==ib&&next[ib]!==ia)return -1;
      const a=points[ia],b=points[ib],p=points[id],dx=b.x-a.x,dy=b.y-a.y;
      return Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x))/Math.max(.01,Math.hypot(dx,dy));
    });
    for(let k=0;k<3;k++)emit(tri[k],altitude.map((d,j)=>d<0?800:j===k?d:0));
  }
}

// Splitting a pitched roof on its ridge introduces new vertices. The edge of a
// split triangle counts as an eave only when both ends lie on one source edge.
export function pitchedEaves(rings){
  const boundary=[];
  for(const ring of rings)for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len>.01)boundary.push({a,ux:dx/len,uy:dy/len,len});
  }
  function onEdge(p,q){
    return boundary.some(({a,ux,uy,len})=>{
      const x=p.x-a.x,y=p.y-a.y,v=q.x-a.x,w=q.y-a.y;
      if(Math.abs(x*uy-y*ux)>.04||Math.abs(v*uy-w*ux)>.04)return false;
      const d=x*ux+y*uy,f=v*ux+w*uy;
      return Math.min(d,f)>=-.04&&Math.max(d,f)<=len+.04;
    });
  }
  return function(points){
    const distances=points.map((p,i)=>{
      const a=points[(i+1)%3],b=points[(i+2)%3];
      if(!onEdge(a,b))return -1;
      const dx=b.x-a.x,dy=b.y-a.y;
      return Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x))/Math.max(.01,Math.hypot(dx,dy));
    });
    return points.map((_,i)=>distances.map((d,j)=>d<0?800:i===j?d:0));
  };
}
