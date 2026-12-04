// Sky is sampled by direction. Panning across the district keeps the light
// fixed in the world, and the sky never participates in picking or depth tests.
export function createSky(T,scene){
  const dusk={value:0},night={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{skyDusk:dusk,skyNight:night},side:T.BackSide,depthWrite:false,depthTest:false,fog:false,
    vertexShader:`varying vec3 skyDirection;
      void main(){
        skyDirection=position;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`uniform float skyDusk,skyNight;varying vec3 skyDirection;
      void main(){
        vec3 dir=normalize(skyDirection);
        vec3 lightDir=normalize(mix(vec3(-.55,.56,.30),vec3(-.83,.10,-.44),skyDusk));
        float h=clamp(dir.y,0.,1.);
        float towards=max(0.,dot(dir,lightDir));
        vec3 horizon=mix(vec3(.66,.78,.80),vec3(.60,.39,.30),skyDusk);
        vec3 zenith=mix(vec3(.125,.34,.52),vec3(.048,.10,.19),skyDusk);
        vec3 col=mix(horizon,zenith,pow(h,.54));
        col+=mix(vec3(.22,.175,.10),vec3(.51,.25,.075),skyDusk)*pow(towards,15.);
        col+=vec3(1.7,1.18,.62)*smoothstep(.999974,.999996,towards);
        if(skyNight>.5){
          float inland=pow(max(0.,dot(normalize(vec3(-.38,.02,-.91)),dir)),2.);
          vec3 horizonTint=mix(vec3(.040,.063,.108),vec3(.118,.084,.112),inland);
          float haze=exp(-h*(8.2-2.4*inland));
          col=mix(vec3(.006,.013,.038),horizonTint,haze);
          vec3 lunar=normalize(vec3(-.44,.38,-.80));
          float moon=max(dot(dir,lunar),0.);
          col+=vec3(.045,.068,.098)*pow(moon,135.)+vec3(1.55,1.71,1.84)*smoothstep(.99997,.999988,moon);
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky=new T.Mesh(new T.SphereGeometry(1,32,16),material);
  sky.renderOrder=-10000;sky.frustumCulled=false;scene.add(sky);
  return {setTheme(theme){dusk.value=theme==='dusk'?1:0;night.value=theme==='night'?1:0;},update(camera,mode){
    sky.visible=mode!=='tower';sky.position.copy(camera.position);sky.scale.setScalar(camera.far*.45);
  }};
}
