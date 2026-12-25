import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {decodeStreetTile,createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {chooseDriveSurface,gradeHits} from '../../src/ride/grade-contact.ts';
import {sameRoadDeckLevel,bridgeSeamNeighbors} from '../../src/ride/road-viaduct.ts';
import {metroDeckHeight} from '../../src/ride/metro-deck-profile.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {applyUnderpassGap} from '../../src/ride/underpass-gap-overlay.ts';

const root=new URL('./data/ride-city/',repositoryFixtureUrl);
const read=path=>readFileSync(new URL(path,root));
const manifest=JSON.parse(read('manifest.json')), overlay=JSON.parse(read('silk-board-corridor.json'));
const ids=new Set(Object.values(overlay.tiles).flatMap(t=>t.grades.map(r=>r[1])));
const rows=new Map(manifest.tiles.map(t=>[t.id,t])), shards=[];
const wanted=['-2_10','-1_10','0_10','1_10','2_10','3_10','4_10','4_9','5_9','5_10','6_10','6_9'];
const request=(id,headers={})=>new Request('http://local.test/api/ride-city'+(id?'?tile='+id:''),{headers});
function raw(id){
 const t=rows.get(id),data=shards[t.shard]??=read('streets-'+String(t.shard).padStart(2,'0')+'.bin');
 return JSON.parse(gunzipSync(data.subarray(t.offset,t.offset+t.bytes)));
}
const loaded=Promise.all([...new Set([...Object.keys(overlay.tiles),...wanted])].filter(id=>rows.has(id)).map(async id=>{
 const r=await GET(request(id));assert.equal(r.status,200,id);
 const etag=r.headers.get('etag'),data=await r.json();
 return {id,tile:decodeStreetTile(data,id,manifest),data,etag};
}));
const key=(p,n)=>JSON.stringify([p,n]);
const entryToExit=[
 [1458899351,1458899350,886153772,1299917514,519734960,1299917512],
 [1458899351,1458899350,886153772,1299917514,519734960,1299917517,1301808818],
 [1299932382,519734960,1299917512],
 [1299932382,519734960,1299917517,1301808818],
 [1254771465,1351994264,886153773,1458899348,1458899349],
 [1254771465,1351994264,1422778330],
];
function ordered(structures,way){
 const pieces=structures.filter(r=>r.id===way);
 assert.ok(pieces.length,way);
 const map=new Map(pieces.map(r=>[key(r.points[0],r.nodeIds[0]),r]));
 const tails=new Set(pieces.map(r=>key(r.points.at(-1),r.nodeIds.at(-1))));
 let start=[...map.keys()].find(k=>!tails.has(k)), cursor=start;
 const order=[];
 while(map.has(cursor)){
  const r=map.get(cursor);map.delete(cursor);
  order.push(r);cursor=key(r.points.at(-1),r.nodeIds.at(-1));
 }
 assert.equal(map.size,0,way);
 return {order,start,end:cursor};
}
test('Silk Board source overlay exposes only profiled motor ways with independent ETags and three actual starts',async()=>{
 assert.equal(ids.size,15);assert.equal(Object.keys(overlay.tiles).length,9);
 const r=await GET(request());assert.equal(r.status,200);
 const {gradeStarts}=await r.json();
 for(const start of overlay.starts){assert.ok(gradeStarts.some(v=>JSON.stringify(v)===JSON.stringify(start)));assert.match(start.label,/Flyover|Underpass|Fly-over|Viaduct|Elevated|Ramp|Interchange/i,'each start must be listed even when not opened by direct URL');}
 for(const {id,data,etag} of await loaded){
  if(!(id in overlay.tiles))continue;
  assert.notEqual(etag,'"'+rows.get(id).sha256+'"');
  assert.equal((await GET(request(id,{'If-None-Match':etag}))).status,304);
  const before=JSON.parse(JSON.stringify(applyUnderpassGap(raw(id),id))); const changed=new Set(overlay.tiles[id].grades.map(r=>r[0]));
  assert.deepEqual(before.roads,data.roads);
  assert.deepEqual(before.walk,data.walk);assert.deepEqual(before.land,data.land);
  assert.deepEqual(before.signals,data.signals);
  for(let i=0;i<before.structures.length;i++){
   if(!changed.has(i))assert.deepEqual(data.structures[i],before.structures[i]);
   else {assert.deepEqual(data.structures[i].slice(0,16),before.structures[i]);assert.equal(data.structures[i][16].length,before.structures[i][13].length);}
  }
 }
});
test('both carriageways and every directed A/B/C/D/E path follow exact source endpoints and continuous modeled grades',async()=>{
 const tiles=(await loaded).map(r=>r.tile),roads=tiles.flatMap(t=>t.roads),structs=tiles.flatMap(t=>t.structures);
 const profile=structs.filter(r=>ids.has(r.id));
 const wayMap=new Map([...ids].map(w=>[w,ordered(profile,w)]));
 const arrivals=new Set(),departures=new Set();
 for(const r of roads)for(let i=0;i<r.points.length;i++)if(r.nodeIds[i]){
  const k=key(r.points[i],r.nodeIds[i]);
  if((i>0&&r.oneway!==-1)||(i<r.points.length-1&&r.oneway!==1))arrivals.add(k);
  if((i>0&&r.oneway!==1)||(i<r.points.length-1&&r.oneway!==-1))departures.add(k);
 }
 for(const chain of entryToExit){
  assert.ok(arrivals.has(wayMap.get(chain[0]).start));
  assert.ok(departures.has(wayMap.get(chain.at(-1)).end));
  let last=null;
  for(const w of chain){
   const {order}=wayMap.get(w);
   for(const p of order){
    assert.equal(p.oneway,1);assert.ok(p.motor);
    if(last){
     assert.deepEqual(p.points[0],last.points.at(-1));
     assert.equal(p.nodeIds[0],last.nodeIds.at(-1));
     assert.equal(p.profile[0],last.profile.at(-1));
     if(p.level!==last.level){
      assert.ok(sameRoadDeckLevel(p,last),'explicit source-layer transition');
      assert.ok(bridgeSeamNeighbors(p,[last]).length);
     }
    }else assert.equal(p.profile[0],0);
    for(let i=1;i<p.points.length;i++){
     const a=p.points[i-1],b=p.points[i],n=Math.hypot(b[0]-a[0],b[1]-a[1]);
     assert.ok(Math.abs(p.profile[i]-p.profile[i-1])<=n*.10+.0011);
     const [x,z]=[(a[0]+b[0])/2,(a[1]+b[1])/2],h=(p.profile[i]+p.profile[i-1])/2;
     const hits=gradeHits(profile,x,z),selected=chooseDriveSurface(false,hits,h);
     assert.ok(selected&&Math.abs(selected.height-h)<.06,w+' midpoint '+x+','+z);
     if(h>2.5)assert.equal(chooseDriveSurface(true,hits,0)?.height,0);
    }
    last=p;
   }
  }
  assert.equal(last.profile.at(-1),0);
 }
 assert.equal(Math.max(...profile.filter(r=>[1254771465,1351994264].includes(r.id)).flatMap(r=>r.profile)),28);
});
function nearestSegment(road,x,z,max){
 let best=null;
 for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],n=dx*dx+dz*dz;
  if(n<.001)continue;
  if(x<Math.min(a[0],b[0])-max||x>Math.max(a[0],b[0])+max||z<Math.min(a[1],b[1])-max||z>Math.max(a[1],b[1])+max)continue;
  const u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/n)),X=a[0]+u*dx,Z=a[1]+u*dz,d=Math.hypot(x-X,z-Z);
  if(d<=max&&(!best||d<best.d))best={d,x:X,z:Z,i,u};
 }
 return best;
}
test('modeled riding decks remain distinct from existing tracks and the legacy Hosur Flyover',async()=>{
 const structs=(await loaded).flatMap(r=>r.tile.structures);
 const grade=structs.filter(r=>ids.has(r.id));
 const tracks=structs.filter(r=>r.kind==='rail'&&r.height>0&&/subway|light_rail|rail/.test(r.className));
 let comparisons=0,Dabove=0,below=0;
 for(const r of grade)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],n=Math.hypot(b[0]-a[0],b[1]-a[1]);
  for(let j=0;j<=Math.ceil(n/2);j++){
   const u=j/Math.ceil(n/2),x=a[0]+u*(b[0]-a[0]),z=a[1]+u*(b[1]-a[1]),y=r.profile[i-1]+u*(r.profile[i]-r.profile[i-1]);
   for(const track of tracks){
    const hit=nearestSegment(track,x,z,r.width*.5+2.0);if(!hit)continue;
    const rail=metroDeckHeight(track.id,hit.x,hit.z,track.height);
    // Model clearance from road surface to existing metro alignment. This
    // is not surveyed vehicle or rail structure clearance.
    assert.ok(Math.abs(y-rail)>=4.9-1e-3,JSON.stringify({way:r.id,track:track.id,x,z,y,rail}));
    comparisons++;if(y>rail)Dabove++;else below++;
   }
  }
 }
 assert.ok(comparisons>100&&Dabove>0&&below>0);
 const d=grade.filter(r=>r.id===1254771465);
 const legacy=structs.filter(r=>[40696221,40696222].includes(r.id));
 for(const [x,z] of [[3073.8,6070.2],[3064.3,6076.5]]){
  const hits=gradeHits([...d,...legacy],x,z,.08);
  assert.ok(hits.some(r=>r.road.id===1254771465&&r.height>26));
  assert.ok(hits.some(r=>[40696221,40696222].includes(r.road.id)&&r.height>4));
  assert.equal(chooseDriveSurface(true,hits,0)?.height,0);
  assert.ok(chooseDriveSurface(true,hits,5.35)?.height<6);
  assert.ok(chooseDriveSurface(true,hits,28)?.height>26);
 }
});
test('Jayadeva modeled hall parts remain elevated, and both lower-deck centerlines clear the mapped building collision index',async()=>{
 const {GET:buildings}=await import('../../src/app/api/buildings/route.ts');
 const {obstacleIndex}=await import('../../src/ride/open-terrain.ts');
 const {rideMetroBuildingCollider,elevatedMetroStationWays}=await import('../../src/ride/metro-station-clearance.ts');
 const {isAboveGroundBuilding}=await import('../../src/ride/building-location.ts');
 const grade=(await loaded).flatMap(r=>r.tile.structures.filter(s=>ids.has(s.id)));
 const owners=new Set();
 for(const r of grade)for(const [x,z] of r.points)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)owners.add((Math.floor(x/1200)+i)+'_'+(Math.floor(z/1200)+j));
 const indices=[];
 for(const id of owners){
  const response=await buildings(new Request('http://local.test/api/buildings?tile='+id));
  if(!response.ok)continue;
  const {buildings:features}=await response.json();
  indices.push(obstacleIndex(features.filter(isAboveGroundBuilding).map(rideMetroBuildingCollider)));
 }
 for(const id of [1458913670,1458899352,1458899353,1458899354,1458899355])assert.ok(elevatedMetroStationWays.has(id));
 assert.ok(!elevatedMetroStationWays.has(347584694),'do not remove a generic source building');
 let samples=0;
 for(const r of grade)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],n=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.ceil(n/3);
  for(let j=0;j<=steps;j++){
   const u=j/steps,x=a[0]+u*(b[0]-a[0]),z=a[1]+u*(b[1]-a[1]),y=r.profile[i-1]+u*(r.profile[i]-r.profile[i-1]);
   assert.ok(!indices.some(t=>t(x,z,y)),JSON.stringify({id:r.id,x,z,y}));samples++;
  }
 }
 assert.ok(samples>4000);
});
test('motorcycle can take each new real ground portal and move along its streamed grade',async()=>{
 const {GET:detail}=await import('../../src/app/api/ride-street-detail/route.ts');
 const {GET:buildings}=await import('../../src/app/api/buildings/route.ts');
 const {createMotorcycle}=await import('../../src/ride/physics.ts');
 const mask=readFileSync(new URL('./public/ride/open-water.json',repositoryFixtureUrl));
 const routes={'/api/ride-city':GET,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const prior=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const city=await createCityStream(abort.signal);
  for(const start of overlay.starts){
   const raw={id:'grade-'+start.wayId,name:start.label,nameKn:'',x:start.x,z:start.z,heading:start.heading,nodeId:start.nodeId,wayId:start.wayId,road:start.label,clearRun:25};
   const spawn=await readySpawn(city,raw);
   for(let i=0;i<100;i++){
    city.update(spawn.x,spawn.z,0,0,true);
    if(city.buildingCoverage(spawn.x,spawn.z)==='loaded'&&city.waterCoverage()==='loaded'&&city.details.size)break;
    await new Promise(r=>setTimeout(r,15));
   }
   assert.equal(city.buildingCoverage(spawn.x,spawn.z),'loaded');
   const sim=await createMotorcycle({spawn,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.5)?.height??y??0,
    movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
   try{
    let state;
    for(let i=0;i<1600;i++){
     state=sim.update(1/120,{throttle:.45,brake:0,steer:0});assert.ok(!state.crashed,start.label);
     if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>20)break;
    }
    assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>20,start.label+': '+JSON.stringify(state));
    assert.equal(state.rideSurface,'road',start.label);
   }finally{sim.dispose();}
  }
 }finally{abort.abort();globalThis.fetch=prior;}
});
