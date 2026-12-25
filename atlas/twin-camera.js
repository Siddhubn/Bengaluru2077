export const cameraModes = Object.freeze(['orbit', 'drone', 'street', 'map']);
const TAU = 2 * Math.PI, TOP = 0.004, EYE = 1.8, REACH = 5;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const numeric = (v, fallback, lo, hi) =>
  v != null && v !== '' && Number.isFinite(Number(v)) ? clamp(Number(v), lo, hi) : fallback;
const keys = Object.freeze({ KeyW: [0,1,0], KeyS:[0,-1,0], KeyA:[-1,0,0], KeyD:[1,0,0],
  KeyQ:[0,0,-1], KeyE:[0,0,1] });
const aliases=Object.freeze({ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowLeft:'KeyA',ArrowRight:'KeyD'});
const direction=code=>Object.hasOwn(aliases,code)?aliases[code]:Object.hasOwn(keys,code)?code:null;

// The explorer still owns the perspective camera and OrbitControls. An optional orthographic
// camera mirrors the same centre and zoom only for rendering and picking in north-up mode.
export function createTwinCamera({camera, orbit, viewport, mapCamera, invalidate = () => {},
    allow = () => true, groundHeight = () => 0, canWalk = () => true, onMovement = () => {},
    limit = v => ({x:clamp(v.x,-24700,32000),z:clamp(v.z,-30700,26800)}), reduced = false}) {
  const bounds = ['minDistance','maxDistance','minPolarAngle','maxPolarAngle',
    'minAzimuthAngle','maxAzimuthAngle','enableRotate','enableZoom','screenSpacePanning'];
  const defaults = Object.fromEntries(bounds.map(k => [k,orbit[k]]));
  const saved = new Set(), pointerKeys = new Map(), nudges=new Map(),padCleanup=[];
  const doc=viewport.ownerDocument??globalThis.document;
  const defaultLeft=orbit.mouseButtons?.LEFT, defaultTouch=orbit.touches?.ONE;
  let mode = 'orbit', speed = 1, last = null, vx=0, vy=0, vz=0;
  const focusMoves = () => mode === 'drone' || mode === 'street';
  function stop() { saved.clear(); pointerKeys.clear();for(const timer of nudges.values())clearTimeout(timer);nudges.clear();vx=0;vy=0;vz=0;last=null; }
  function setMode(next, {preservePose=false}={}) {
    if (!cameraModes.includes(next)) return false;
    const previous = mode;
    mode = next;
    stop();
    for (const k of bounds) orbit[k] = defaults[k];
    if(orbit.mouseButtons)orbit.mouseButtons.LEFT=defaultLeft;
    if(orbit.touches)orbit.touches.ONE=defaultTouch;
    camera.near = mode === 'street' ? .12 : 4;
    camera.updateProjectionMatrix();
    if (mode==='map') {
      orbit.minPolarAngle=TOP; orbit.maxPolarAngle=TOP;
      orbit.minAzimuthAngle=0; orbit.maxAzimuthAngle=0; orbit.enableRotate=false;
      orbit.screenSpacePanning=true;
      if(orbit.mouseButtons)orbit.mouseButtons.LEFT=orbit.mouseButtons.RIGHT;
      if(orbit.touches)orbit.touches.ONE=1; // Three.js TOUCH.PAN
    } else if (mode==='drone') {
      orbit.minDistance=16;
      orbit.maxPolarAngle=Math.PI*.482;
      if (!preservePose && previous==='street') {
        camera.position.set(orbit.target.x-65, orbit.target.y+90, orbit.target.z+150);
        orbit.target.y = groundHeight(orbit.target) || 0;
      }
    } else if (mode==='street') {
      orbit.minDistance=REACH; orbit.maxDistance=REACH;
      orbit.minPolarAngle=.35; orbit.maxPolarAngle=2.68;
      orbit.enableZoom=false;
      if (!preservePose) {
        const az=orbit.getAzimuthalAngle(), base=groundHeight(orbit.target)||0;
        orbit.target.y=base+EYE;
        camera.position.set(orbit.target.x+REACH*Math.sin(az),base+EYE,orbit.target.z+REACH*Math.cos(az));
      }
    } else if (!preservePose && previous==='street') {
      orbit.target.y=groundHeight(orbit.target)||0;
      camera.position.set(orbit.target.x-100,orbit.target.y+140,orbit.target.z+160);
    }
    orbit.update(); invalidate();
    return true;
  }
  function tick(now) {
    const dt=last==null ? 0 : clamp(now-last,0,.045); last=now;
    if (!focusMoves() || !allow()) { stop(); return; }
    let side=0, forward=0, vertical=0;
    // Keep each physical key independently held, but count aliases only once.
    for (const code of new Set([...saved,...pointerKeys.values(),...nudges.keys()].map(direction))) {
      const [s,f,v]=keys[code]; side+=s; forward+=f; vertical+=v;
    }
    const magnitude=Math.max(1,Math.hypot(side,forward,vertical));
    const metresPerSecond=(mode==='street' ? 5 : 125)*speed/magnitude;
    const angle=orbit.getAzimuthalAngle(), sin=Math.sin(angle), cos=Math.cos(angle);
    const alpha=reduced?1:1-Math.exp(-dt*12);
    vx+=((side*cos-forward*sin)*metresPerSecond-vx)*alpha;
    vz+=((-side*sin-forward*cos)*metresPerSecond-vz)*alpha;
    vy+=((mode==='street'?0:vertical*metresPerSecond)-vy)*alpha;
    let dx=vx*dt, dz=vz*dt, dy=vy*dt;
    const confined=limit({x:orbit.target.x+dx,z:orbit.target.z+dz});
    dx=confined.x-orbit.target.x; dz=confined.z-orbit.target.z;
    if(mode==='street' && (dx || dz)) {
      const from={x:camera.position.x,y:camera.position.y,z:camera.position.z};
      const open=(x,z)=>canWalk(from,{x:from.x+x,y:from.y,z:from.z+z});
      if (!open(dx,dz)) {
        if (dx && open(dx,0)) {dz=0;vz=0;}
        else if(dz && open(0,dz)) {dx=0;vx=0;}
        else {dx=0;dz=0;vx=0;vz=0;}
      }
    }
    const floor=groundHeight({x:camera.position.x+dx,y:camera.position.y,z:camera.position.z+dz});
    const ground=Number.isFinite(floor)?floor:0;
    if(mode==='street') dy=ground+EYE-camera.position.y;
    else dy=clamp(camera.position.y+dy,ground+8,ground+14000)-camera.position.y;
    if (Math.abs(dx)+Math.abs(dy)+Math.abs(dz) < .0001) return;
    [orbit.target,camera.position].forEach(v => {v.x+=dx;v.y+=dy;v.z+=dz;});
    onMovement();
    invalidate();
  }
  function keyDown(e) {
    const key=direction(e.code);
    if (e.target!==viewport || e.altKey || e.ctrlKey || e.metaKey || !key || !focusMoves() || !allow()) return;
    if (mode==='street' && ['KeyQ','KeyE'].includes(key)) return;
    e.preventDefault();
    // A repeating key must not re-arm motion after the viewport lost focus.
    if(!e.repeat)saved.add(e.code);
  }
  const keyUp=e=>saved.delete(e.code);
  viewport.addEventListener('keydown',keyDown);
  viewport.addEventListener('blur',stop);
  window.addEventListener('keyup',keyUp);
  window.addEventListener('blur',stop);
  const visibility=()=>{if(doc?.hidden)stop();};doc?.addEventListener('visibilitychange',visibility);
  function bindPad(button, key) {
    if (!button || !direction(key)) return;
    const release=e=>pointerKeys.delete(e.pointerId);
    const down=e=>{
      if(e.button!==0 || !focusMoves() || !allow()) return;
      button.setPointerCapture?.(e.pointerId);
      pointerKeys.set(e.pointerId,key);
    };
    // Native keyboard activation offers a finite nudge without releasing a
    // separately held keyboard key when its timer ends.
    const click=e=>{
      if(e.detail!==0||!focusMoves()||!allow())return;
      clearTimeout(nudges.get(key));nudges.set(key,setTimeout(()=>nudges.delete(key),240));
    };
    const listeners={pointerdown:down,pointerup:release,pointercancel:release,lostpointercapture:release,click};
    for(const [name,fn] of Object.entries(listeners))button.addEventListener(name,fn);
    padCleanup.push(()=>{for(const [name,fn] of Object.entries(listeners))button.removeEventListener(name,fn);});
  }
  function renderCamera() {
    if (mode!=='map' || !mapCamera) return camera;
    const halfHeight=Math.max(1,camera.position.distanceTo(orbit.target)*Math.tan(camera.fov*TAU/720));
    mapCamera.left=-halfHeight*camera.aspect; mapCamera.right=-mapCamera.left;
    mapCamera.top=halfHeight; mapCamera.bottom=-halfHeight;
    mapCamera.position.set(orbit.target.x, Math.max(camera.position.y, orbit.target.y+450), orbit.target.z);
    mapCamera.up.set(0,0,-1);
    mapCamera.lookAt(orbit.target);
    mapCamera.updateProjectionMatrix(); mapCamera.updateMatrixWorld();
    return mapCamera;
  }
  function restore(view) {
    camera.fov=view.fov; speed=view.speed;
    orbit.target.y=view.targetY;
    camera.updateProjectionMatrix();
    setMode(view.view,{preservePose:true});
  }
  return {get mode(){return mode;},stop,setMode,tick,renderCamera,bindPad,restore,
    setSpeed(v){speed=numeric(v,1,.25,4);},
    setFov(v){camera.fov=numeric(v,46,24,80); camera.updateProjectionMatrix();invalidate();},
    setDirection(key,on){if (!direction(key)) return; if (on && focusMoves() && allow()) saved.add(key); else saved.delete(key);},
    setAltitude(value){
      if(mode!=='drone')return;
      const floor=groundHeight(camera.position)||0;
      const requested=numeric(value,camera.position.y-floor,8,14000);
      const dy=floor+requested-camera.position.y;
      camera.position.y+=dy; orbit.target.y+=dy; invalidate();
    },
    capture(){return {view:mode,targetY:orbit.target.y,fov:camera.fov,speed};},
    dispose(){stop();viewport.removeEventListener('keydown',keyDown);viewport.removeEventListener('blur',stop);
      window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',stop);doc?.removeEventListener('visibilitychange',visibility);for(const release of padCleanup.splice(0))release();}};
}

export function encodeTwinView(url, {view,layers,targetY,fov,speed}) {
  const p=url.searchParams;
  p.set('camera',cameraModes.includes(view)?view:'orbit');
  if (layers) p.set('layers',[...layers].join(','));
  p.set('ty', numeric(targetY,0,-500,14000).toFixed(1));
  p.set('fov', numeric(fov,46,24,80).toFixed(1));
  p.set('speed', numeric(speed,1,.25,4).toFixed(2));
  return url;
}
export function readTwinView(params, allowedLayers) {
  const read=params.get('camera');
  const view=cameraModes.includes(read)?read:'orbit';
  return {view, targetY:numeric(params.get('ty'),0,-500,14000),
    fov:numeric(params.get('fov'),46,24,80), speed:numeric(params.get('speed'),1,.25,4),
    layers:params.has('layers') ? new Set(params.get('layers').split(',').filter(k=>allowedLayers.includes(k))) : null};
}
