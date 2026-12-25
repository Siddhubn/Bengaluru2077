import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHAPTERS, DURATION, chapterAt, sampleShot} from '../../atlas/signal.js';
import {streetPath} from '../../atlas/signal-activity.js';
import {corridorKind,prepareMetroLines} from '../../atlas/metro-signal.js';

test('all nine chapters cover a contiguous, deterministic 125 seconds',()=>{
 assert.equal(CHAPTERS.length,9);assert.equal(CHAPTERS[0].start,0);assert.equal(CHAPTERS.at(-1).end,DURATION);
 for(let i=1;i<CHAPTERS.length;i++)assert.equal(CHAPTERS[i].start,CHAPTERS[i-1].end);
 for(let t=0;t<=DURATION;t+=.25){
  const a=sampleShot(t),b=sampleShot(t);
  assert.equal(a.i,chapterAt(t));assert.deepEqual(a.position.toArray(),b.position.toArray());
  assert.ok(a.position.toArray().every(Number.isFinite));assert.ok(a.position.y>0);
  assert.ok(Math.abs(a.facing.length()-1)<1e-6);
  assert.ok(a.phase>=0&&a.phase<=1);
 }
});
test('rail is revealed before the completed building scene; X-ray is chapter-scoped',()=>{
 assert.ok(sampleShot(6).phase<.13);
 assert.ok(sampleShot(16).phase>sampleShot(11).phase);
 assert.equal(sampleShot(20).phase,1);
 assert.ok(sampleShot(54).xray>.7);assert.equal(sampleShot(75).xray,0);
});
test('street sample and network bands use mapped geometry and exclude sidings',()=>{
 assert.ok(streetPath.length>570&&streetPath.length<650);
 const end=streetPath.at(streetPath.length), start=streetPath.at(0);
 assert.ok(start.x<end.x);
 assert.equal(corridorKind({name:'Namma Metro - Reach 1A'}),1);
 assert.equal(corridorKind({name:'Namma Metro - Reach 4'}),2);
 assert.equal(corridorKind({name:'Yellow Line (RV Road - Bommasandra)'}),3);
 const points=[{lat:12.97,lon:77.6},{lat:12.973,lon:77.601}];
 const all=prepareMetroLines([
 {geometry:points,tags:{railway:'subway',name:'Yellow Line'}},
 {geometry:points,tags:{railway:'subway',name:'Yellow Line',service:'yard'}},
 ]);
 assert.equal(all.segmentCount,1);assert.equal(all.positions.length,18);
});
