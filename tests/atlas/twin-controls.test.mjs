import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, OrthographicCamera, Vector3} from '../../atlas/three.module.js';
import {createTwinCamera, encodeTwinView, readTwinView} from '../../atlas/twin-camera.js';
import {createWeatherFeed, formatLocalTime, localSunHour, solarPosition} from '../../atlas/twin-weather.js';

function makeNav(opts={}) {
  globalThis.window ??= new EventTarget();
  const camera=new PerspectiveCamera(46,2,4,85000);
  camera.position.set(0,100,400);
  const mapCamera=new OrthographicCamera();
  const orbit={target:new Vector3(),minDistance:80,maxDistance:42000,maxPolarAngle:1.51,
    mouseButtons:{LEFT:0,RIGHT:2},touches:{ONE:0},update(){},getAzimuthalAngle:()=>0};
  const viewport=opts.viewport??new EventTarget();
  const nav=createTwinCamera({camera,mapCamera,orbit,viewport,reduced:true,...opts});
  return {nav,orbit,camera,mapCamera,viewport};
}
test('north-up top view uses genuine orthographic projection and restores input',()=>{
  const {nav,camera,orbit,mapCamera}=makeNav();
  nav.setMode('map');
  assert.equal(nav.renderCamera(),mapCamera);
  assert.equal(mapCamera.isOrthographicCamera,true);
  assert.equal(orbit.enableRotate,false);
  assert.equal(orbit.mouseButtons.LEFT,2);
  camera.position.y=100;
  assert.ok(nav.renderCamera().position.y >= 450, 'close zoom keeps rooftops beneath the map camera');
  assert.ok(new Vector3(0,0,-100).project(mapCamera).y>0);
  assert.ok(new Vector3(100,0,0).project(mapCamera).x>0);
  assert.equal(new Vector3(100,0,0).project(mapCamera).x,new Vector3(100,40,0).project(mapCamera).x);
  nav.setMode('orbit');
  assert.equal(nav.renderCamera(),camera);
  assert.equal(orbit.mouseButtons.LEFT,0);
  nav.dispose();
});
test('drone controls respect limits and street view follows resolved eye height',()=>{
  const {nav,camera,orbit}=makeNav({groundHeight:()=>10,limit:v=>({x:v.x,z:Math.max(-1,v.z)})});
  nav.setMode('drone');
  nav.setAltitude(1);
  assert.equal(camera.position.y,18);
  nav.setDirection('KeyW',true);
  nav.tick(1); nav.tick(1.04);
  assert.equal(orbit.target.z,-1);
  nav.setMode('street');
  assert.ok(Math.abs(camera.position.y-11.8)<.001);
  nav.tick(1.06);nav.tick(1.10);
  assert.equal(orbit.target.z,-1);
  nav.dispose();
});
test('share link preserves zero visible layers and validates controls',()=>{
  const url=new URL('https://siddhubn.github.io/namooru-RCB/?view=explore');
  encodeTwinView(url,{view:'map',layers:[],targetY:27,fov:83,speed:1.5});
  assert.equal(url.searchParams.get('view'),'explore');
  assert.deepEqual(readTwinView(url.searchParams,['water']),{view:'map',layers:new Set(),targetY:27,fov:80,speed:1.5});
  assert.deepEqual(readTwinView(new URLSearchParams('camera=unknown&layers=water,other&ty=no&fov=-9'),['water']),
    {view:'orbit',layers:new Set(['water']),targetY:0,fov:24,speed:1});
});
test('optional model weather coalesces fetches and preserves stale data on error',async()=>{
  let time=Date.parse('2026-12-19T05:37:00Z'),calls=0;
  const response={utc_offset_seconds:19800,current:{time:'2026-12-19T11:00',interval:900,temperature_2m:26.3,
    precipitation:0,weather_code:3,cloud_cover:90,wind_speed_10m:13.7,wind_direction_10m:76}};
  const feed=createWeatherFeed({now:()=>time,fetcher:async(url,opts)=>{
    assert.equal(url.hostname,'api.open-meteo.com');assert.equal(url.searchParams.has('key'),false);
    assert.equal(opts.credentials,'omit');
    if (++calls>1) throw Error('offline');
    return {ok:true,json:async()=>response};
  }});
  assert.equal(feed.describe().status,'not requested');
  assert.equal(calls,0);
  await Promise.all([feed.refresh(),feed.refresh()]);
  assert.equal(calls,1);
  assert.equal(feed.describe().data.condition,'Overcast');
  assert.equal(feed.describe().ageMinutes,7);
  assert.equal(feed.describe().fresh,true);
  await feed.refresh();assert.equal(calls,1);
  time+=16*60_000;await feed.refresh();
  assert.equal(feed.describe().status,'cached after refresh failure');
  assert.equal(feed.describe().data.temperature,26.3);
  assert.equal(feed.describe().fresh,false);
});
test('local time and approximate sun distinguish Bengaluru midday from night',()=>{
  const day=new Date('2026-03-20T06:30:00Z');
  const night=new Date('2026-03-20T18:30:00Z');
  assert.equal(localSunHour(day),12);
  assert.equal(localSunHour(night),0);
  assert.match(formatLocalTime(day),/12:00 IST/);
  const sol=solarPosition(day);
  assert.ok(sol.elevation>65 && sol.elevation<82);
  assert.ok(solarPosition(night).elevation < -67);
  assert.ok(Math.abs(Math.hypot(...sol.direction)-1)<1e-6);
});
test('street obstruction guard blocks horizontal crossings and leaves drone unaffected',()=>{
  let count=0;
  const {nav,camera}=makeNav({canWalk:(_from,to)=>{count++;return to.z>=4.9;}});
  nav.setMode('street');
  nav.setDirection('KeyW',true);
  nav.tick(1);nav.tick(1.04);
  assert.ok(count>0);assert.equal(camera.position.z,5);
  nav.setMode('drone');count=0;
  nav.setDirection('KeyW',true);
  const start=camera.position.z;
  nav.tick(1.2);nav.tick(1.24);
  assert.ok(camera.position.z<start);assert.equal(count,0);
  nav.dispose();
});

