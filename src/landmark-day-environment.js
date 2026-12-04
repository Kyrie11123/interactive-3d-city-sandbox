// A daylight reflection field for exterior facades. Radiance is linear and prefiltered
// by roughness. It is used for specular lighting only, never as a visible backdrop.
export function createLandmarkEnvironment(THREE, renderer) {
  const width=768,height=384,data=new Float32Array(width*height*4);
  const zenith=[.19,.43,.86],horizon=[1.12,1.23,1.32],ground=[.18,.205,.17];
  for(let x=0;x<width;x++){
    const az=(x+.5)/width*Math.PI*2-Math.PI;
    const tower=Math.floor((x+11)/14),lower=0.032+0.105*(.5+.5*Math.sin(tower*53+Math.cos(tower*7)));
    const distant=.042+.038*(Math.sin(3*az)+.38*Math.sin(9*az+1.4));
    const coast=Math.max(0,Math.cos(az-.81));
    for(let y=0;y<height;y++){
      const elevation=Math.sin(((y+.5)/height-.5)*Math.PI);
      const air=Math.pow(Math.max(0,elevation),.56);
      const rim=Math.exp(-Math.pow((elevation-.12)*3.7,2));
      const haze=.17*rim*coast;
      for(let c=0;c<3;c++){
        let value=horizon[c]+(zenith[c]-horizon[c])*air+haze;
        if(elevation<distant)value=[.33,.43,.47][c]+.045*Math.cos(az*6.1);
        if(elevation<lower*(1-coast*.78)){
          const face=.60+.23*Math.cos(az*2.1)+.09*Math.sin(tower*8);
          value=[.50,.56,.58][c]*face;
        }
        if(elevation<-.055)value=ground[c]*(1+.15*Math.cos(az*3.0));
        data[4*(y*width+x)+c]=Math.max(.02,value);
      }
      data[4*(y*width+x)+3]=1;
    }
  }
  const sky=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType);
  sky.mapping=THREE.EquirectangularReflectionMapping;sky.needsUpdate=true;
  const pmrem=new THREE.PMREMGenerator(renderer);
  const result=pmrem.fromEquirectangular(sky);
  sky.dispose();pmrem.dispose();
  return result;
}
