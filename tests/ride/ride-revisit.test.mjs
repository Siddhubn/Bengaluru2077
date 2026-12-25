import test from 'node:test';
import assert from 'node:assert/strict';
import {createCityStream} from '../../src/ride/city-stream.ts';
import {createSceneryStream} from '../../src/ride/scenery-stream.ts';
import {recentTiles} from '../../src/ride/recent-tiles.ts';
const tick=()=>new Promise(r=>setTimeout(r,0));

test('session tile retention limits both entries and estimated size; consume and clear release references',()=>{
 const c=recentTiles(2,6,n=>n);
 c.put('a',3);c.put('b',2);c.put('c',2);
 assert.equal(c.take('a'),undefined);
 assert.equal(c.take('b'),2);
 assert.equal(c.take('b'),undefined);
 c.put('oversize',9);
 assert.equal(c.size(),1);
 c.clear();assert.equal(c.size(),0);
});

test('revisiting a city area restores decoded roads, buildings and details without new requests',async()=>{
 const origin=[12.9716,77.5946],version='20261201-v2',calls=new Map();
 const native=globalThis.fetch;
 globalThis.fetch=async (input,opts)=>{
  assert.equal(opts?.cache,'no-store');
  const url=new URL(input,'https://ride.local');
  const tile=url.searchParams.get('tile');
  if(tile){const k=url.pathname+' '+tile;calls.set(k,(calls.get(k)??0)+1);}
  if(url.pathname==='/api/ride-city')return Response.json(tile?{id:tile,version,roads:[],walk:[],signals:[],structures:[],land:[]}:
   {origin,version,tileSize:600,bounds:[-2000,-2000,12000,12000],tiles:['0_0','8_8']});
  if(url.pathname==='/api/buildings')return Response.json(tile?{id:tile,buildings:[]}:
   {origin,tileSize:1200,tiles:[{id:'0_0'}]});
  if(url.pathname==='/api/ride-street-detail')return Response.json(tile?{id:tile,version:1,features:[]}:
   {origin,tileSize:600,version:1,tiles:['0_0']});
  return new Response(null,{status:404});
 };
 const abort=new AbortController();
 try{
  const city=await createCityStream(abort.signal);
  await city.prime(300,300);
  for(let i=0;i<3;i++){city.update(300,300,0,0,true);await tick();}
  const previous=[city.roads.get('0_0'),city.buildings.get('0_0'),city.details.get('0_0')];
  assert.ok(previous.every(Boolean));
  city.update(5100,5100,0,0,true);await tick();
  assert.ok(!city.roads.has('0_0')&&!city.buildings.has('0_0')&&!city.details.has('0_0'));
  await city.prime(300,300);
  city.update(300,300,0,0,true);await tick();
  assert.equal(city.roads.get('0_0'),previous[0]);
  assert.equal(city.buildings.get('0_0'),previous[1]);
  assert.equal(city.details.get('0_0'),previous[2]);
  for(const route of ['/api/ride-city','/api/buildings','/api/ride-street-detail'])assert.equal(calls.get(route+' 0_0'),1);
 }finally{abort.abort();globalThis.fetch=native;}
});

test('western scenery remounts a recent evicted tile without downloading it again',async()=>{
 const a={id:'0_0',bounds:[0,0,10,10],count:1,bytes:150}, revision='011223344556';
 let requests=0;const ready=[];
 const scenery=createSceneryStream({version:1,revision,tileMeters:640,tiles:[a],coreBounds:[0,0,10,10]},{
  ready:(tile,items)=>ready.push(items),remove:()=>{},
  read:async()=>{requests++;return {version:1,revision,id:a.id,buildings:[{id:1,height:12,rings:[[[1,1],[8,1],[1,8]]]}]};}
 });
 try{
  scenery.update(0,0,300);await tick();
  scenery.update(7000,7000,300);
  scenery.update(0,0,300);await tick();
  assert.equal(ready.length,2);
  assert.equal(ready[0],ready[1]);
  assert.equal(requests,1);
 }finally{scenery.dispose();}
});
