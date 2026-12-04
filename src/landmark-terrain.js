import placement from './landmark-ground.json';

// The cut list addresses the already subdivided landscape mesh. New vertices
// inherit the exact old triangle's horizontal coordinates and its corner colors.
export function fitLandmarkTerrain(T,tiles){
  for(const {kind,mesh} of tiles){
    const id=[mesh.position.x,mesh.position.z].join(',');
    const key=kind+'@'+id;
    const patch=kind==='terrain'?placement.terrainPatches[id]:(placement.roadPatches?.[key]||placement.waterPatches?.[key]);
    if(!patch)continue;
    const old=mesh.geometry;
    const source=old.getAttribute('position'),color=old.getAttribute('color'),face=old.index.array;
    const skip=new Set(patch.drop),index=[];
    const position=new Float32Array((source.count+patch.vertices.length)*3);
    const rgb=new Uint8Array(position.length);
    position.set(source.array);rgb.set(color.array);
    for(let k=0;k<face.length;k+=3){
      if(!skip.has(k/3))index.push(face[k],face[k+1],face[k+2]);
    }
    for(let j=0;j<patch.vertices.length;j++){
      const [triangle,b,c,height]=patch.vertices[j],a=1-b-c,k=triangle*3;
      const [ia,ib,ic]=[face[k],face[k+1],face[k+2]],w=(source.count+j)*3;
      position[w]=a*source.getX(ia)+b*source.getX(ib)+c*source.getX(ic);
      position[w+1]=height;
      position[w+2]=a*source.getZ(ia)+b*source.getZ(ib)+c*source.getZ(ic);
      for(let ch=0;ch<3;ch++){
        rgb[w+ch]=Math.round(a*color.array[3*ia+ch]+b*color.array[3*ib+ch]+c*color.array[3*ic+ch]);
      }
    }
    for(const k of patch.indices)index.push(source.count+k);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(position,3));
    geometry.setAttribute('color',new T.BufferAttribute(rgb,3,true));
    geometry.setIndex(index);geometry.computeVertexNormals();geometry.computeBoundingSphere();
    old.dispose();mesh.geometry=geometry;
  }
  addSurface(T,tiles,'terrain',placement.shoreBanks,'大沙河大学城段 · 连续岸坡');
}

function addSurface(T,tiles,layer,bank,name){
  const owner=tiles.find(t=>t.kind===layer&&t.mesh.parent);
  if(!bank||!owner)return;
  const pos=new Float32Array(bank.vertices.length*3),rgb=new Float32Array(pos.length),tint=new T.Color();
  for(let i=0;i<bank.vertices.length;i++){
    const [x,n,h]=bank.vertices[i],[r,g,b]=bank.colors[i];
    pos.set([x,h,-n],3*i);tint.setRGB(r/255,g/255,b/255,T.SRGBColorSpace);rgb.set([tint.r,tint.g,tint.b],3*i);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(rgb,3));
  g.setIndex(bank.indices);g.computeVertexNormals();g.computeBoundingSphere();
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.94,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
  mesh.name=name;mesh.position.set(bank.origin[0],0,-bank.origin[1]);mesh.receiveShadow=true;owner.mesh.parent.add(mesh);
}
