import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {chooseDriveSurface,gradeHits} from '../../src/ride/grade-contact.ts';
import {streetDetailGeometry} from '../../src/ride/detail-geometry.ts';
import {detailObstacle} from '../../src/ride/road-detail.ts';
import {tileBox,boxDistance,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as streetDetailGet} from '../../src/app/api/ride-street-detail/route.ts';
const reader=(root,stem)=>{
 const m=JSON.parse(readFileSync(root+'/manifest.json','utf8')),shards=new Map();
 return {m,read:t=>{
  if(!shards.has(t.shard))shards.set(t.shard,readFileSync(root+'/'+stem+String(t.shard).padStart(2,'0')+'.bin'));
  const data=shards.get(t.shard).subarray(t.offset,t.offset+t.bytes);
  return {data,raw:gunzipSync(data),json:()=>JSON.parse(gunzipSync(data))};
 }};
};
const detail=reader('data/ride-street-detail','street-'),city=reader('data/ride-city','streets-');
test('street detail data is bounded, source-tagged and independently checksummed',()=>{
 const {m,read}=detail;assert.equal(m.boundaryId,7902476);assert.equal(m.boundaryVersion,city.m.boundaryVersion);assert.equal(m.sourceSha256,city.m.sourceSha256);
 let count=0;
 for(const t of m.tiles){
  const {data,raw,json}=read(t);assert.equal(data.length,t.bytes);assert.equal(raw.length,t.expandedBytes);
  assert.equal(createHash('sha256').update(data).digest('hex'),t.sha256);
  const batch=json();assert.equal(batch.id,t.id);assert.equal(batch.features.length,t.count);count+=t.count;
  for(const f of batch.features){
   assert.ok(Number.isSafeInteger(f.id)&&f.id>0);
   if(f.kind==='zebra'){
    const tags=f.markingSource?.tags??f.tags;
    assert.ok(tags.crossing==='zebra'||tags.crossing_ref==='zebra'||tags['crossing:markings']?.startsWith('zebra'));
   }
  }
 }
 assert.equal(count,m.count);assert.equal(m.stats.footpathWays,12025);
 assert.equal(m.stats.medianAreas,70);
});
test('detail API returns a versioned index, exact immutable tile bytes, and 400 for invalid keys',async()=>{
 const get=p=>streetDetailGet(new Request('http://localhost/api/ride-street-detail'+p));
 const d=await get('');assert.equal(d.status,200);assert.equal((await d.json()).count,detail.m.count);
 const tile=detail.m.tiles.find(t=>t.id==='8_-2');
 const r=await get('?tile='+tile.id);assert.equal(r.status,200);assert.equal(await r.text(),detail.read(tile).raw.toString());
 assert.equal((await get('?tile=../../manifest.json')).status,400);
});
test('map-sourced markings and barriers produce geometry; paired node is not redrawn',()=>{
 const t=detail.m.tiles.find(t=>t.id==='-4_-1');
 const {features}=detail.read(t).json();
 assert.ok(features.some(f=>f.id===1460666520&&f.kind==='zebra'));
 assert.ok(features.some(f=>f.id===1460666533&&f.kind==='median'));
 const nearest=(x,z)=>({x,z,distance:0,road:{id:3,width:6},a:[x,z-2],b:[x,z+2]});
 const b=streetDetailGeometry(features,nearest);
 assert.ok(b.counts.zebra>0&&b.counts.median>0&&b.surface.every(Number.isFinite)&&b.paint.every(Number.isFinite));
 assert.equal(b.surface.length,b.colors.length);assert.equal(b.paint.length%18,0);
 assert.equal(streetDetailGeometry([{id:1,type:'node',kind:'zebra',point:[0,0],tags:{},pairedWay:2}],nearest).paint.length,0);
 assert.ok(detailObstacle({kind:'jersey_barrier',points:[[0,0],[0,6]],tags:{}},.15,3));
 assert.ok(!detailObstacle({kind:'kerb',points:[[0,0],[0,6]],tags:{}},.15,3));
});
test('grade profiles share projected endpoints and stay within the inferred ramp envelope',()=>{
 let checked=0,negative=0,positive=0;
 for(const t of city.m.tiles){
  const raw=city.read(t).json();
  for(const r of raw.structures){
   if(!r[16])continue;
   checked++;r[10]<0?negative++:positive++;
   assert.equal(r[11],0);assert.equal(r[15].motor,true);assert.equal(r[16].length,r[13].length);
   for(let i=1;i<r[16].length;i++){
    const a=r[13][i-1],b=r[13][i],s=Math.hypot(b[0]-a[0],b[1]-a[1]);
    assert.ok(Math.abs(r[16][i]-r[16][i-1])/s<.108,'slope for way '+r[0]);
   }
  }
 }
 assert.equal(checked,city.m.stats.rideableGradeRuns);assert.ok(positive>60&&negative>10);
 const road={kind:'road',points:[[-5,0],[5,0]],profile:[4.9,4.9],width:8};
 const hits=gradeHits([road],0,0);
 assert.equal(chooseDriveSurface(true,hits,0).height,0);
 assert.equal(chooseDriveSurface(true,hits,4.8).height,4.9);
 assert.equal(chooseDriveSurface(false,hits,0),undefined);
 const u=gradeHits([{...road,profile:[-4,-4]}],0,0);
 assert.equal(chooseDriveSurface(true,u,-3.9).height,-4);
});
function model(anchor){
 const tiles=city.m.tiles.filter(t=>boxDistance(anchor.x,anchor.z,tileBox(t.id,600))<1100).map(t=>decodeStreetTile(city.read(t).json(),t.id,city.m));
 function surface(x,z,y,pad=0){
  const near=tiles.filter(t=>boxDistance(x,z,t.bounds)<72);
  return chooseDriveSurface(near.some(t=>t.index.isDrivable(x,z,-pad)),near.flatMap(t=>gradeHits(t.structures,x,z,pad)),y);
 }
 const adj=new Map();
 function k(p){return p.join(',')}
 for(const d of tiles)for(const r of d.structures)if(r.profile&&r.level===anchor.level){
  for(let i=1;i<r.points.length;i++){
   const a=r.points[i-1],b=r.points[i];
   if(!adj.has(k(a)))adj.set(k(a),[]);
   if(!adj.has(k(b)))adj.set(k(b),[]);
   adj.get(k(a)).push(b);adj.get(k(b)).push(a);
  }
 }
 const path=[[anchor.x,anchor.z]],visited=new Set(path.map(k));
 for(let i=0;i<275;i++){
  const next=(adj.get(k(path.at(-1)))??[]).find(q=>!visited.has(k(q)));if(!next)break;
  path.push(next);visited.add(k(next));
 }
 return {path,surface};
}
const angleDiff=a=>Math.atan2(Math.sin(a),Math.cos(a));
for(const [id,name,sign] of [[36851615,'Richmond Circle Flyover',1],[172895631,'Magadi Underpass',-1]]){
 test('Rapier rides onto the modeled '+name+' without teleporting a level',async()=>{
  const anchor=city.m.gradeStarts.find(x=>x.wayId===id);assert.ok(anchor);
  const {path,surface}=model(anchor);assert.ok(path.length>15);
  const bike=await createMotorcycle({spawn:anchor,heightAt:(x,z,y)=>surface(x,z,y,.95)?.height??y??0,isDrivable:(x,z,y)=>!!surface(x,z,y)});
  let j=1,reached=0,lastY=bike.getState().y;
  try{
   for(let n=0;n<2300;n++){
    const p=bike.getState(),d=(q)=>Math.hypot(p.x-q[0],p.z-q[1]);while(j<path.length-1&&d(path[j])<6)j++;
    const dx=path[j][0]-p.x,dz=path[j][1]-p.z;
    const angle=angleDiff(Math.atan2(dx,-dz)-p.heading);
    const pose=bike.update(1/120,{throttle:p.speed<8?.36:.16,brake:0,steer:Math.max(-1,Math.min(1,angle*1.6))});
    assert.ok(Math.abs(pose.y-lastY)<.25,'vertical seam');lastY=pose.y;reached=Math.max(reached,(pose.y-.82)*sign);
    if(reached>2.9)break;
   }
   assert.ok(reached>2.9,name+' actual height change '+reached.toFixed(2));
  }finally{bike.dispose();}
 });
}
