import assert from 'node:assert/strict';
import test from 'node:test';
import {cockpitEntry,cockpitEscapeAction} from './src/ride/cockpit-panel-focus.ts';
test('ordinary cockpit panels have distinct focus entry controls',()=>{
 assert.deepEqual(cockpitEntry,{setup:'ride-setup-close',details:'ride-details-close',tools:'ride-tools-first'});
 assert.equal(new Set(Object.values(cockpitEntry)).size,3);
});
test('Escape preserves native controls, consumed events, IME and held repeats',()=>{
 assert.equal(cockpitEscapeAction(true,false,false,false),'leave-native');
 assert.equal(cockpitEscapeAction(false,false,false,false),'close');
 for(const native of [true,false]){
  assert.equal(cockpitEscapeAction(native,true,false,false),'ignore');
  assert.equal(cockpitEscapeAction(native,false,true,false),'ignore');
  assert.equal(cockpitEscapeAction(native,false,false,true),'ignore');
 }
});
