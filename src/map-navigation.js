import {MOUSE,TOUCH,Vector2,Vector3,Raycaster,MathUtils} from 'three';

// OrbitControls continues to own pointer capture, orbit, wheel and pinch.
// A muted single-pointer action leaves its multitouch tracker intact.
export function groundNavigation({camera,controls,canvas,ground,start,change}){
  const ray=new Raycaster(),ndc=new Vector2(),right=new Vector3(),forward=new Vector3();
  const a=new Vector3(),b=new Vector3(),delta=new Vector3(),screen=new Vector3();
  const points=new Map(),ended=new Map();
  let mode='pan',single=false,gesture=null;
  function configure(){
    const orbit=single||mode==='orbit';
    controls.mouseButtons.LEFT=orbit?MOUSE.ROTATE:-1;
    controls.mouseButtons.RIGHT=single?MOUSE.PAN:orbit?-1:MOUSE.ROTATE;
    controls.touches.ONE=orbit?TOUCH.ROTATE:-1;
    controls.touches.TWO=TOUCH.DOLLY_PAN;
    canvas.dataset.navigation=orbit?'orbit':'pan';
  }
  function direction(x,y,rect){
    ndc.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height);
    ray.setFromCamera(ndc,camera);return ray.ray.direction;
  }
  function groundPlane(x,y){
    const rect=canvas.getBoundingClientRect(),dir=direction(x,y,rect),eye=camera.position;
    const range=eye.distanceTo(controls.target),limit=Math.max(280,range*4);
    const base=ground(controls.target.x,controls.target.z);
    // Grab the first terrain crossing, including the front slope of a ridge.
    // The terrain is needed only on pointer-down, not on each animation frame.
    let prev=0;
    for(let i=1;i<=30;i++){
      const t=limit*(i/30)**1.7;
      if(eye.y+dir.y*t<=ground(eye.x+dir.x*t,eye.z+dir.z*t)){
        let lo=prev,hi=t;
        for(let j=0;j<11;j++){const m=(lo+hi)*.5;
          if(eye.y+dir.y*m>ground(eye.x+dir.x*m,eye.z+dir.z*m))lo=m;else hi=m;}
        return eye.y+dir.y*(lo+hi)*.5;
      }
      prev=t;
    }
    return base;
  }
  function flushInertia(){
    const eye=camera.position.clone(),aim=controls.target.clone(),damping=controls.enableDamping;
    controls.enableDamping=false;controls.update();camera.position.copy(eye);controls.target.copy(aim);controls.update();
    controls.enableDamping=damping;camera.updateMatrixWorld(true);
  }
  function pan(p,x,y){
    const dx=x-p.x,dy=y-p.y;if(!dx&&!dy)return;
    const rect=canvas.getBoundingClientRect(),range=Math.max(2,camera.position.distanceTo(controls.target));
    const metres=2*range*Math.tan(MathUtils.degToRad(camera.fov)*.5)/Math.max(1,rect.height);
    right.setFromMatrixColumn(camera.matrixWorld,0);right.y=0;right.normalize();
    forward.set(right.z,0,-right.x);
    const look=camera.getWorldDirection(a),slope=Math.max(.24,-look.y);
    screen.copy(right).multiplyScalar(-dx*metres).addScaledVector(forward,dy*metres/slope);
    const d0=direction(p.x,p.y,rect);a.copy(d0);
    const d1=direction(x,y,rect);b.copy(d1);
    const rise=camera.position.y-p.plane;
    const ta=-rise/a.y,tb=-rise/b.y;
    let blend=0;delta.copy(screen);
    if(ta>0&&tb>0){
      blend=MathUtils.smoothstep(Math.min(-a.y,-b.y),.025,.14)*
        (1-MathUtils.smoothstep(Math.max(ta,tb)/range,2.1,4.1));
      if(blend>0){a.multiplyScalar(ta).addScaledVector(b,-tb);a.y=0;
        a.clampLength(0,Math.hypot(dx,dy)*metres*7);
        delta.lerp(a,blend);}
    }
    const minY=ground(camera.position.x+delta.x,camera.position.z+delta.z)+2.8;
    delta.y=Math.max(p.eyeHeight,minY)-camera.position.y;
    camera.position.add(delta);controls.target.add(delta);
    camera.updateMatrixWorld(true);change();
  }
  function begin(p){
    gesture={...p,plane:groundPlane(p.x,p.y),eyeHeight:camera.position.y};
  }
  function down(e){
    if(!controls.enabled)return;
    const p={id:e.pointerId,kind:e.pointerType,x:e.clientX,y:e.clientY,ox:e.clientX,oy:e.clientY,moved:false};
    ended.delete(p.id);points.set(p.id,p);
    if(points.size>1){for(const q of points.values())q.moved=true;gesture=null;canvas.removeAttribute('data-dragging');return;}
    const primary=e.pointerType==='touch'||e.button===0;
    if(!single&&((mode==='pan'&&primary)||(mode==='orbit'&&e.button===2))){
      start();flushInertia();begin(p);
    }
  }
  function move(e){
    const p=points.get(e.pointerId);if(!p)return;
    if(Math.hypot(e.clientX-p.ox,e.clientY-p.oy)>4)p.moved=true;
    if(gesture?.id===p.id&&p.moved){
      pan(gesture,e.clientX,e.clientY);gesture.x=e.clientX;gesture.y=e.clientY;canvas.dataset.dragging='true';
    }
    p.x=e.clientX;p.y=e.clientY;
  }
  function release(e){
    const p=points.get(e.pointerId);if(!p)return;
    ended.set(p.id,p.moved||e.type==='pointercancel');points.delete(p.id);
    if(ended.size>12)ended.delete(ended.keys().next().value);
    gesture=null;canvas.removeAttribute('data-dragging');
    if(points.size===1&&!single&&mode==='pan'){
      const q=points.values().next().value;if(q.kind==='touch'){flushInertia();begin(q);}
    }
  }
  function clear(){points.clear();ended.clear();gesture=null;canvas.removeAttribute('data-dragging');}
  const events={pointerdown:down,pointermove:move,pointerup:release,pointercancel:release,lostpointercapture:release};
  for(const [name,handler] of Object.entries(events))canvas.addEventListener(name,handler,true);
  window.addEventListener('blur',clear);configure();
  return {setMode(v){if(v==='pan'||v==='orbit'){clear();mode=v;configure();}},
    setSingle(v){if(single!==!!v){clear();single=!!v;configure();}},clear,
    moved:id=>ended.get(id)||points.get(id)?.moved||false,
    groundPoint(x,y){camera.updateMatrixWorld(true);const y0=groundPlane(x,y),d=direction(x,y,canvas.getBoundingClientRect());
      const t=(y0-camera.position.y)/d.y;return t>0&&Number.isFinite(t)?ray.ray.at(t,new Vector3()).toArray():null;},
    dispose(){clear();window.removeEventListener('blur',clear);for(const [name,fn] of Object.entries(events))canvas.removeEventListener(name,fn,true);}
  };
}

