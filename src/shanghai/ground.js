import * as T from 'three';
import {extent,rings} from './blocks.js';

export function bridgeApproach(bridge,terrain){
  if(terrain.shApron||!bridge)return terrain;
  const angle=Number(bridge.footprintYawDegrees)*Math.PI/180,dx=Math.sin(angle),dz=Math.cos(angle),radius=(bridge.spanLength||108.37)*.5;
  const deck=(bridge.y||0)+(bridge.localDeckY||5.9)-.21;
  function graded(x,z){
    const floor=terrain(x,z),rx=x-bridge.x,rz=z-bridge.z;
    if(Math.abs(rx)>160||Math.abs(rz)>160)return floor;
    const along=Math.abs(rx*dx+rz*dz)-radius,cross=Math.abs(rx*dz-rz*dx);
    if(along< -2.4||along>84||cross>24)return floor;
    const grade=(1-T.MathUtils.smoothstep(Math.max(0,along),0,84))*(1-T.MathUtils.smoothstep(cross,8,24));
    return Math.max(floor,floor+(deck-floor)*grade);
  }
  graded.shApron=true;return graded;
}
function paths(ctx,polygons,css){
  ctx.fillStyle=css;
  for(const poly of polygons){
    ctx.beginPath();
    for(const points of poly.rings){ctx.moveTo(points[0],points[1]);for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);ctx.closePath();}
    ctx.fill('evenodd');
  }
}
function urbanShadows(g,models){
  const [x0,z0,x1,z1]=g.bounds,c=document.createElement('canvas');c.width=3072;c.height=Math.round(c.width*(z1-z0)/(x1-x0));
  const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
  ctx.setTransform(c.width/(x1-x0),0,0,c.height/(z1-z0),-x0*c.width/(x1-x0),-z0*c.height/(z1-z0));
  function shade(flat,h){
    const dx=.54*h,dz=.70*h;
    ctx.beginPath();ctx.moveTo(flat[0]+dx,flat[1]+dz);
    for(let i=2;i<flat.length;i+=2)ctx.lineTo(flat[i]+dx,flat[i+1]+dz);
    ctx.closePath();
    for(let i=0,j=flat.length-2;i<flat.length;j=i,i+=2){const ax=flat[j],az=flat[j+1],bx=flat[i],bz=flat[i+1];
      if((bx-ax)*dz-(bz-az)*dx<0)continue;
      ctx.moveTo(ax,az);ctx.lineTo(bx,bz);ctx.lineTo(bx+dx,bz+dz);ctx.lineTo(ax+dx,az+dz);ctx.closePath();}
    ctx.fill();
  }
  ctx.fillStyle='#9898ff';for(const b of g.buildings)shade(b.rings[0],Math.max(2,b.height-(b.base||0)));
  for(const m of models)if(!m.bridge){const [x,z,X,Z]=m.box;shade([x,z,X,z,X,Z,x,Z],Math.min(m.height,(X-x+Z-z)*.82));}
  const bytes=g.plantings;if(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);ctx.globalCompositeOperation='darken';ctx.fillStyle='#ffffa1';
    ctx.beginPath();for(let i=0;i<v.byteLength;i+=8){if(i&&i%4096===0){ctx.fill();ctx.beginPath();}const x=v.getInt16(i,true),z=v.getInt16(i+2,true),r=v.getUint8(i+5)*.1,h=v.getUint8(i+4)*.1;
      if(r<.6)continue;const cx=x+.36*h,cz=z+.48*h;ctx.moveTo(cx+r,cz);ctx.ellipse(cx,cz,r*1.20,r*.89,.77,0,Math.PI*2);}
    ctx.fill();ctx.globalCompositeOperation='source-over';
  }
  const tex=new T.CanvasTexture(c);tex.flipY=false;tex.anisotropy=4;return tex;
}
export function createLand(g,ground,uniforms,models){
  const [x0,z0,x1,z1]=g.bounds,group=new T.Group();
  const mask=document.createElement('canvas');mask.width=4096;mask.height=Math.round(4096*(z1-z0)/(x1-x0));
  const ctx=mask.getContext('2d',{alpha:false});ctx.fillStyle='black';ctx.fillRect(0,0,mask.width,mask.height);
  ctx.setTransform(mask.width/(x1-x0),0,0,mask.height/(z1-z0),-x0*mask.width/(x1-x0),-z0*mask.height/(z1-z0));
  paths(ctx,g.green||[],'#00ff00');paths(ctx,g.water,'#ff0000');
  const wet=new T.CanvasTexture(mask);wet.flipY=false;wet.generateMipmaps=false;wet.minFilter=T.LinearFilter;
  function photo(image,srgb){
    const tex=image?new T.Texture(image):new T.DataTexture(new Uint8Array([157,157,150,255]),1,1,T.RGBAFormat);
    tex.needsUpdate=true;tex.flipY=false;tex.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
    tex.minFilter=image?T.LinearMipmapLinearFilter:T.LinearFilter;tex.anisotropy=6;return tex;
  }
  const ortho=photo(g.orthophoto,true),groundSheet=photo(g.groundMaterialImage,true),shade=urbanShadows(g,models);
  const layerVisibility={value:new T.Vector2(1,1)};
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...uniforms,layerVisibility,shadowMapLand:{value:shade},mask:{value:wet},ortho:{value:ortho},grain:{value:groundSheet},grainOn:{value:+!!g.groundMaterialImage},bounds:{value:new T.Vector4(x0,z0,x1-x0,z1-z0)}},
    vertexShader:'varying vec3 p,n;void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 p,n;uniform vec2 layerVisibility;uniform sampler2D mask,ortho,grain,shadowMapLand;uniform vec4 bounds;uniform float night,clay,grainOn;
      void main(){vec2 uv=(p.xz-bounds.xy)/bounds.zw;vec2 layers=texture2D(mask,uv).rg;if(layers.r>.46)discard;
        vec3 o=texture2D(ortho,uv).rgb;float l=dot(o,vec3(.24,.63,.13)),d=distance(cameraPosition,p);
        float lawn=smoothstep(.25,.65,layers.y);
        vec3 base=mix(vec3(.219,.219,.184),o,.63);base=mix(base,mix(o,vec3(.095,.164,.062),.44),lawn);
        vec2 m=p.xz*.34,card=mix(vec2(1.,1.),vec2(0.,0.),lawn),atlas=(card+.016+fract(m)*.968)*vec2(.25,.5);
        vec3 micro=textureGrad(grain,atlas,dFdx(m)*vec2(.242,.484),dFdy(m)*vec2(.242,.484)).rgb;
        float detail=.52*(1.-smoothstep(38.,580.,d))*grainOn;
        base*=mix(vec3(1.),clamp((micro+.05)/(.1+.05*lawn),vec3(.57),vec3(1.55)),detail);
        vec3 projected=texture2D(shadowMapLand,uv).rgb;
        float lit=mix(1.,projected.r,layerVisibility.x)*mix(1.,projected.b,layerVisibility.y*.70);
        base*=mix(1.,lit,.78-.41*night)*(.80+.36*max(0.,dot(normalize(n),normalize(vec3(-.50,.76,-.64)))));
        base=mix(base,vec3(.67,.69,.62),clay);
        base=mix(base,base*vec3(.095,.122,.157)+vec3(.0015,.005,.009),night);
        gl_FragColor=vec4(mix(base,mix(vec3(.53,.63,.66),vec3(.033,.047,.066),night),min(.79,1.-exp(-d*.000038))),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  // Retain the DEM grid over the whole extent, then add the real foundation edges
  // within each landmark tile without refining the entire neighbouring district.
  for(let z=z0;z<z1;z+=900)for(let x=x0;x<x1;x+=900){
    const xx=Math.min(x1,x+900),zz=Math.min(z1,z+900);
    const local=models.filter(m=>{const r=m.bridge?96:10;return x<m.box[2]+r&&xx>m.box[0]-r&&z<m.box[3]+r&&zz>m.box[1]-r;});
    function axis(a,b,dim){
      const c=Math.ceil((b-a)/65),out=Array.from({length:c+1},(_,i)=>a+(b-a)*i/c);
      for(const m of local){const low=m.box[dim],high=m.box[dim+2],r=m.bridge?90:7;for(let v=low-r;v<=high+r;v+=4)if(v>a&&v<b)out.push(v);}
      return [...new Set(out)].sort((u,v)=>u-v);
    }
    const xs=axis(x,xx,0),zs=axis(z,zz,1),pos=[],idx=[];
    for(const [j,sz] of zs.entries())for(const [i,sx] of xs.entries()){
      const k=pos.length/3;pos.push(sx,ground(sx,sz),sz);
      if(i+1<xs.length&&j+1<zs.length)idx.push(k,k+xs.length,k+1,k+1,k+xs.length,k+xs.length+1);
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();geo.computeBoundingSphere();group.add(new T.Mesh(geo,material));
  }
  return {group,wet,shadows:(buildings,trees)=>layerVisibility.value.set(+buildings,+trees),dispose(){wet.dispose();ortho.dispose();groundSheet.dispose();shade.dispose();}};
}
export function createStreets(g,ground,uniforms,bridge){
  const group=new T.Group(),chunks=new Map(),lamps=[],piers=[];
  ground=bridgeApproach(bridge,ground);
  for(const road of g.roads){
    let flat=road.points;if(!flat||flat.length<4)continue;
    if(road.tunnel&&road.tunnel!=='no'||Number(road.layer)<0)continue;
    const bridgeRoad=road.bridge&&road.bridge!=='no',width=Math.max(1.1,+road.width||6);
    const kind=road.kind||'',walk=/foot|path|pedestrian|steps|cycle/.test(kind),system=/rail|tram/.test(kind),major=!walk&&width>7;
    // In the bridge span the dedicated imported model carries its own actual deck and rails.
    if(road.landmark||bridge&&bridgeRoad&&(/外白渡桥|Waibaidu/i.test(road.name||'')||['w431722284','w431722285'].includes(road.id)))continue;
    if(bridge&&flat.some((v,i)=>i%2===0&&Math.hypot(v-bridge.x,flat[i+1]-bridge.z)<135)){
      const fine=flat.slice(0,2);
      for(let i=2;i<flat.length;i+=2){const x=flat[i-2],z=flat[i-1],dx=flat[i]-x,dz=flat[i+1]-z;
        const near=Math.min(Math.hypot(x-bridge.x,z-bridge.z),Math.hypot(flat[i]-bridge.x,flat[i+1]-bridge.z))<140;
        const n=near?Math.max(1,Math.ceil(Math.hypot(dx,dz)/5)):1;
        for(let j=1;j<=n;j++)fine.push(x+dx*j/n,z+dz*j/n);
      }flat=fine;
    }
    const lengths=[0];for(let i=2;i<flat.length;i+=2)lengths.push(lengths.at(-1)+Math.hypot(flat[i]-flat[i-2],flat[i+1]-flat[i-1]));
    const length=lengths.at(-1);if(length<.2)continue;
    const lampSpacing=major?48:33;let nextLamp=22+Math.abs(flat[0]*.07)%20;
    const b=extent(flat),cell=Math.floor(b.x/1800)+':'+Math.floor(b.z/1800);
    if(!chunks.has(cell))chunks.set(cell,{p:[],m:[],u:[],idx:[]});
    const a=chunks.get(cell);let prev=null;
    const footPromenade=walk&&( /滨江|外滩|亲水|浦江|步行街|世纪大道/.test(road.name||'')||kind==='pedestrian');
    const lanes=Math.min(9,Math.max(1,+road.lanes||Math.round(width/3.6)));
    const startY=ground(flat[0],flat[1]),endY=ground(flat.at(-2),flat.at(-1));
    const lift=Number(road.layer)>0?4.8*Math.min(+road.layer,4):Math.min(8,length*.044);
    for(let i=0;i<flat.length;i+=2){
      const k=i/2,x=flat[i],z=flat[i+1],j=Math.max(0,i-2),l=Math.min(flat.length-2,i+2);
      const dx=flat[l]-flat[j],dz=flat[l+1]-flat[j+1],norm=Math.hypot(dx,dz)||1,rx=-dz/norm,rz=dx/norm,s=lengths[k];
      const t=s/length,deckY=startY+(endY-startY)*t+lift*Math.sin(Math.PI*t);
      const begin=a.p.length/3;
      for(const sign of [-1,1]){
        const px=x+rx*width*.5*sign,pz=z+rz*width*.5*sign;
        a.p.push(px,(bridgeRoad?deckY:ground(px,pz))+.21+(system?.12:walk?.04:0),pz);
        a.u.push(sign,s);a.m.push(width,system?3:footPromenade?2:walk?1:0,lanes);
      }
      if(prev!==null){a.idx.push(prev,begin,prev+1,prev+1,begin,begin+1);}
      prev=begin;
      if(bridgeRoad&&length>125&&i>0&&i+2<flat.length&&Math.floor(lengths[k-1]/60)<Math.floor(s/60))piers.push([x,deckY,z,width]);
      if(i+2>=flat.length||(!major&&!footPromenade))continue;
      const n=lengths[k+1];while(nextLamp<n){
        const f=(nextLamp-s)/(n-s);if(f>=0){const lx=x+(flat[i+2]-x)*f+rx*width*.50,lz=z+(flat[i+3]-z)*f+rz*width*.50;
          lamps.push(lx,ground(lx,lz)+(major?5.8:3.2),lz);}
        nextLamp+=lampSpacing;
      }
    }
  }
  const streetMat=new T.ShaderMaterial({side:T.DoubleSide,uniforms,polygonOffset:true,polygonOffsetFactor:-1.5,polygonOffsetUnits:-2,
    vertexShader:'attribute vec2 streetUV;attribute vec3 roadSpec;varying vec2 u;varying vec3 m,p;void main(){u=streetUV;m=roadSpec;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float night,clay,clock;varying vec2 u;varying vec3 m,p;
      float stripe(float x,float w){return 1.-smoothstep(w*.5,w*.5+max(fwidth(x),.03),abs(x));}
      void main(){float road=1.-step(.5,m.y),rail=step(2.5,m.y),prom=1.-step(.45,abs(m.y-2.));
        float side=abs(u.x),d=distance(cameraPosition,p),edge=(1.-side)*m.x*.5;
        float joints=step(.925,fract(u.y/1.45))+step(.951,fract(u.x*m.x*.88+floor(u.y/1.45)*.5));
        vec3 c=mix(vec3(.093,.104,.106),vec3(.233,.232,.219),step(.5,m.y));c=mix(c,vec3(.311,.294,.270)*(.96-.075*min(1.,joints)),prom);
        float line=abs(fract((u.x*.5+.5)*m.z+.5)-.5)*m.x/m.z;
        float markings=stripe(line,.09)*step(.44,fract(u.y/10.5))*step(1.5,m.z)*step(.6,edge);
        markings=max(markings,stripe(edge-.28,.09));c=mix(c,vec3(.65,.61,.47),road*markings*(1.-smoothstep(175.,900.,d)));
        c=mix(c,vec3(.47,.45,.38),rail*stripe(abs(u.x*m.x*.5)-.72,.12));
        float pool=pow(.5+.5*cos(u.y*.135),6.)*(.21+.79*side);
        vec3 dark=c*.083+vec3(.005,.009,.012)+road*pool*vec3(.027,.018,.009);
        float head=abs(fract((u.y+sign(u.x)*clock*8.)/137.)-.5)*137.;
        dark+=road*stripe(side-.46,.077)*stripe(head,3.6)*mix(vec3(.50,.063,.021),vec3(.63,.57,.42),step(0.,u.x));
        c=mix(c,dark,night);c=mix(c,vec3(.44,.43,.41),clay*.80);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  for(const a of chunks.values()){
    const geo=new T.BufferGeometry();
    for(const [n,data,size] of [['position',a.p,3],['streetUV',a.u,2],['roadSpec',a.m,3]])geo.setAttribute(n,new T.Float32BufferAttribute(data,size));
    geo.setIndex(a.idx);geo.computeBoundingSphere();group.add(new T.Mesh(geo,streetMat));
  }
  const lights=new T.BufferGeometry();lights.setAttribute('position',new T.Float32BufferAttribute(lamps,3));
  const lamp=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(1.2+430./max(1.,-p.z),1.2,5.5);}',
    fragmentShader:'uniform float night,clay;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(1.,.67,.34,(1.-smoothstep(.06,.5,r))*night*(1.-clay));}'});
  group.add(new T.Points(lights,lamp));
  if(piers.length){
    const p=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:'#a29f94',roughness:.88}),piers.length),mat=new T.Object3D();
    for(const [i,[x,y,z,w]] of piers.entries()){const h=Math.max(.5,y-Math.min(0,ground(x,z)-2));mat.position.set(x,y-h/2,z);mat.scale.set(Math.min(w*.43,4),h,2.1);mat.updateMatrix();p.setMatrixAt(i,mat.matrix);}group.add(p);
  }
  return group;
}

