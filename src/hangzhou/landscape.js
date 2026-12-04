import * as T from 'three';
import {terrainTiles,coverImage} from './relief.js';
import {improvedGround,makeMountainSurface,mountainStream} from './mountain-terrain.js';
import {landLight} from './horizon.js';
import {mappedSoil,metricPhoto,localLandforms} from './ground-detail.js';
import {makeGongchen,gongchenWays} from './canal-bridge.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {extent,hash,inRing,ringsOf} from './urban-blocks.js';

export function groundSampler(geo){
  const grid=geo.terrain,{nx,nz,bounds,heights}=grid,[x0,z0,x1,z1]=bounds;
  const base=(x,z)=>{
    const u=T.MathUtils.clamp((x-x0)/(x1-x0)*(nx-1),0,nx-1),v=T.MathUtils.clamp((z-z0)/(z1-z0)*(nz-1),0,nz-1);
    const ix=Math.min(nx-2,Math.floor(u)),iz=Math.min(nz-2,Math.floor(v)),index=iz*nx+ix,dx=u-ix,dz=v-iz;
    return (heights[index]*(1-dx)+heights[index+1]*dx)*(1-dz)+(heights[index+nx]*(1-dx)+heights[index+nx+1]*dx)*dz;
  };
  return x0===-18800&&z0===-13300?improvedGround(base):base;
}
export function gradeGround(base,models){
  const zones=models.filter(m=>m.footprint?.length>2&&m.id!=='santan');
  return (x,z)=>{
    let value=base(x,z);
    for(const m of zones){
      // Keep all three vertices of any 20 m terrain triangle touching the
      // foundation coplanar. The extra runout blends into the surveyed plaza.
      const [x0,z0,x1,z1]=m.envelope,apron=m.heritage?4.5:29.5,margin=apron+(m.heritage?5:Math.min(28,Math.max(15,m.width*.08)));
      if(x<x0-margin||x>x1+margin||z<z0-margin||z>z1+margin)continue;
      const ring=m.footprint;if(inRing(x,z,ring)){value=m.y-.02;continue;}
      let d2=Infinity;
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dz=b.y-a.y;
        const t=T.MathUtils.clamp(((x-a.x)*dx+(z-a.y)*dz)/(dx*dx+dz*dz||1),0,1);
        d2=Math.min(d2,(x-a.x-dx*t)**2+(z-a.y-dz*t)**2);
      }
      const distance=Math.sqrt(d2);
      if(distance<margin)value=T.MathUtils.lerp(m.y-.02,value,T.MathUtils.smoothstep(distance,apron,margin));
    }
    return value;
  };
}
function canvasLayer(w=2048){
  const el=document.createElement('canvas');el.width=w;el.height=w;
  return el.getContext('2d',{alpha:false});
}
function path(ctx,rings){
  ctx.beginPath();
  for(const ring of rings){
    ctx.moveTo(ring[0],ring[1]);
    for(let i=2;i<ring.length;i+=2)ctx.lineTo(ring[i],ring[i+1]);
    ctx.closePath();
  }
}

