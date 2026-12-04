import * as T from 'three';
import sheet from './building-atlas-data.js';
import {facadeFiltering,facadeSurfaces} from '../architectural-surface.js';
import {streetElevationGLSL} from '../district-finishes.js';
import {craft,hardwarePalette} from './building-carpentry.js';

export function loadPanels(){
  const map=new T.TextureLoader().load(sheet);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
export const architectureGLSL=`
  ${facadeFiltering}
  ${facadeSurfaces}
  ${streetElevationGLSL}
  varying vec3 vArch;uniform sampler2D hzPanelSheet;
  vec3 hzDaySkin(vec3 wall,vec3 pos,vec3 n,vec3 face,vec4 info,float orient){
    float kind=vArch.z,pitch=vArch.y,seed=floor(info.y*997.+.5);
    vec3 surface=wall;float glazing=0.;
    if(face.z>.5){
      vec2 uv=pos.xz;
      cityRoofSkin(surface,glazing,kind,1.,uv);
      if(vArch.x==11.||vArch.x==12.){
        float roll=bBand(uv.x/.29,.42,fwidth(uv.x/.29)*1.2);
        surface*=.86+.18*roll;
      }
      return surface*(.61+.42*max(.0,dot(n,normalize(vec3(-.54,.86,.38)))));
    }
    vec2 lattice,px;float pane,lift,glassMix,bay,unique;
    cityWallSkin(surface,glazing,vec4(kind,seed,pitch,info.z),vec2(info.w,0.),face.xy,pos,lattice,px,pane,lift,glassMix,bay,unique);
    vec2 local=lattice*.25+vec2(mod(seed,4.),mod(floor(seed/7.),4.))*.25;
    vec2 card=vec2(mod(vArch.x,4.),3.-floor(vArch.x/4.));
    vec2 atlas=(card+.004+fract(local)*.992)*.25;
    vec3 skin=textureGrad(hzPanelSheet,atlas,dFdx(local)*.248,dFdy(local)*.248).rgb;
    float near=1.-smoothstep(.32,1.25,max(px.x,px.y));
    // Keep the texture's stone grain and deep glazing but carry the parcel's
    // own pigment across the opaque panels all the way up to the cornice.
    float grain=dot(skin,vec3(.22,.63,.15));
    vec3 panel=mix(wall*(.38+1.74*grain),skin,.24+.45*glazing);
    surface=mix(surface,panel,near*(kind==0.?.50:.58));
    // The reflected horizon shifts continuously across a suite of glazing.
    vec3 ray=reflect(normalize(pos-cameraPosition),n);
    float sky=smoothstep(-.19,.42,ray.y+.13*lift),horizon=exp(-abs(ray.y+.04)*7.);
    float skyline=smoothstep(.20,.80,.5+.5*sin(15.*ray.x+4.*sin(9.*ray.z)));
    vec3 low=vArch.x==1.?vec3(.017,.081,.084):vArch.x==2.?vec3(.078,.076,.068):vec3(.026,.052,.063);
    vec3 high=vArch.x==1.?vec3(.19,.39,.38):vArch.x==2.?vec3(.34,.35,.31):vec3(.24,.36,.40);
    vec3 reflection=mix(low,high,sky);
    reflection-=vec3(.055,.055,.044)*horizon*skyline;
    float fresnel=pow(1.-abs(dot(n,normalize(cameraPosition-pos))),2.4);
    surface=mix(surface,reflection,glazing*(kind==0.?(.36+.26*fresnel):(.14+.14*fresnel)));
    surface=streetElevation(surface,wall,face.xy,info.z,info.w,kind,seed,n,pos,pane);
    return surface*(.52+.56*orient)*(.91+.09*lift);
  }`;
export function makeCraftTiles(rows,uniforms,parent){
  const ink=hardwarePalette.map(c=>new T.Color(c)),cells=new Map(),size=180;
  const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:`
    attribute vec3 tint;varying vec3 vInk,vPoint;
    void main(){vInk=tint;vPoint=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float night,clay;varying vec3 vInk,vPoint;
      void main(){vec3 n=normalize(cross(dFdx(vPoint),dFdy(vPoint)));if(!gl_FrontFacing)n=-n;
        float light=.67+.30*dot(n,normalize(vec3(-.52,.78,.39)));
        vec3 c=mix(vInk,vec3(.72,.72,.65),clay)*light;
        c=mix(c,c*.080+vec3(.002,.006,.011),night);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  for(const r of rows){if(r.plan[0]===8)continue;const ix=Math.floor(r.cx/size),iz=Math.floor(r.cz/size),key=ix+':'+iz;
    let cell=cells.get(key);if(!cell){cell={x:(ix+.5)*size,z:(iz+.5)*size,rows:[],height:0};cells.set(key,cell);}
    cell.rows.push(r);cell.height=Math.max(cell.height,r.roof);}
  const resident=new Set(),frustum=new T.Frustum(),sphere=new T.Sphere(),matrix=new T.Matrix4(),last=new T.Vector3(1e9,0,0),rotation=new T.Quaternion();
  let queue=[],epoch=0;
  function update(eye,camera){
    if(last.distanceToSquared(eye)>24*24||Math.abs(rotation.dot(camera.quaternion))<.996){
      epoch++;last.copy(eye);rotation.copy(camera.quaternion);frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const near=[];
      for(const cell of cells.values()){
        const dist=Math.hypot(eye.x-cell.x,eye.z-cell.z,Math.max(0,eye.y-cell.height)*.95);
        if(dist>(cell.mesh?.visible?730:650))continue;
        sphere.center.set(cell.x,cell.height*.5,cell.z);sphere.radius=Math.hypot(size*.83,cell.height*.5)+40;
        if(frustum.intersectsSphere(sphere))near.push({cell,dist});
      }
      const active=near.sort((a,b)=>a.dist-b.dist).slice(0,20).map(k=>k.cell),set=new Set(active);
      for(const c of resident){c.mesh.visible=set.has(c);if(c.mesh.visible)c.used=epoch;}
      for(const c of [...resident].filter(c=>!set.has(c)).sort((a,b)=>a.used-b.used).slice(0,Math.max(0,resident.size-22))){
        parent.remove(c.mesh);c.mesh.geometry.dispose();c.mesh=null;resident.delete(c);}
      queue=active.filter(c=>!c.mesh);
    }
    if(!queue.length)return false;
    const c=queue.shift(),p=[],t=[];
    craft(c.rows,(vs,m)=>{const color=ink[m];for(const v of vs){p.push(...v);t.push(color.r*255,color.g*255,color.b*255);}});
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('tint',new T.Uint8BufferAttribute(t,3,true));
    if(p.length)g.computeBoundingSphere();else g.boundingSphere=new T.Sphere(new T.Vector3(c.x,0,c.z),0);
    c.mesh=new T.Mesh(g,mat);c.mesh.name='实景近处 · 阳台窗台与屋顶设备';parent.add(c.mesh);c.used=epoch;resident.add(c);return true;
  }
  return {update,pending:()=>queue.length,dispose(){mat.dispose();}};
}
