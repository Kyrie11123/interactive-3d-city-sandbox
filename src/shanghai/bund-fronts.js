import * as T from 'three';

// Buildings retain their registered footprint; metres and component proportions
// follow the historic street photographs listed in data/shanghai/滨江街墙复原.json.
const designs={
  w177995050:['bank','#b8ac99',15], w488961017:['broadway','#81513c',19],
  w10726438:['crown','#a5a59b',43], w178410325:['club','#c6b39d',5],
  w178408820:['merchants','#9d6855',3], w1196704497:['press','#aa9782',9],
  w1196704498:['chartered','#bcab93',7], w177930859:['indochina','#b7a48f',6],
  w177930855:['jardine','#ae9e89',7], w177998982:['palace','#98705e',6]
};
const colors=new Map();
function pigment(hex){
  if(!colors.has(hex)){const v=new T.Color(hex);colors.set(hex,[v.r,v.g,v.b].map(n=>Math.round(255*n)));}
  return colors.get(hex);
}
const stone='#c6b49b',shade='#9b8876',bronze='#776752',glaze='#34474c',copper='#62796f',tile='#384d54';
export function bundFront(row,write,indices){
  const design=designs[row.b.id];if(!design)return false;
  const [kind,color,storeys]=design,{h,base,b}=row;
  const rings=b.rings.map(r=>Array.from({length:r.length/2},(_,j)=>new T.Vector2(r[2*j],r[2*j+1])));
  const outline=rings[0],style=[6,(row.seed%997)/997,h,0];
  function surface(points,paint,role=3,expected){
    const [first,second,third]=points;
    const a=new T.Vector3(...first),n=new T.Vector3(...second).sub(a).cross(new T.Vector3(...third).sub(a)).normalize();
    if(n.lengthSq()<.01)return;if(expected&&n.dot(expected)<0)n.negate();
    const c=pigment(paint),ids=points.map(p=>write(p[0],base+p[1],p[2],n.x,n.y,n.z,c,p[0]*.7+p[2]*.3,p[1],role,style));
    for(let j=1;j<ids.length-1;j++)indices.push(ids[0],ids[j],ids[j+1]);
  }
  const up=new T.Vector3(0,1,0);
  function faceFrame(a,e,sign){
    const dx=e.x-a.x,dz=e.y-a.y,len=Math.hypot(dx,dz)||1;
    const vx=dx/len,vz=dz/len,nx=sign*vz,nz=-sign*vx;
    const pt=(s,y,d=0)=>[a.x+vx*s+nx*d,y,a.y+vz*s+nz*d];
    return {len,n:new T.Vector3(nx,0,nz),pt,mx:(a.x+e.x)/2,mz:(a.y+e.y)/2};
  }
  function rect(f,s,y,w,hh,d,paint,role){
    const p=f.pt;
    surface([p(s-w/2,y,d),p(s+w/2,y,d),p(s+w/2,y+hh,d),p(s-w/2,y+hh,d)],paint,role,f.n);
  }
  function boxFace(f,s,y,w,hh,back,front,paint,role=5){
    const p=f.pt,l=s-w/2,r=s+w/2,t=y+hh;
    rect(f,s,y,w,hh,front,paint,role);
    surface([p(l,t,back),p(r,t,back),p(r,t,front),p(l,t,front)],paint,role,up);
    for(const i of [l,r])surface([p(i,y,back),p(i,t,back),p(i,t,front),p(i,y,front)],paint,role);
  }
  function arch(f,at,y,width,height,depth,withFrame=true){
    const rad=width/2,top=y+height-rad,edge=[];
    for(let i=0;i<=14;i++){const a=i*Math.PI/14;edge.push(f.pt(at+rad*Math.cos(a),top+rad*Math.sin(a),depth));}
    surface([f.pt(at-rad,y,depth),f.pt(at+rad,y,depth),...edge],glaze,4,f.n);
    if(!withFrame)return;
    const broad=Math.min(.31,rad*.21);
    for(let i=0;i<14;i++){
      const a=i*Math.PI/14,b=(i+1)*Math.PI/14;
      const pt=(ang,r)=>f.pt(at+r*Math.cos(ang),top+r*Math.sin(ang),depth+.065);
      surface([pt(a,rad),pt(b,rad),pt(b,rad+broad),pt(a,rad+broad)],stone,5,f.n);
    }
    for(const side of [-1,1])boxFace(f,at+side*(rad+broad/2),y,broad,height-rad,depth,depth+.09,stone);
  }
  function column(f,s,y,height,r,d,paint){
    const path=[[0,1.26],[.035,1.28],[.065,1.0],[.82,.79],[.90,.84],[.965,1.33],[1,1.38]];
    for(let k=1;k<path.length;k++)for(let i=0;i<12;i++){
      const pa=(j,l)=>f.pt(s+r*path[l][1]*Math.cos(Math.PI*j/6),y+height*path[l][0],d+r*path[l][1]*Math.sin(Math.PI*j/6));
      surface([pa(i,k-1),pa(i+1,k-1),pa(i+1,k),pa(i,k)],paint,3);
    }
  }
  function capAt(f,s,y,r,t,d){
    const profile=[[0,.96],[.16,1.00],[.34,.90],[.59,.64],[.72,.33],[.80,.15],[1,.05]];
    for(let k=1;k<profile.length;k++)for(let i=0;i<16;i++){
      const p=(j,l)=>f.pt(s+r*profile[l][1]*Math.cos(Math.PI*j/8),y+t*profile[l][0],d+r*profile[l][1]*Math.sin(Math.PI*j/8));
      surface([p(i,k-1),p(i+1,k-1),p(i+1,k),p(i,k)],k===1?stone:bronze,k===1?5:6);
    }
  }
  const flat=outline.map(p=>p.clone()),mean=flat.reduce((a,p)=>a.add(p),new T.Vector2()).multiplyScalar(1/flat.length);
  function section(input,bottom,top,paint,floors,options={}){
    const ring=input[0],verts=input.flat(),sgn=Math.sign(T.ShapeUtils.area(ring)),fronts=[];
    for(const tri of T.ShapeUtils.triangulateShape(ring,input.slice(1)))surface(tri.map(i=>[verts[i].x,top,verts[i].y]),options.roof||shade,6,up);
    for(const [j,loop] of input.entries()){
      const sign=j?-Math.sign(T.ShapeUtils.area(loop)):sgn;
      for(let i=0;i<loop.length;i++){
        const f=faceFrame(loop[i],loop[(i+1)%loop.length],sign),wide=f.len;
        if(wide<.08)continue;
        fronts.push(f);
        rect(f,wide/2,bottom,wide,top-bottom,0,paint,kind==='palace'||kind==='broadway'||kind==='merchants'?7:3);
        if(wide<2||!floors)continue;
        const step=(top-bottom)/floors;
        const pitch=kind==='bank'?2.15:kind==='crown'?2.45:kind==='broadway'?2.6:3.1;
        const bays=Math.max(1,Math.floor(wide/pitch)),module=wide/bays;
        for(let q=0;q<floors;q++){
          const y=bottom+step*q;
          for(let k=0;k<bays;k++){
            const s=module*(k+.5),ww=Math.min(pitch*.68,module*.66),hh=step*(kind==='crown'?.77:.59);
            if(q===0&&['jardine','merchants','palace','indochina'].includes(kind)&&wide>9)
              arch(f,s,y+.18,ww*.99,step*.84,.035);
            else{
              rect(f,s,y+step*.19,ww,hh,.04,glaze,4);
              if(kind==='palace'||kind==='press'||kind==='club'){
                boxFace(f,s,y+step*.15,ww+.20,.15,.03,.18,stone);
                rect(f,s,y+step*.19,.07,hh,.075,bronze,3);
              }
            }
          }
          if(kind==='palace'||((kind==='bank'||kind==='broadway')&&q===1))boxFace(f,wide/2,y+step*.9,wide,.17,0,.19,stone);
        }
        if(wide>6&&kind!=='crown')boxFace(f,wide/2,top-.39,wide,.32,0,.47,stone);
      }
    }
    return fronts.filter(f=>f.len>4).sort((a,b)=>(b.mx+b.n.x*18+b.len*.08)-(a.mx+a.n.x*18+a.len*.08))[0];
  }
  function scale(k){return flat.map(p=>mean.clone().lerp(p,k));}
  function hip(y,top,footprint){
    const angle=faceFrame(footprint[0],footprint[1],1),l=angle.len||1;
    const v=footprint[1].clone().sub(footprint[0]).multiplyScalar(1/l);
    const long=footprint.reduce((m,p)=>Math.max(m,Math.abs(p.clone().sub(mean).dot(v))),0);
    const tips=[mean.clone().addScaledVector(v,-long*.46),mean.clone().addScaledVector(v,long*.46)];
    for(let i=0;i<footprint.length;i++){
      const a=footprint[i],b=footprint[(i+1)%footprint.length],ra=tips[+(a.clone().sub(mean).dot(v)>0)],rb=tips[+(b.clone().sub(mean).dot(v)>0)];
      const pts=[[a.x,y,a.y],[b.x,y,b.y],[rb.x,top,rb.y]];
      if(ra!==rb)pts.push([ra.x,top,ra.y]);surface(pts,tile,6,up);
    }
  }
  if(kind==='bank'){
    section([flat],0,h*.77,color,12);
    section([scale(.91)],h*.77,h*.88,color,2);
    section([scale(.81)],h*.88,h*.935,color,1);
    const eave=scale(.94);section([eave],h*.932,h*.943,copper,0);hip(h*.943,h,eave);return true;
  }
  if(kind==='broadway'){
    const levels=[[1,0,.51,11],[.90,.51,.66,3],[.77,.66,.79,3],[.62,.79,.89,2],[.45,.89,.96,2],[.30,.96,1,1]];
    for(const [width,start,end,floors] of levels)section([scale(width)],start*h,end*h,color,floors);
    return true;
  }
  if(kind==='crown'){
    // The hotel/office complex ends in a continuous illuminated flower drum.
    // The base of every petal meets its neighbour around an opaque lantern.
    const main=h*.872;section([flat],0,main,'#989c8c',43,{roof:'#6a6f65'});
    const radius=Math.sqrt(Math.abs(T.ShapeUtils.area(flat)))*.43,span=h-main;
    const point=(angle,r,y)=>[mean.x+r*Math.cos(angle),y,mean.y+r*Math.sin(angle)];
    const count=96;
    function petal(i,v){
      const angle=i*Math.PI*2/count,wave=.5-.5*Math.cos(angle*8);
      const top=.60+.40*wave**1.55;
      const r=radius*(.92+.12*Math.sin(v*Math.PI)-.075*v+wave*.075*v);
      return point(angle,r,main+span*(.12+v*(top-.12)));
    }
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count,b=(i+1)*Math.PI*2/count;
      const ring=(ang,r,y)=>point(ang,radius*r,main+span*y);
      const out=new T.Vector3(Math.cos((a+b)/2),0,Math.sin((a+b)/2));
      surface([ring(a,.85,0),ring(b,.85,0),ring(b,.94,.13),ring(a,.94,.13)],'#9c8555',6,out);
      surface([ring(a,.82,.1),ring(b,.82,.1),ring(b,.78,.57),ring(a,.78,.57)],'#867b60',6,out);
      surface([ring(a,.78,.57),ring(b,.78,.57),point(0,0,main+span*.61)],'#ad9e77',6,up);
      for(let j=0;j<5;j++){
        const v=j/5,t=(j+1)/5;
        surface([petal(i,v),petal(i+1,v),petal(i+1,t),petal(i,t)],
          i%12===5||i%12===6?'#dfc481':'#b89d68',6,out);
      }
      const p=petal(i,1),q=petal(i+1,1),inner=(v)=>[mean.x+(v[0]-mean.x)*.91,v[1]-.5,mean.y+(v[2]-mean.y)*.91];
      surface([p,q,inner(q),inner(p)],'#ead29b',5,up);
      surface([inner(q),inner(p),ring(a,.78,.55),ring(b,.78,.55)],'#8f815e',6);
    }return true;
  }
  const end=(kind==='club'||kind==='press')?h*.87:kind==='merchants'?h*.90:h;
  const f=section(rings,0,end,color,storeys);if(!f)return true;
  const w=f.len,mid=w/2;
  if(kind==='club'||kind==='press'){
    for(const k of [.12,.88])capAt(f,k*w,end,w*(kind==='club'?.095:.105),h-end,-w*.10);
  }
  if(['club','jardine','chartered','merchants'].includes(kind)){
    const count={club:6,jardine:6,chartered:2,merchants:4}[kind],start=kind==='chartered'?.32:.09,finish=1-start;
    const bottom=kind==='merchants'?end*.33:end*.25,span=end*(kind==='jardine'?.46:.54);
    for(let i=0;i<count;i++)column(f,(start+(finish-start)*i/(count-1))*w,bottom,span,Math.min(.72,w*.012),.54,kind==='club'?'#a17769':stone);
    boxFace(f,mid,bottom+span,w*(finish-start+.11),.57,.02,1.12,stone);
  }
  if(kind==='indochina'||kind==='merchants'||kind==='club'){
    const aw=Math.min(6.7,w*.31),ah=Math.min(end*.45,aw*.95);
    arch(f,mid,.18,aw,ah,.20);
    if(kind==='merchants'){
      const width=w*.72,yp=end*.965;
      surface([f.pt(mid-width/2,yp,.63),f.pt(mid+width/2,yp,.63),f.pt(mid,h,.63)],stone,5,f.n);
    }
  }
  if(kind==='press'||kind==='palace')for(let i=0;i<5;i++)boxFace(f,(i+.5)*w/5,2,w*.015,end-3,.02,.34,stone);
  return true;
}