export function dragToolbar(root,onChange){
  const buttons=[...(root?.querySelectorAll('[data-drag-mode]')||[])];let mode='pan',single=false;
  function paint(){for(const b of buttons){b.disabled=single&&b.dataset.dragMode==='pan';b.setAttribute('aria-pressed',String(b.dataset.dragMode===(single?'orbit':mode)));}}
  function click(e){mode=e.currentTarget.dataset.dragMode;onChange(mode);paint();}
  for(const b of buttons)b.addEventListener('click',click);paint();
  return {single(v){single=!!v;paint();},dispose(){for(const b of buttons)b.removeEventListener('click',click);}};
}

// A tap on a marker still activates the real button. Once a drag leaves the
// tap radius, hand the same live pointer to the map, including its first move.
export function dragFromLabels(layer,canvas){
  let candidate=null;
  function options(e){return {bubbles:true,cancelable:true,pointerId:e.pointerId,pointerType:e.pointerType,
    isPrimary:e.isPrimary,button:e.button,buttons:e.buttons,clientX:e.clientX,clientY:e.clientY,
    ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:e.shiftKey};}
  const stage=layer.parentElement;
  function second(e){
    if(e.pointerType!=='touch'||e.isPrimary||e.target===canvas&&!candidate)return;
    if(candidate){const first=candidate;candidate=null;canvas.dispatchEvent(new PointerEvent('pointerdown',first));}
    if(layer.contains(e.target)&&e.target.closest('button')){
      canvas.dispatchEvent(new PointerEvent('pointerdown',options(e)));canvas.setPointerCapture(e.pointerId);
    }
  }
  function down(e){if(e.isPrimary&&e.target.closest('button')){candidate=options(e);e.target.setPointerCapture(e.pointerId);}}
  function move(e){if(!candidate||candidate.pointerId!==e.pointerId||Math.hypot(e.clientX-candidate.clientX,e.clientY-candidate.clientY)<=5)return;
    const first=candidate;candidate=null;
    canvas.dispatchEvent(new PointerEvent('pointerdown',first));canvas.dispatchEvent(new PointerEvent('pointermove',options(e)));}
  function end(){candidate=null;}
  stage.addEventListener('pointerdown',second,true);
  layer.addEventListener('pointerdown',down);layer.addEventListener('pointermove',move);layer.addEventListener('pointerup',end);layer.addEventListener('pointercancel',end);
  return ()=>{stage.removeEventListener('pointerdown',second,true);layer.removeEventListener('pointerdown',down);layer.removeEventListener('pointermove',move);layer.removeEventListener('pointerup',end);layer.removeEventListener('pointercancel',end);};
}
