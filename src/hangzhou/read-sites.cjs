const fs=require('node:fs'),path=require('node:path');
module.exports=function readSites(dir){
  const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
  const modern=read('manifest.json');
  const heritage=[...(fs.existsSync(path.join(dir,'westlake.json'))?read('westlake.json'):[]),...(fs.existsSync(path.join(dir,'yuemiao.json'))?[read('yuemiao.json')]:[])];
  for(const s of heritage)s.heritage=true;
  return [...modern,...heritage];
};
