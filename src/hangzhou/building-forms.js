import addresses from './building-addresses.json';
import {districtFinish} from '../district-finishes.js';

// Each entry supplies a local facade grammar, a shared Shenzhen architectural
// shader family, wall/roof swatches and the measured or estimated storey pitch.
export const forms=[
  ['银灰单元幕墙',0,0,'#83a7ad','#a6b4b2',3.85],
  ['滨江竖鳍玻璃',0,0,'#4e828b','#899da4',4.10],
  ['石材框筒',0,0,'#b5a48c','#abaaa0',3.85],
  ['横带办公楼',0,0,'#96acb0','#a5aca6',3.78],
  ['钱江浅石住宅',1,1,'#d4c4a9','#aca69e',3.03],
  ['老城砖面住宅',1,1,'#b78268','#898580',2.89],
  ['粉墙板式住宅',1,1,'#d4cec1','#a39f91',2.98],
  ['滨江高层住宅',1,1,'#c7bba9','#9b9d9c',3.11],
  ['商场石材与橱窗',2,5,'#cebea2','#b6b3a9',4.65],
  ['校园砖廊',4,4,'#b38873','#a3988c',3.62],
  ['工业彩钢与高侧窗',3,3,'#92a9ac','#7a9da8',5.25],
  ['江南粉墙黛瓦',1,7,'#e2dfd0','#555b59',3.08],
  ['砖砌低层民居',1,2,'#bb937d','#8b7264',2.99],
  ['公共建筑石材',5,6,'#c8c2ad','#a7aaa2',4.00],
  ['轻型厂房',3,8,'#b8b5a3','#949d9a',5.10],
  ['沿街店屋',2,5,'#c8b596','#958c7f',3.35]
];
const mappedWall={brick:'#ad7862',glass:'#6a97a3',metal:'#9aaba9',stone:'#c1b5a2',concrete:'#bcb8af',wood:'#977656',plaster:'#d6d0c1'};
const mappedRoof={tile:'#766c61',roof_tiles:'#766c61',tiles:'#766c61',concrete:'#aaa59b',metal:'#909e9e',slate:'#535c5d',copper:'#8c9d83'};
export function architecture(record,index,h,seed,area,x,z){
  const tags=addresses.tags[record.id]||{},parcel=addresses.codes[Number(addresses.parcels[index])]||'';
  const kind=(record.kind+' '+(tags['building:use']||'')+' '+(tags.amenity||'')).toLowerCase();
  const nm=record.name||'',s=(seed>>>8)%1000,zone=Math.floor(x/190)*17+Math.floor(z/185)*31;
  // Within the same estate the envelope and the base finish generally match.
  const pick=Math.abs(zone+Math.floor(s/450)),west=x< -5300,oldCity=x< -3500&&z<1300;
  let id;
  if(/temple|shrine|place_of_worship|pavilion|pagoda/.test(kind)||/古建|宗祠|古祠|禅寺|庵堂/.test(nm))id=11;
  else if(/warehouse|industrial|factory|shed|garage|service|hangar|greenhouse/.test(kind))id=pick%2?10:14;
  else if(/hospital|clinic|transport|station|stadium|museum|civic|cultural|public|theatre/.test(kind))id=13;
  else if(/school|college|university|kindergarten|classroom/.test(kind))id=9;
  else if(/house|detached|terrace|farm/.test(kind))id=west&&h<15&&pick%3!==0?11:12;
  else if(/apart|resident|dorm/.test(kind))id=h>58?7:oldCity&&h<27?(pick%3===0?5:6):(pick%3===0?6:4);
  else if(/office|business|hotel/.test(kind)||(/大厦|写字楼|银行大楼|金融中心/.test(nm)&&h>=21)||/commercial/.test(kind)&&h>=35)id=pick%4;
  else if(/retail|mall|commercial|restaurant|department_store|shop/.test(kind))id=area>1050||h>23?8:15;
  else if(parcel==='residential')id=h>58?7:h<11&&area<270?(west?11:12):(oldCity&&h<30?[5,6,6][pick%3]:[4,6,7][pick%3]);
  else if(parcel==='industrial')id=h>43?3:pick%2?10:14;
  else if(parcel==='campus')id=h>49?0:9;
  else if(parcel==='commercial'||parcel==='retail')id=h>34?pick%4:area>950?8:15;
  else if(h>78)id=pick%4;
  else if(area>2500&&h<16)id=14;
  else if(area<300&&h<15)id=west?11:12;
  else id=h>45?7:oldCity?[5,6,15][pick%3]:[4,6,13][pick%3];
  // Paired commercial towers share one curtain-wall system along Fuchun Road.
  if(record.id==='w293000732'||record.id==='w293000733')id=3;
  const f=forms[id],levels=Number(tags['building:levels']),storeys=Number.isFinite(levels)&&levels>=1?levels:0;
  const pitch=storeys?Math.max(2.45,Math.min(6,h/storeys)):f[5];
  const family=[0,0,6,0,1,4,7,1,2,3,5,7,4,6,5,2][id];
  const pair=districtFinish(family,x,z,seed);
  return {id,type:f[1],skin:f[2],pitch,wall:tags['building:colour']||mappedWall[tags['building:material']]||pair[0],
    roof:tags['roof:colour']||mappedRoof[tags['roof:material']]||pair[1],hasRoofFinish:!!(tags['roof:colour']||mappedRoof[tags['roof:material']]),
    roofShape:record.roofShape||tags['roof:shape']||'',parcel};
}
