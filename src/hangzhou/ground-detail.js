import * as T from 'three';
import {gunzipSync} from 'three/addons/libs/fflate.module.js';

export async function attachGroundDetail(geo,read){
  async function image(key,mime,colour=false,nearest=false){
    const bitmap=new Image();bitmap.src='data:image/'+mime+';base64,'+read(key);await bitmap.decode();
    const tex=new T.Texture(bitmap);tex.flipY=false;tex.colorSpace=colour?T.SRGBColorSpace:T.NoColorSpace;
    tex.minFilter=nearest?T.NearestFilter:T.LinearMipmapLinearFilter;tex.magFilter=nearest?T.NearestFilter:T.LinearFilter;
    tex.generateMipmaps=!nearest;tex.anisotropy=nearest?1:4;tex.needsUpdate=true;return tex;
  }
  const json=key=>JSON.parse(new TextDecoder().decode(gunzipSync(Uint8Array.from(atob(read(key)),c=>c.charCodeAt(0)))));
  const [photo,zones,form,canopy]=await Promise.all([image('materials','jpeg',true),image('parcels','png',false,true),image('relief','png'),read('canopy')?image('canopy','png'):null]);
  geo.groundDetail={photo,zones,form,canopy,roadTags:json('roads'),tea:json('tea')};
}

// Each photo has an 8-pixel wrapped border. Use derivatives of unwrapped metric
// coordinates so seams do not select a coarse mip when a texture repeats.
export const metricPhoto=`
  uniform sampler2D materialSheet;
  vec3 slab(float tile,vec2 uv){
    vec2 cell=vec2(mod(tile,4.),floor(tile/4.)),scale=vec2(.25,.5);
    vec2 at=(cell+(8.+fract(uv)*496.)/512.)*scale;
    return texture2DGradEXT(materialSheet,at,dFdx(uv)*scale*(496./512.),dFdy(uv)*scale*(496./512.)).rgb;
  }
  float lum(vec3 c){return dot(c,vec3(.24,.63,.13));}
  vec3 materialGain(vec3 measured,float reference){
    return clamp((measured+.018)/(reference+.018),vec3(.39),vec3(1.85));
  }`;

export const mappedSoil=`
  uniform sampler2D parcelTexture,reliefTexture;
  ${metricPhoto}
  bool cls(float value,float type){return abs(value-type)<.4;}
  vec3 soilClass(vec3 lit,vec3 p,vec3 n,vec2 uv,float night,float clay,float seam,float kind){
    float dist=distance(p,cameraPosition);
    vec3 shape=texture2D(reliefTexture,uv).rgb;
    float relief=smoothstep(24.,95.,p.y),lean=length(normalize(n).xz);
    // Actual 50–2400 m ridge/valley skylight and positive local prominence.
    float sky=(1.-.34*shape.r)*(1.+(shape.g-.5)*.39)*(1.-.13*shape.b);
    vec3 outCol=lit*mix(1.,sky,relief*(1.-night*.5));
    bool woody=cls(kind,1.),grass=cls(kind,2.)||cls(kind,6.),row=cls(kind,3.),marsh=cls(kind,4.),field=cls(kind,5.);
    bool hard=kind>6.5&&kind<12.5;
    if(kind>.5&&dist<6200.){
      float rock=woody?smoothstep(.40,.83,lean)*smoothstep(30.,110.,p.y):0.;
      vec3 tint=woody?vec3(.062,.113,.049):grass?vec3(.163,.244,.086):row?vec3(.097,.179,.047):
        marsh?vec3(.125,.167,.086):field?vec3(.224,.223,.099):cls(kind,7.)?vec3(.37,.342,.282):
        cls(kind,8.)?vec3(.105,.118,.117):cls(kind,9.)?vec3(.207,.209,.199):cls(kind,10.)?vec3(.236,.238,.192):
        cls(kind,11.)?vec3(.276,.269,.235):cls(kind,12.)?vec3(.223,.231,.197):vec3(.267,.199,.125);
      tint=mix(tint,vec3(.284,.267,.224),rock);
      float reflectance=clamp(lum(lit)/max(.036,lum(tint)),.38,1.55);
      float zoned=(woody?.20:grass?.31:row?.65:hard?.25:.34)*(1.-smoothstep(1900.,6200.,dist));
      outCol=mix(outCol,tint*(.48+.52*reflectance)*sky,zoned*(1.-night)*(1.-clay));
      float close=1.-smoothstep(42.,520.,dist);
      if(close>.002){
        float tile=woody?1.:row||field||marsh||cls(kind,13.)?3.:grass?0.:cls(kind,8.)||cls(kind,9.)?4.:6.;
        float scale=tile<.5?4.4:tile<1.5?3.:tile<3.5?3.2:tile<4.5?3.8:4.7;
        vec2 surface=p.xz/scale;
        vec3 sampled=slab(tile,surface);float reference=tile<.5?.134:tile<1.5?.070:tile<3.5?.094:tile<4.5?.125:.210;
        vec3 gain=materialGain(sampled,reference);
        if(rock>.01){
          vec2 cliff=abs(n.x)>abs(n.z)?vec2(p.z,p.y):vec2(p.x,p.y);
          gain=mix(gain,materialGain(slab(2.,cliff/5.2),.24),rock);
        }
        outCol*=mix(vec3(1.),gain,close*(1.-clay)*(.67-.25*night));
      }
    }
    return mix(outCol,lit,seam);
  }
  vec3 surfaceDetail(vec3 lit,vec3 p,vec3 n,vec2 uv,float night,float clay,float seam){
    if(distance(p,cameraPosition)>720.)return soilClass(lit,p,n,uv,night,clay,seam,floor(texture2D(parcelTexture,uv).r*255.+.5));
    vec2 size=vec2(textureSize(parcelTexture,0)),pix=uv*size-.5,base=(floor(pix)+.5)/size,stepUV=1./size;
    float a=floor(texture2D(parcelTexture,base).r*255.+.5);
    float b=floor(texture2D(parcelTexture,base+vec2(stepUV.x,0.)).r*255.+.5);
    float c=floor(texture2D(parcelTexture,base+vec2(0.,stepUV.y)).r*255.+.5);
    float d=floor(texture2D(parcelTexture,base+stepUV).r*255.+.5);
    vec3 ca=soilClass(lit,p,n,uv,night,clay,seam,a);
    if(a==b&&a==c&&a==d)return ca;
    vec2 w=smoothstep(vec2(.10),vec2(.90),fract(pix));
    vec3 cb=b==a?ca:soilClass(lit,p,n,uv,night,clay,seam,b);
    vec3 cc=c==a?ca:soilClass(lit,p,n,uv,night,clay,seam,c);
    vec3 cd=d==a?ca:(d==b?cb:(d==c?cc:soilClass(lit,p,n,uv,night,clay,seam,d)));
    return mix(mix(ca,cb,w.x),mix(cc,cd,w.x),w.y);
  }`;

