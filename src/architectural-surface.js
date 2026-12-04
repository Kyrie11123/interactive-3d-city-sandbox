// Metre-scale architectural skin shared by Shenzhen and Hangzhou. No bitmap atlas is required.
export const facadeFiltering=`float bHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
// Integral of a periodic rectangular aperture, for analytic box filtering.
float bIntegral(float x,float duty) { return floor(x)*duty+min(fract(x),duty); }
float bBand(float x,float duty,float width) {
  width=max(.012,width);
  return clamp((bIntegral(x+width*.5,duty)-bIntegral(x-width*.5,duty))/width,0.,1.);
}
`;
export const facadeSurfaces=`
void cityRoofSkin(inout vec3 surface,inout float glassness,float kind,float flag,vec2 bUv){
    // Maintenance seams, folded sheet roofs, clay tiles and intake grilles.
    float scale=flag>2.5 ? .85 : (kind==3. || kind==9. ? 1.27 : (kind==7. ? .48 : 4.8));
    vec2 cell=bUv/vec2(scale,scale*(kind==3. || kind==9. ? 10. : 1.7));
    vec2 pix=fwidth(cell)*1.3;
    float a=bBand(cell.x,.085,pix.x);
    float b=bBand(cell.y,.055,pix.y);
    surface*=1.-(a+(1.-a)*b)*(flag>2.5 ? .20:.135);
    if(flag>2.5 && flag<3.5) {
      float slit=bBand(bUv.y/.46,.38,fwidth(bUv.y/.46)*1.25);
      surface*=1.-.34*slit;
    }
    if(flag>4.5) glassness=.75;
}
void cityWallSkin(inout vec3 surface,out float glassness,vec4 bMeta,vec2 bFace,vec2 bUv,vec3 bPosition,out vec2 lattice,out vec2 footprint,out float pane,out float lift,out float glassMix,out float bay,out float unique){
  float kind=bMeta.x,seed=bMeta.y,pitch=bMeta.z,height=bMeta.w;
  float style=mod(seed,5.),salt=fract(seed*.00617);
  float width=bFace.x;
  bay=kind==0. ? 2.6+salt*1.1 :
            (kind==3. || kind==9. ? 5.2+salt*1.9 :
            (kind==2. || kind==7. ? 2.8+salt*.8 : 3.35+salt*1.15));
  if(width>6.) bay=width/max(1.,floor(width/bay+.5));
  lattice=bUv/vec2(bay,pitch);
  // Align the upper glazing to the roof datum regardless of source floor count.
  lattice.y+=(ceil(height/pitch-.08)-height/pitch)*.80;
  footprint=fwidth(lattice)*1.22;
  vec2 uv=lattice;
  vec2 paneSize=vec2(.62,.58);
  glassMix=.86;
  vec3 glass=vec3(.105,.220,.249);
  vec3 shell=surface;
  if(kind==0.) {
    paneSize=vec2(style<2. ? .91 : .82,style==3. ? .69 : .83);
    glass=mix(vec3(.073,.157,.196),.60*surface+.097, .29+salt*.21);
    glassMix=.71;
  } else if(kind==1.) {
    paneSize=vec2(style==3. ? .71 : .59,style<2. ? .63 : .55);
    glass=mix(vec3(.086,.146,.17),surface*.42,.24);
  } else if(kind==2. || kind==7.) {
    paneSize=vec2(kind==7. ? .36 : .46,.53);
    glass=kind==7. ? vec3(.103,.075,.055) : vec3(.103,.153,.157);
  } else if(kind==3.) {
    paneSize=vec2(.78,.33);
    glass=vec3(.117,.206,.220);
    glassMix=.72;
  } else if(kind==4.) {
    paneSize=vec2(style<3. ? .80:.64,.58);
    glass=vec3(.107,.188,.202);
  } else if(kind==5.) {
    paneSize=vec2(.84,style<3. ? .48 : .66);
    glass=vec3(.115,.170,.178);
  } else if(kind==6.) {
    paneSize=vec2(style<3. ? .48:.75,.73);
    glass=vec3(.115,.184,.194);
  } else if(kind==8.) {
    paneSize=vec2(.34,.22);
    glass=vec3(.119,.155,.153); glassMix=.62;
  } else {
    paneSize=vec2(.71,.28);glassMix=.68;
  }
  // Every macro zone is built from the same architectural module.
  float serviceZone=kind==0. ? bBand(lattice.y/13.+.09,.077,footprint.y/13.) : 0.;
  float pier=bBand(lattice.x/(style<2. ? 4. : 6.)+.035,kind==1. ? .14 : .075,footprint.x/(style<2. ? 4. : 6.));
  float storeFront=1.-smoothstep(pitch*.81,pitch*1.03,bUv.y);
  if(kind==5. || kind==0. || kind==6.) {
    paneSize=mix(paneSize,vec2(.88,.77),storeFront);
    shell*=1.+.13*storeFront;
  }
  float wx=bBand(uv.x-.5*(1.-paneSize.x),paneSize.x,footprint.x);
  float wy=bBand(uv.y-.5*(1.-paneSize.y),paneSize.y,footprint.y);
  pane=wx*wy;
  float regional=1.-smoothstep(.55,1.8,max(footprint.x,footprint.y));
  unique=bHash(floor(lattice)+vec2(seed*.041,seed*.065));
  vec2 whole=vec2(bPosition.x*.0063+bPosition.z*.0092+bPosition.y*.018,
                  bPosition.y/max(height,12.)*2.8+salt*4.);
  float reflection=.5+.5*sin(whole.x+1.17*sin(whole.y));
  glass*=.91+.19*reflection+(unique-.5)*.25*regional;
  float mullion=bBand(uv.x*2.+.03,.07,footprint.x*2.);
  float ledge=bBand(uv.y-.015,kind==1. || kind==4. ? .118:.063,footprint.y);
  if(kind==0.) {
    shell=mix(surface,vec3(.51,.58,.58),.27+.13*pier);
    pane*=1.-.56*serviceZone;
    glass=mix(glass,surface,.095*mullion);
    shell*=1.-.18*ledge;
    // The light sky above the reflected horizon and shaded street below are
    // evaluated on each real face. Wide glazed bays read at block scale too.
    vec3 worldNormal=normalize(cross(dFdx(bPosition),dFdy(bPosition)));
    vec3 reflected=reflect(normalize(bPosition-cameraPosition),worldNormal);
    float horizon=smoothstep(-.20,.30,reflected.y+.22*clamp(bUv.y/max(height,10.),0.,1.));
    glass=mix(glass*.78,glass*1.28+vec3(.036,.077,.093),horizon);
    float ribs=bBand(lattice.x/(4.+style),style<2. ? .065:.12,footprint.x/(4.+style));
    float belt=bBand(lattice.y/(4.+style),style==2. ? .20:.065,footprint.y/(4.+style));
    float feature=(style==0. || style==3.) ? ribs : (style==2. ? belt : min(1.,ribs*.70+belt*.65));
    pane*=1.-feature*.75;
    shell=mix(shell,mix(vec3(.46,.47,.44),vec3(.54,.485,.39),salt),feature*.64);
    float crown=smoothstep(.955,.981,bUv.y/max(1.,height));
    glass=mix(glass,mix(vec3(.34,.39,.4),vec3(.19,.25,.26),salt),crown*(style==1. ? .9:.32));
  } else if(kind==1.) {
    // Cantilevered balconies have a shaded soffit and a pale, continuous lip.
    float balcony=1.-pier;
    shell*=1.-.46*bBand(uv.y-.115,.13,footprint.y)*balcony;
    shell=mix(shell,vec3(.65,.62,.54),.33*ledge*balcony);
    pane*=1.-.48*pier;
    float recessedBay=bBand(lattice.x/(4.+style),.31,footprint.x/(4.+style));
    shell*=1.-(style==1. || style==4. ? .22:.095)*recessedBay;
    float baseStone=1.-smoothstep(pitch*1.75,pitch*2.08,bUv.y);
    shell=mix(shell,shell*.68+vec3(.022,.011,0),baseStone*.85);
  } else if(kind==3. || kind==8.) {
    float rib=bBand(bUv.x/.58,.20,fwidth(bUv.x/.58)*1.33);
    shell*=1.-.10*rib-.14*ledge;
  } else if(kind==4. || kind==6.) {
    shell*=1.-(kind==4. ? .31 : .13)*ledge;
    pane*=1.-.34*pier;
  } else if(kind==2. || kind==7.) {
    shell*=1.-.16*ledge;
  } else {
    shell*=1.-.22*ledge;
  }
  // Skylight and contact vary with actual elevation on the building.
  lift=clamp(bUv.y/max(7.,min(height,65.)),0.,1.);
  surface=mix(shell,glass,pane*glassMix)*(.85+.15*lift);
  glassness=pane*(kind==0. ? .90:.58);
}
`;
