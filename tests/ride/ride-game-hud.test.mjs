import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {DriveControlFace,SpeedHud,tachometerSegments,driveControlArt} from '../../src/app/play/ride-hud.tsx';
import {touchDriveInputs} from '../../src/ride/input-device.ts';

test('instrument clusters communicate speed, gear and reverse independently of art',()=>{
 const forward=renderToStaticMarkup(createElement(SpeedHud,{speed:100,gear:4,rpm:7200,reversing:false}));
 const reverse=renderToStaticMarkup(createElement(SpeedHud,{speed:-8,gear:1,rpm:1400,reversing:true}));
 assert.match(forward,/data-testid="speed">100/);
 assert.match(forward,/data-testid="gear"[^>]*>G4/);
 assert.match(reverse,/data-testid="speed">8/);
 assert.match(reverse,/data-testid="gear"[^>]*>REV/);
 assert.match(forward,/aria-label="Engine RPM"/);
 assert.equal((forward.match(/data-lit="true"/g)||[]).length,tachometerSegments(7200));
 assert.deepEqual([tachometerSegments(-10),tachometerSegments(0),tachometerSegments(4750),tachometerSegments(10000),tachometerSegments(NaN)],[0,0,8,16,0]);
});
test('all four touch actions retain independent hold semantics with readable non-color-only artwork',()=>{
 assert.deepEqual(Object.keys(driveControlArt).sort(),['left','right','go','brake-reverse'].sort());
 for(const [action,caption] of [['left','LEFT'],['right','RIGHT'],['go','GAS'],['brake-reverse','BRAKE']]){
  const face=renderToStaticMarkup(createElement(DriveControlFace,{action}));
  assert.ok(face.includes(caption));assert.match(face,/aria-hidden="true"/);
  if(action==='brake-reverse')assert.match(face,/HOLD · REV/);
 }
 const held=touchDriveInputs();held.start(1,'left');held.start(2,'go');
 assert.equal(held.mask(),5);held.end(1);assert.equal(held.mask(),4);held.start(3,'brake-reverse');assert.equal(held.mask(),12);held.clear();assert.equal(held.mask(),0);
});

test('compact cockpit applies to narrow desktop without forcing phone rotation',async()=>{
 const {detectRideDevice,rideNeedsRotation,usesTouchControls}=await import('../../src/ride/input-device.ts');
 const laptop=detectRideDevice({platform:'Linux x86_64',width:900,height:600});
 assert.equal(laptop.compact,true);assert.equal(rideNeedsRotation(laptop,600,900),false);
 assert.equal(usesTouchControls('Auto',laptop,false),false);
 assert.equal(detectRideDevice({platform:'Linux x86_64',width:1280,height:720}).compact,false);
});