const bedVertex=`attribute vec3 profile;varying vec3 surfaceProfile,worldPoint;
void main(){surfaceProfile=profile;worldPoint=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const bedFragment=`varying vec3 surfaceProfile,worldPoint;uniform float night,clay;
  ${metricPhoto}
  float leafHash(vec2 s){return fract(sin(dot(s,vec2(31.73,73.18)))*12771.63);}
  vec2 freshLeaves(vec2 p){
    vec2 cell=floor(p),f=fract(p)-.5;float grow=leafHash(cell);
    float a=grow*5.4;vec2 dir=vec2(cos(a),sin(a));
    vec2 q=vec2(dot(f,dir),dot(f,vec2(-dir.y,dir.x)));
    float reach=.37+.09*grow;
    float blade=1.-smoothstep(.81,1.,abs(q.x)/reach+pow(abs(q.y)/(.11+.07*grow),1.38));
    float midrib=blade*(1.-smoothstep(.009,.038,abs(q.y+.027*sin(q.x*7.))));
    return vec2(blade*(.32+.41*grow),midrib);
  }
  void main(){
    float u=surfaceProfile.x,v=surfaceProfile.y,type=surfaceProfile.z,dist=distance(cameraPosition,worldPoint);
    bool stone=type<.5,earth=type<1.5&&!stone,tea=type>1.5;
    vec3 normal=normalize(cross(dFdx(worldPoint),dFdy(worldPoint)));if(normal.y<0.)normal=-normal;
    float diffuse=.70+.37*max(0.,dot(normal,normalize(vec3(-.62,.75,.42))));
    vec3 c;
    if(tea){
      float crown=smoothstep(.08,.85,v),run=.5+.5*sin(u*1.68+sin(u*.34)*2.2);
      c=mix(vec3(.020,.044,.013),vec3(.104,.187,.042),.13+.67*crown+.20*run);
      float close=1.-smoothstep(16.,68.,dist);
      c*=mix(vec3(1.),materialGain(slab(0.,worldPoint.xz/2.7),.14),.49*(1.-smoothstep(28.,132.,dist)));
      vec2 foliar=worldPoint.xz*vec2(8.2,8.2)+vec2(worldPoint.y*.63,worldPoint.y*.47);
      vec2 leaves=freshLeaves(foliar)+freshLeaves(foliar*1.29+vec2(5.21,17.99))*.54;
      float resolve=1.-smoothstep(.19,.88,max(fwidth(foliar.x),fwidth(foliar.y)));
      c=mix(c,c*(.77+.60*leaves.x)+vec3(.029,.039,.008)*leaves.y,close*resolve);
    }else if(stone){
      float cap=smoothstep(.76,.94,v),damp=smoothstep(.01,.57,v);
      float joint=abs(fract(u/1.46+floor(v*3.)*.47)-.5);
      float mortar=(1.-smoothstep(.012,.038+fwidth(u)*.31,joint))*(1.-smoothstep(23.,130.,dist));
      vec3 rock=materialGain(slab(2.,vec2(u*.32,v*.67)),.24);
      c=mix(vec3(.132,.148,.133),vec3(.32,.32,.278),damp)*mix(vec3(1.),rock,.38);
      c=mix(c,vec3(.37,.35,.294),cap*.44);c*=1.-mortar*.27;
    }else{
      vec3 sediment=slab(3.,worldPoint.xz/3.4);
      c=mix(vec3(.118,.105,.068),vec3(.162,.215,.082),smoothstep(.17,.96,v));
      c*=mix(vec3(1.),materialGain(sediment,.092),.37*(1.-smoothstep(50.,220.,dist)));
    }
    c*=diffuse;c=mix(c,c*vec3(.10,.15,.19)+vec3(.003,.007,.008),night);
    c=mix(c,mix(vec3(.62),vec3(.09),night)*diffuse,clay*.87);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function ribbon(){
  const positions=[],profile=[],indices=[];
  let previous=-1;
  return {reset(){previous=-1;},section(points,attributes){
    const start=positions.length/3;
    points.forEach((point,i)=>{positions.push(...point);profile.push(...attributes[i]);});
    if(previous>=0)for(let i=1;i<points.length;i++)indices.push(previous+i-1,start+i-1,previous+i,start+i-1,start+i,previous+i);
    previous=start;
  },mesh(material){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('profile',new T.Float32BufferAttribute(profile,3));g.setIndex(indices);g.computeBoundingSphere();return new T.Mesh(g,material);
  }};
}

export function localLandforms(geo,ground,uniforms){
  const group=new T.Group(),tiles=[];group.name='杭州近景 · 湖堤、湿岸与随坡茶畦';
  if(!geo.groundDetail)return {group,update(){}};
  const mat=new T.ShaderMaterial({uniforms:{...uniforms,materialSheet:{value:geo.groundDetail.photo}},side:T.DoubleSide,
    vertexShader:bedVertex,fragmentShader:bedFragment});
  const tea=geo.groundDetail.tea;
  // Build only visible-distance tea plots. Distant parcels retain their
  // registered photo and land class, so no moving texture or high-frequency moiré.
  for(const plot of tea)tiles.push({plot,object:null});
  function plant(plot){
    const sheet=ribbon(),[cx,cz]=plot.center;
    for(const [rowNumber,row] of plot.rows.entries()){
      sheet.reset();let run=0;const phase=.733*rowNumber;
      for(let i=2;i<row.length;i+=2){
        const ax=cx+row[i-2]*.1,az=cz+row[i-1]*.1,dx=(row[i]-row[i-2])*.1,dz=(row[i+1]-row[i-1])*.1;
        const l=Math.hypot(dx,dz);if(l<.1)continue;
        const segs=Math.ceil(l/3.6),nx=-dz/l,nz=dx/l;
        for(let k=i===2?0:1;k<=segs;k++){
          const t=k/segs,x=ax+dx*t,z=az+dz*t,s=run+l*t,h=ground(x,z);
          const tip=i===2&&k===0||i===row.length-2&&k===segs?.63:1;
          const crown=tip*(.90+.065*Math.sin(s*.65+phase)+.042*Math.sin(s*1.27+phase*1.3));
          const width=tip*(.91+.075*Math.sin(s*.49+phase*1.8));
          const xs=[-1.04,-.86,-.47,.08,.57,.87,1.04],ys=[-.09,.32,.69,.79,.68,.32,-.09];
          // The ground below opposite sides of a row can differ by a metre
          // on these slopes. Interpolate the surveyed cross-slope for its base.
          const fall=(ground(x+nx*1.45,z+nz*1.45)-ground(x-nx*1.45,z-nz*1.45))/2.9;
          sheet.section(xs.map((w,j)=>[x+nx*w*width,h+fall*w*width+ys[j]*crown,z+nz*w*width]),
            ys.map(v=>[s,Math.max(0,v)/.79,2]));
        }
        run+=l;
      }
    }
    const obj=sheet.mesh(mat);obj.name='随坡茶畦';return obj;
  }
  const shores=new Map(),cell=1200,paths=new Map();
  const bin=(x,z)=>Math.floor(x/60)+','+Math.floor(z/60);
  for(const r of geo.roads){
    if(!/苏堤|白堤|杨公堤|湖滨路|南山路/.test(r.name||''))continue;
    const p=r.points;
    for(let i=2;i<p.length;i+=2){
      const dx=p[i]-p[i-2],dz=p[i+1]-p[i-1],n=Math.ceil(Math.hypot(dx,dz)/6);
      for(let j=0;j<=n;j++){
        const x=p[i-2]+dx*j/n,z=p[i-1]+dz*j/n,k=bin(x,z);if(!paths.has(k))paths.set(k,[]);paths.get(k).push([x,z]);
      }
    }
  }
  function paved(x,z){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const a of paths.get(bin(x+i*60,z+j*60))||[])
      if((a[0]-x)**2+(a[1]-z)**2<17**2)return true;
    return false;
  }
  const [x0,z0,x1,z1]=geo.bounds;
  for(const b of geo.water){
    const lake=b.id==='r2308774',marsh=b.surfaceClass==='wetland';
    if(!lake&&!marsh)continue;
    for(const [ri,ring] of b.rings.entries()){
      const count=ring.length/2;if(count<4)continue;
      let signed=0;for(let i=0;i<count;i++){const j=(i+1)%count;signed+=ring[2*i]*ring[2*j+1]-ring[2*j]*ring[2*i+1];}
      const side=(signed>=0?1:-1)*(ri===0?1:-1);
      const edgeNormals=Array.from({length:count},(_,i)=>{const j=(i+1)%count,dx=ring[2*j]-ring[2*i],dz=ring[2*j+1]-ring[2*i+1],l=Math.hypot(dx,dz)||1;return [side*dz/l,-side*dx/l];});
      const rimNormals=edgeNormals.map(([x,z],i)=>{const previous=edgeNormals[(i+count-1)%count],mx=x+previous[0],mz=z+previous[1];
        const unit=Math.max(.01,Math.hypot(mx,mz)),ux=mx/unit,uz=mz/unit,amount=1/Math.max(.66,ux*x+uz*z);return [ux*amount,uz*amount];});
      let u=0;
      for(let i=0;i<count;i++){
        const j=(i+1)%count,ax=ring[2*i],az=ring[2*i+1],bx=ring[2*j],bz=ring[2*j+1],dx=bx-ax,dz=bz-az;
        const len=Math.hypot(dx,dz);if(len<.08)continue;
        const mx=(ax+bx)*.5,mz=(az+bz)*.5,first=rimNormals[i],last=rimNormals[j];
        if(mx<x0+1||mz<z0+1||mx>x1-1||mz>z1-1)continue;
        const key=Math.floor(mx/cell)+','+Math.floor(mz/cell);if(!shores.has(key))shores.set(key,ribbon());
        const bank=shores.get(key),stone=lake&&paved(mx,mz),n=Math.ceil(len/7),level=b.level??0;
        const widths=stone?[-.55,0,.14,.81,2.7,7.5]:[-1.65,0,1.05,2.2,3.9,7.6];
        bank.reset();
        for(let j=0;j<=n;j++){
          const x=ax+dx*j/n,z=az+dz*j/n;
          const nx=first[0]+(last[0]-first[0])*j/n,nz=first[1]+(last[1]-first[1])*j/n;
          const land=ground(x+nx*4,z+nz*4),crown=T.MathUtils.clamp(land,level+(stone?.45:.23),level+(stone?1.35:.78));
          const hs=[level-.64,level-.18,stone?crown:crown-.21,crown,crown,ground(x+nx*7.5,z+nz*7.5)-.21];
          bank.section(widths.map((w,k)=>[x+nx*w,hs[k],z+nz*w]),[0,.11,.71,.96,1,1].map(v=>[u+len*j/n,v,stone?0:1]));
        }
        u+=len;
      }
    }
  }
  for(const sheet of shores.values()){const mesh=sheet.mesh(mat);mesh.name='实测湖岸断面';group.add(mesh);}
  let lastX=Infinity,lastZ=Infinity;
  function update(eye){
    if(Math.hypot(eye.x-lastX,eye.z-lastZ)<65)return;lastX=eye.x;lastZ=eye.z;
    for(const t of tiles){
      const p=t.plot,dist=Math.hypot(eye.x-p.center[0],eye.z-p.center[1],eye.y*.35)-p.radius;
      if(dist<900&&!t.object){t.object=plant(p);group.add(t.object);}
      if(t.object)t.object.visible=dist<900;
      if(t.object&&dist>1500){group.remove(t.object);t.object.geometry.dispose();t.object=null;}
    }
  }
  return {group,update};
}
