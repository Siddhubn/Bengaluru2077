import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, OrthographicCamera, Vector3} from './three.module.js';
import {createTwinCamera, encodeTwinView, readTwinView} from './twin-camera.js';
import {createWeatherFeed, formatLocalTime, localSunHour, solarPosition} from './twin-weather.js';

function makeNav(opts={}) {
  globalThis.window ??= new EventTarget();
  const camera=new PerspectiveCamera(46,2,4,85000);
  camera.position.set(0,100,400);
  const mapCamera=new OrthographicCamera();
  const orbit={target:new Vector3(),minDistance:80,maxDistance:42000,maxPolarAngle:1.51,
    mouseButtons:{LEFT:0,RIGHT:2},touches:{ONE:0},update(){},getAzimuthalAngle:()=>0};
  const nav=createTwinCamera({camera,mapCamera,orbit,viewport:new EventTarget(),reduced:true,...opts});
  return {nav,orbit,camera,mapCamera};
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
  const url=new URL('https://siddhubn.github.io/Bengaluru2077/?view=explore');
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
