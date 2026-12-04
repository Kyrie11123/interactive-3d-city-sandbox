import {unzlibSync} from 'three/addons/libs/fflate.module.js';
import data from './local-streets-data.json';
import {fitLandmarkTerrain} from './landmark-terrain.js';

// The packed survey is clipped to building/water boundaries and split at
// every terrain facet. Heights include the landscape's relief residual.
export function installLocalStreets(THREE, layers, heightAt) {
  const root=new THREE.Group();
  root.name='OSM · 支路、步道与骑行道';
  layers.roads.add(root);
  const colors=data.palette.map(hex=>new THREE.Color(hex));
  const material=new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.94,metalness:0,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:THREE.FrontSide,
  });
  const size=data.width;
  const tiles=data.tiles.map(([x,z,count,indexCount,blob])=>({
    x,z,count,indexCount,blob,centerX:x+size/2,centerZ:z-size/2,mesh:null,
  }));
  function decode(tile) {
    const bytes=unzlibSync(Uint8Array.from(atob(tile.blob),c=>c.charCodeAt(0)));
    const raw=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const count=tile.count;
    const pos=new Float32Array(count*3);
    const rgb=new Uint8Array(count*3);
    const small=count<65536;
    const indices=small?new Uint16Array(tile.indexCount):new Uint32Array(tile.indexCount);
    for(let k=0;k<count;k++) {
      const c=colors[bytes[6*count+k]];
      for(let j=0;j<3;j++)pos[3*k+j]=raw.getInt16(6*k+2*j,true)/16;
      rgb[3*k]=Math.round(255*c.r);
      rgb[3*k+1]=Math.round(255*c.g);
      rgb[3*k+2]=Math.round(255*c.b);
    }
    for(let i=0;i<indices.length;i++) {
      indices[i]=small?raw.getUint16(7*count+i*2,true):raw.getUint32(7*count+i*4,true);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.BufferAttribute(rgb,3,true));
    g.setIndex(new THREE.BufferAttribute(indices,1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m=new THREE.Mesh(g,material);
    m.receiveShadow=true;
    m.name='街巷与园路';m.position.set(tile.x,0,tile.z);
    fitLandmarkTerrain(THREE,[{kind:'localRoads',mesh:m}]);
    root.add(m);tile.mesh=m;
    return m;
  }
  // Decode on entry to a neighbourhood. The wide view retains its original
  // arterial road map and avoids subpixel paths across the peninsula.
  function update(camera,target) {
    const range=camera.position.distanceTo(target);
    root.visible=range<(root.visible?5300:4850);
    if(!root.visible || !layers.roads.visible)return;
    const reach=Math.min(4400,950+range*1.3);
    for(const tile of tiles) {
      const dx=Math.max(0,Math.abs(tile.centerX-target.x)-size*.5);
      const dz=Math.max(0,Math.abs(tile.centerZ-target.z)-size*.5);
      const visible=dx*dx+dz*dz<reach*reach;
      if(visible&&!tile.mesh)decode(tile);
      if(tile.mesh)tile.mesh.visible=visible;
    }
  }
  root.userData.ways=data.sourceWays;
  root.userData.mappedKm=data.mappedKm;
  update.update=update;
  return update;
}
