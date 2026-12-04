import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {rings} from './blocks.js';
const shader={name:'Huangpu reflections',uniforms:{color:{value:new T.Color()},tDiffuse:{value:null},textureMatrix:{value:new T.Matrix4()},clock:{value:0},night:{value:0},clay:{value:0}},
  vertexShader:`uniform mat4 textureMatrix;uniform float clock;attribute float channel;varying vec3 p;varying vec4 reflection;varying float river;
  void main(){vec4 vertex=vec4(position,1.);p=(modelMatrix*vertex).xyz;river=channel;
    float swell=.23*sin(p.z*.030+p.x*.012-clock*.91)+.13*sin(p.x*.055-p.z*.012-clock*1.15);
    float group=.32+.68*pow(.5+.5*cos(p.z*.006-clock*.35+.7*sin(p.x*.008)),3.);
    vertex.z+=swell*group*channel;p=(modelMatrix*vertex).xyz;reflection=textureMatrix*vertex;gl_Position=projectionMatrix*modelViewMatrix*vertex;}`,
  fragmentShader:`uniform sampler2D tDiffuse;uniform float night,clay,clock;varying vec3 p;varying vec4 reflection;varying float river;
    float rnd(vec2 q){vec3 v=fract(vec3(q.xyx)*.1031);v+=dot(v,v.yzx+31.1);return fract((v.x+v.y)*v.z);}
    float noise2(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y);}
    float wave(float u){return cos(u)*(1.-smoothstep(.8,3.14,fwidth(u)));}
    void main(){
      float t=clock*(.64+.36*river);vec2 drift=p.xz+vec2(.45,.98)*t;
      float eddy=noise2(drift*.013),rib=dot(p.xz,vec2(.28,.96)),crossing=dot(p.xz,vec2(-.96,.28));
      float packet=.28+.72*pow(.5+.5*cos(.012*rib-.68*t+7.*eddy),2.);
      float longwave=wave(rib*.105-.98*t+5.7*eddy),crosswave=wave(crossing*.19+.83*t+3.*eddy);
      float ripple=wave(.67*rib+1.94*t+noise2(drift*.083)*5.),cap=wave(.55*crossing-2.4*t+5.6*noise2(drift*.094));
      vec2 slope=(.93*vec2(.63,.82)*longwave+.57*vec2(.89,-.38)*crosswave)*(.066+.093*packet)+.038*vec2(ripple+cap,cap-ripple);
      slope*=.6+.4*river;vec3 n=normalize(vec3(slope.x,1.,slope.y));
      float depth=distance(p,cameraPosition),fresnel=pow(1.-max(dot(n,normalize(cameraPosition-p)),0.),2.);
      vec2 uv=reflection.xy/reflection.w,distort=slope*(.015+.012*(1.-smoothstep(90.,2200.,depth)));
      vec2 q=clamp(uv+distort,vec2(.004),vec2(.996));
      vec3 mirror=texture2D(tDiffuse,q).rgb*.68+texture2D(tDiffuse,q+vec2(.0009,.0021)).rgb*.16+texture2D(tDiffuse,q-vec2(.0009,.0021)).rgb*.16;
      float sediment=.32+.48*noise2(drift*.0018)+.13*eddy;
      vec3 deep=mix(mix(vec3(.034,.101,.099),vec3(.116,.114,.064),sediment),mix(vec3(.012,.033,.044),vec3(.018,.044,.055),eddy),night);
      vec3 surface=mix(deep,mirror,mix(.14+.48*fresnel,.38+.54*fresnel,night));
      float wake=(ripple*.6+cap*.4)*(.5+.5*eddy);surface+=mix(vec3(.013,.017,.014),vec3(.004,.006,.005),night)*wake;
      float flash=pow(max(0.,dot(reflect(normalize(p-cameraPosition),n),normalize(vec3(-.62,.27,.71)))),75.);
      surface+=vec3(.49,.44,.30)*flash*(1.-.97*night)+clamp(max(0.,longwave+crosswave-1.52)*packet,0.,.22)*mix(vec3(.17,.19,.17),vec3(.023,.035,.043),night);
      gl_FragColor=vec4(mix(surface,vec3(.37,.45,.45),clay*.82),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`};
