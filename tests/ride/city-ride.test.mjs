import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {decodeStreetTile, tileBox, boxDistance, cityLandmarks} from '../../src/ride/city-stream.ts';
import {signalPhase,lanesFor,motorOffset} from '../../src/ride/street-life.ts';
const m=JSON.parse(readFileSync('data/ride-city/manifest.json','utf8'));
const buildings=JSON.parse(readFileSync('data/city-buildings/manifest.json','utf8'));
const shards=new Map(), index=new Map(m.tiles.map(t=>[t.id,t]));
const read=t=>{
 if(!shards.has(t.shard))shards.set(t.shard,readFileSync('data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin'));
 const data=shards.get(t.shard).subarray(t.offset,t.offset+t.bytes);
 return {data,json:()=>JSON.parse(gunzipSync(data).toString())};
};
test('every city street tile is decodable, bounded, and uses the building snapshot boundary',()=>{
 assert.equal(index.size,2099);assert.equal(m.boundaryVersion,buildings.boundaryVersion);assert.deepEqual(m.origin,buildings.origin);
 assert.deepEqual(m.bounds,buildings.bounds);assert.equal(m.sourceSha256,buildings.sourceSha256);
 const counts={roads:0,walk:0,signals:0,structures:0};
 for(const tile of m.tiles){
  const {data,json}=read(tile),raw=json();
  assert.equal(data.length,tile.bytes);assert.equal(gunzipSync(data).length,tile.expandedBytes);assert.ok(tile.expandedBytes<900000);
  assert.equal(createHash('sha256').update(data).digest('hex'),tile.sha256);
  assert.equal(raw.id,tile.id);assert.equal(raw.version,m.version);
  for(const k of Object.keys(counts))counts[k]+=raw[k].length;
  for(const r of raw.roads){
   assert.equal(r[10],0);assert.ok(r[2]>=1.5&&r[2]<=35);assert.equal(r[13].length,r[14].length);
   const b=tileBox(tile.id,m.tileSize);
   for(let i=1;i<r[13].length;i++){
    const [x,z]=r[13][i-1],[u,v]=r[13][i];
    assert.ok(Math.hypot(x-u,z-v)<=74.03);
    assert.ok(boxDistance((x+u)/2,(z+v)/2,b)<.02);
   }
  }
 }
 assert.equal(counts.roads,m.stats.roadsRuns);assert.equal(counts.walk,m.stats.walkRuns);
 assert.equal(counts.signals,m.stats.signals);assert.equal(counts.structures,m.stats.structuresRuns);
});
test('all neighborhood starts can snap to a mapped city road',()=>{
 for(const spot of cityLandmarks){
  const tiles=m.tiles.filter(t=>boxDistance(spot.x,spot.z,tileBox(t.id,m.tileSize))<210);
  const hits=tiles.flatMap(t=>{
   const d=decodeStreetTile(read(t).json(),t.id,m),r=d.index.nearestRoad(spot.x,spot.z,160);
   return r&&d.index.isDrivable(r.x,r.z)?[r]:[];
  });
  assert.ok(hits.length,spot.name);
 }
});
test('traffic uses left side of its own travel direction and respects one-way flags',()=>{
 const r={id:5,kind:'primary',points:[[0,90],[0,0]],width:9,oneway:0,sidewalk:'left',nodeIds:[778,779]};
 assert.equal(lanesFor(r).length,2);assert.equal(lanesFor(r)[0].dz,-1);
 assert.ok(lanesFor(r)[0].dz*motorOffset(r)<0);
 assert.equal(lanesFor({...r,oneway:-1})[0].dz,1);assert.equal(lanesFor({...r,oneway:1}).length,1);
 assert.equal(lanesFor(r,true).length,2);
 assert.equal(signalPhase(3,43),'green');assert.equal(signalPhase(20,43),'amber');assert.equal(signalPhase(25,43),'red');
});

test('CMH and 100 Feet Road have a paved turning junction and a solid divider beyond it',()=>{
 const t=decodeStreetTile(read(index.get('8_-2')).json(),'8_-2',m);
 const actual=t.form.junctions.find(x=>x.roads.includes(1332592277));
 assert.ok(actual,'four mapped links around the screenshot junction');
 assert.deepEqual(actual.roads.slice().sort((a,b)=>a-b),[1167293942,1167298925,1332592276,1332592277]);
 assert.ok(!t.index.isDrivable(5013,-754),'centre was a false edge before this fix');
 assert.ok(t.form.isJunction(5013,-754)&&!t.form.isMedian(5013,-754));
 assert.ok(t.form.isMedian(5014,-700)&&!t.form.isJunction(5014,-700));
 assert.ok(t.index.isDrivable(5010,-700)&&t.index.isDrivable(5021.5,-700));
 assert.ok(!t.form.isMedian(5010,-700)&&!t.form.isMedian(5021.5,-700));
});

