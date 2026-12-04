import {viewpoints} from './viewpoints.js';

export const showCameras={
  skyline:viewpoints.skyline,
  streets:viewpoints.streets,
  bay:{x:-65,z:-115,y:144,radius:1490,theta:.56,phi:1.49},
  shore:viewpoints.lake,
  stadium:{x:315,z:-284,y:42,radius:820,theta:.72,phi:1.15},
  bridges:{x:-1151,z:-884,y:119,radius:585,theta:-1.0,phi:1.30},
  sea:viewpoints.sea
};

// Water keeps its own elapsed time when the theme changes. Only the architectural
// score starts over when the viewer enters the night scene.
export function installSceneMotion({changeTheme,chooseCamera,redraw}){
  const entry=document.getElementById('show-start'),motion=document.getElementById('scene-motion');
  const preferStill=matchMedia('(prefers-reduced-motion: reduce)');
  let night=false,returnTheme='day',manual=false,held=0,nightStart=0,origin=null,capture=null;
  motion.checked=!preferStill.matches;
  const read=(now=performance.now())=>held+(origin===null?0:Math.max(0,now-origin)/1000);
  function refresh(){
    held=read();origin=motion.checked&&!document.hidden?performance.now():null;redraw();
  }
  function setTheme(theme,explicit=false){
    if(theme!=='night')returnTheme=theme;
    if(night===(theme==='night'))return;
    night=theme==='night';
    if(night){
      if(explicit&&!manual&&!motion.checked){motion.checked=true;refresh();}
      nightStart=read();
    }
    entry.setAttribute('aria-pressed',String(night));entry.title=night?'返回此前光照':'观看南山区联动夜景';
  }
  function open(){
    if(night){changeTheme(returnTheme);return;}
    chooseCamera('skyline');changeTheme('night',true);
  }
  motion.addEventListener('change',()=>{manual=true;refresh();});
  preferStill.addEventListener('change',()=>{if(!manual){motion.checked=!preferStill.matches;refresh();}});
  document.addEventListener('visibilitychange',refresh);
  entry.addEventListener('click',open);
  if(motion.checked&&!document.hidden)origin=performance.now();
  if(new URLSearchParams(location.search).get('capture')==='1'){
    window.nanshanCapture={
      time(lightSeconds,waterSeconds=lightSeconds,birdSeconds=0){
        if(![lightSeconds,waterSeconds,birdSeconds].every(Number.isFinite))throw new TypeError('Capture time must be finite');
        capture=[lightSeconds,waterSeconds,birdSeconds];redraw();
      },
      camera:id=>{if(!showCameras[id])throw new Error('Unknown camera '+id);chooseCamera(id,true);},
      live:()=>{capture=null;redraw();}
    };
  }
  return {setTheme,open,
    elapsed:()=>capture?capture[1]:read(),
    flightTime:()=>capture?capture[2]:read(),
    score:()=>((capture?capture[0]:read()-nightStart)%48+48)%48,
    get running(){return capture===null&&origin!==null&&!document.hidden;}
  };
}
