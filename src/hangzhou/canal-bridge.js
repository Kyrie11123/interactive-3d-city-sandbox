import * as T from 'three';

// Gongshu housing bureau survey: 92.1 m of stonework, three clear spans of
// 11.9, 15.8 and 11.9 m. The small aprons join the OSM stair endpoints.
export const gongchenWays = ['w345074147','w567466767'];
const spans = [
  {x:-16.65,r:5.95,spring:.92},
  {x:0,r:7.9,spring:1.30},
  {x:16.65,r:5.95,spring:.92}
];
const halfLength=92.1/2;

function stoneMaterial(uniforms,water){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,metalness:.025,side:T.DoubleSide});
  m.onBeforeCompile=shader=>{
    shader.uniforms.archNight=uniforms.night;
    shader.uniforms.archClay=uniforms.clay;
    shader.uniforms.canalLevel={value:water};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`
      #include <common>
      attribute vec2 treatment;
      varying vec2 vTreatment;
      varying vec3 vBridge;`).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vBridge=position; vTreatment=treatment;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      varying vec2 vTreatment; varying vec3 vBridge;
      uniform float archNight,archClay,canalLevel;
      float stoneHash(vec2 p){return fract(sin(dot(p,vec2(65.3,87.1)))*43691.67);}
      `).replace('#include <color_fragment>',`
      #include <color_fragment>
      float y=vBridge.y-canalLevel;
      float row=floor(y/.39);
      vec2 uv=vec2(vBridge.x/1.45+stoneHash(vec2(row,2.5)),y/.39);
      vec2 cell=fract(uv);
      vec2 edge=min(cell,1.-cell);
      vec2 mortar=1.-smoothstep(vec2(0.),max(vec2(.016),fwidth(uv)*.79),edge);
      float joint=max(mortar.x,mortar.y)*vTreatment.x;
      float stone=stoneHash(floor(uv));
      float fleck=sin(vBridge.x*2.7+vBridge.y*3.7)*sin(vBridge.z*3.2+vBridge.y*2.3);
      diffuseColor.rgb*=1.+vTreatment.x*(stone-.5)*.20+fleck*.035-joint*.34;
      diffuseColor.rgb*=mix(.69,1.,smoothstep(-.3,1.4,y));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.70,.65),archClay*.83);
      `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float washing=.32+.68*exp(-.028*pow(abs(vBridge.x)-9.25,2.));
      totalEmissiveRadiance+=vec3(.93,.61,.32)*archNight*(1.-archClay)
        *(vTreatment.y*washing+.035*vTreatment.x*exp(-.20*max(vBridge.y-canalLevel,0.)));
      `);
  };
  m.customProgramCacheKey=()=> 'gongchen-tuff-1';
  return m;
}

