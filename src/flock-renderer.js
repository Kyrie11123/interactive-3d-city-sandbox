import {birdPose} from './flock-motion.js';

function birdGeometry(T){
  const position=[],parts=[],feather=[];
  function triangle(a,b,c,part,tone){
    for(const p of [a,b,c]){position.push(...p);parts.push(part);feather.push(tone);}
  }
  // Body, folded neck and head: elliptical cross-sections from tail to beak.
  const rings=[[-.35,.024,.035,-.002],[-.21,.092,.085,0],[-.025,.10,.097,.012],
    [.12,.078,.084,.026],[.22,.039,.054,.055],[.286,.053,.060,.080],[.353,.038,.038,.078]];
  const point=(r,j)=>[Math.cos(j*Math.PI/4)*r[1],r[3]+Math.sin(j*Math.PI/4)*r[2],r[0]];
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<8;j++){
    const a=point(rings[i],j),b=point(rings[i],j+1),c=point(rings[i+1],j+1),d=point(rings[i+1],j);
    triangle(a,b,c,0,.12);triangle(a,c,d,0,.12);
  }
  for(let j=0;j<8;j++)triangle(point(rings.at(-1),j),point(rings.at(-1),j+1),[0,.063,.49],3,.62);
  for(const side of [-1,1]){
    const p=(x,y,z)=>[x*side,y,z];
    triangle(p(0,.02,-.16),p(.052,.015,-.48),p(.138,.022,-.445),0,.30);
    triangle(p(0,.02,-.16),p(.138,.022,-.445),p(.055,.02,-.19),0,.27);
    triangle(p(.036,-.01,-.21),p(.062,-.029,-.66),p(.047,-.027,-.70),2,.89);
    // Broad shoulder, a pointed wrist and overlapping primary feathers form
    // the silhouette even midway through a turn, when one wing is edge-on.
    const stations=[[.050,.034,.11,-.20],[.25,.091,.19,-.203],[.48,.108,.177,-.185],
      [.65,.098,.098,-.213],[.80,.072,-.014,-.243],[.94,.047,-.126,-.257],[1.055,.027,-.233,-.241]];
    for(let i=0;i<stations.length-1;i++){
      const [x,y,lead,back]=stations[i],[u,v,nose,tail]=stations[i+1];
      const a=p(x,y,lead),b=p(u,v,nose),c=p(u,v-.037,tail),d=p(x,y-.037,back);
      const tone=i<2?.20+i*.045:.35+(i-2)*.18;
      triangle(a,b,c,1,tone);triangle(a,c,d,1,tone+.055);
    }
    for(let j=0;j<4;j++){
      const x=.71+.071*j,z=-.16-.023*j;
      triangle(p(x,.061,z),p(x+.108,.035,z-.026),p(x+.117,.021,z-.114+j*.012),1,.65+.075*j);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('birdPart',new T.Float32BufferAttribute(parts,1));
  geo.setAttribute('feather',new T.Float32BufferAttribute(feather,1));
  return geo;
}

export function renderFlocks(T,scene,paths,{range=4200,distanceGain=.62,gainDistance=1800,bankLight=0}={}){
  const total=paths.reduce((n,r)=>n+r.birds.length,0),geometry=birdGeometry(T);
  const data=new T.InstancedBufferAttribute(new Float32Array(total*4),4);
  const tones=new T.InstancedBufferAttribute(new Float32Array(total*2),2);
  data.setUsage(T.DynamicDrawUsage);tones.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('birdRhythm',data);geometry.setAttribute('birdTone',tones);
  const uniforms={seconds:{value:0},theme:{value:0},bankLight:{value:bankLight}};
  const material=new T.ShaderMaterial({uniforms,side:T.DoubleSide,
    vertexShader:`
    attribute float birdPart,feather;
    attribute vec4 birdRhythm;
    attribute vec2 birdTone;
    uniform float seconds;
    varying vec3 birdWorld;
    varying float marking,part,species,individual;
    void main(){
      vec3 p=position;
      float egret=birdTone.x;
      if(birdPart>1.5&&birdPart<2.5)p.z=mix(-.21,p.z,egret);
      if(birdPart>2.5)p.z+=(p.z-.34)*egret*.45;
      if(birdPart>.5&&birdPart<1.5){
        float span=abs(p.x);
        float beats=seconds*birdRhythm.y*6.283185+birdRhythm.x;
        float envelope=smoothstep(-.43,.46,sin(seconds*.78+birdRhythm.z)+.32*sin(seconds*1.3+birdRhythm.x));
        float stroke=mix(.095,(sin(beats)+.13*sin(2.*beats+.83))*.87+.11,envelope);
        float wrist=stroke+envelope*(.39*sin(beats-.87)-.23);
        float arm=clamp(span-.055,0.,.425);
        float hand=max(0.,span-.48);
        p.x=sign(p.x)*(.055+arm*cos(stroke)+hand*cos(wrist));
        p.y+=arm*sin(stroke)+hand*sin(wrist);
        p.z-=hand*(.11+.16*envelope*(.5+.5*cos(beats)));
        p.z*=1.+egret*.19;
        p.z+=egret*.055*clamp((span-.13)*1.5,0.,1.);
      }
      vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);
      birdWorld=w.xyz; marking=feather;part=birdPart;species=egret;individual=birdTone.y;
      gl_Position=projectionMatrix*viewMatrix*w;
      // Small fast subjects would leave stale images in the cached water mirror.
      if(abs(projectionMatrix[1][2])>.0001)gl_Position=vec4(3.,3.,2.,1.);
    }`,
    fragmentShader:`
    uniform float theme,bankLight;
    varying vec3 birdWorld;
    varying float marking,part,species,individual;
    void main(){
      vec3 n=normalize(cross(dFdx(birdWorld),dFdy(birdWorld)));
      if(dot(n,cameraPosition-birdWorld)<0.)n=-n;
      float darkTip=smoothstep(.47,.85,marking)*(1.-.88*species);
      vec3 color=mix(vec3(.76,.81,.80),vec3(.087,.119,.142),darkTip);
      color*=mix(.89,1.03,individual);
      if(part>1.5)color=part<2.5?vec3(.115,.124,.117):vec3(.49,.36,.17);
      float sun=max(0.,dot(n,normalize(vec3(-.41,.76,.46))));
      vec3 day=color*(.58+.55*sun+.12*n.y);
      vec3 dusk=color*(vec3(.28,.31,.36)+vec3(.77,.51,.28)*(.18+sun))
        *mix(.42,1.,smoothstep(-.12,.65,n.y));
      float rim=pow(1.-abs(dot(n,normalize(cameraPosition-birdWorld))),2.);
      vec3 night=color*(vec3(.071,.088,.103)+vec3(.12,.13,.14)*(.48+.42*n.y+.10*sun));
      night+=vec3(.028,.035,.039)*rim*(1.-darkTip);
      night+=bankLight*(color*vec3(.20,.21,.205)*(.42+.58*abs(n.y))+vec3(.035,.040,.045)*rim);
      gl_FragColor=vec4(theme<.5?day:(theme<1.5?dusk:night),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const birds=new T.InstancedMesh(geometry,material,total);
  birds.instanceMatrix.setUsage(T.DynamicDrawUsage);birds.name='滨水飞鸟';birds.frustumCulled=false;
  scene.add(birds);
  const routes=paths.map(route=>({route,sphere:new T.Sphere(new T.Vector3(...route.center),route.radius)}));
  const frustum=new T.Frustum(),pv=new T.Matrix4(),oldPV=new T.Matrix4();
  const active=[],dummy=new T.Object3D(),pose=new Float64Array(7);
  dummy.rotation.order='YXZ';
  function inView(camera,mode){
    if(mode==='tower')return false;
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!pv.equals(oldPV)){
      oldPV.copy(pv);frustum.setFromProjectionMatrix(pv);active.length=0;
      for(const r of routes){
        if(r.sphere.distanceToPoint(camera.position)<range&&frustum.intersectsSphere(r.sphere))active.push(r.route);
      }
    }
    return active.length>0;
  }
  function update(t,camera,mode,theme,enabled=true){
    birds.visible=enabled&&inView(camera,mode);birds.count=0;
    if(!birds.visible)return;
    uniforms.seconds.value=t;uniforms.theme.value=theme==='night'?2:theme==='dusk'?1:0;
    const eye=camera.position;
    for(const route of active)for(const bird of route.birds){
      birdPose(route,bird,t,pose);
      dummy.position.set(pose[0],pose[1],pose[2]);
      const distance=dummy.position.distanceTo(eye);
      if(distance>range)continue;
      dummy.rotation.set(-Math.atan(pose[4]),Math.atan2(pose[3],pose[5]),pose[6],'YXZ');
      // A slight boost at neighbourhood scale limits subpixel shimmer on distant wings.
      const scale=bird.scale*(route.egret?1.08:.96)*(1+Math.min(distanceGain,distance/gainDistance));
      dummy.scale.setScalar(scale);dummy.updateMatrix();
      const i=birds.count++;birds.setMatrixAt(i,dummy.matrix);
      data.setXYZW(i,bird.phase,bird.cadence, bird.glide,0);
      tones.setXY(i,route.egret,bird.featherTone);
    }
    data.needsUpdate=true;tones.needsUpdate=true;birds.instanceMatrix.needsUpdate=true;
  }
  return {update,inView,dispose(){scene.remove(birds);geometry.dispose();material.dispose();birds.dispose();}};
}
