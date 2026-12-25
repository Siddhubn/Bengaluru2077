import test from 'node:test';
import assert from 'node:assert/strict';
import {createSketchbook,decodeScenario,validateSketch} from '../../atlas/twin-scenario.js';
const a={lat:12.9716,lon:77.5946},b={lat:12.973,lon:77.596},c={lat:12.9722,lon:77.5962};
test('scenario history is isolated from source coordinates and round-trips as labelled GeoJSON',()=>{
  const s=createSketchbook(),points=[{...a},b,c];
  assert.equal(s.add('park',points),true);
  points[0].lat=0;assert.deepEqual(s.features[0].points[0],a);
  assert.equal(s.undo(),true);assert.equal(s.features.length,0);assert.equal(s.redo(),true);
  assert.equal(s.export().features[0].properties.classification,'Hypothetical');
  assert.deepEqual(decodeScenario(s.export()),s.features);
  s.reset();assert.equal(s.features.length,0);s.undo();assert.equal(s.features.length,1);
});
test('scenario imports reject foreign or invalid geometry without overwriting work',()=>{
  const s=createSketchbook();s.add('station',[a]);
  assert.equal(validateSketch('corridor',[a,a]),false);
  assert.equal(validateSketch('park',[a,b]),false);
  assert.throws(()=>s.replace({type:'FeatureCollection',features:[{type:'Feature',properties:{kind:'station'},geometry:{type:'Point',coordinates:[1,2]}}]}),/outside/);
  assert.equal(s.features.length,1);
});
