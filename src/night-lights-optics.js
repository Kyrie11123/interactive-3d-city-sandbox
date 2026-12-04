// Scatter only the brightest light in the completed image. Keep the original
// full-resolution, antialiased facades underneath the low-resolution halo.
export function createLightHalo(T,renderer){
  const px=new T.Vector2(),view=new T.Vector2(),camera=new T.Camera();
  const stage=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2));
  quad.frustumCulled=false;stage.add(quad);
  const vertexShader='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const uniforms={source:{value:null},stepUV:{value:px}};
  const pass=(fragment,additive=false)=>new T.ShaderMaterial({uniforms,vertexShader,
    fragmentShader:'varying vec2 v;uniform sampler2D source; uniform vec2 stepUV;'+fragment,
    toneMapped:false,depthWrite:false,depthTest:false,transparent:additive,
    blending:additive?T.AdditiveBlending:T.NoBlending});
  const extract=pass(`vec3 threshold(vec2 p){
    vec3 c=texture2D(source,p).rgb;
    return c*smoothstep(.68,.95,max(max(c.r,c.g),c.b))*
      smoothstep(.40,.84,dot(c,vec3(.22,.61,.17)));
  }
  void main(){vec2 d=.48*stepUV;
    gl_FragColor=vec4(.25*(threshold(v+d)+threshold(v-d)+threshold(v+vec2(d.x,-d.y))+threshold(v+vec2(-d.x,d.y))),1.);
  }`);
  const kernel=`vec3 blur(){
    return texture2D(source,v).rgb*.22
      +(texture2D(source,v+stepUV*1.6).rgb+texture2D(source,v-stepUV*1.6).rgb)*.22
      +(texture2D(source,v+stepUV*3.7).rgb+texture2D(source,v-stepUV*3.7).rgb)*.12
      +(texture2D(source,v+stepUV*6.8).rgb+texture2D(source,v-stepUV*6.8).rgb)*.05;
  }`;
  const across=pass(kernel+'void main(){gl_FragColor=vec4(blur(),1.);}');
  const finish=pass(kernel+'void main(){gl_FragColor=vec4(blur()*.39,1.);}',true);
  let frame,bright,soft;
  function draw(material,target,texture,x,y){
    quad.material=material;uniforms.source.value=texture;px.set(x,y);
    renderer.setRenderTarget(target);renderer.render(stage,camera);
  }
  return ()=>{
    renderer.getDrawingBufferSize(view);
    const w=view.x,h=view.y,sw=Math.max(1,Math.round(w/4)),sh=Math.max(1,Math.round(h/4));
    if(!frame||frame.image.width!==w||frame.image.height!==h){
      frame?.dispose();frame=new T.FramebufferTexture(w,h);frame.minFilter=frame.magFilter=T.LinearFilter;
      if(bright){bright.setSize(sw,sh);soft.setSize(sw,sh);}
      else{bright=new T.WebGLRenderTarget(sw,sh,{depthBuffer:false,stencilBuffer:false});soft=bright.clone();}
    }
    const autoClear=renderer.autoClear;
    renderer.copyFramebufferToTexture(frame);
    try{
      renderer.autoClear=false;draw(extract,bright,frame,1/sw,1/sh);
      draw(across,soft,bright.texture,1/sw,0);
      draw(finish,null,soft.texture,0,1/sh);
    }finally{renderer.autoClear=autoClear;renderer.setRenderTarget(null);}
  };
}
