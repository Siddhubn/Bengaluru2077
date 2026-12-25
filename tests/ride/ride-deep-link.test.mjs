import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {gradeRideLocations} from '../../src/ride/grade-location-catalog.ts';
import {cityLandmarks,curbPractice,hudsonBusStop,eglBusStop} from '../../src/ride/city-stream.ts';
import {selectLinkedStart,prepareLinkedStart,resolveLinkedBuilding,rideLinkNotice} from '../../src/ride/deep-link.ts';
import {AccessExpiredError,rideAccessHref} from '../../src/auth/client-access.ts';
const read=p=>JSON.parse(readFileSync(new URL(p,repositoryFixtureUrl)));
const world=read('./public/ride/world.json'),west=read('./public/ride/world-west-stream.json');
const manifest=await (await GET(new Request('http://fixture/api/ride-city'))).json();
const grades=gradeRideLocations(manifest.gradeStarts,read('./src/ride/hebbal-grade-starts.json'));
const city=[...world.landmarks,...cityLandmarks,curbPractice,hudsonBusStop,eglBusStop,...grades];
const showcase=[5284317,446900,3366845,52032473,52058543,372861582,373431282,1124083558];
test('missing start uses the current world default silently; stale, empty and arbitrary IDs are explicit unknowns',()=>{
 for(const [catalog,data] of [[city,world],[world.landmarks,world],[west.landmarks,west]]){
  const missing=selectLinkedStart(catalog,data.defaultSpawn,null);
  assert.equal(missing.start.id,data.defaultSpawn);assert.equal(missing.issue,null);
  for(const id of ['','grade-999999900','old-city-link','<script>alert(1)</script>']){
   const invalid=selectLinkedStart(catalog,data.defaultSpawn,id);
   assert.equal(invalid.start.id,data.defaultSpawn);assert.equal(invalid.issue,'unknown');
   const notice=rideLinkNotice(invalid.issue,false,invalid.start.name);
   assert.match(notice.text,/Linked start was not found.*Your ride started at Vidhana Soudha/);
   assert.ok(!notice.text.includes('<script>'));
  }
 }
});
test('actual canonical and alternate grade/public location IDs remain exact, without remapping',()=>{
 for(const spot of city){
  const s=selectLinkedStart(city,world.defaultSpawn,spot.id);
  assert.equal(s.start,city.find(p=>p.id===spot.id));
  assert.equal(s.issue,null,spot.id);
 }
 assert.ok(city.some(s=>s.id==='grade-172895661-alternate-1'));
 assert.equal(selectLinkedStart(west.landmarks,west.defaultSpawn,'whitefield').issue,'unknown');
});
test('known unavailable linked start falls back only after successful independent preparation; auth/abort never triggers fallback',async()=>{
 const s=selectLinkedStart(city,world.defaultSpawn,'whitefield'),calls=[],attempts=[],controller=new AbortController();
 const result=await prepareLinkedStart(s,async spot=>{
  calls.push(spot.id);if(spot.id==='whitefield')throw Error('City scenery request failed: 503');return spot;
 },id=>attempts.push(id),controller.signal);
 assert.deepEqual(calls,['whitefield','vidhana']);assert.deepEqual(attempts,calls);
 assert.equal(result.spawn.id,'vidhana');assert.equal(result.issue,'unavailable');
 assert.match(rideLinkNotice(result.issue,false,result.spawn.name).text,/could not load.*Vidhana Soudha/);
 const calls2=[];
 await assert.rejects(prepareLinkedStart(s,async spot=>{calls2.push(spot.id);throw new AccessExpiredError();},()=>{},controller.signal),AccessExpiredError);
 assert.deepEqual(calls2,['whitefield']);
 const interrupted=[];
 await assert.rejects(prepareLinkedStart(s,async spot=>{if(spot.id==='whitefield')throw Error('503');throw new AccessExpiredError();},id=>interrupted.push(id),controller.signal),AccessExpiredError);
 assert.deepEqual(interrupted,['whitefield'],'fallback not published before success');
 const stopped=new AbortController();stopped.abort();
 await assert.rejects(prepareLinkedStart(s,async()=>assert.fail('aborted request made network attempt'),()=>{},stopped.signal));
});
test('building IDs are exact safe decimal IDs in the current showcase; invalid values never appear in feedback',()=>{
 assert.equal(resolveLinkedBuilding('5284317',showcase,world.buildings)?.id,5284317);
 for(const val of [null,'','1e6','5284317.0','<svg/onload=alert(1)>','9999999999999999','99999']){
  assert.equal(resolveLinkedBuilding(val,showcase,world.buildings),undefined);
 }
 assert.equal(rideLinkNotice(null,false,'Vidhana Soudha'),null);
 assert.deepEqual(rideLinkNotice(null,true,'Vidhana Soudha'),{text:'Linked building view is unavailable. Your ride started at Vidhana Soudha.',buildingUnavailable:true});
 const target=new URL(rideAccessHref('?start=old-id&building=999',world.defaultSpawn),'https://fixture');
 assert.equal(target.searchParams.get('next'),'/play?start=vidhana');
 const grade=new URL(rideAccessHref('?start=grade-172895661-alternate-1'),'https://fixture');
 assert.equal(grade.searchParams.get('next'),'/play?start=grade-172895661-alternate-1');
});