export function makeGround(geo,occluders,models,uniforms,heightAt){
  const [x0,z0,x1,z1]=geo.bounds,ctx=canvasLayer(4096),res=ctx.canvas.width;
  // The two atlas channels share a georeference with the DEM. This clips the
  // uneven ground at the surveyed bank (including islands) without a floating
  // painted disc or coincident water and land triangles.
  ctx.fillStyle='rgb(0,0,255)';ctx.fillRect(0,0,res,res);
  ctx.setTransform(res/(x1-x0),0,0,res/(z1-z0),-x0*res/(x1-x0),-z0*res/(z1-z0));
  for(const green of geo.green){
    path(ctx,green.rings);const g=/forest|wood|scrub/.test(green.kind)?220:/meadow|grass|grassland/.test(green.kind)?130:182;
    ctx.fillStyle='rgb(0,'+g+',255)';ctx.fill('evenodd');
  }
  for(const o of occluders){
    const flat=o.outer.flatMap(p=>[p.x,p.y]);path(ctx,[flat]);
    ctx.strokeStyle='rgba(0,0,20,.22)';ctx.lineWidth=4+Math.min(11,o.height*.032);ctx.stroke();ctx.fillStyle='rgb(0,0,90)';ctx.fill();
  }
  for(const water of geo.water){path(ctx,water.rings);ctx.fillStyle='rgb(255,0,255)';ctx.fill('evenodd');}
  const tex=new T.CanvasTexture(ctx.canvas);tex.flipY=false;
  const shadow=canvasLayer(res);shadow.fillStyle='#fff';shadow.fillRect(0,0,res,res);
  shadow.setTransform(res/(x1-x0),0,0,res/(z1-z0),-x0*res/(x1-x0),-z0*res/(z1-z0));
  shadow.fillStyle='#797b7b';
  function shadeFoot(ring,h){
    const dx=.72*h,dz=-.46*h;
    path(shadow,[ring.map((v,i)=>v+(i%2?dz:dx))]);shadow.fill();
    for(let i=0;i<ring.length;i+=2){
      const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
      path(shadow,[[ax,az,bx,bz,bx+dx,bz+dz,ax+dx,az+dz]]);shadow.fill();
    }
  }
  for(const o of occluders)shadeFoot(o.outer.flatMap(p=>[p.x,p.y]),Math.max(2,o.height-o.base));
  const present=new Set(models.map(m=>m.id));
  for(const r of geo.buildings)if(present.has(r.landmark)&&r.rings.length)shadeFoot(r.rings[0],r.height);
  const shadows=new T.CanvasTexture(shadow.canvas);shadows.flipY=false;
  const optical=geo.orthophoto?new T.Texture(geo.orthophoto):new T.DataTexture(new Uint8Array([107,116,89,255]),1,1);
  optical.flipY=false;optical.colorSpace=T.SRGBColorSpace;optical.needsUpdate=true;optical.anisotropy=4;
  optical.minFilter=T.LinearMipmapLinearFilter;optical.generateMipmaps=true;optical.magFilter=T.LinearFilter;
  const d=coverImage(geo);
  const cover=new T.DataTexture(d?.bytes||new Uint8Array([0]),d?.nx||1,d?.nz||1,T.RedFormat);cover.needsUpdate=true;
  const weights=new Uint8Array((d?.bytes.length||1)*4);
  for(let i=0;i<(d?.bytes.length||0);i++){weights[i*4]=d.bytes[i]===10?255:0;weights[i*4+1]=d.bytes[i]===50?255:0;weights[i*4+3]=255;}
  const softCover=new T.DataTexture(weights,d?.nx||1,d?.nz||1,T.RGBAFormat);
  softCover.minFilter=softCover.magFilter=T.LinearFilter;softCover.needsUpdate=true;
  const limits=new T.Vector4(x0,z0,x1-x0,z1-z0),outer=geo.horizon;
  if(geo.groundDetail)geo.groundDetail.canopyContext={optical,limits};
  const detail=geo.groundDetail;
  const mat=new T.ShaderMaterial({uniforms:{...uniforms,atlas:{value:tex},shadeAtlas:{value:shadows},photo:{value:optical},classes:{value:cover},bounds:{value:limits},
    softCover:{value:softCover},groveRelief:{value:detail?.canopy||cover},materialSheet:{value:detail?.photo||optical},parcelTexture:{value:detail?.zones||cover},reliefTexture:{value:detail?.form||cover},
    farPhoto:{value:outer?.photo||optical},farCover:{value:outer?.cover||cover},farBounds:{value:outer?.uvBounds||limits}},
    vertexShader:`varying vec3 p,n;void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float night,clay,blockVisibility;uniform sampler2D atlas,shadeAtlas,photo,classes;uniform vec4 bounds;varying vec3 p,n;
      uniform sampler2D farPhoto,farCover,softCover,groveRelief;uniform vec4 farBounds;
      ${landLight}
      ${detail?mappedSoil:''}
      void main(){vec2 uv=(p.xz-bounds.xy)/bounds.zw;vec3 masks=texture2D(atlas,uv).rgb;if(masks.r>.5)discard;
        vec3 real=texture2D(photo,uv).rgb;
        float code=floor(texture2D(classes,uv).r*255.+.5);
        float shadowWeight=mix(.27,.65,smoothstep(540.,2300.,distance(cameraPosition,p)));
        float shade=mix(1.,texture2D(shadeAtlas,uv).r,blockVisibility*shadowWeight);
        vec2 weights=texture2D(softCover,uv).rg;
        vec3 c=litTerrain(p,n,real,0.,masks.g,masks.b,shade,night,clay);
        if(weights.x>.001)c=mix(c,litTerrain(p,n,real,10.,masks.g,masks.b,shade,night,clay),weights.x);
        if(weights.y>.001)c=mix(c,litTerrain(p,n,real,50.,masks.g,masks.b,shade,night,clay),weights.y);
        vec2 rim=min(uv,1.-uv)*bounds.zw;
        float seam=1.-smoothstep(0.,360.,min(rim.x,rim.y));
        ${detail?'c=surfaceDetail(c,p,n,uv,night,clay,seam);':''}
        vec2 grove=(p.xz+vec2(17100.,4900.))/vec2(12320.,12160.);
        if(weights.x>.04&&all(greaterThan(grove,vec2(0.)))&&all(lessThan(grove,vec2(1.)))){
          vec4 tops=texture2D(groveRelief,grove);float micro=noise2(p.xz*.13+vec2(noise2(p.xz*.038)*1.9));
          float brush=noise2(p.xz*.042+vec2(noise2(p.xz*.017)*2.6));
          float width=max(fwidth(p.x),fwidth(p.z)),visible=1.-smoothstep(5.,27.,width);
          float fleck=.18*(tops.a*2.-.55)+.31*(brush-.5)+.32*(micro-.5)*visible;
          c*=mix(1.,.87+fleck,weights.x*(.95-.40*night)*(1.-clay));
        }
        if(seam>0.){
          vec2 farUV=(p.xz-farBounds.xy)/farBounds.zw;
          vec3 next=litTerrain(p,n,texture2D(farPhoto,farUV).rgb,floor(texture2D(farCover,farUV).r*255.+.5),0.,1.,1.,night,clay);
          c=mix(c,next,seam);
        }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const terrain=terrainTiles(geo.terrain.bounds,mat,heightAt,models),local=localLandforms(geo,heightAt,uniforms);
  const mountain=makeMountainSurface(heightAt,mat,uniforms,detail?.photo||optical);
  terrain.mesh.add(local.group,mountain.group);
  return {mesh:terrain.mesh,texture:tex,update(eye){terrain.update(eye);local.update(eye);mountain.update(eye);}};

}

export function makeDistantTerrain(geo,uniforms){
  const g=geo.horizon||geo.contextTerrain;if(!g)return null;
  const {bounds:[x0,z0,x1,z1],nx,nz}=g,pos=[],ids=[];
  const [cx,cz,ex,ez]=geo.bounds;
  const detailed=groundSampler(geo),distant=groundSampler({terrain:g});
  const c=canvasLayer(1024),size=c.canvas.width;c.fillStyle='#000';c.fillRect(0,0,size,size);
  c.setTransform(size/(x1-x0),0,0,size/(z1-z0),-x0*size/(x1-x0),-z0*size/(z1-z0));c.fillStyle='#fff';
  for(const body of geo.contextWater||[]){path(c,body.rings);c.fill('evenodd');}
  const wet=new T.CanvasTexture(c.canvas);wet.flipY=false;
  const axis=(start,end,n,lo,hi)=>Array.from(new Set([...Array.from({length:n},(_,i)=>start+(end-start)*i/(n-1)),lo,hi])).sort((a,b)=>a-b);
  const xs=axis(x0,x1,nx,cx,ex),zs=axis(z0,z1,nz,cz,ez);
  for(let row=0;row<zs.length;row++)for(let col=0;col<xs.length;col++){
    const x=xs[col],z=zs[row],idx=row*xs.length+col;
    const outside=Math.hypot(Math.max(cx-x,x-ex,0),Math.max(cz-z,z-ez,0));
    const transition=T.MathUtils.smoothstep(outside,0,450);
    pos.push(x,T.MathUtils.lerp(detailed(x,z),distant(x,z),transition),z);
    if(row<zs.length-1&&col<xs.length-1 &&
       !(x>=cx&&xs[col+1]<=ex&&z>=cz&&zs[row+1]<=ez))
      ids.push(idx,idx+xs.length,idx+1,idx+1,idx+xs.length,idx+xs.length+1);
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));geom.setIndex(ids);geom.computeVertexNormals();
  const fallback=new T.DataTexture(new Uint8Array([89,105,81,255]),1,1);
  fallback.needsUpdate=true;fallback.colorSpace=T.SRGBColorSpace;
  const mat=new T.ShaderMaterial({uniforms:{...uniforms,wet:{value:wet},bounds:{value:new T.Vector4(x0,z0,x1-x0,z1-z0)},
    photo:{value:g.photo||fallback},classes:{value:g.cover||fallback}},side:T.DoubleSide,
    vertexShader:`varying vec3 w,n;void main(){n=normal;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 w,n;uniform vec4 bounds;uniform sampler2D wet,photo,classes;uniform float night,clay;
    ${landLight}
    void main(){vec2 uv=(w.xz-bounds.xy)/bounds.zw;if(texture2D(wet,uv).r>.45)discard;
      vec3 col=litTerrain(w,n,texture2D(photo,uv).rgb,floor(texture2D(classes,uv).r*255.+.5),0.,1.,1.,night,clay);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(geom,mat);mesh.name='杭州周边 · 远山地形';return mesh;
}

const waterShader={
  name:'钱塘江风浪与城市倒影',
  uniforms:{color:{value:new T.Color()},tDiffuse:{value:null},textureMatrix:{value:new T.Matrix4()},shore:{value:null},shoreBounds:{value:new T.Vector4()},seconds:{value:0},night:{value:0},clay:{value:0},reflectionStrength:{value:0}},
  vertexShader:`attribute vec2 hydro;uniform mat4 textureMatrix;uniform float seconds;uniform sampler2D shore;uniform vec4 shoreBounds;
    varying vec4 reflected;varying vec3 waterWorld;varying float regime,planeOffset;
    void main(){vec4 local=vec4(position,1.);waterWorld=(modelMatrix*local).xyz;regime=hydro.x;planeOffset=abs(position.z);
      float lake=1.-step(.4,abs(regime-1.)),still=step(1.6,regime);
      vec2 p=waterWorld.xz;
      if(lake>.5)p=mat2(.76,-.65,.65,.76)*p*1.32;
      if(still>.5)p=mat2(.94,.34,-.34,.94)*p*1.55;
      float t=seconds*mix(1.,.69,lake)*mix(1.,.49,still);
      vec2 flow=mix(vec2(.83,.55),vec2(.31,-.95),lake);float u=dot(flow,p),crossing=dot(vec2(-flow.y,flow.x),p);
      float group=.35+.65*pow(.5+.5*cos(u*.0051-t*.41+.71*sin(crossing*.009)),4.);
      float surge=(sin(u*.027-t*1.23+.62*sin(crossing*.011))+.30*sin(crossing*.048+t*.88))*group;
      float rim=texture2D(shore,clamp((waterWorld.xz-shoreBounds.xy)/shoreBounds.zw,0.,1.)).r;
      local.z+=hydro.y*(1.-rim)*mix(.56,.16,lake)*surge;
      reflected=textureMatrix*local;waterWorld=(modelMatrix*local).xyz;gl_Position=projectionMatrix*modelViewMatrix*local;}`,
  fragmentShader:`uniform sampler2D tDiffuse,shore;uniform vec4 shoreBounds;uniform float seconds,night,clay,reflectionStrength;varying float regime,planeOffset;varying vec4 reflected;varying vec3 waterWorld;
    float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
    float resolved(float phase){float footprint=fwidth(phase);return cos(phase)*(1.-smoothstep(.95,3.14,footprint));}
    void main(){
      float lake=1.-step(.4,abs(regime-1.)),still=step(1.6,regime);
      vec2 p=waterWorld.xz;
      if(lake>.5)p=mat2(.76,-.65,.65,.76)*p*1.32;
      if(still>.5)p=mat2(.94,.34,-.34,.94)*p*1.55;
      float t=seconds*mix(1.,.69,lake)*mix(1.,.49,still);
      float front=dot(p,vec2(.74,.67)),across=dot(p,vec2(-.67,.74));
      vec2 mapUV=(waterWorld.xz-shoreBounds.xy)/shoreBounds.zw;
      float bank=texture2D(shore,clamp(mapUV,0.,1.)).r*step(0.,min(mapUV.x,mapUV.y))*step(max(mapUV.x,mapUV.y),1.);
      vec2 stream=p-vec2(1.7,.72)*t;
      float curl=noise(stream*.010),eddy=noise(stream*.031+vec2(t*.02,19.));
      float patchiness=noise(vec2(front*.011-t*.044,across*.027));
      float packet=smoothstep(.46,.75,patchiness)*(.34+.66*pow(.5+.5*cos(front*.011-t*.48+curl*8.),3.));
      float longFlow=resolved(front*.143-t*1.57+(curl-.5)*11.5+eddy*2.5);
      float crossFlow=resolved(dot(p,vec2(-.56,.81))*.27-t*1.33+eddy*5.9+curl*3.3);
      float ripples=resolved(front*.73-t*2.57+eddy*8.3+3.7*noise(stream*.078));
      float capillary=resolved(across*.55+t*2.4+9.1*noise(stream*.064));
      vec2 facets=vec2(noise(stream*.093+vec2(4.,18.)),noise(stream*.089))-vec2(.5);
      float chop=1.-smoothstep(.55,2.8,fwidth(front)*.13);
      float swell=.064+.102*packet;
      vec2 slopes=vec2(.64*longFlow+.56*crossFlow,.78*longFlow-.47*crossFlow)*swell;
      slopes+=(vec2(ripples+.66*capillary,capillary-.54*ripples)*.061+facets*.19)*chop*(.62+.65*bank+.41*eddy);
      slopes*=1.-.30*lake-.53*still;vec3 N=normalize(vec3(slopes.x,1.,slopes.y));
      vec3 eye=normalize(cameraPosition-waterWorld);
      vec2 uv=reflected.xy/reflected.w;
      float dist=distance(cameraPosition,waterWorld);
      float rippleScale=.029+min(.038,140./max(dist,140.));
      vec2 duv=vec2(N.x+.36*N.z,N.z-.20*N.x)*rippleScale*.83;
      float farField=smoothstep(320.,1850.,dist);
      duv+=.0028*farField*vec2(sin(p.x*.032+p.y*.057-t*.80),sin(.084*across+.028*front-t*.72));
      vec2 rUV=clamp(uv+duv,vec2(.004),vec2(.996));
      vec3 mirror=texture2D(tDiffuse,rUV).rgb*.62+texture2D(tDiffuse,rUV+vec2(.0024,.0019)).rgb*.19+texture2D(tDiffuse,rUV-vec2(.0024,.0019)).rgb*.19;
      float fresnel=.22+.55*pow(1.-max(dot(eye,N),0.),2.);
      float sediment=.11+.38*noise(vec2(front*.0017,across*.0041)+curl)+.44*bank;
      vec3 deep=mix(mix(vec3(.017,.103,.126),vec3(.080,.176,.123),sediment),vec3(.006,.035,.057),night);
      deep=mix(deep,mix(vec3(.030,.119,.111),vec3(.006,.027,.040),night),lake);
      deep=mix(deep,mix(vec3(.047,.103,.065),vec3(.009,.024,.022),night),still);
      vec3 skyGlow=mix(vec3(.24,.38,.41),vec3(.020,.037,.067),night);
      float tolerance=1.+distance(cameraPosition,waterWorld)*.0015;
      mirror=mix(skyGlow,mirror,reflectionStrength*(1.-smoothstep(tolerance,3.*tolerance,planeOffset)));
      float sun=pow(max(dot(reflect(normalize(vec3(.61,-.64,-.45)),N),eye),0.),80.);
      float crest=smoothstep(.61,.93,longFlow*.45+crossFlow*.32+ripples*.23)*packet*smoothstep(.36,.70,eddy+.13*bank);
      vec3 c=mix(deep,mirror,clamp(fresnel+night*.09,0.,.89))+sun*mix(vec3(.39,.32,.21),vec3(.11,.16,.20),night);
      c+=mix(vec3(.068,.095,.076),vec3(.011,.035,.042),night)*crest;
      c=mix(c,vec3(.37,.50,.51)*(.78+.12*longFlow),clay*.52);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};
export function makeWater(geo,uniforms){
  const group=new T.Group(),layers=new Map(),bank=canvasLayer(2048),dims=bank.canvas.width,[x0,z0,x1,z1]=geo.bounds;
  bank.fillStyle='#000';bank.fillRect(0,0,dims,dims);bank.setTransform(dims/(x1-x0),0,0,dims/(z1-z0),-x0*dims/(x1-x0),-z0*dims/(z1-z0));
  for(const body of geo.water){path(bank,body.rings);for(const [width,ink] of [[125,'#373737'],[65,'#737373'],[34,'#b3b3b3'],[15,'#fff']]){bank.lineWidth=width;bank.strokeStyle=ink;bank.stroke();}}
  const shore=new T.CanvasTexture(bank.canvas);shore.flipY=false;
  const waveMeshes=new Map((geo.waterMeshes||[]).map(m=>[m.waterIndex,m]));
  const riverLevel=geo.waterLevel||0,westLake=geo.water.find(w=>w.id==='r2308774');
  const waters=[...geo.water,...(geo.contextWater||[])];
  for(const [idx,body] of waters.entries()){
    const dense=waveMeshes.get(idx),level=body.level??riverLevel;
    const regime=body.surfaceClass==='tidal'||(geo.contextWater||[]).includes(body)?0:body.surfaceClass==='lake'?1:body.surfaceClass==='wetland'?2:3;
    const key=regime===0?'tidal':body.id===westLake?.id?'westlake':regime===2?'wetland':'channels';
    if(!layers.has(key))layers.set(key,{pos:[],hydro:[],index:[],level:key==='westlake'?level:key==='tidal'?riverLevel:level,boxes:[],levels:[]});
    const layer=layers.get(key),offset=layer.pos.length/3,amp=dense?1:0;
    function push(x,z){layer.pos.push(x,-z,level-layer.level);layer.hydro.push(regime,amp);}
    if(dense){const p=dense.points;for(let i=0;i<p.length;i+=2)push(p[i],p[i+1]);for(const i of dense.indices)layer.index.push(offset+i);}
    else{const rings=ringsOf(body);if(!rings.length)continue;const triangles=T.ShapeUtils.triangulateShape(rings[0],rings.slice(1));for(const p of rings.flat())push(p.x,p.y);for(const t of triangles)for(const i of t)layer.index.push(offset+i);}
    const ring=body.rings[0];let ax=Infinity,bz=Infinity,bx=-Infinity,ez=-Infinity;
    for(let i=0;i<ring.length;i+=2){ax=Math.min(ax,ring[i]);bx=Math.max(bx,ring[i]);bz=Math.min(bz,ring[i+1]);ez=Math.max(ez,ring[i+1]);}
    layer.boxes.push([ax,bz,bx,ez]);layer.levels.push([level,(bx-ax)*(ez-bz)]);
  }
  let drawing=false;
  const reflectors=[];
  for(const [key,layer] of layers){
    // Small water bodies at different elevations share a reflection target. Place
    // it on the area-weighted median level and fade it on elevated distant ponds.
    if(key==='channels'||key==='wetland'){
      const half=layer.levels.reduce((sum,s)=>sum+s[1],0)*.5;
      let sum=0,plane=layer.level;
      for(const [level,weight] of layer.levels.sort((a,b)=>a[0]-b[0])){sum+=weight;if(sum>=half){plane=level;break;}}
      for(let j=2;j<layer.pos.length;j+=3)layer.pos[j]+=layer.level-plane;
      layer.level=plane;
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(layer.pos,3));g.setAttribute('hydro',new T.Float32BufferAttribute(layer.hydro,2));g.setIndex(layer.index);
    const wide=key==='tidal'||key==='westlake';
    const water=new Reflector(g,{shader:waterShader,multisample:0,textureWidth:wide?1024:512,textureHeight:wide?640:320,clipBias:.0010});
    water.name={tidal:'钱塘江 · 潮汐与流纹',westlake:'西湖 · 湖光与风浪',wetland:'西溪 · 静水',channels:'运河与城市河网'}[key];
    water.rotation.x=-Math.PI/2;water.position.y=layer.level+.08;water.material.side=T.DoubleSide;
    water.material.uniforms.shore.value=shore;water.material.uniforms.shoreBounds.value.set(x0,z0,x1-x0,z1-z0);Object.assign(water.material.uniforms,uniforms);
    const draw=water.onBeforeRender.bind(water);let stamp=-10000,lastCamera=new T.Matrix4(),revision=-1;
    water.onBeforeRender=(renderer,scene,camera,...rest)=>{
      if(drawing||!camera.isPerspectiveCamera)return;
      if(group.userData.freshReflection){group.userData.frameRevision++;group.userData.freshReflection=false;}
      const eye=camera.position,limit=wide?12500:2700,active=eye.y<limit*.68&&layer.boxes.some(b=>eye.x>b[0]-limit&&eye.x<b[2]+limit&&eye.z>b[1]-limit&&eye.z<b[3]+limit);
      water.material.uniforms.reflectionStrength.value=active?1:0;if(!active)return;
      const now=performance.now(),moved=!lastCamera.equals(camera.matrixWorld);
      if(revision!==group.userData.frameRevision||now-stamp>(moved?(wide?65:185):(wide?155:380))){
        drawing=true;try{draw(renderer,scene,camera,...rest);}finally{drawing=false;}
        stamp=now;revision=group.userData.frameRevision;lastCamera.copy(camera.matrixWorld);
      }
    };
    reflectors.push(water);group.add(water);
  }
  group.userData.frameRevision=0;group.userData.disposeTargets=()=>reflectors.forEach(w=>w.getRenderTarget().dispose());
  group.add(mountainStream(uniforms));
  return group;
}

const widths={motorway:16,trunk:14,primary:13,secondary:10,tertiary:8,residential:5.8,living_street:4,service:3.8,pedestrian:4,path:2.3,footway:2.2,cycleway:2.7,track:3.2,rail:4};
export function makeRoads(geo,heightAt,uniforms){
  const replaced=new Set(gongchenWays);
  const positions=[],distances=[],roadMetrics=[],indices=[],lampPoints=[],lampSeed=[],bridgeSpans=[],rails=[],railIndices=[];
  for(const road of geo.roads){
    if(replaced.has(road.id))continue;
    const kind=String(road.kind),pts=road.points,width=Number(road.width)||widths[kind]||(/_link/.test(kind)?5.4:5);
    if(pts.length<4)continue;
    const bridge=Boolean(road.bridge)&&road.bridge!=='no';const major=width>=8&&kind!=='footway';
    const carriage=major?.76:kind==='footway'||kind==='path'?.37:.59;
    const airborne=!!bridge;let seq=[];
    const spans=road.waterSpans||[];
    const promenade=/白堤|苏堤|杨公堤|钱江.*步道|城市阳台|之江绿道|沿江绿道/.test(road.name||'');
    const [surveyed,lanes]=geo.groundDetail?.roadTags[road.id.split(':')[0]]||[0,0];
    const streetSite=geo.preciseStreets?.indices.get(road.id.split(':')[0])||0;
    const surface=surveyed||(kind==='steps'||promenade||kind==='pedestrian'?3:kind==='track'||kind==='path'?5:kind==='footway'?2:1);
    const laneCount=Math.max(1,Math.min(8,lanes||(major?Math.max(2,Math.round(width/3.45)):1)));
    let total=0;
    for(let i=0;i<pts.length/2-1;i++){
      const x=pts[2*i],z=pts[2*i+1],dx=pts[2*i+2]-x,dz=pts[2*i+3]-z,len=Math.hypot(dx,dz);
      if(len<.15)continue;
      let interval=70;
      if(!bridge&&len>10){
        const start=heightAt(x,z),end=heightAt(x+dx,z+dz),mid=heightAt(x+dx*.5,z+dz*.5);
        if(Math.abs(end-start)>len*.065||Math.abs(mid-(start+end)*.5)>.46)interval=8;
      }
      const n=Math.max(1,Math.ceil(len/interval));
      for(let j=0;j<n;j++){const u=j/n;seq.push([x+u*dx,z+u*dz,total+u*len]);}total+=len;
    }
    if(!seq.length)continue;
    seq.push([pts.at(-2),pts.at(-1),total]);
    if(spans.length){
      const cuts=[...new Set(spans.flatMap(([a,b])=>[a-16,a,a+2,b-2,b,b+16]).filter(s=>s>0&&s<total))].sort((a,b)=>a-b);
      const extra=[];let k=0;
      for(let j=1;j<seq.length;j++){const [x,z,s]=seq[j-1],[xx,zz,end]=seq[j];
        while(k<cuts.length&&cuts[k]<end){const target=cuts[k++],t=(target-s)/(end-s);if(t>.015&&t<.985)extra.push([T.MathUtils.lerp(x,xx,t),T.MathUtils.lerp(z,zz,t),target]);}}
      seq=seq.concat(extra).sort((a,b)=>a[2]-b[2]);
    }
    const raised=(s,y)=>{for(const [a,b,level] of spans){const distance=Math.max(0,a-s,s-b);
      y=Math.max(y,level+(major&&airborne?2.4:.85)-distance*.15);}return y;};
    const startElevation=heightAt(seq[0][0],seq[0][1]),endElevation=heightAt(pts.at(-2),pts.at(-1));
    const bridgeLift=major?Math.min(15,total*.075):Math.min(4,total*.04);
    let nextLight=(hash(road.id)%37)+12,nextPier=58;const from=positions.length/3;
    for(let i=0;i<seq.length;i++){
      const [x,z,s]=seq[i],prev=seq[Math.max(0,i-1)],next=seq[Math.min(seq.length-1,i+1)];
      const dx=next[0]-prev[0],dz=next[1]-prev[1],len=Math.max(1e-3,Math.hypot(dx,dz));
      const u=s/total,y=raised(s,.31+(airborne?T.MathUtils.lerp(startElevation,endElevation,u)+bridgeLift*Math.sin(Math.PI*u):heightAt(x,z)));
      const right=[-dz/len,dx/len];
      for(const side of [-1,1]){
        const sx=x+side*right[0]*width*.5,sz=z+side*right[1]*width*.5;
        positions.push(sx,airborne?y:raised(s,heightAt(sx,sz)+.31),sz);
        distances.push(side,s+(hash(road.id)%1891),carriage);
        roadMetrics.push(width,surface,laneCount,streetSite);
        if(airborne&&total>15){
          const rx=x+side*right[0]*width*.51,rz=z+side*right[1]*width*.51,base=rails.length/3;
          rails.push(rx,y+.66,rz,rx,y+.92,rz);if(i>0)railIndices.push(base-4,base,base-3,base,base+1,base-3);
        }
      }
      if(i>0){const k=from+i*2;indices.push(k-2,k,k-1,k-1,k,k+1);}
      if(airborne&&total>130&&s>=nextPier&&i<seq.length-1){bridgeSpans.push([x,y,z]);nextPier+=80;}
      if(i<seq.length-1&&(major||promenade)){
        while(nextLight<seq[i+1][2]){
          const f=(nextLight-s)/(seq[i+1][2]-s);
          if(f>=0){
            const lx=T.MathUtils.lerp(x,seq[i+1][0],f),lz=T.MathUtils.lerp(z,seq[i+1][1],f);
            const area=streetSite&&geo.preciseStreets.bounds[streetSite-1];
            if(!area||lx<area.x||lz<area.y||lx>area.z||lz>area.w){
              lampPoints.push(lx+right[0]*width*.49,(bridge?y:raised(nextLight,heightAt(lx,lz)))+(promenade?3.4:6),lz+right[1]*width*.49);
              lampSeed.push((hash(road.id+Math.round(nextLight))%100)*.01);
            }
          }
          nextLight+=major?41:29;
        }
      }
    }
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));geom.setAttribute('roadAttr',new T.Float32BufferAttribute(distances,3));geom.setAttribute('roadMetrics',new T.Float32BufferAttribute(roadMetrics,4));geom.setIndex(indices);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,uniforms:{...uniforms,materialSheet:{value:geo.groundDetail?.photo||null},streetRects:{value:geo.preciseStreets?.bounds||[new T.Vector4(),new T.Vector4(),new T.Vector4()]}},
    vertexShader:`attribute vec3 roadAttr;attribute vec4 roadMetrics;varying vec3 lane,where;varying vec4 metrics;void main(){lane=roadAttr;metrics=roadMetrics;where=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 lane,where;varying vec4 metrics;uniform vec4 streetRects[3];uniform float night,clay,seconds;
    ${geo.groundDetail?metricPhoto:''}
    void main(){float major=step(.70,lane.z),foot=1.-step(.45,lane.z);vec3 paving=mix(vec3(.156,.177,.176),vec3(.48,.46,.40),foot);
      if(metrics.w>.5){vec4 r=streetRects[int(metrics.w+.01)-1];if(all(greaterThanEqual(where.xz,r.xy))&&all(lessThanEqual(where.xz,r.zw)))discard;}
      float grain=.5+.5*cos(lane.y*.011),edge=smoothstep(.87,.95,abs(lane.x));
      float laneLine=(1.-smoothstep(.010,.025+fwidth(lane.x),abs(lane.x)))*step(.38,fract(lane.y/9.))*major;
      vec3 c=mix(paving*(.93+.05*grain),vec3(.46,.48,.43),.24*edge+.5*laneLine);
      ${geo.groundDetail?`
        float surface=metrics.y,halfWidth=metrics.x*.5,lateral=lane.x*halfWidth,metres=distance(cameraPosition,where);
        bool sett=abs(surface-3.)<.01,soil=abs(surface-5.)<.01,wood=abs(surface-4.)<.01,turf=surface>5.5;
        vec3 roadBase=sett?vec3(.314,.300,.256):soil?vec3(.236,.180,.111):wood?vec3(.234,.167,.09):
          turf?vec3(.15,.22,.078):surface<1.5?vec3(.103,.114,.116):vec3(.285,.284,.258);
        float img=soil?7.:sett?5.:turf?0.:4.;
        vec3 measured=slab(img,vec2(lane.y,lateral)/(sett?3.5:4.0));
        roadBase*=mix(vec3(1.),materialGain(measured,soil?.16:sett?.22:turf?.14:.11),.56*(1.-smoothstep(32.,370.,metres)));
        float edgeM=(1.-abs(lane.x))*halfWidth,blur=max(.035,fwidth(lateral));
        float kerb=(1.-smoothstep(.11,.26+blur,edgeM))*(1.-smoothstep(140.,620.,metres));
        if(!soil&&!wood&&!turf)roadBase=mix(roadBase,vec3(.37,.354,.294),kerb*.77);
        if(wood){float seam=abs(fract(lane.y/.18)-.5);roadBase*=.80+.2*smoothstep(.02,.16+fwidth(lane.y),seam);}
        float stripe=abs(fract((lane.x*.5+.5)*metrics.z+.5)-.5)*metrics.x/metrics.z;
        float dash=(1.-smoothstep(.055,.095+blur,stripe))*step(.42,fract(lane.y/11.))*step(1.5,metrics.z)*step(.6,edgeM);
        float edgeMark=(1.-smoothstep(.044,.105+blur,abs(edgeM-.35)))*major;
        c=mix(roadBase,vec3(.67,.65,.509),max(dash,edgeMark)*major*(1.-smoothstep(190.,880.,metres)));
      `:''}
      vec3 afterDark=c*.09+vec3(.010,.013,.017);
      float pool=pow(max(0.,cos(lane.y*.152)),6.)*(.32+.68*abs(lane.x));
      afterDark+=major*pool*vec3(.026,.017,.008);
      float cars=abs(fract((lane.y+sign(lane.x)*seconds*10.)/117.)-.5)*117.;
      float strip=(1.-smoothstep(.025,.15+fwidth(lane.x),abs(abs(lane.x)-.45)))*(1.-smoothstep(.32,2.4+fwidth(lane.y)*.4,cars));
      afterDark+=major*strip*mix(vec3(.53,.072,.032),vec3(.77,.69,.49),step(0.,lane.x));
      c=mix(c,afterDark,night);c=mix(c,mix(vec3(.41),vec3(.088),night),clay*.72);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const group=new T.Group();group.name='真实路网 · 跨江桥面';group.add(new T.Mesh(geom,mat));
  if(geo.preciseStreets){
    const streetLayer=geo.preciseStreets.group,updated=new Set();
    streetLayer.traverse(obj=>{
      if(!obj.isMesh||updated.has(obj.material))return;
      const material=obj.material;updated.add(material);
      const lamp=material.name==='灯片暖白';
      material.onBeforeCompile=shader=>{
        shader.uniforms.streetClay=uniforms.clay;shader.uniforms.streetNight=uniforms.night;
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float streetClay,streetNight;')
          .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.72,.67),streetClay*.94);')
          .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=(1.-streetClay)*'+(lamp?'mix(.04,1.,streetNight);':'1.;'));
      };
      material.customProgramCacheKey=()=>lamp?'hangzhou-modern-street-lamps':'hangzhou-modern-streets';
    });
    group.add(streetLayer);
  }
  group.add(makeGongchen(geo,heightAt,uniforms));
  const sides=new T.BufferGeometry();sides.setAttribute('position',new T.Float32BufferAttribute(rails,3));sides.setIndex(railIndices);sides.computeVertexNormals();
  group.add(new T.Mesh(sides,new T.MeshStandardMaterial({color:'#868179',roughness:.83,side:T.DoubleSide})));
  const lampGeo=new T.BufferGeometry();lampGeo.setAttribute('position',new T.Float32BufferAttribute(lampPoints,3));lampGeo.setAttribute('warmth',new T.Float32BufferAttribute(lampSeed,1));
  const lightMat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute float warmth;varying float tint,transmission;void main(){tint=warmth;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
      transmission=.20+.80*exp(-max(-p.z,0.)*.00015);gl_PointSize=clamp(1.15+860./max(-p.z,1.),1.15,6.);}`,
    fragmentShader:`uniform float night,clay;varying float tint,transmission;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;
      gl_FragColor=vec4(mix(vec3(.93,.58,.28),vec3(.91,.85,.65),tint),night*(1.-clay)*transmission*(1.-smoothstep(.07,.49,d)));}`});
  group.add(new T.Points(lampGeo,lightMat));
  if(bridgeSpans.length){
    const pierMat=new T.MeshStandardMaterial({color:'#aaa89a',roughness:.82}),pier=new T.InstancedMesh(new T.CylinderGeometry(1.3,1.8,1,8),pierMat,bridgeSpans.length),dummy=new T.Object3D();
    for(const [i,[x,y,z]] of bridgeSpans.entries()){
      const bottom=Math.min(y-1,heightAt(x,z)-.6);dummy.position.set(x,(bottom+y)/2,z);dummy.scale.y=y-bottom;dummy.updateMatrix();pier.setMatrixAt(i,dummy.matrix);
    }group.add(pier);
  }
  return {group};
}
