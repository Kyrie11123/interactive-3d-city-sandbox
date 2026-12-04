// Compress the offline garden layer tile-locally; retain the full-float Blender master.
module.exports=function packGarden(source){
  const jsonBytes=source.readUInt32LE(12),doc=JSON.parse(source.toString('utf8',20,20+jsonBytes));
  const bin=source.subarray(28+jsonBytes),chunks=[],views=[],accessors=[];let length=0;
  function read(index){
    const attr=doc.accessors[index],view=doc.bufferViews[attr.bufferView];
    return {data:bin.subarray(view.byteOffset+(attr.byteOffset||0),view.byteOffset+view.byteLength),attr};
  }
  function write(data,attr,target,stride=0){
    const view={buffer:0,byteOffset:length,byteLength:data.length,target};if(stride)view.byteStride=stride;
    views.push(view);chunks.push(data);length+=data.length;
    const padding=(4-length%4)%4;if(padding){chunks.push(Buffer.alloc(padding));length+=padding;}
    accessors.push({...attr,bufferView:views.length-1});return accessors.length-1;
  }
  for(const node of doc.nodes){
    const p=doc.meshes[node.mesh].primitives[0],position=read(p.attributes.POSITION),normal=read(p.attributes.NORMAL),color=read(p.attributes.COLOR_0);
    const {min,max,count}=position.attr,center=min.map((v,i)=>(v+max[i])*.5),scale=Math.max(...max.map((v,i)=>v-min[i]),1)/65520;
    const points=Buffer.alloc(count*8),normals=Buffer.alloc(count*4),colors=Buffer.alloc(count*4);
    for(let i=0;i<count;i++)for(let k=0;k<3;k++){
      const offset=(i*3+k)*4;
      points.writeInt16LE(Math.round((position.data.readFloatLE(offset)-center[k])/scale),8*i+k*2);
      normals.writeInt8(Math.round(normal.data.readFloatLE(offset)*127),4*i+k);
      colors[4*i+k]=Math.round(Math.max(0,Math.min(1,color.data.readFloatLE(offset)))*255);
    }
    node.translation=center;node.scale=[scale,scale,scale];
    p.attributes.POSITION=write(points,{componentType:5122,count,type:'VEC3',min:min.map((v,i)=>Math.round((v-center[i])/scale)),max:max.map((v,i)=>Math.round((v-center[i])/scale))},34962,8);
    p.attributes.NORMAL=write(normals,{componentType:5120,normalized:true,count,type:'VEC3'},34962,4);
    p.attributes.COLOR_0=write(colors,{componentType:5121,normalized:true,count,type:'VEC3'},34962,4);
    const index=read(p.indices);let data=index.data,componentType=5125;
    if(count<=65535){data=Buffer.alloc(index.attr.count*2);for(let i=0;i<index.attr.count;i++)data.writeUInt16LE(index.data.readUInt32LE(i*4),i*2);componentType=5123;}
    p.indices=write(data,{componentType,count:index.attr.count,type:'SCALAR'},34963);
  }
  doc.extensionsUsed=doc.extensionsRequired=['KHR_mesh_quantization'];doc.buffers=[{byteLength:length}];doc.bufferViews=views;doc.accessors=accessors;
  const raw=Buffer.from(JSON.stringify(doc));const json=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,32)]);
  const header=Buffer.alloc(20),binHeader=Buffer.alloc(8);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+length,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);
  binHeader.writeUInt32LE(length);binHeader.write('BIN',4);return Buffer.concat([header,json,binHeader,...chunks]);
};