export function makeGongchen(geo,heightAt,uniforms){
  const group=new T.Group();group.name='拱宸桥 · 三孔石拱';
  const roads=gongchenWays.map(id=>geo.roads.find(r=>r.id===id));
  if(roads.some(r=>!r))return group;
  const end=(r,idx)=>[r.points.at(idx),r.points.at(idx+1)];
  const endpoints=roads.flatMap(r=>[end(r,0),end(r,-2)]).sort((a,b)=>a[0]-b[0]);
  const west=endpoints[0],east=endpoints.at(-1),dx=east[0]-west[0],dz=east[1]-west[1],length=Math.hypot(dx,dz);
  const centerX=(west[0]+east[0])/2,centerZ=(west[1]+east[1])/2;
  group.position.set(centerX,0,centerZ);group.rotation.y=-Math.atan2(dz,dx);
  const water=roads.flatMap(r=>r.waterSpans||[])[0]?.[2]??geo.waterLevel??0;
  const shores=[heightAt(...west)+.31,heightAt(...east)+.31];
  const crown=water+11.85,foundation=water-3.0,halfPath=length/2;
  const deck=x=>{
    const u=T.MathUtils.clamp(Math.abs(x)/halfLength,0,1);
    return T.MathUtils.lerp(crown,shores[x<0?0:1],u*u*(3-2*u));
  };
  const width=x=>2.95+3.15*Math.pow(Math.min(Math.abs(x)/halfLength,1),1.52);
  const coordinates=[],colors=[],treatments=[];
  const paint=(hex,ashlar=0,lit=0)=>({color:new T.Color(hex),ashlar,lit});
  const faceStone=paint('#867f73',1,.021),vault=paint('#615f57',0,.19);
  const crownStone=paint('#9e9787',0,.17),coping=paint('#aea99b',0,.042);
  const railing=paint('#a6a295',0,.045),ramp=paint('#979386',0,.013);
  const mineral=['#aca390','#968f82','#aba594','#b2aa98','#999486','#b5ad9f'].map(c=>paint(c,0,.25));
  const tread=['#a29d91','#97968b','#a8a295','#aaa396'].map(c=>paint(c,0,.013));
  function triangle(a,b,c,style){
    for(const q of [a,b,c]){coordinates.push(...q);colors.push(style.color.r,style.color.g,style.color.b);treatments.push(style.ashlar,style.lit);}
  }
  const quad=(a,b,c,d,style)=>{triangle(a,b,c,style);triangle(a,c,d,style);};
  const at=(x,y,side,raise=0)=>[x,y,side*(width(x)+raise)];

  // Section strips keep the clear waterways genuinely empty, including at the
  // two narrow pier jambs. The river-side face tapers towards the hump.
  function masonry(a,b,y0,y1){
    const hi0=deck(a)-.38,hi1=deck(b)-.38;
    quad(at(a,y0,-1),at(a,y0,1),at(b,y1,1),at(b,y1,-1),vault);
    for(const sign of [-1,1]){
      const q=[at(a,y0,sign),at(b,y1,sign),at(b,hi1,sign),at(a,hi0,sign)];
      if(sign<0)q.reverse();quad(...q,faceStone);
    }
  }
  const closed=[-halfLength,...spans.flatMap(s=>[s.x-s.r,s.x+s.r]),halfLength];
  for(let i=0;i<closed.length-1;i++){
    const a=closed[i],b=closed[i+1];
    if(i%2===0){
      const steps=Math.max(2,Math.ceil((b-a)/1.5));
      for(let j=0;j<steps;j++)masonry(a+(b-a)*j/steps,a+(b-a)*(j+1)/steps,foundation,foundation);
      continue;
    }
    const s=spans[(i-1)/2],spring=water+s.spring,pieces=i===3?35:27;
    for(const x of [a,b])quad(at(x,foundation,-1),at(x,foundation,1),at(x,spring,1),at(x,spring,-1),vault);
    for(let j=0;j<pieces;j++){
      const t=Math.PI-j*Math.PI/pieces,u=t-Math.PI/pieces;
      const polar=(angle,radius,side,lip)=>{const x=s.x+radius*Math.cos(angle);return at(x,spring+radius*Math.sin(angle),side,lip);};
      const x0=s.x+s.r*Math.cos(t),x1=s.x+s.r*Math.cos(u);
      masonry(x0,x1,spring+s.r*Math.sin(t),spring+s.r*Math.sin(u));
      for(const side of [-1,1]){
        const title=t-.0015,tail=u+.0015;
        const voussoir=[polar(title,s.r,side,.055),polar(tail,s.r,side,.055),
          polar(tail,s.r+.30,side,.055),polar(title,s.r+.30,side,.055)];
        if(side<0)voussoir.reverse();
        quad(...voussoir,mineral[(j*3+Math.floor(j/3)+i)%mineral.length]);
        const brow=[polar(title,s.r+.30,side,.068),polar(tail,s.r+.30,side,.068),
          polar(tail,s.r+.50,side,.068),polar(title,s.r+.50,side,.068)];
        if(side<0)brow.reverse();quad(...brow,crownStone);
      }
    }
  }
  // A one-metre central paved incline and two independently stepped flanks.
  const stepsPerSide=63;
  for(const sign of [-1,1])for(let i=0;i<stepsPerSide;i++){
    const a=sign*halfLength*i/stepsPerSide,b=sign*halfLength*(i+1)/stepsPerSide;
    const high=deck(a),low=deck(b);
    quad([a,high,-.5],[a,high,.5],[b,low,.5],[b,low,-.5],ramp);
    for(const side of [-1,1]){
      const inside=side*.5,style=tread[(i+Math.floor(i/6))%4];
      quad([a,low,inside],at(a,low,side,.04),at(b,low,side,.04),[b,low,inside],style);
      quad([a,high,inside],at(a,high,side,.04),at(a,low,side,.04),[a,low,inside],coping);
      quad(at(a,low,side,.04),at(b,low,side,.04),at(b,deck(b)-.39,side),at(a,deck(a)-.39,side),coping);
      quad([a,high,inside],[a,low,inside],[b,low,inside],[b,low+.005,inside],style);
    }
  }
  // Both OSM ramps are longer than the surveyed masonry. The paved landings
  // absorb this difference and meet the street renderer at the same elevation.
  for(const sign of [-1,1]){
    const a=sign*halfLength,b=sign*halfPath,y=shores[sign<0?0:1];
    quad([a,y,-width(a)],[a,y,width(a)],[b,y,width(b)],[b,y,-width(b)],ramp);
    quad(at(a,foundation,-1),at(a,foundation,1),at(a,y,1),at(a,y,-1),faceStone);
  }

  function railBox(a,b,side,base0,base1,h,thick,style,inset=.20){
    const corner=(x,y,out)=>[x,y,side*(width(x)-inset+out*thick/2)];
    const p=[corner(a,base0,-1),corner(b,base1,-1),corner(b,base1,1),corner(a,base0,1)];
    const q=p.map(v=>[v[0],v[1]+h,v[2]]);
    quad(q[0],q[1],q[2],q[3],style);
    for(let k=0;k<4;k++){const m=(k+1)%4;quad(p[k],p[m],q[m],q[k],style);}
  }
  function stack(cx,cz,rings,style,sides=8){
    const point=(ring,i)=>[cx+ring[0]*Math.cos(2*Math.PI*i/sides),ring[2],cz+ring[1]*Math.sin(2*Math.PI*i/sides)];
    for(let j=0;j<rings.length-1;j++)for(let i=0;i<sides;i++)
      quad(point(rings[j],i),point(rings[j],i+1),point(rings[j+1],i+1),point(rings[j+1],i),style);
    const last=rings.at(-1);for(let i=0;i<sides;i++)triangle([cx,last[2],cz],point(last,i+1),point(last,i),style);
  }
  // 48 stone posts with individual lotus-bud caps; rails follow the continuous
  // masonry profile and open onto the two pedestrian squares at either end.
  for(const side of [-1,1]){
    for(let i=0;i<24;i++){
      const x=-halfLength+.38+(2*halfLength-.76)*i/23,y=deck(x)-.10,z=side*(width(x)-.20);
      railBox(x-.22,x+.22,side,y,y,.98,.45,railing);
      stack(x,z,[[.30,.30,y+.94],[.26,.26,y+1.02],[.18,.18,y+1.04],
        [.22,.22,y+1.12],[.15,.15,y+1.24],[.055,.055,y+1.29]],coping);
      if(i===23)break;
      const b=-halfLength+.38+(2*halfLength-.76)*(i+1)/23;
      railBox(x+.20,b-.20,side,deck(x+.20)-.065,deck(b-.20)-.065,.69,.25,railing);
      railBox(x+.18,b-.18,side,deck(x+.18)+.61,deck(b-.18)+.61,.10,.31,coping);
    }
  }
  // Cutwaters sit against, and align with, the masonry piers on both bankside
  // faces. Leave the three mapped openings unobstructed for canal boats.
  for(const cx of [-9.3,9.3])for(const side of [-1,1]){
    const cz=side*(width(cx)+.8);
    stack(cx,cz,[[1.08,1.70,foundation],[1.04,1.62,water+1.55],
      [.89,1.39,water+1.89],[.69,1.15,water+2.05]],faceStone,12);
    stack(cx,cz,[[.38,.75,water+2.04],[.43,.70,water+2.24],[.29,.47,water+2.49],
      [.09,.22,water+2.55]],crownStone);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(coordinates,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('treatment',new T.Float32BufferAttribute(treatments,2));
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const bridge=new T.Mesh(geometry,stoneMaterial(uniforms,water));
  bridge.name='凝灰石拱券、石板桥坡与四十八望柱';group.add(bridge);
  group.userData={osmWays:gongchenWays,waterLevel:water,centerXZ:[centerX,centerZ],
    normalClearSpans:[11.9,15.8,11.9],middleArchRise:9.2,stoneLength:92.1,
    connectionLength:length,roadEndpointHeights:shores};
  return group;
}
