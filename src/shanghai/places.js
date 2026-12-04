import * as T from 'three';

export const viewpoints={
  bund:{name:'外滩 · 浦江全景',aim:[121.492982,31.239049,95],eye:[121.481492,31.233254,320]},
  promenade:{name:'外滩 · 万国建筑群',aim:[121.4854,31.23855,32],eye:[121.48679,31.23766,10]},
  lujiazui:{name:'陆家嘴 · 天际线',aim:[121.4986,31.2381,196],eye:[121.4871,31.2383,72]},
  bridge:{name:'苏州河口 · 外白渡桥',aim:[121.4855,31.2441,12],eye:[121.4882,31.2453,35]},
  birdwater:{name:'黄浦江 · 江鸥掠岸',aim:[121.49555,31.24022,100],eye:[121.48804,31.23882,19]},
  people:{name:'人民广场',aim:[121.4746,31.2307,32],eye:[121.4784,31.2242,128]},
  northbund:{name:'北外滩 · 白玉兰广场',aim:[121.493622,31.251271,110],eye:[121.500697,31.244912,187],extent:1850},
  zhuyuan:{name:'浦东竹园 · 世纪汇',aim:[121.523393,31.228980,72],eye:[121.526450,31.222400,182],extent:1650},
  xujiahui:{name:'徐家汇 · 港汇双塔',aim:[121.432802,31.196397,99],eye:[121.439670,31.193090,212],extent:1900},
  qiantan:{name:'前滩 · 江岸商务区',aim:[121.477992,31.153453,96],eye:[121.469836,31.146779,194],extent:2100},
  city:{name:'上海中心城区',aim:[121.4868,31.2350,15],eye:[121.454,31.145,8890]}
};
export const route=['bund','promenade','hsbc','customs','peace','waibaidu','northbund','pearl','jinmao','swfc','tower','zhuyuan','people','xujiahui','qiantan','city'];
export function local(g,lon,lat){
  return [(lon-g.origin[0])*g.scale[0],(g.origin[1]-lat)*g.scale[1]];
}
export function presetPose(g,id){
  const v=viewpoints[id]||viewpoints.bund;
  const vector=([lon,lat,h])=>{const [x,z]=local(g,lon,lat);return new T.Vector3(x,h,z);};
  return {aim:vector(v.aim),eye:vector(v.eye)};
}
export function heightSampler(grid){
  if(!grid?.heights?.length)return ()=>3;
  const [xmin,zmin,xmax,zmax]=grid.bounds,{nx,nz,heights}=grid;
  return (x,z)=>{
    const u=T.MathUtils.clamp((x-xmin)*(nx-1)/(xmax-xmin),0,nx-1),v=T.MathUtils.clamp((z-zmin)*(nz-1)/(zmax-zmin),0,nz-1);
    const i=Math.min(nx-2,Math.floor(u)),j=Math.min(nz-2,Math.floor(v)),a=u-i,b=v-j,k=j*nx+i;
    return (heights[k]*(1-a)+heights[k+1]*a)*(1-b)+(heights[k+nx]*(1-a)+heights[k+nx+1]*a)*b;
  };
}
export function angleEye(aim,distance,bearing,elevation){
  const a=bearing*Math.PI/180,t=elevation*Math.PI/180,r=Math.cos(t)*distance;
  return new T.Vector3(aim.x+r*Math.sin(a),aim.y+Math.sin(t)*distance,aim.z-r*Math.cos(a));
}
export {scoreGLSL} from './bund-show.js';
