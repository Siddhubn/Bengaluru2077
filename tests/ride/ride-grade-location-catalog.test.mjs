import {repositoryFixtureUrl} from '../project-root.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {gradeRideLocations} from '../../src/ride/grade-location-catalog.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
const read=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const curated=JSON.parse(read('./src/ride/hebbal-grade-starts.json'));
const manifest=(async()=>{
 const res=await GET(new Request('http://local.test/api/ride-city'));assert.equal(res.status,200);
 return res.json();
})();
const portal=s=>JSON.stringify([s.wayId,s.nodeId,s.x,s.z,s.heading,s.level??s.gradeLevel]);
const featured=['Richmond Circle Flyover','Vanivilas Flyover','Silk Board Flyover','Magadi Underpass road','Madiwala Underpass'];
const oldCatalog=s=>{
 const curatedRows=curated.filter(h=>s.some(a=>a.wayId===h.wayId&&a.nodeId===h.nodeId));
 const labels=new Map(curatedRows.map(x=>[x.wayId,x.label]));
 const examples=[...curatedRows,...featured.flatMap(l=>s.find(a=>a.label===l)??[])];
 const named=s.filter(x=>x.level<0||/Flyover|Underpass|Fly-over|Viaduct|Skywalk|Elevated|Ramp|Interchange/i.test(x.label)&&!x.label.includes('Skywalk')).sort((a,b)=>a.label.localeCompare(b.label));
 const unique=[...new Map([...examples,...named].map(x=>[x.wayId,x])).values()];
 return unique.map(x=>({wayId:x.wayId,name:labels.get(x.wayId)??((x.label||('Mapped '+(x.level>0?'flyover':'underpass')+' '+x.wayId))+(unique.filter(p=>p.label===x.label).length>1?' · approach '+(unique.filter(p=>p.label===x.label).findIndex(p=>p.wayId===x.wayId)+1):'')),x}));
};
test('every verified grade entrance from the actual server index is present once, including alternate portals', async()=>{
 const {gradeStarts}=await manifest;
 const index=gradeRideLocations(gradeStarts,curated);
 const expected=new Set(gradeStarts.map(portal));
 assert.equal(expected.size,203);
 assert.equal(index.length,203);
 assert.deepEqual(new Set(index.map(portal)),expected);
 assert.equal(new Set(index.map(s=>s.id)).size,203);
 const canonical=index.filter(s=>/^grade-\d+$/.test(s.id));
 assert.equal(canonical.length,201);
 const sourceLast=new Map(gradeStarts.map(s=>[s.wayId,s]));
 for(const row of canonical)assert.equal(portal(row),portal(sourceLast.get(row.wayId)),row.id);
 for(const way of [172895661,1065120031]){
  assert.ok(index.find(s=>s.id==='grade-'+way+'-alternate-1'));
  assert.notEqual(portal(index.find(s=>s.id==='grade-'+way+'-alternate-1')),portal(index.find(s=>s.id==='grade-'+way)));
 }
 // Existing curated/featured names and canonical spawn positions remain stable.
 for(const old of oldCatalog(gradeStarts)){
  const row=index.find(s=>s.id==='grade-'+old.wayId);
  assert.equal(row.name,old.name,row.id);
  assert.equal(portal(row),portal(old.x),row.id);
 }
 for(const x of curated)assert.equal(index.find(s=>s.id==='grade-'+x.wayId).name,x.label);
 // All selector entries belong to exactly one native optgroup.
 const hebbalIds=new Set(curated.map(s=>'grade-'+s.wayId));
 const groups=[s=>hebbalIds.has(s.id),s=>s.gradeLevel<0&&!s.gradeUnnamed,s=>s.gradeLevel>0&&!hebbalIds.has(s.id)&&!s.gradeUnnamed,s=>s.gradeUnnamed];
 for(const x of index)assert.equal(groups.filter(g=>g(x)).length,1,x.id);
 assert.ok(index.some(s=>s.gradeUnnamed&&s.gradeLevel>0));
});
test('named bridge queries, common spellings and numeric OSM IDs return omitted playable entries; cap is unchanged',async()=>{
 const catalog=gradeRideLocations((await manifest).gradeStarts,curated);
 const index=buildRideLocationIndex(catalog);
 for(const [query,ways] of [
  ['Jakkur Rail Over Bridge',[1195520007,1551218805]],
  ['Jakkur rail overbridge',[1195520007,1551218805]],
  ['Jakkur ROB',[1195520007,1551218805]],
  ['Ramaiah Bridge',[42376028,774708666]],
  ['Kadugodi Railway Bridge',[95187518]],
  ['Kadugodi ROB',[95187518]],
  ['Maharani College Underpass',[46704053,208827395]],
 ]){
  const actual=findRideLocations(index,query).map(s=>s.wayId);
  for(const w of ways)assert.ok(actual.includes(w),query+' / '+w);
 }
 for(const s of catalog){
  assert.equal(findRideLocations(index,s.id)[0]?.id,s.id);
  if(s.gradeUnnamed)assert.ok(findRideLocations(index,String(s.wayId)).some(x=>x.id===s.id));
 }
 assert.equal(findRideLocations(index,'').length,30);
 assert.ok(findRideLocations(index,'road').length<=30);
 assert.equal(findRideLocations(index,'invented elevated pedestrian shortcut').length,0);
});
test('identical portals deduplicate but separate entrances on one source way survive; reject invalid and skywalk fixtures',()=>{
 const a={wayId:9,nodeId:0,level:-1,x:1,z:2,heading:0,span:53,label:'Mapped test road'};
 const b={...a,x:10,heading:2};
 const rows=gradeRideLocations([a,a,b,{...a,wayId:10,level:0},{...a,wayId:11,label:'Skywalk'},{...a,wayId:12,x:NaN}],[]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].id,'grade-9');
 assert.equal(rows[0].x,b.x);
 assert.equal(rows[1].id,'grade-9-alternate-1');
 assert.equal(rows[1].x,a.x);
});
test('named bridge search results resolve through the actual streamed validated spawn workflow',async()=>{
 const {GET:detail}=await import('../../src/app/api/ride-street-detail/route.ts');
 const {GET:buildings}=await import('../../src/app/api/buildings/route.ts');
 const mask=read('./public/ride/open-water.json');
 const routes={'/api/ride-city':GET,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const prior=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const city=await createCityStream(abort.signal);
  const places=gradeRideLocations(city.gradeStarts,curated),search=buildRideLocationIndex(places);
  for(const [query,way] of [['Jakkur Rail Over Bridge',1195520007],['Ramaiah Bridge',42376028],['Kadugodi Railway Bridge',95187518]]){
   const match=findRideLocations(search,query).find(s=>s.wayId===way);
   assert.ok(match,query);
   const selected=places.find(s=>s.id===match.id);
   const spawn=await readySpawn(city,selected);
   assert.equal(spawn.id,selected.id);
   assert.equal(portal(spawn),portal(selected),query);
   assert.ok(city.sampleSurface(spawn.x,spawn.z,0,.08),query);
  }
 }finally{abort.abort();globalThis.fetch=prior;}
});