test('untagged divided-street proxies require the same named street, opposite travel and no paved connector',async()=>{
 const {streetForm}=await import('../../src/ride/street-form.ts');
 const {createRoadIndex}=await import('../../src/ride/world.ts');
 const make=(id,points,opts={})=>({id,points,nodeIds:[id*10,id*10+1],name:'One Road',nameKn:'',kind:'primary',level:0,width:6,oneway:1,...opts});
 const a=make(1,[[0,0],[0,48]]),b=make(2,[[10,48],[10,0]]);
 const pack=(roads)=>streetForm(roads,createRoadIndex({roads,bounds:[-100,-100,100,100]}).isDrivable);
 assert.ok(pack([a,b]).isMedian(5,30));
 assert.ok(!pack([a,{...b,oneway:-1}]).isMedian(5,30));
 assert.ok(!pack([a,{...b,name:'Another Street'}]).isMedian(5,30));
 const c=make(3,[[-15,30],[25,30]],{name:'Cross Street',width:5,oneway:0});
 assert.ok(!pack([a,b,c]).isMedian(5,30)&&pack([a,b,c]).isMedian(5,18));
});

test('a true municipal limit differs from a local road edge or an unloaded street',async()=>{
 const {createCityStream}=await import('../../src/ride/city-stream.ts');
 const routes={
  '/api/ride-city':(await import('../../src/app/api/ride-city/route.ts')).GET,
  '/api/ride-street-detail':(await import('../../src/app/api/ride-street-detail/route.ts')).GET,
  '/api/buildings':(await import('../../src/app/api/buildings/route.ts')).GET,
 };
 const network=globalThis.fetch;
 globalThis.fetch=(p)=>{const url=new URL(p,'http://ride-local.test');return routes[url.pathname](new Request(url));};
 const abort=new AbortController();
 try{
  const city=await createCityStream(abort.signal);
  assert.equal(city.boundaryStatus(m.bounds[0]+100,m.bounds[1]+100),'city-limit');
  assert.equal(city.boundaryStatus(0,0),'loading');
  await city.prime(-2199,-306);
  city.update(-2199,-306,0,0,true);
  for(let tries=0;tries<30&&!city.details.has('-4_-1');tries++){
   await new Promise(fn=>setTimeout(fn,12));city.update(-2199,-306,0,0,true);
  }
  assert.ok(city.details.has('-4_-1'));
  assert.equal(city.boundaryStatus(-2199,-306),'loaded');
  assert.ok(!city.sampleSurface(-2199,-306)&&city.contactDetail(-2199,-306));
  assert.ok(!city.contactDetail(-2201.4,-306)&&city.contactDetail(-2201.4,-306,1.05));
  assert.equal(city.boundaryStatus(-2202.1,-306),'loaded');
  assert.ok(!city.sampleSurface(-2202.1,-306)&&!city.contactDetail(-2202.1,-306,1.05));
 }finally{abort.abort();globalThis.fetch=network;}
});

test('all 34 Indiranagar mapped pier footprints are preserved and visibly supported',async()=>{
 const {metroFootprint}=await import('../../src/ride/metro-supports.ts');
 const all=JSON.parse(readFileSync('src/ride/metro-piers.json','utf8'));
 assert.equal(all.length,1075);
 const district=['7_-2','8_-2'].flatMap(id=>decodeStreetTile(read(index.get(id)).json(),id,m).metro);
 const actual=all.filter(p=>p.id>=13111685124&&p.id<=13111685157);
 assert.equal(actual.length,34);
 for(const row of actual){
  const k=district.find(s=>s.source==='mapped-pier'&&s.columns.some(p=>p[0]===row.point[0]&&p[1]===row.point[1]));
  assert.ok(k);assert.equal(k.height,11.2);assert.ok(metroFootprint(k,...row.point));
 }
 assert.ok(district.every(k=>k.height>0&&k.cap.length===2));
});

test('only broad median reservations get fitted shrubbery',async()=>{
 const {medianFurniture}=await import('../../src/ride/street-furniture.ts');
 const wide={positions:[],colors:[]},narrow={positions:[],colors:[]};
 medianFurniture(wide,[[0,0],[40,0],[40,2.4],[0,2.4]],'inferred');
 medianFurniture(narrow,[[0,0],[40,0],[40,.65],[0,.65]],'inferred');
 assert.ok(wide.positions.length>100&&wide.positions.length===wide.colors.length);
 assert.ok(wide.positions.every((v,i)=>i%3!==2||(v>=0&&v<=2.4)));
 assert.equal(narrow.positions.length,0);
});

test('Hebbal ride starts match the exact packed portals; traffic retains deck heights and one-way flow',async()=>{
 const {lanesForGrade}=await import('../../src/ride/street-life.ts');
 const curated=JSON.parse(readFileSync('src/ride/hebbal-grade-starts.json','utf8'));
 assert.equal(curated.length,6);
 for(const h of curated)assert.ok(m.gradeStarts.some(s=>s.wayId===h.wayId&&s.nodeId===h.nodeId&&s.x===h.x&&s.z===h.z&&s.heading===h.heading));
 const t=decodeStreetTile(read(index.get('-1_-14')).json(),'-1_-14',m);
 const sample=t.structures.find(r=>r.id===377832186&&r.profile&&r.profile.some(y=>y>2));
 assert.ok(sample?.oneway&&sample.profile);
 const lanes=lanesForGrade(sample);
 assert.ok(lanes.some(l=>l.y0>2&&l.layered));
 assert.ok(lanes.every(l=>l.y0>=0&&l.y1>=0&&l.n>0));
 assert.ok(lanes.length<=sample.points.length-1);
 assert.deepEqual(lanesForGrade({...sample,profile:undefined}),[]);
});

