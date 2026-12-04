import * as T from 'three';

// Sparse optical scatter preserves the sharp edges of the full-resolution
// window image. The working images are one fifth the framebuffer dimensions.
export function cityLightHalo(renderer){
  const triangle=new T.BufferGeometry();
  triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const source={value:null},offset={value:new T.Vector2()},size=new T.Vector2();
  const vertexShader='varying vec2 uv0;void main(){uv0=position.xy*.5+.5;gl_Position=vec4(position,1.0);}';
  function material(body,additive=false){return new T.ShaderMaterial({uniforms:{src:source,delta:offset},vertexShader,
    fragmentShader:'uniform sampler2D src;uniform vec2 delta;varying vec2 uv0;'+body,depthTest:false,depthWrite:false,
    transparent:additive,blending:additive?T.AdditiveBlending:T.NoBlending,toneMapped:false});}
  const extract=material(`vec3 emitAt(vec2 uv){vec3 c=texture2D(src,uv).rgb;
    return c*smoothstep(.62,.94,max(c.r,max(c.g,c.b)))*smoothstep(.32,.76,dot(c,vec3(.22,.64,.14)));}
    void main(){vec2 d=delta*.31;gl_FragColor=vec4(.25*(emitAt(uv0+d)+emitAt(uv0-d)+emitAt(uv0+vec2(-d.x,d.y))+emitAt(uv0+vec2(d.x,-d.y))),1.);}`);
  const blur=`vec3 scatter(){return .25*texture2D(src,uv0).rgb+
    .235*(texture2D(src,uv0+delta*1.25).rgb+texture2D(src,uv0-delta*1.25).rgb)+
    .105*(texture2D(src,uv0+delta*3.17).rgb+texture2D(src,uv0-delta*3.17).rgb)+
    .035*(texture2D(src,uv0+delta*5.65).rgb+texture2D(src,uv0-delta*5.65).rgb);}`;
  const across=material(blur+'void main(){gl_FragColor=vec4(scatter(),1.);}');
  const composite=material(blur+'void main(){gl_FragColor=vec4(scatter()*.38,1.);}',true);
  const scene=new T.Scene(),camera=new T.Camera(),quad=new T.Mesh(triangle,extract);quad.frustumCulled=false;scene.add(quad);
  let frame,bright,soft;
  function draw(mat,texture,dest,x,y){quad.material=mat;source.value=texture;offset.value.set(x,y);
    renderer.setRenderTarget(dest);renderer.render(scene,camera);}
  function render(){
    renderer.getDrawingBufferSize(size);const w=size.x,h=size.y;
    const sw=Math.max(1,Math.ceil(w/5)),sh=Math.max(1,Math.ceil(h/5));
    if(!frame||frame.image.width!==w||frame.image.height!==h){
      frame?.dispose();frame=new T.FramebufferTexture(w,h);frame.minFilter=frame.magFilter=T.LinearFilter;
      if(bright){bright.setSize(sw,sh);soft.setSize(sw,sh);}
      else{bright=new T.WebGLRenderTarget(sw,sh,{depthBuffer:false,stencilBuffer:false});soft=bright.clone();}
    }
    renderer.copyFramebufferToTexture(frame);const auto=renderer.autoClear;
    try{renderer.autoClear=false;draw(extract,frame,bright,1/sw,1/sh);draw(across,bright.texture,soft,1/sw,0);draw(composite,soft.texture,null,0,1/sh);}
    finally{renderer.autoClear=auto;renderer.setRenderTarget(null);}
  }
  return {render,dispose(){frame?.dispose();bright?.dispose();soft?.dispose();for(const m of [extract,across,composite])m.dispose();triangle.dispose();}};
}
