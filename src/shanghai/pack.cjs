const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const dir=__dirname,project=path.resolve(dir,'../..'),models=path.join(dir,'landmarks'),photos=path.join(project,'references','shanghai');
const ids=['hsbc','customs','peace','waibaidu','pearl','jinmao','swfc','tower'];
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
module.exports=function packShanghai(embed,safeJson){
  const sites=read(path.join(models,'manifest.json'));
  if(sites.length!==ids.length||ids.some(id=>!sites.some(s=>s.id===id)))throw Error('上海八处地标索引不完整');
  const pic=(tag,file)=>{const b=fs.readFileSync(file);if(b.readUInt16BE()!==0xffd8)throw Error('JPEG 格式异常 '+file);embed(tag,b.toString('base64'));};
  const encoded=(tag,file)=>embed(tag,zlib.gzipSync(fs.readFileSync(file),{level:7}).toString('base64'));
  encoded('sh-geography',path.join(dir,'geo.json'));
  pic('sh-ortho',path.join(dir,'ground-ortho.jpg'));
  embed('sh-trees',fs.readFileSync(path.join(dir,'plantings.bin.gz')).toString('base64'));
  for(const s of sites){
    const p=path.join(photos,s.id);s.photo=read(path.join(p,'photo.json'));
    const f=path.join(models,s.glb||s.id+'.glb');const b=fs.readFileSync(f);
    if(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(8)!==b.length||![s.lon,s.lat].every(Number.isFinite))throw Error('上海模型或落位无效 '+s.id);
    embed('sh-model-'+s.id,zlib.gzipSync(b,{level:8}).toString('base64'));
    pic('sh-photo-'+s.id,path.join(p,'photo.jpg'));
    pic('sh-thumb-'+s.id,path.join(models,s.id+'-thumb.jpg'));
    pic('sh-elevations-'+s.id,path.join(p,'elevations.jpg'));
    for(const type of ['views','materials']){
      const sheet=path.join(models,s.id+'-'+type+'.jpg');if(fs.existsSync(sheet))pic('sh-'+type+'-'+s.id,sheet);
    }
  }
  const credits=read(path.join(dir,'source-links.json'));
  return '<script type="application/json" id="sh-manifest">'+safeJson(sites)+'</script>\n<script type="application/json" id="sh-attribution">'+safeJson(credits)+'</script>\n';
};