function key(target,type,code,{repeat=false,ctrlKey=false}={}){
 const e=new Event(type,{cancelable:true});
 Object.assign(e,{code,repeat,ctrlKey});target.dispatchEvent(e);return e;
}
test('physical arrow/WASD events share facing-relative street collision and drone bounds in both motion settings',()=>{
 for(const reduced of [true,false]){
  for(const mode of ['street','drone']){
   function run(code){
    let checks=0;
    const f=makeNav({reduced,canWalk:(_from,to)=>{checks++;return to.x>=4.75;},limit:p=>({x:Math.max(-.4,p.x),z:p.z})});
    f.orbit.getAzimuthalAngle=()=>Math.PI/2;f.nav.setMode(mode);
    const start=f.camera.position.clone();
    assert.equal(key(f.viewport,'keydown',code).defaultPrevented,true);
    for(let i=0;i<=30;i++)f.nav.tick(1+i*.025);
    const delta=f.camera.position.clone().sub(start),target=f.orbit.target.clone();
    key(window,'keyup',code);f.nav.dispose();
    return {delta,target,checks};
   }
   const a=run('KeyW'),b=run('ArrowUp');
   assert.deepEqual(a.delta.toArray(),b.delta.toArray());assert.deepEqual(a.target.toArray(),b.target.toArray());
   assert.ok(Math.abs(a.delta.z)<1e-6,'forward follows camera facing, not the north axis');
   if(mode==='street'){assert.ok(a.checks>0&&b.checks>0);assert.ok(a.delta.x<=0&&a.delta.x>=-.25);}
   else {assert.equal(a.checks,0);assert.equal(b.checks,0);assert.equal(a.target.x,-.4);}
  }
 }
});
test('aliases deduplicate motion, releasing either physical key leaves the other held, blur and repeat cannot rearm',()=>{
 const f=makeNav();f.nav.setMode('street');
 key(f.viewport,'keydown','KeyW');key(f.viewport,'keydown','ArrowUp');
 f.nav.tick(1);f.nav.tick(1.04);assert.ok(Math.abs(f.orbit.target.z+.2)<1e-7);
 key(window,'keyup','ArrowUp');f.nav.tick(1.08);assert.ok(Math.abs(f.orbit.target.z+.4)<1e-7);
 key(window,'keyup','KeyW');f.nav.tick(1.12);const stopped=f.orbit.target.clone();f.nav.tick(1.16);assert.deepEqual(f.orbit.target.toArray(),stopped.toArray());
 key(f.viewport,'keydown','ArrowLeft');f.nav.tick(1.20);const before=f.orbit.target.clone();
 f.viewport.dispatchEvent(new Event('blur'));key(f.viewport,'keydown','ArrowLeft',{repeat:true});
 f.nav.tick(1.24);f.nav.tick(1.28);assert.deepEqual(f.orbit.target.toArray(),before.toArray());
 key(window,'keyup','ArrowLeft');key(f.viewport,'keydown','ArrowLeft');f.nav.tick(1.32);assert.ok(f.orbit.target.x<before.x);
 window.dispatchEvent(new Event('blur'));const after=f.orbit.target.clone();f.nav.tick(1.36);f.nav.tick(1.40);
 assert.deepEqual(f.orbit.target.toArray(),after.toArray());f.nav.dispose();
});
test('mode changes, hidden tabs and modifiers do not leak held keys into a new camera',()=>{
 const viewport=new EventTarget(),doc=new EventTarget();doc.hidden=false;viewport.ownerDocument=doc;
 const f=makeNav({viewport});f.nav.setMode('drone');
 assert.equal(key(viewport,'keydown','ArrowUp',{ctrlKey:true}).defaultPrevented,false);
 const start=f.orbit.target.clone();f.nav.tick(1);f.nav.tick(1.04);assert.deepEqual(f.orbit.target.toArray(),start.toArray());
 key(viewport,'keydown','ArrowUp');f.nav.tick(1.08);assert.ok(f.orbit.target.z<start.z);
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));doc.hidden=false;const hidden=f.orbit.target.clone();
 f.nav.tick(1.12);f.nav.tick(1.16);assert.deepEqual(f.orbit.target.toArray(),hidden.toArray());
 key(viewport,'keydown','ArrowDown');f.nav.setMode('map');assert.equal(key(viewport,'keydown','ArrowRight').defaultPrevented,false);
 f.nav.setMode('drone');const switched=f.orbit.target.clone();f.nav.tick(1.20);f.nav.tick(1.24);assert.deepEqual(f.orbit.target.toArray(),switched.toArray());
 f.nav.dispose();
});
test('keyboard pad nudge cannot release a separately held alias and controller disposal removes pad input',async()=>{
 const f=makeNav(),pad=new EventTarget();
 f.nav.setMode('street');f.nav.bindPad(pad,'KeyW');
 key(f.viewport,'keydown','ArrowUp');
 const click=()=>{const e=new Event('click');Object.assign(e,{detail:0});pad.dispatchEvent(e);};
 click();f.nav.tick(1);f.nav.tick(1.04);assert.ok(Math.abs(f.orbit.target.z+.2)<1e-7);
 await new Promise(r=>setTimeout(r,270));
 f.nav.tick(1.08);assert.ok(Math.abs(f.orbit.target.z+.4)<1e-7);
 key(window,'keyup','ArrowUp');f.nav.tick(1.12);const fixed=f.orbit.target.clone();
 f.nav.dispose();click();f.nav.tick(1.16);f.nav.tick(1.20);
 assert.deepEqual(f.orbit.target.toArray(),fixed.toArray());
});
