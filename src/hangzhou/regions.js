// Targets are WGS84 positions in the same metre frame as the OSM and terrain assets.
export const regions=[
  {id:'metro',name:'杭州都会区全景',lon:120.214,lat:30.250,h:60,radius:31300,az:151,el:51},
  {id:'westlake',name:'西湖 · 苏堤',lon:120.1354,lat:30.2394,h:10,radius:3690,az:72,el:16},
  {id:'birdwater',name:'西湖 · 飞鸟过堤',lon:120.22-8244/96265,lat:30.235+925/110852,h:16,radius:135,az:80,el:8},
  {id:'lakeshore',name:'苏堤柳岸',lon:120.22-8252/96265,lat:30.235+934/110852,h:9,radius:122,az:76,el:8},
  {id:'willowgarden',name:'柳浪闻莺 · 林缘园路',lon:120.22-6584/96265,lat:30.235+509/110852,above:1.1,radius:17,az:25,el:4},
  {id:'campusgarden',name:'屏峰校区 · 花境',lon:120.22-17434/96265,lat:30.235-173/110852,above:1.1,radius:19,az:126,el:5},
  {id:'longjing',name:'龙井群山',lon:120.1031,lat:30.2188,h:134,radius:1990,az:157,el:15},
  {id:'nangaofeng',name:'南高峰 · 崖前山径',lon:120.22-9896/96265,lat:30.235-1211/110852,above:2.3,radius:39,az:173,el:4},
  {id:'jiuxi',name:'九溪 · 谷底浅涧',lon:120.22-10760/96265,lat:30.235-3711/110852,above:1.2,radius:22,az:180,el:8},
  {id:'baoshi',name:'宝石山 · 蹬开岭',lon:120.22-7540/96265,lat:30.235+3070/110852,above:4,radius:112,az:102,el:14},
  {id:'tea',name:'龙井茶畦',lon:120.22-10920/96265,lat:30.235-1970/110852,h:145.26,radius:105,az:90,el:6},
  {id:'wetland',name:'西溪湿地',lon:120.065,lat:30.2687,h:8,radius:2490,az:124,el:24},
  {id:'canal',name:'运河 · 拱宸桥',lon:120.22-8209.35/96265,lat:30.235+9476.7/110852,h:6,radius:258,az:155,el:11},
  {id:'wulinblocks',name:'武林广场 · 城市天际线',lon:120.22-5735/96265,lat:30.235+4340/110852,h:56,radius:890,az:203,el:12},
  {id:'gongshublocks',name:'拱墅 · 运河商务区',lon:120.22-7837/96265,lat:30.235+7733/110852,h:39,radius:830,az:241,el:12},
  {id:'eastblocks',name:'城东 · 东站西广场',lon:120.22-1250/96265,lat:30.235+6255/110852,h:38,radius:830,az:238,el:14},
  {id:'xiashablocks',name:'下沙 · 金沙湖商圈',lon:120.22+9730/96265,lat:30.235+8494/110852,h:38,radius:980,az:240,el:12},
  {id:'qilin',name:'麒麟公寓 · 住宅街坊',lon:120.22-5528/96265,lat:30.235+3212/110852,above:11,radius:72,az:117,el:11},
  {id:'zunbao',name:'尊宝双塔 · 商务街区',lon:120.22-1614/96265,lat:30.235+688/110852,above:66,radius:238,az:121,el:12},
  {id:'yanan',name:'龙翔桥 · 对角过街',lon:120.22-5828/96265,lat:30.235+2367/110852,above:1.25,radius:32,az:232,el:6},
  {id:'wentao',name:'闻涛路 · 滨江慢行',lon:120.22-187/96265,lat:30.235-546/110852,above:1.5,radius:31,az:223,el:4.5},
  {id:'taoguang',name:'韬光寺路 · 石阶',lon:120.22-12159/96265,lat:30.235+939/110852,above:1.4,radius:22,az:170,el:5},
  {id:'xiasha',name:'下沙沿江',lon:120.3900,lat:30.3002,h:14,radius:3330,az:152,el:18}
];
export function regionalViews(V,ground){
  return Object.fromEntries(regions.map(m=>{
    const x=(m.lon-120.22)*96265,z=(30.235-m.lat)*110852;
    return [m.id,{target:V(x,m.above===undefined?m.h:ground(x,z)+m.above,z),radius:m.radius,az:m.az,el:m.el,street:m.above!==undefined}];
  }));
}

export const tourStops=['sun','moon','civic','raffles','zunbao','qilin','westlake','leifeng','santan','huxinting','yuemiao','baochu','lakeshore','longjing','tea','liuhe','wetland','canal','xiasha','gate','tennis','lotus','river'];
