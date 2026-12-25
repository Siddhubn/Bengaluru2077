import test from 'node:test';
import assert from 'node:assert/strict';
import {HEADLIGHT,headlightIntensity,headlightAim} from '../../src/ride/headlight.ts';
test('night spot reaches 100m with controlled penumbra and wet/tunnel adaptation',()=>{
 assert.equal(HEADLIGHT.range,100);
 assert.ok(HEADLIGHT.angle<Math.PI/8&&HEADLIGHT.penumbra>.5);
 assert.ok(headlightIntensity(0,0,false)>1500);
 assert.ok(headlightIntensity(0,1,false)>headlightIntensity(0,0,false));
 assert.ok(headlightIntensity(0,0,true)<headlightIntensity(0,0,false));
 assert.ok(headlightIntensity(1,0,false)<10);
 const beam=headlightAim(0,0,0);assert.equal(beam.z,-HEADLIGHT.aimDistance);assert.ok(beam.y<0&&beam.y>-2);
 const right=headlightAim(0,.5,0);assert.ok(right.x>0&&right.z<0&&right.x<11);
 const slope=headlightAim(Math.PI/2,0,.2);assert.ok(slope.x>40&&slope.y>0);
});
