import * as T from 'three';
import {gunzipSync,strFromU8} from 'three/addons/libs/fflate.module.js';
import encoded from './mountain-landforms.js';
import {metricPhoto} from './ground-detail.js';

const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
const data=JSON.parse(strFromU8(gunzipSync(bytes(encoded))));
export const boxes=data.patches.map(p=>p.bounds);
for(const p of [data.broad,...data.patches]){
  p.delta=new Int16Array(bytes(p.d).buffer);delete p.d;
  if(p.t){p.type=bytes(p.t);delete p.t;}
  p.sx=(p.nx-1)/(p.bounds[2]-p.bounds[0]);p.sz=(p.nz-1)/(p.bounds[3]-p.bounds[1]);
}
export const contains=(b,x,z)=>x>=b[0]&&x<=b[2]&&z>=b[1]&&z<=b[3];
export function highland(x,z){return contains(data.broad.bounds,x,z);}
function val(p,x,z){
  const u=(x-p.bounds[0])*p.sx,v=(z-p.bounds[1])*p.sz;
  const i=Math.min(p.nx-2,Math.max(0,Math.floor(u))),j=Math.min(p.nz-2,Math.max(0,Math.floor(v)));
  const a=u-i,b=v-j,k=j*p.nx+i,ar=p.delta;
  return (ar[k]*(1-a)+ar[k+1]*a)*(1-b)+(ar[k+p.nx]*(1-a)+ar[k+p.nx+1]*a)*b;
}
export function improvedGround(base){
  return (x,z)=>{
    let h=base(x,z);if(!highland(x,z))return h;
    h+=.05*val(data.broad,x,z);
    for(const p of data.patches)if(contains(p.bounds,x,z)){h+=.01*val(p,x,z);break;}
    return h;
  };
}
function mountainFinish(kind,uniforms,photo){
  return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...uniforms,materialSheet:{value:photo},mineral:{value:kind}},
    vertexShader:`varying vec3 p,n;void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float night,clay,mineral;varying vec3 p,n;${metricPhoto}
      void main(){vec3 normal=normalize(n);vec3 wt=pow(abs(normal),vec3(3.));wt/=max(.001,wt.x+wt.y+wt.z);
        vec3 rock=slab(2.,p.zy*.25)*wt.x+slab(2.,p.xz*.24)*wt.y+slab(2.,p.xy*.25)*wt.z;
        vec3 dirt=slab(3.,p.xz*.39);
        float grit=lum(rock),moist=smoothstep(.35,.85,normal.y);
        vec3 col=mineral<1.5?mix(vec3(.161,.148,.121),vec3(.43,.395,.309),smoothstep(.055,.39,grit)):
          mineral<2.5?mix(vec3(.129,.108,.076),vec3(.326,.291,.217),smoothstep(.04,.45,lum(dirt)*.31+grit*.69)):
                       mix(vec3(.071,.079,.058),vec3(.230,.240,.158),smoothstep(.04,.41,grit));
        col*=.87+.22*moist;
        float sun=.66+.36*max(.0,dot(normal,normalize(vec3(-.63,.78,.24))));
        col=mix(col,vec3(.59,.59,.54),clay)*sun;col=mix(col,col*.12+vec3(.002,.006,.008),night);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
}
function patchMesh(p,step,ground,materials){
  const [x0,z0,x1,z1]=p.bounds,nx=step===0?p.nx:Math.ceil((x1-x0)/step)+1,nz=step===0?p.nz:Math.ceil((z1-z0)/step)+1;
  const pos=[],nn=[],mask=[],ind=[[],[],[],[]];let ids=0;
  const normal=(x,z,e)=>new T.Vector3(ground(x-e,z)-ground(x+e,z),2*e,ground(x,z-e)-ground(x,z+e)).normalize().toArray();
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const x=x0+(x1-x0)*i/(nx-1),z=z0+(z1-z0)*j/(nz-1);
    pos.push(x,ground(x,z),z);nn.push(...normal(x,z,step?step*.30:.55));
    const code=p.type[Math.min(p.nz-1,Math.round(j*(p.nz-1)/(nz-1)))*p.nx+Math.min(p.nx-1,Math.round(i*(p.nx-1)/(nx-1)))];
    mask.push(+(code===1),+(code===2),+(code===3));
    if(i+1<nx&&j+1<nz){
      const ti=Math.min(p.nx-1,Math.round((i+.5)*(p.nx-1)/(nx-1))),tj=Math.min(p.nz-1,Math.round((j+.5)*(p.nz-1)/(nz-1)));
      const k=j*nx+i;ind[p.type[tj*p.nx+ti]].push(k,k+nx,k+1,k+1,k+nx,k+nx+1);
    }
  }
  // The far root tile can have a much coarser border than this surveyed patch.
  // Vertical edge skirts keep the terrain closed at all zoom levels.
  for(const edge of [Array.from({length:nx},(_,i)=>i),Array.from({length:nx},(_,i)=>(nz-1)*nx+i),Array.from({length:nz},(_,j)=>nx*j),Array.from({length:nz},(_,j)=>nx*j+nx-1)]){
    const a=pos.length/3;
    for(let i=0;i<edge.length;i++){const v=edge[i];pos.push(pos[3*v],pos[3*v+1]-12,pos[3*v+2]);nn.push(0,1,0);mask.push(0,0,0);
      if(i)ind[0].push(edge[i-1],v,a+i,a+i,a+i-1,edge[i-1]);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nn,3));
  g.setAttribute('geology',new T.Float32BufferAttribute(mask,3));
  for(let i=0;i<ind.length;i++){if(ind[i].length)g.addGroup(ids,ind[i].length,i);ids+=ind[i].length;}
  g.setIndex(ind.flat());g.computeBoundingSphere();return new T.Mesh(g,materials);
}
export function makeMountainSurface(ground,terrain,uniforms,photo){
  const rock=mountainFinish(1,uniforms,photo),localFinish=terrain.clone();localFinish.uniforms=terrain.uniforms;
  localFinish.vertexShader='attribute vec3 geology;varying vec3 geologyMix;\n'+localFinish.vertexShader.replace('void main(){','void main(){geologyMix=geology;');
  localFinish.fragmentShader='varying vec3 geologyMix;\n'+localFinish.fragmentShader.replace('gl_FragColor=vec4(c,1.);',`
    float mineral=clamp(geologyMix.x+geologyMix.y+geologyMix.z,0.,1.);
    if(mineral>.001){
      vec3 norm=normalize(n),weight=pow(abs(norm),vec3(3.));weight/=max(.001,weight.x+weight.y+weight.z);
      vec3 tex=slab(2.,p.zy*.36)*weight.x+slab(2.,p.xz*.33)*weight.y+slab(2.,p.xy*.36)*weight.z;
      float grit=dot(tex,vec3(.23,.66,.11));
      vec3 stone=mix(vec3(.123,.109,.083),vec3(.46,.424,.326),smoothstep(.033,.39,grit));
      vec3 gravel=mix(vec3(.090,.079,.055),vec3(.294,.278,.199),smoothstep(.02,.40,grit));
      vec3 wet=mix(vec3(.04,.065,.048),vec3(.235,.237,.166),smoothstep(.04,.46,grit));
      vec3 finish=(geologyMix.x*stone+geologyMix.y*gravel+geologyMix.z*wet)/max(.001,mineral);
      finish=mix(finish,vec3(.56,.56,.50),clay)*(.60+.45*max(0.,dot(norm,normalize(vec3(-.58,.76,.28)))));
      c=mix(c,mix(finish,finish*.12,night),smoothstep(.01,.98,mineral));
    }
    gl_FragColor=vec4(c,1.);`);
  if(!localFinish.fragmentShader.includes('vec3 slab('))localFinish.fragmentShader=metricPhoto+localFinish.fragmentShader;
  const group=new T.Group();group.name='西湖山地 · 谷底、崖线与裸岩';
  const local=data.patches.map(p=>{const o=patchMesh(p,20,ground,localFinish);o.name=p.name;o.userData.groundSurface=true;group.add(o);return {p,o,detail:false};});
  for(const b of data.extras.filter(e=>e.kind==='boulder')){
    const pos=[],idx=[],[cx,cz]=b.center,outline=[];
    for(const [i,v] of b.ring.entries()){const prev=b.ring[(i+b.ring.length-1)%b.ring.length],next=b.ring[(i+1)%b.ring.length];
      for(const w of [prev,v,next])outline.push([v[0]*.84+w[0]*.16,v[1]*.84+w[1]*.16]);}
    const levels=[[1,-.19],[.995,.08],[.94,.34],[.79,.72],[.56,.94],[.21,.99]];
    for(const [sz,h] of levels)for(const [x,z] of outline){
      const xx=cx+(x-cx)*sz+.11*h,zz=cz+(z-cz)*sz-.07*h;pos.push(xx,ground(xx,zz)+b.height*h,zz);
    }
    const n=outline.length;for(let k=0;k<levels.length-1;k++)for(let i=0;i<n;i++){const j=(i+1)%n,v=k*n;idx.push(v+i,v+n+i,v+j,v+j,v+n+i,v+n+j);}
    for(let i=1;i<n-1;i++)idx.push(n*5,n*5+i,n*5+i+1);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
    const obj=new T.Mesh(g,rock);obj.name='宝石山 '+b.id+' · 测绘块石轮廓';group.add(obj);
  }
  function update(eye){
    for(const t of local){const distance=eye.distanceTo(t.o.geometry.boundingSphere.center),want=distance<(t.detail?1600:1350);
      if(want===t.detail)continue;const g=patchMesh(t.p,want?0:20,ground,localFinish).geometry;
      t.o.geometry.dispose();t.o.geometry=g;t.detail=want;}
  }
  return {group,update};
}
export function mountainStream(uniforms){
  const stream=data.extras.find(e=>e.kind==='stream'),pos=[],uv=[],ids=[];let run=0;
  for(const [i,s] of stream.sections.entries()){
    const [x,z,h,nx,nz,w]=s;if(i)run+=Math.hypot(x-stream.sections[i-1][0],z-stream.sections[i-1][1]);
    const taper=Math.min(1,(i+1)/9,(stream.sections.length-i)/9);
    for(const u of [-1,0,1]){pos.push(x+nx*w*u*taper,h,z+nz*w*u*taper);uv.push(u,run);}
    if(i)for(let k=0;k<2;k++){const a=(i-1)*3+k;ids.push(a,a+3,a+1,a+1,a+3,a+4);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ids);
  const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,vertexShader:`
    varying vec2 waterUv;varying vec3 w;void main(){waterUv=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 waterUv;varying vec3 w;uniform float night,seconds,clay;
      void main(){vec2 addr=w.xz;float phase=seconds*.92;
        float flow=sin(dot(addr,vec2(.87,.56))*.69-phase*.64+.76*sin(addr.x*.87+addr.y*.23));
        float small=.022*sin(dot(addr,vec2(2.5,1.6))+flow*1.62-phase*2.4)+.014*sin(dot(addr,vec2(-3.3,1.79))+flow*2.5-phase*1.9);
        vec3 ray=normalize(cameraPosition-w);float fres=pow(1.-abs(ray.y-small),3.);
        vec3 col=mix(vec3(.032,.118,.107),vec3(.236,.345,.356),fres);
        float glint=smoothstep(.017,.042,small)*smoothstep(.23,.9,fres)*smoothstep(-.49,.9,flow);
        col+=vec3(.095,.106,.098)*glint;col=mix(col,vec3(.27,.40,.42),clay);col=mix(col,col*.18,night);
        gl_FragColor=vec4(col,.32+.35*fres);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});const m=new T.Mesh(g,mat);m.name='九溪 · OSM曲线溪面';m.renderOrder=4;return m;
}
