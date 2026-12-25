import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {cityStreetSnapshot,streetDetailsScope} from '../../src/ride/street-details-scope.ts';
const json=p=>JSON.parse(readFileSync(new URL(p,repositoryFixtureUrl)));
const central=json('./public/ride/world.json'),west=json('./public/ride/world-west.json'),streamedWest=json('./public/ride/world-west-stream.json'),city=json('./data/ride-city/manifest.json');
test('City uses base manifest statistics rather than Central pilot data and accurately describes grade coverage',()=>{
 const snapshot=cityStreetSnapshot(city.stats,city.sourceDate);
 assert.deepEqual(snapshot,{date:city.sourceDate,signals:1366,structureRuns:6103});
 const scope=streetDetailsScope(central,'city',snapshot);
 assert.match(scope.statistics,/Base city street snapshot.*1,366 mapped signal nodes.*6,103 mapped road\/rail structure runs/);
 assert.doesNotMatch(scope.statistics,/16 mapped metro segments|44 mapped signal nodes/);
 assert.match(scope.statistics,/overlays and currently loaded neighborhoods can differ/);
 assert.match(scope.routes,/selected connected.*flyovers and underpasses/);
 assert.match(scope.routes,/Not every mapped grade is rideable/);
 assert.match(scope.routes,/not live schedules/);
 assert.equal(scope.inspection,'Inspect mapped structures in the city atlas');
});
test('City missing or malformed snapshot counts are honestly unavailable, including valid zero counts',()=>{
 const broken=cityStreetSnapshot({signals:'1366',structuresRuns:-1},'invalid');
 const unavailable=streetDetailsScope(central,'city',broken);
 assert.match(unavailable.statistics,/statistics unavailable/);
 assert.doesNotMatch(unavailable.statistics,/44 mapped signal nodes/);
 assert.match(streetDetailsScope(central,'city',cityStreetSnapshot({signals:0},null)).statistics,/0 mapped signal nodes/);
});
test('Central and both West assets use their own pilot counts and surface-only descriptions',()=>{
 const c=streetDetailsScope(central,'central');
 const w=streetDetailsScope(west,'west');
 assert.match(c.statistics,/Central pilot snapshot.*16 mapped metro segments.*44 mapped signal nodes/);
 assert.match(w.statistics,/West expansion snapshot.*44 mapped metro segments.*137 mapped signal nodes/);
 assert.deepEqual(w,streetDetailsScope(streamedWest,'west'));
 for(const scope of [c,w]){
  assert.match(scope.routes,/playable surface network/);
  assert.match(scope.routes,/inspection, not driving/);
  assert.match(scope.inspection,/including beyond this pilot/);
  assert.doesNotMatch(scope.statistics,/1,366/);
 }
});
