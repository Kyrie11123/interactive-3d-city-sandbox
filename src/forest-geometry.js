function randomStream(value) {
  let seed=value>>>0;
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

export function canopyStand(T,variant,lobes=7){
  const pos=[],colors=[],idx=[],rand=randomStream(875+variant*503);
  const dark=new T.Color('#406749'),sunlit=new T.Color('#83a568');
  for(let j=0;j<lobes;j++){
    const angle=j*2.399+rand()*.55,rad=j===0?0:lobes===7?.32+rand()*.55:.97*Math.sqrt((j+rand()*.5)/lobes);
    const x=Math.cos(angle)*rad,z=Math.sin(angle)*rad;
    const r=(.34+rand()*.33)*Math.sqrt(7/lobes),h=.66+rand()*.42;
    const start=pos.length/3,shade=rand()*.32;
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3+angle;
      for(let band=0;band<2;band++){
        const f=band?.91:.61,cy=band?h*.66:-.18+.08*rand();
        pos.push(x+Math.cos(a)*r*f,cy,z+Math.sin(a)*r*f);
        const c=dark.clone().lerp(sunlit,shade+.19*band+.12*Math.cos(a)*band);
        colors.push(c.r,c.g,c.b);
      }
    }
    pos.push(x,h,z);const c=dark.clone().lerp(sunlit,.36+shade);colors.push(c.r,c.g,c.b);
    for(let i=0;i<6;i++){
      const a=start+i*2,b=start+((i+1)%6)*2;
      idx.push(a,a+1,b,b,a+1,b+1,a+1,start+12,b+1);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('foliar',new T.Float32BufferAttribute(new Float32Array(pos.length/3).fill(1),1));g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.length/3*2),2));g.setIndex(idx);g.computeVertexNormals();return g;
}