export function makeRiver(g,ground,uniforms){
  const position=[],channels=[],indices=[],quayPos=[],quayUV=[],quayIndex=[],posts=[],bulbs=[];
  for(const body of g.water){
    const contours=rings(body.rings);if(!contours.length)continue;
    const wide=/黄浦|Huangpu/i.test(body.name||''),otherRiver=/苏州|吴淞|Suzhou/i.test(body.name||'');
    const joined=contours.flat(),level=Number.isFinite(body.level)?body.level:0;
    const triangles=T.ShapeUtils.triangulateShape(contours[0],contours.slice(1)),cache=new Map();
    function vertex(q){const k=q.x.toFixed(2)+','+q.y.toFixed(2);if(cache.has(k))return cache.get(k);
      const i=position.length/3;position.push(q.x,-q.y,level+.078);channels.push(wide?1:otherRiver?.48:.12);cache.set(k,i);return i;}
    function split(a,b,c,depth){
      const ab=a.distanceToSquared(b),bc=b.distanceToSquared(c),ca=c.distanceToSquared(a),max=Math.max(ab,bc,ca);
      const d=Math.hypot((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3),step=wide&&d<4300?83:wide?245:otherRiver&&d<2800?75:1e5;
      if(max>step*step&&depth<8){let p=a,q=b,r=c;if(max===bc){p=b;q=c;r=a;}else if(max===ca){p=c;q=a;r=b;}
        const mid=p.clone().lerp(q,.5);split(p,mid,r,depth+1);split(mid,q,r,depth+1);}
      else indices.push(vertex(a),vertex(c),vertex(b));}
    for(const [a,b,c] of triangles)split(joined[a],joined[b],joined[c],0);
    if(!wide&&!otherRiver)continue;
    for(const ring of contours){
      const dir=Math.sign(T.ShapeUtils.area(ring));let done=0,next=3;
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz);if(len<.07)continue;
        if(Math.min(Math.hypot(a.x,a.y),Math.hypot(b.x,b.y))<3600&&len<600){
          const rx=dir*dz/len,rz=-dir*dx/len,ha=Math.max(level+.55,ground(a.x+rx*2,a.y+rz*2))+.12,hb=Math.max(level+.55,ground(b.x+rx*2,b.y+rz*2))+.12;
          const j=quayPos.length/3;
          for(const [p,h,u] of [[a,ha,done],[b,hb,done+len]]){
            quayPos.push(p.x,h-6,p.y,p.x,h,p.y,p.x+rx*1.3,h+.036,p.y+rz*1.3);quayUV.push(u,-6,u,0,u,1.3);}
          quayIndex.push(j,j+1,j+4,j,j+4,j+3,j+1,j+2,j+5,j+1,j+5,j+4);
          if(wide&&Math.abs((a.x+b.x)/2)<1300&&a.y>-790&&a.y<1230){
            while(next<done+len){const f=(next-done)/len;if(f>=0){
              const x=a.x+dx*f+rx*.45,z=a.y+dz*f+rz*.45,y=ha+(hb-ha)*f;
              posts.push([x,y+.49,z]);if(Math.floor(next/3.6)%6===0)bulbs.push(x,y+1.70,z);}
              next+=3.6;}
            const at=quayPos.length/3;
            for(const [p,y,u] of [[a,ha,done],[b,hb,done+len]]){quayPos.push(p.x+rx*.45,y+.82,p.y+rz*.45,p.x+rx*.45,y+.92,p.y+rz*.45);quayUV.push(u,.82,u,.92);}
            quayIndex.push(at,at+2,at+1,at+1,at+2,at+3);
          }else next=done+len+1.8;
        }else next=done+len+1.8;done+=len;
      }
    }
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(position,3));geom.setAttribute('channel',new T.Float32BufferAttribute(channels,1));geom.setIndex(indices);geom.computeBoundingSphere();
  const water=new Reflector(geom,{shader,textureWidth:1152,textureHeight:704,multisample:0,clipBias:.0014});water.rotation.x=-Math.PI/2;water.material.side=T.DoubleSide;Object.assign(water.material.uniforms,uniforms);
  const reflect=water.onBeforeRender.bind(water);let previous=-1000,lastMatrix=new T.Matrix4(),invalid=true;
  water.onBeforeRender=(renderer,scene,camera,...etc)=>{
    if(!camera.isPerspectiveCamera)return;const now=performance.now(),moved=!lastMatrix.equals(camera.matrixWorld);
    if(invalid||now-previous>(moved?82:155)){reflect(renderer,scene,camera,...etc);lastMatrix.copy(camera.matrixWorld);previous=now;invalid=false;}};
  const quays=new T.Group(),quay=new T.BufferGeometry();quay.setAttribute('position',new T.Float32BufferAttribute(quayPos,3));quay.setAttribute('uv',new T.Float32BufferAttribute(quayUV,2));quay.setIndex(quayIndex);
  const stone=new T.ShaderMaterial({side:T.DoubleSide,uniforms,vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float night,clay;varying vec2 coord;void main(){float j=min(fract(coord.x/1.65+floor(coord.y/.67)*.5),fract(coord.y/.67));
      vec3 mat=mix(vec3(.213,.211,.191),vec3(.304,.296,.267),smoothstep(.015,.065,j));
      float rail=step(.79,coord.y)*step(coord.y,.94);mat=mix(mat,vec3(.104,.105,.098),rail);
      mat*=.74+.26*smoothstep(-3.,.4,coord.y);vec3 c=mix(mat,mat*.12+vec3(.055,.029,.009)*smoothstep(-1.5,0.,coord.y),night);
      gl_FragColor=vec4(mix(c,vec3(.63),clay*.8),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});quays.add(new T.Mesh(quay,stone));
  if(posts.length){const m=new T.InstancedMesh(new T.CylinderGeometry(.07,.11,1.02,5),new T.MeshStandardMaterial({color:'#5e6661',roughness:.73}),posts.length),matrix=new T.Matrix4();
    posts.forEach((q,i)=>m.setMatrixAt(i,matrix.makeTranslation(...q)));quays.add(m);}
  if(bulbs.length){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(bulbs,3));
    const m=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:'void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(1.3+550./max(1.,-v.z),1.4,7.);}',
      fragmentShader:'uniform float night;void main(){float a=1.-smoothstep(.09,.49,length(gl_PointCoord-.5));gl_FragColor=vec4(1.,.72,.38,a*night);}'});
    quays.add(new T.Points(g,m));}
  return {water,quays,invalidate(){invalid=true;},dispose(){water.getRenderTarget().dispose();}};
}

