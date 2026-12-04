function randomStream(value) {
  let seed=value>>>0;
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

export function treeGeometry(T,species,lod,variant) {
  const rand=randomStream(100+species*701+variant*199), p=[], colors=[], indices=[], leaves=[], uv=[];
  const bark=new T.Color(['#785e47','#716a52','#705a44','#827159'][species]);
  const foliage=new T.Color(['#496a39','#416e50','#4c7142','#4b784c'][species]);
  const tips=new T.Color(['#90a34b','#83a368','#a6ac59','#95aa59'][species]);
  const vec=(x,y,z)=>new T.Vector3(x,y,z);
  function vertex(v,color,foliar=0,u=0,t=0) {
    p.push(v.x,v.y,v.z);colors.push(color.r,color.g,color.b);leaves.push(foliar);uv.push(u,t);return p.length/3-1;
  }
  function branch(a,b,r1,r2,shade=bark,sides=5) {
    const axis=b.clone().sub(a).normalize();
    const u=axis.clone().cross(Math.abs(axis.y)>.92?vec(1,0,0):vec(0,1,0)).normalize(),v=axis.clone().cross(u);
    const start=p.length/3;
    for(let ring=0;ring<2;ring++)for(let k=0;k<sides;k++){
      const angle=k*Math.PI*2/sides, r=ring?r2:r1;
      const point=(ring?b:a).clone().addScaledVector(u,r*Math.cos(angle)).addScaledVector(v,r*Math.sin(angle));
      vertex(point,shade.clone().multiplyScalar(.84+.16*((k+1)%3)/2));
    }
    for(let k=0;k<sides;k++){
      const i=start+k,j=start+(k+1)%sides;
      indices.push(i,j,i+sides,j,j+sides,i+sides);
    }
  }
  function clump(center,rx,ry,rz,phase,tone,segments,rings) {
    const start=p.length/3, offset=rand()*1.7;
    for(let j=0;j<=rings;j++)for(let i=0;i<segments;i++){
      const angle=i*Math.PI*2/segments+phase+(j%2)*.15,lat=-Math.PI*.5+Math.PI*j/rings;
      const cx=Math.cos(lat)*Math.cos(angle),cy=Math.sin(lat),cz=Math.cos(lat)*Math.sin(angle);
      const relief=1+.10*Math.sin(angle*3+lat*3.5+offset)+.075*Math.sin(angle*5-lat*4+phase);
      const shade=foliage.clone().lerp(tips,Math.min(.92,Math.max(.02,.15+.32*cy+.13*cx+.09*cz+tone+.07*Math.sin(i*5.9+j*1.4))));
      shade.multiplyScalar(.88+.14*cy);
      vertex(center.clone().add(vec(cx*rx*relief,cy*ry*(1+.07*Math.cos(lat)*Math.cos(angle*3)),cz*rz*relief)),shade,1);
    }
    for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
      const a=start+j*segments+i,b=start+j*segments+(i+1)%segments;
      if(j>0)indices.push(a,a+segments,b);
      if(j<rings-1)indices.push(b,a+segments,b+segments);
    }
    if(lod===0){
      const rng=randomStream(108773+Math.round((phase+offset)*2131));
      for(let i=0;i<26;i++){
        const a=rng()*Math.PI*2,lat=(rng()-.43)*2.5,cl=Math.cos(lat),sn=Math.sin(lat);
        const dir=vec(Math.cos(a)*cl,sn,Math.sin(a)*cl);
        const start=center.clone().add(vec(dir.x*rx*.88,dir.y*ry*.88,dir.z*rz*.88));
        const tip=start.clone().add(vec(dir.x*rx*.43,(dir.y+.26)*ry*.48,dir.z*rz*.46));
        const tangent=vec(-Math.sin(a)*rx*.37,(rng()-.5)*ry*.39,Math.cos(a)*rz*.37);
        const leaf=foliage.clone().lerp(tips,.28+tone+.28*rng()).multiplyScalar(1.26);
        const j=vertex(start.clone().sub(tangent),leaf,2,0,0);
        vertex(start.clone().add(tangent),leaf,2,1,0);vertex(tip.clone().add(tangent),leaf,2,1,1);vertex(tip.clone().sub(tangent),leaf,2,0,1);
        indices.push(j,j+1,j+2,j,j+2,j+3);
      }
    }
  }
  const angle0=rand()*6.28;
  const palm=species===3;
  const fork=vec((rand()-.5)*.10,palm?.79:(species===0?.31:.43),(rand()-.5)*.11);
  branch(vec(0,-.022,0),fork,palm?.048:(species===0?.088:.058),palm?.043:.041,bark,lod===0?8:5);
  if(palm) {
    const fronds=lod===0?14:lod===1?11:8;
    for(let f=0;f<fronds;f++){
      const a=angle0+Math.PI*2*f/fronds+(f%2)*.10,reach=.76+rand()*.28;
      const ray=vec(Math.cos(a),0,Math.sin(a)), side=vec(-Math.sin(a),0,Math.cos(a));
      const rise=.15+rand()*.16,fall=.11+rand()*.23;
      const curve=t=>fork.clone().addScaledVector(ray,t*reach).add(vec(0,rise*Math.sin(Math.PI*t)-fall*t*t,0));
      const leafColor=foliage.clone().lerp(tips,.16+rand()*.48);
      const steps=lod===0?12:lod===1?7:4;
      for(let j=0;j<steps;j++){
        const t=(j+.2)/steps, nt=(j+1)/steps;
        if(lod===0)branch(curve(t),curve(nt),.010*(1-t)+.002,.009*(1-nt)+.002,leafColor,3);
        const center=curve(t),end=curve(nt), largeur=(.05+.13*Math.sin(t*Math.PI))*(1-t*.54);
        const shade=leafColor.clone().multiplyScalar(.78+t*.32);
        for(const direction of [-1,1]){
          const blade=curve(Math.min(1,t+.09)).addScaledVector(side,direction*largeur);
          blade.y-=.025+.055*t;
          const aidx=vertex(center,shade,1),bidx=vertex(end,shade,1),cidx=vertex(blade,leafColor,1);
          indices.push(aidx,cidx,bidx);
          if(lod===0){
            const tip=blade.clone().addScaledVector(ray,.05).addScaledVector(side,direction*.014);
            indices.push(cidx,bidx,vertex(tip,leafColor,1));
          }
        }
      }
    }
    clump(fork.clone().add(vec(0,.055,0)),.16,.10,.16,angle0,.12,6,3);
  } else {
    const branches= species===0?7:species===1?6:5;
    const crownY= species===0?.66:species===1?.71:.69;
    const segs=lod===0?10:lod===1?7:5,rings=lod===0?5:lod===1?4:2;
    for(let i=0;i<branches;i++){
      const a=angle0+Math.PI*2*i/branches+(rand()-.5)*.33, reach=(species===0?.58:.5)+rand()*.14;
      const u=vec(Math.cos(a),0,Math.sin(a)),end=vec(u.x*reach,crownY+(rand()-.5)*.18,u.z*reach);
      const middle=fork.clone().lerp(end,.62);middle.y-=.065;
      if(lod<2){
        branch(fork,middle,species===0?.049:.031,.022);
        branch(middle,end,.024,.01);
        if(lod===0 && species===0 && i%2===0){
          const endRoot=middle.clone().add(vec(.016,-middle.y-.006,.013));
          branch(endRoot,middle,.014,.009,bark,4);
        }
      }
      clump(end,.44+rand()*.15,species===0?.16+rand()*.08:.22+rand()*.09,.45+rand()*.09,a,rand()*.16,segs,rings);
      if(lod===0){
        const spit=end.clone().add(vec(u.x*.09,.09,u.z*.09));
        clump(spit,.31,.12,.28,a+.5,.13+rand()*.15,7,3);
      }
    }
    clump(vec(fork.x,.80,fork.z),species===0?.69:.54,.20,species===0?.64:.58,angle0,.20,segs,rings);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('foliar',new T.Float32BufferAttribute(leaves,1));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();return geo;
}

