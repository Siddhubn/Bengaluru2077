import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCityStream} from '../../src/ride/city-stream.ts';
import {validDetailFeature,validBuildingFeature,validWaterRow} from '../../src/ride/tile-validation.ts';
const origin=[12.9716,77.5946],version='20261201-v2',tileId='0_0';
const square=[[290,290],[310,290],[310,310],[290,310],[290,290]];
const detail={id:11,type:'way',kind:'jersey_barrier',points:[[295,300],[305,300]],tags:{barrier:'jersey_barrier'}};
const building={id:12,type:'way',h:10,basis:'tag',rings:[square]};
const water={id:'way/13',bbox:[290,290,310,310],rings:[square]};
const source={sha256:'0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544',boundaryRelation:7902476,license:'ODbL-1.0'};
const delay=()=>new Promise(r=>setTimeout(r,0));
test('validators accept packed feature shapes and reject malformed or runaway geometry',()=>{
 assert.ok(validDetailFeature(detail));assert.ok(validBuildingFeature(building));assert.ok(validWaterRow(water));
 for(const v of [null,{...detail,type:['way']},{...detail,tags:null},{...detail,points:[[1,2],[NaN,7]]},{...detail,points:[[1,2],[99999,99999]]}])assert.equal(validDetailFeature(v),false);
 for(const v of [null,{...building,h:Infinity},{...building,base:'3'},{...building,rings:[[null,[],[1,2]]]}])assert.equal(validBuildingFeature(v),false);
 for(const v of [null,{...water,bbox:[310,290,290,310]},{...water,rings:[]},{...water,rings:[[[1e200,2],[1,2],[3,4]]]}])assert.equal(validWaterRow(v),false);
});
test('malformed detail/building/water responses do not partially commit; healthy retry restores all features and collision',async()=>{
 const native=globalThis.fetch,clock=globalThis.performance,ac=new AbortController(),requests=new Map();let now=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 globalThis.fetch=async input=>{
  const u=new URL(input,'http://fixture'),tile=u.searchParams.get('tile'),key=u.pathname+(tile?' '+tile:'');
  const count=(requests.get(key)??0)+1;requests.set(key,count);
  if(u.pathname==='/api/ride-city')return Response.json(tile?{id:tile,version,roads:[],walk:[],signals:[],structures:[],land:[]}:{origin,version,tileSize:600,bounds:[-1000,-1000,1000,1000],tiles:[tileId]});
  if(u.pathname==='/api/ride-street-detail')return Response.json(tile?{id:tile,version:1,features:count===1?[detail,null]:[detail]}:{origin,tileSize:600,version:1,tiles:[tileId]});
  if(u.pathname==='/api/buildings')return Response.json(tile?{id:tile,buildings:count===1?[building,null]:[building]}:{origin,tileSize:1200,tiles:[{id:tileId}]});
  if(u.pathname==='/ride/open-water.json')return Response.json({version:1,origin,source,polygons:count===1?[water,{...water,bbox:null}]:[water]});
  throw Error('Unexpected request '+u);
 };
 try{
  const city=await createCityStream(ac.signal);await delay();await city.prime(300,300);
  city.update(300,300,0,0,true);await delay();await delay();
  assert.equal(city.details.has(tileId),false,'invalid detail never enters render map');
  assert.equal(city.contactDetail(300,300,0,true),false,'no partial detail collision');
  assert.equal(city.buildings.has(tileId),false);assert.equal(city.buildingCoverage(300,300),'retry');
  assert.equal(city.waterCoverage(),'retry');assert.equal(city.waterGroups.size,0,'no partially committed water');
  now=9000;city.update(300,300,0,0,true);await delay();await delay();
  assert.equal(city.details.get(tileId)?.features.length,1);assert.equal(city.contactDetail(300,300,0,true),true);
  assert.equal(city.buildings.get(tileId)?.features.length,1);assert.equal(city.buildingAt(300,300,0)?.id,building.id);
  assert.equal(city.waterCoverage(),'loaded');assert.equal(city.waterAt(300,300),true);
  assert.equal([...city.waterGroups.values()].flatMap(g=>g.shapes).length,1,'retry does not duplicate water geometry');
  for(const key of ['/api/ride-street-detail 0_0','/api/buildings 0_0','/ride/open-water.json'])assert.equal(requests.get(key),2,key);
 }finally{ac.abort();globalThis.fetch=native;Object.defineProperty(globalThis,'performance',{configurable:true,value:clock});}
});
