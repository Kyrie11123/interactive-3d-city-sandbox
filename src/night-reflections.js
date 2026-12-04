// Reflect the real city about the visible water body's measured mesh elevation.
// The map reuses this image while the water normals move under a fixed daylight sky.
export function createWaterReflection(T,uniforms,layers,waterAt,heightAt,datumAt){
  const reflected=new T.PerspectiveCamera(),look=new T.Vector3(),ray=new T.Vector3();
  const normal=new T.Vector3(0,1,0),plane=new T.Plane(),clip=new T.Vector4(),q=new T.Vector4();
  const previousView=new T.Matrix4(),previousProjection=new T.Matrix4(),size=new T.Vector2();
  const visibilityView=new T.Matrix4(),visibilityProjection=new T.Matrix4();
  let target,lastSeconds=-100,lastRevision=-1,width=0,height=0,visible=false,datum=0;
  function findWater(camera){
    const eye=camera.position;
    if(eye.y<.1)return false;
    for(const j of [4,5,3,6,2,1,0])for(const i of [5,3,7,1,9,4,6,2,8,0,10]){
      ray.set((i+.5)/11*2-1,(j+.5)/7*2-1,.5).unproject(camera).sub(eye).normalize();
      if(ray.y>-.012)continue;
      const dist=-eye.y/ray.y;
      if(dist>8300)continue;
      const x=eye.x+ray.x*dist,z=eye.z+ray.z*dist;
      if(!waterAt(x,-z))continue;
      let blocked=false;
      for(const step of [.30,.61,.88]){
        const t=dist*step;
        if(heightAt(eye.x+ray.x*t,eye.z+ray.z*t)>eye.y+ray.y*t+5){blocked=true;break;}
      }
      if(!blocked){datum=datumAt(x,-z);return true;}
    }
    return false;
  }
  function waterInView(camera){
    if(!layers.water.visible)return false;
    if(!visibilityView.equals(camera.matrixWorld)||!visibilityProjection.equals(camera.projectionMatrix)){
      visible=findWater(camera);visibilityView.copy(camera.matrixWorld);visibilityProjection.copy(camera.projectionMatrix);
    }
    return visible;
  }
  function capture(renderer,scene,camera,modelRevision){
    if(!layers.water.visible)return;
    renderer.getDrawingBufferSize(size);
    const w=Math.min(672,Math.max(192,Math.round(size.x*.53))),h=Math.max(96,Math.round(w*size.y/size.x));
    const moved=!previousView.equals(camera.matrixWorld)||!previousProjection.equals(camera.projectionMatrix)||width!==w||height!==h;
    if(moved){
      previousView.copy(camera.matrixWorld);previousProjection.copy(camera.projectionMatrix);
      width=w;height=h;
    }
    if(!waterInView(camera)){uniforms.nsMirrorReady.value=0;return;}
    const time=uniforms.nsWaterClock.value;
    const lightUnchanged=!uniforms.nsWaterNight.value||Math.abs(lastSeconds-time)<1/12;
    if(!moved&&lastRevision===modelRevision&&lightUnchanged&&uniforms.nsMirrorReady.value)return;
    lastSeconds=time;lastRevision=modelRevision;
    if(!target){
      target=new T.WebGLRenderTarget(w,h,{depthBuffer:true,stencilBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
      uniforms.nsMirrorMap.value=target.texture;
    }else if(target.width!==w||target.height!==h)target.setSize(w,h);
    reflected.copy(camera,false);reflected.position.y=2*datum-camera.position.y;
    camera.getWorldDirection(look);look.y*=-1;look.add(reflected.position);
    reflected.up.setFromMatrixColumn(camera.matrixWorld,1).reflect(normal);
    reflected.lookAt(look);reflected.updateMatrixWorld(true);
    const proj=reflected.projectionMatrix;
    uniforms.nsMirrorPV.value.multiplyMatrices(proj,reflected.matrixWorldInverse);
    // Oblique near clipping keeps ground underneath the water out of the image.
    plane.set(normal,-datum-.20).applyMatrix4(reflected.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const e=proj.elements;
    q.set((Math.sign(clip.x)+e[8])/e[0],(Math.sign(clip.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
    clip.multiplyScalar(2/clip.dot(q));e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1;e[14]=clip.w;
    const prior=renderer.getRenderTarget(),xr=renderer.xr.enabled,shadow=renderer.shadowMap.autoUpdate;
    layers.water.visible=false;
    try{
      renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,reflected);
    }finally{
      layers.water.visible=true;renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadow;renderer.setRenderTarget(prior);
    }
    uniforms.nsMirrorReady.value=1;
  }
  return {capture,waterInView};
}

export const reflectedLightShader=`
uniform float nsWaterNight,nsWaterClock,nsMirrorReady;
uniform mat4 nsMirrorPV;
uniform sampler2D nsMirrorMap;
vec4 nsWaterReflection(vec3 eye,float bank,float distanceToEye,vec2 slopes){
  if(nsMirrorReady<.5)return vec4(0.);
  vec4 h=nsMirrorPV*vec4(lsWorld,1.);
  vec2 uv=h.xy/h.w*.5+.5;
  vec2 margin=min(uv,1.-uv);
  if(min(margin.x,margin.y)<-.05)return vec4(0.);
  vec2 surfaceNormal=vec2(-slopes.x,slopes.y);
  vec2 right=normalize(vec2(-eye.z,eye.x)+.00001);
  vec2 forward=vec2(right.y,-right.x);
  float openWater=smoothstep(4.,175.,max(0.,bank));
  float spread=mix(.45,1.18,openWater);
  vec2 warp=vec2(dot(surfaceNormal,right)*.15,dot(surfaceNormal,forward)*.32)*spread;
  vec2 lookup=clamp(uv+warp,vec2(.002),vec2(.998));
  vec2 soft=vec2(.0019,.0043)*(.65+openWater);
  vec3 reflection=texture2D(nsMirrorMap,lookup).rgb*.63;
  reflection+=texture2D(nsMirrorMap,clamp(lookup+soft,vec2(.002),vec2(.998))).rgb*.22;
  reflection+=texture2D(nsMirrorMap,clamp(lookup-soft*.85,vec2(.002),vec2(.998))).rgb*.15;
  float fleck=clamp(.86+dot(surfaceNormal,forward)*2.6,.46,1.35);
  float fres=.17+.46*pow(1.-clamp(eye.y,0.,1.),2.);
  float reach=mix(1.,.59,openWater)*(1.-smoothstep(2700.,5500.,distanceToEye));
  return vec4(reflection,clamp(fres*fleck*reach,0.,.80));
}
`;
