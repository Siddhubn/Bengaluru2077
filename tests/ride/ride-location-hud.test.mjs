import test from 'node:test';
import assert from 'node:assert/strict';
import {createRideAreaTracker,createRideLocationTracker,createRideBusStopTracker,rideRoadLabel} from '../../src/ride/ride-location-hud.ts';
import {cityLandmarks,eglBusStop,hudsonBusStop} from '../../src/ride/city-stream.ts';
import {readFileSync} from 'node:fs';
import {buildRideBusStopLabels} from '../../scripts/build-ride-bus-stop-labels.mjs';

test('area name follows current map position, not the selected spawn or road label',()=>{
 const lookup=createRideAreaTracker();
 const cases=[['kodigehalli-gate','Kodigehalli Gate'],['kodigehalli-halt','Kodigehalli'],
  ['sahakaranagar','Sahakaranagara'],['sahakaranagar-cqal','CQAL Layout'],
  ['hebbal-lake','Hebbal'],['indiranagar-metro','Indiranagar 2nd Stage']];
 for(const [id,label] of cases){
  const p=cityLandmarks.find(s=>s.id===id);
  assert.equal(lookup.read(p.x,p.z),label,id);
 }
});
test('position changes update the area but crossing jitter does not repeatedly swap nearby labels',()=>{
 const t=createRideAreaTracker([[1,0,0,'quarter','West'],[2,240,0,'quarter','East'],[3,800,0,'junction','Gate']]);
 assert.equal(t.read(0,0),'West');
 assert.equal(t.read(122,0),'West');
 assert.equal(t.read(144,0),'East');
 assert.equal(t.read(117,0),'East');
 t.reset();
 assert.equal(t.read(117,0),'West');
 assert.equal(t.read(790,0),'Gate');
 assert.equal(t.read(923,0),'Gate');
 assert.equal(t.read(925,0),'East');
 assert.equal(t.read(12000,-8000),'Bengaluru');
});
test('current deck wins over nearby ground roads even when the deck has no mapped name',()=>{
 const street={distance:.8,road:{name:'Ballari Road',nameKn:'ಬಳ್ಳಾರಿ ರಸ್ತೆ',width:9.15}};
 assert.deepEqual(rideRoadLabel('road',undefined,street),{road:'Ballari Road',roadKn:'ಬಳ್ಳಾರಿ ರಸ್ತೆ'});
 assert.deepEqual(rideRoadLabel('road',{road:{name:'Hebbal Flyover',level:1}},street),{road:'Hebbal Flyover',roadKn:''});
 assert.deepEqual(rideRoadLabel('road',{road:{level:-1}},street),{road:'Unnamed underpass',roadKn:''});
});
test('unnamed, Kannada-only and off-road surfaces do not show an unrelated past road name',()=>{
 const a={distance:.5,road:{name:'',width:6}};
 assert.equal(rideRoadLabel('road',undefined,a).road,'Unnamed road');
 assert.deepEqual(rideRoadLabel('road',undefined,{...a,road:{...a.road,nameKn:'ಕೊಡಿಗೇಹಳ್ಳಿ ರಸ್ತೆ'}}),{road:'ಕೊಡಿಗೇಹಳ್ಳಿ ರಸ್ತೆ',roadKn:''});
 assert.equal(rideRoadLabel('ground',undefined,a).road,'Off road');
 assert.equal(rideRoadLabel('road',undefined,{...a,distance:25}).road,'Road name unavailable');
 assert.equal(rideRoadLabel('footpath',undefined,{...a,distance:25}).road,'Footpath');
});


test('compact HUD data preserves exact existing named boarding records and source metadata',()=>{
 const source=JSON.parse(readFileSync(new URL('../../public/ride/bmtc.json',import.meta.url)));
 const index=JSON.parse(readFileSync(new URL('../../src/ride/ride-bus-stop-labels.json',import.meta.url)));
 assert.deepEqual(index,buildRideBusStopLabels(source));assert.deepEqual(index.source,source.source);assert.deepEqual(index.origin,source.origin);
 assert.equal(index.places.length,2818);assert.equal(new Set(index.places.map(row=>row[0])).size,index.places.length);
 const byId=new Map(source.stops.map(stop=>[stop.id,stop]));for(const [id,x,z,name] of index.places){const stop=byId.get(id);assert.deepEqual([x,z,name],[stop.x,stop.z,stop.name]);assert.ok(['bus_stop','platform'].includes(stop.kind));}
});
test('area-name HUD uses real named stops at mapped ride starts; separated decks retain old area',()=>{
 const tracker=createRideLocationTracker();
 for(const [id,stop] of [['egl-bmtc','Embassy Golf Links'],['hudson-bmtc','Hudson Circle'],['kodigehalli-gate','Kodigehalli Gate'],['sahakaranagar','Ganesh Temple']]){
  const p=[...cityLandmarks,eglBusStop,hudsonBusStop].find(s=>s.id===id);assert.ok(p,id);tracker.reset();
  const label=tracker.read(p.x,p.z);assert.equal(label.area,stop,id);assert.equal(label.areaSource,'bus-stop');assert.ok(label.stopDistance<=300);
  const old=createRideAreaTracker().read(p.x,p.z);assert.deepEqual(tracker.read(p.x,p.z,false),{area:old,areaSource:'area',stopDistance:null});
 }
});
test('named bus stop tracker is bounded with switch hysteresis, stable ties and safe fallback',()=>{
 const rows=[['a',0,0,'West stop'],['b',240,0,'East stop'],['d',242,0,'East stop'],['generic',500,0,'Mapped bus stop'],['numbered',500,0,'Platform 2A'],['bad',NaN,0,'Invalid']];
 const t=createRideBusStopTracker(rows);
 assert.equal(t.read(0,0).name,'West stop');assert.equal(t.read(122,0).name,'West stop');assert.equal(t.read(135,0).name,'East stop');assert.equal(t.read(117,0).name,'East stop');
 t.reset();assert.equal(t.read(120,0).name,'West stop');
 t.reset();assert.equal(t.read(240,0).name,'East stop');assert.equal(t.read(244,0).distance,2);assert.equal(t.read(566,0).name,'East stop');assert.equal(t.read(568,0),null);
 t.reset();assert.equal(t.read(543,0),null);assert.equal(t.read(NaN,0),null);assert.equal(t.read(0,0,false),null);
 const paired=createRideBusStopTracker([['a',0,0,'Same stop'],['b',240,0,'Same stop'],['c',245,0,'Different stop']]);
 assert.equal(paired.read(0,0).name,'Same stop');assert.deepEqual(paired.read(244,0),{name:'Same stop',distance:4});
 const area=createRideLocationTracker([[1,500,0,'quarter','Mapped locality']],rows);
 assert.deepEqual(area.read(600,0),{area:'Mapped locality',areaSource:'area',stopDistance:null});
 assert.deepEqual(area.read(0,0,false),{area:'Mapped locality',areaSource:'area',stopDistance:null});
});
