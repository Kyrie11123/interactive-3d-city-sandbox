import * as T from 'three';

// The river-facing side is sampled from the Huangpu water polygon. Elevations
// and the typical cross section describe the raised promenade, in project
// metres relative to the river; they are not a flood-defence engineering survey.
export function bundWalk(g,raw){
  const sections=[],z0=-500,z1=1100,step=4;
  const water=g.water.filter(w=>/黄浦|Huangpu/i.test(w.name)),edges=[];
  for(const body of water)for(const flat of body.rings){
    for(let i=0,j=flat.length-2;i<flat.length;j=i,i+=2){
      const a=flat[j],b=flat[j+1],c=flat[i],d=flat[i+1];
      if(Math.max(b,d)<z0-5||Math.min(b,d)>z1+5||b===d)continue;edges.push([a,b,c,d]);
    }
  }
  for(let z=z0;z<=z1;z+=step){
    const xs=edges.filter(([,b,,d])=>(b>z)!==(d>z)).map(([a,b,c,d])=>a+(c-a)*(z-b)/(d-b)).sort((a,b)=>a-b);
    // The main channel spans more than 300 m throughout this reach. Exclude
    // disconnected ponds and inlets instead of tracing their boundaries.
    let west=null;
    for(let i=0;i+1<xs.length;i+=2)if(xs[i+1]-xs[i]>300&&xs[i]>-700&&xs[i]<750){west=xs[i];break;}
    if(west===null)return null;
    sections.push({x:west,z});
  }
  let length=0;
  for(let i=0;i<sections.length;i++){
    const q=sections[i],p=sections[Math.max(0,i-2)],n=sections[Math.min(sections.length-1,i+2)];
    q.dx=(n.x-p.x)/(n.z-p.z);q.factor=Math.hypot(q.dx,1);
    if(i)length+=Math.hypot(q.x-sections[i-1].x,step);
    q.along=length;
  }
  // A GIS cross-street entry cuts the landward step down to a gradual ramp.
  const access=[];
  for(const r of g.roads){
    if(!/footway|steps|pedestrian/.test(r.kind))continue;
    const pts=r.points;
    for(let i=2;i<pts.length;i+=2){
      const x=(pts[i-2]+pts[i])*.5,z=(pts[i-1]+pts[i+1])*.5;
      if(z<=z0||z>=z1)continue;
      const s=sections[Math.round((z-z0)/step)],d=(s.x-x)/s.factor,dx=pts[i]-pts[i-2],dz=pts[i+1]-pts[i-1];
      if(d<6||d>23||Math.abs(dx-s.dx*dz)/s.factor<.57*Math.hypot(dx,dz))continue;
      access.push(s.z);
    }
  }
  function profile(s,u){
    const fade=Math.min(T.MathUtils.smoothstep(s.z,z0,z0+50),1-T.MathUtils.smoothstep(s.z,z1-55,z1));
    const ramp=access.reduce((m,z)=>Math.max(m,1-T.MathUtils.smoothstep(Math.abs(s.z-z),4,17)),0);
    const width=9.6+2.2*Math.cos(s.along*.0031);
    const deck=2.72+.21*Math.cos(s.along*.0015),inner=width+5.8;
    const blend=1-T.MathUtils.smoothstep(u,width-3.1*ramp,inner+4.8*ramp);
    return {fade,deck,width,inner,ramp,blend};
  }
  for(const s of sections)Object.assign(s,profile(s,0));
  function zSection(z){const t=(z-z0)/step,i=Math.max(0,Math.min(sections.length-2,Math.floor(t)));return [sections[i],sections[i+1],t-i];}
  function graded(x,z){
    const base=raw(x,z);if(z<z0||z>z1||x< -500||x>640)return base;
    const [a,b,f]=zSection(z),bank=a.x+(b.x-a.x)*f,fac=a.factor+(b.factor-a.factor)*f;
    const u=(bank-x)/fac;if(u< -1.3||u>25)return base;
    const mix=q=>a[q]+(b[q]-a[q])*f;
    const form=1-T.MathUtils.smoothstep(u,mix('width')-3.1*mix('ramp'),mix('inner')+4.8*mix('ramp'));
    const surface=Math.max(base,mix('deck')-.012*Math.max(0,u));
    return base+(surface-base)*form*mix('fade');
  }
  const positions=[],coords=[],indices=[];
  // Rows at fixed local cross-sections share vertices. The inner strip
  // meets the same sampler used by pedestrians, road ribbons and trees.
  for(let i=0;i<sections.length;i++){
    const s=sections[i],uValues=[1.1,1.55,2.05,s.width*.56,s.width,s.width+1.1,s.inner,s.inner+4.8];
    for(const u of uValues){
      const x=s.x-u*s.factor,z=s.z;positions.push(x,graded(x,z)+.092,z);coords.push(u,s.along);
    }
    if(i)for(let k=0;k+1<uValues.length;k++){
      const a=(i-1)*uValues.length+k,b=a+uValues.length;indices.push(a,a+1,b,b,a+1,b+1);
    }
  }
  return {ground:graded,positions,coords,indices,sections:sections.length,accessCount:new Set(access).size};
}
export function walkMesh(profile,uniforms){
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(profile.positions,3));geom.setAttribute('uv',new T.Float32BufferAttribute(profile.coords,2));geom.setIndex(profile.indices);geom.computeVertexNormals();
  const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:`
    varying vec2 q;varying vec3 n,w;void main(){q=uv;n=normal;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float night,clay;varying vec2 q;varying vec3 n,w;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float joint(vec2 uv){vec2 d=min(fract(uv),1.-fract(uv)),dd=fwidth(uv);return (1.-smoothstep(.008,.012+min(.16,max(dd.x,dd.y)),min(d.x,d.y)))*(1.-smoothstep(.18,.85,max(dd.x,dd.y)));}
    void main(){
      vec2 uv=vec2(q.y/1.48+mod(floor(q.x/.71),2.)*.50,q.x/.71);float seam=joint(uv),stone=h(floor(uv));
      vec3 base=mix(vec3(.26,.269,.252),vec3(.428,.407,.345),stone)*mix(1.,.63,seam);
      float edging=1.-smoothstep(.02,.065+fwidth(q.x),abs(q.x-1.75)-.1);
      base=mix(base,vec3(.144,.151,.142),edging*.78);
      float pool=exp(-.1*pow(mod(q.y+10.8,21.6)-10.8,2.)-.13*pow(q.x-1.9,2.));
      base=mix(base*clamp(.74+.37*normalize(n).y,.5,1.12),base*.126+vec3(.11,.059,.018)*pool,night);
      gl_FragColor=vec4(mix(base,vec3(.62),clay*.87),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(geom,mat);mesh.name='外滩沿江观景平台、铺装与坡道';return mesh;
}