test('Hebbal at-grade walking surface can be sampled independently of the street',async()=>{
 const {walkingSurfaceIndex}=await import('../../src/ride/ride-surfaces.ts');
 const raw={id:1,kind:'primary',width:7,sidewalk:'left',points:[[0,0],[16,0]]};
 const at=walkingSurfaceIndex([raw],[],[]);
 assert.equal(at(3,-4.2)?.kind,'footpath');assert.equal(at(3,-4.2)?.height,.065);
 assert.equal(at(3,4.2),undefined);assert.equal(at(3,0),undefined);
 const island=await import('../../src/ride/ride-surfaces.ts');
 assert.equal(island.islandSurface([[[0,0],[5,0],[5,3],[0,3]]],2,2,.22)?.kind,'divider');
});

test('real sidewalk approaches are continuous in Indiranagar, Hebbal, Majestic and Jayanagar',async()=>{
 const {createCityStream,curbPractice}=await import('../../src/ride/city-stream.ts');
 const {createMotorcycle}=await import('../../src/ride/physics.ts');
 const routes={
  '/api/ride-city':(await import('../../src/app/api/ride-city/route.ts')).GET,
  '/api/ride-street-detail':(await import('../../src/app/api/ride-street-detail/route.ts')).GET,
  '/api/buildings':(await import('../../src/app/api/buildings/route.ts')).GET,
 };
 const network=globalThis.fetch;
 globalThis.fetch=(p)=>{const url=new URL(p,'http://ride-local.test');return routes[url.pathname](new Request(url));};
 const abort=new AbortController();
 try{
  const city=await createCityStream(abort.signal);
  const cases=[
   ['Indiranagar', [4977.14,-757.49],[4976.94,-763.55],[4977.01,-761.36]],
   ['Hebbal',[-437.40,-8013.91],[-444.58,-8015.775],[-441.968,-8015.096]],
   ['Majestic',[-2141.32,-500.18],[-2133.33,-499.615],[-2136.158,-499.817]],
   ['Jayanagar',[-1177.896,5223.284],[-1184.10,5223.15],[-1181.920,5223.197]],
  ];
  let approaches=0;
  for(const [label,road,path,seam] of cases){
   await city.prime(...road);
   for(let i=0;i<19;i++){city.update(...road,0,0,true);await new Promise(r=>setTimeout(r,14));}
   assert.equal(city.rideSurfaceAt(...seam,0)?.approach,true,label+' unsupported space between the two mapped surfaces');
   assert.equal(city.rideSurfaceAt(...path,0)?.kind,'footpath',label);
   for(let i=0;i<=48;i++){
    const u=i/48,x=road[0]+(path[0]-road[0])*u,z=road[1]+(path[1]-road[1])*u;
    assert.ok(city.rideSurfaceAt(x,z,0),label+' blocked between road and footpath at '+u);
    assert.ok(!city.contactDetail(x,z,0,true)&&!city.contactMetro(x,z),label+' genuine solid obstruction');
    if(city.rideSurfaceAt(x,z,0)?.approach)approaches++;
   }
  }
  assert.ok(approaches>30);
  await city.prime(curbPractice.x,curbPractice.z);
  for(let i=0;i<12;i++){city.update(curbPractice.x,curbPractice.z,0,0,true);await new Promise(r=>setTimeout(r,14));}
  assert.equal(city.rideSurfaceAt(4977.01,-761.36,5),undefined,'an unrelated elevated layer does not drop onto the verge');
  const sim=await createMotorcycle({spawn:curbPractice,
   heightAt:(x,z,y)=>city.rideSurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>{const surface=city.rideSurfaceAt(x,z,y);return {surface,blockedBy:surface&&!city.contactDetail(x,z,0,true)?null:'road-edge'};}});
  try{
   let foot;
   for(let i=0;i<560;i++){
    sim.update(1/120,{steer:0,throttle:.43,brake:0});
    const p=sim.getState();if(p.rideSurface==='footpath'){foot=p;break;}
   }
   assert.ok(foot&&!foot.crashed&&foot.z<-762,'the bike mounts the actual CMH Road footpath from a stopped start');
  }finally{sim.dispose();}
 }finally{abort.abort();globalThis.fetch=network;}
});

test('soft transitions require a short gap bounded by both kinds of surface',async()=>{
 const {roadsideApproach}=await import('../../src/ride/ride-surfaces.ts');
 assert.equal(roadsideApproach(2.2,1.6)?.approach,true);
 assert.equal(roadsideApproach(3.5,2),undefined);
 assert.equal(roadsideApproach(1,Infinity),undefined);
});
