import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherCellId,weatherCellCoords,parseLiveWeather,weatherCondition} from '../../src/ride/live-weather.ts';
import {GET} from '../../src/app/api/ride-weather/route.ts';

const req = cell => new Request('https://example.test/api/ride-weather?cell='+encodeURIComponent(cell));
const provider = (overrides={}) => ({current:{time:Math.floor(Date.now()/1000),interval:900,temperature_2m:19,
  cloud_cover:100,precipitation:0,rain:0,weather_code:3,wind_speed_10m:7,wind_direction_10m:90,
  relative_humidity_2m:77,visibility:11000,...overrides}});

test('simulated locations share canonical coarse cells', () => {
 assert.equal(weatherCellId(-1799,1933),'0_0');
 assert.equal(weatherCellId(-2001,2001),'-1_1');
 assert.equal(weatherCellId(Number.NaN,0),null);
 assert.equal(weatherCellId(2e10,0),null);
 assert.deepEqual(weatherCellCoords('-1_1'),{x:-4000,z:4000});
 for(const invalid of ['01_0','-0_0','0_+0','0/0','9_9','0_0\n'])
   assert.equal(weatherCellCoords(invalid),null);
});

test('conditions, wet surfaces and fog are interpreted conservatively', () => {
 assert.equal(weatherCondition(95,100),'thunderstorm');
 assert.equal(weatherCondition(68,100),'overcast');
 const rain=parseLiveWeather(provider({weather_code:80,precipitation:1,visibility:700}),'0_0');
 assert.equal(rain.condition,'rain');
 assert.equal(rain.isWet,true);
 assert.equal(rain.isFoggy,false);
 assert.equal(rain.source,'Open-Meteo');
 const fog=parseLiveWeather(provider({weather_code:45,visibility:null}),'0_0');
 assert.equal(fog.isFoggy,true);
 assert.equal(fog.visibilityM,null);
 assert.equal(fog.isWet,false);
});

test('malformed and excessively old provider values are not passed through', () => {
 assert.throws(()=>parseLiveWeather(provider({temperature_2m:'warm'}),'0_0'));
 assert.throws(()=>parseLiveWeather(provider({cloud_cover:500}),'0_0'));
 assert.throws(()=>parseLiveWeather(provider({time:1}),'0_0'));
 assert.throws(()=>parseLiveWeather(provider({time:Math.floor(Date.now()/1000)+1800}),'0_0'));
});

test('route rejects invalid/off-map cells, coalesces a miss, and caches privately', async () => {
 const original=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async (url,opts)=>{
  calls++;
  assert.equal(url.origin,'https://api.open-meteo.com');
  assert.equal(url.searchParams.get('latitude'),'12.9716');
  assert.equal(url.searchParams.get('longitude'),'77.5946');
  assert.equal(url.searchParams.get('timeformat'),'unixtime');
  assert.equal(opts.cache,'no-store');
  await new Promise(resolve=>setTimeout(resolve,10));
  return Response.json(provider());
 };
 try {
  assert.equal((await GET(req('8_8'))).status,400);
  assert.equal((await GET(req('url'))).status,400);
  assert.equal((await GET(new Request('https://example.test/api/ride-weather?cell=0_0&cell=0_0'))).status,400);
  const both=await Promise.all([GET(req('0_0')),GET(req('0_0'))]);
  assert.equal(calls,1);
  for(const r of both){
   assert.equal(r.status,200);
   assert.equal((await r.json()).cellId,'0_0');
   assert.match(r.headers.get('Cache-Control'),/private, no-store/);
  }
  assert.equal((await GET(req('0_0'))).status,200);
  assert.equal(calls,1);
 } finally {globalThis.fetch=original;}
});

test('route backs off unavailable provider rather than inventing weather',async()=>{
 const original=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(null,{status:502});};
 try{
  const first=await GET(req('1_0'));
  const second=await GET(req('1_0'));
  assert.equal(first.status,503);
  assert.equal(second.status,503);
  assert.equal(second.headers.get('Retry-After'),'60');
  assert.equal(calls,1);
 }finally{globalThis.fetch=original;}
});

test('weather outage reuses a recent cached model only, with stale marking',async()=>{
 const original=globalThis.fetch,originalNow=Date.now;
 let now=originalNow(),calls=0;
 Date.now=()=>now;
 globalThis.fetch=async()=>++calls===1?Response.json(provider()):new Response(null,{status:503});
 try{
  const fresh=await GET(req('0_1'));
  assert.equal(fresh.status,200);
  assert.equal((await fresh.json()).stale,false);
  now+=11*60_000;
  const stale=await GET(req('0_1'));
  assert.equal(stale.status,200);
  assert.equal((await stale.json()).stale,true);
  now+=35*60_000;
  assert.equal((await GET(req('0_1'))).status,503);
  assert.equal(calls,3);
 }finally{Date.now=originalNow;globalThis.fetch=original;}
});
