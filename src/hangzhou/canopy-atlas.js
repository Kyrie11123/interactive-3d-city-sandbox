import * as T from 'three';

export const forestBounds=[-17100,-4900,-4780,7260];
export const onHillside=(x,z)=>x>forestBounds[0]+30&&x<forestBounds[2]-30&&z>forestBounds[1]+30&&z<forestBounds[3]-30;

// In long mountain views every visible silhouette belongs to a planted tree.
// The high-detail stand supplies its geometry as the camera descends. Drawing
// a single shared displaced surface would intersect steep DEM faces, merging
// whole hillsides into artificial patches.
export function canopyAtlas(geo,ground,group,uniforms,records,count,removed){
  const texture=geo.groundDetail?.canopy;if(!texture)return false;
  const {optical,limits}=geo.groundDetail.canopyContext,size=new T.Vector2();
  const terrain=geo.cover,mask=terrain.bytes||Uint8Array.from(atob(terrain.data),c=>c.charCodeAt(0));
  const [a,b,c,d]=geo.bounds,tiles=new Map(),slopeCache=new Map();
  for(let id=0;id<count;id++){
    const k=id*8,sp=records.getUint8(k+6);if(![0,3,4].includes(sp)||removed.has(id))continue;
    const x=records.getInt16(k,true),z=records.getInt16(k+2,true);
    if(!onHillside(x,z))continue;
    const col=Math.floor((x-a)/(c-a)*terrain.nx),row=Math.floor((z-b)/(d-b)*terrain.nz);
    if(mask[row*terrain.nx+col]!==10)continue;
    const sx=Math.floor(x/48),sz=Math.floor(z/48),skey=sx*2048+sz;
    let face=slopeCache.get(skey);
    if(!face){const px=(sx+.5)*48,pz=(sz+.5)*48;face=[(ground(px-20,pz)-ground(px+20,pz))/40,(ground(px,pz-20)-ground(px,pz+20))/40];slopeCache.set(skey,face);}
    const key=Math.floor(x/560)*256+Math.floor(z/560);
    let tile=tiles.get(key);if(!tile){tile={p:[],form:[],slope:[]};tiles.set(key,tile);}
    const h=records.getUint8(k+4)*.1,r=records.getUint8(k+5)*.1,seed=records.getUint8(k+7)/255;
    tile.p.push(x,ground(x,z)+h*.65,z);tile.form.push(r,h,sp,seed);tile.slope.push(...face);
  }
  const mat=new T.ShaderMaterial({uniforms:{...uniforms,canopies:{value:texture},optical:{value:optical},
    relief:{value:geo.groundDetail.form},bounds:{value:limits},pixels:{value:768}},
    vertexShader:`attribute vec4 shape;attribute vec2 slope;uniform float pixels,night,clay;
    uniform vec4 bounds;uniform sampler2D canopies,optical,relief;varying vec4 tree;varying vec3 pigment;varying float distanceToTree;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;distanceToTree=distance(cameraPosition,position);
      float diameter=shape.x*2.,span=max(diameter,shape.y*.80),pitch=abs(normalize(position-cameraPosition).y);
      tree=vec4(diameter/span,mix(.80*shape.y,diameter,pitch)/span,shape.z,shape.w);
      gl_PointSize=clamp(span*projectionMatrix[1][1]*pixels*.50/max(1.,-mv.z),1.1,84.);
      vec3 n=normalize(vec3(slope.x,1.,slope.y));vec2 uv=(position.xz-bounds.xy)/bounds.zw;
      vec3 opticalColour=texture2D(optical,uv).rgb,terrain=texture2D(relief,uv).rgb;
      vec4 grove=texture2D(canopies,(position.xz+vec2(17100.,4900.))/vec2(12320.,12160.));
      float sun=smoothstep(-.38,.80,dot(n,normalize(vec3(-.70,.32,-.63))));
      float valley=clamp(.96-.45*terrain.r+.30*(terrain.g-.5)-.07*terrain.b,.46,1.12);
      vec3 forest=shape.z>3.5?vec3(.038,.080,.035):shape.z>2.5?vec3(.091,.130,.042):vec3(.060,.109,.042);
      vec3 day=mix(forest,clamp(opticalColour,vec3(.027,.045,.022),vec3(.16,.20,.12)),.27);
      day*=(.74+.78*sun)*valley*(.83+.22*shape.w+.18*grove.g);
      vec3 dusk=vec3(.015,.024,.024)*(.64+.86*sun)*valley;
      pigment=mix(day,dusk,night);pigment=mix(pigment,vec3(.48,.52,.41)*(.49+.5*sun),clay);
      float air=.50*(1.-exp(-distanceToTree*.000047));
      pigment=mix(pigment,mix(vec3(.180,.249,.246),vec3(.025,.034,.048),night),air);
    }`,
    fragmentShader:`varying vec4 tree;varying vec3 pigment;varying float distanceToTree;
    void main(){
      if(distanceToTree<600.+210.*tree.w||distanceToTree>11400.)discard;
      vec2 q=(gl_PointCoord-vec2(.5))*2./max(tree.xy,vec2(.38));
      float angle=atan(q.y,q.x),phase=6.283*tree.w;
      if(tree.z>3.5)q.x/=mix(.59,1.05,smoothstep(-1.,.58,q.y));
      float r=length(q),ragged=.065*sin(5.*angle+phase)+.042*cos(7.*angle-phase)+.035*sin(11.*angle+1.6*phase);
      if(r>1.+ragged)discard;
      float z=sqrt(max(0.,1.-r*r)),light=max(0.,dot(vec3(q,z),normalize(vec3(-.69,-.57,.48))));
      float tuft=.05*cos(10.*q.x+4.*sin(3.*q.y+phase))+.045*sin(9.*q.y+phase);
      gl_FragColor=vec4(pigment*(.65+.46*light+.12*z+tuft),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  for(const t of tiles.values()){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(t.p,3));
    g.setAttribute('shape',new T.Float32BufferAttribute(t.form,4));g.setAttribute('slope',new T.Float32BufferAttribute(t.slope,2));
    g.computeBoundingSphere();g.boundingSphere.radius+=24;
    const grove=new T.Points(g,mat);grove.name='西湖远林 · 逐株种植点与坡向';
    grove.onBeforeRender=(renderer)=>{renderer.getDrawingBufferSize(size);mat.uniforms.pixels.value=size.y;};
    group.add(grove);
  }
  return true;
}
