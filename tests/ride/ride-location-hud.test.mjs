import test from 'node:test';
import assert from 'node:assert/strict';
import {createRideAreaTracker,rideRoadLabel} from '../../src/ride/ride-location-hud.ts';
import {cityLandmarks} from '../../src/ride/city-stream.ts';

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
