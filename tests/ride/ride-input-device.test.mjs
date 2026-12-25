import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectRideDevice, usesTouchControls, touchDriveInputs, rideGamepadGate} from '../../src/ride/input-device.ts';

test('Android phone and desktop-site iPad prefer touch independently of orientation',()=>{
 const android=detectRideDevice({platform:'Linux armv8',userAgent:'Mozilla/5.0 (Linux; Android 14)',touchPoints:5,primaryCoarse:true,width:390,height:800,cores:4,memory:4});
 const ipad=detectRideDevice({platform:'MacIntel',userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',touchPoints:5,width:1024,height:768,cores:8});
 assert.deepEqual([android.os,ipad.os],['Android','iPadOS']);
 assert.ok(android.compact&&android.constrained&&!ipad.constrained);
 assert.ok(usesTouchControls('Auto',android,false)&&usesTouchControls('Auto',ipad,false));
 assert.equal(usesTouchControls('Keyboard',ipad,true),false);
});
test('desktop keyboard remains default; Windows hybrid touch is offered after touch',()=>{
 const windows=detectRideDevice({platform:'Win32',userAgent:'Mozilla/5.0 (Windows NT 10.0)',touchPoints:10,anyCoarse:true,width:1440,height:900,cores:8});
 const mac=detectRideDevice({platform:'MacIntel',touchPoints:0,width:640,height:420});
 assert.deepEqual([windows.os,mac.os],['Windows','macOS']);
 assert.equal(usesTouchControls('Auto',windows,false),false);
 assert.ok(usesTouchControls('Auto',windows,true)&&usesTouchControls('Touch',windows,false));
 assert.equal(usesTouchControls('Auto',mac,false),false);
 assert.equal(detectRideDevice({userAgent:'Mozilla/5.0 (X11; CrOS x86_64)',platform:'Linux x86_64'}).os,'ChromeOS');
 assert.equal(detectRideDevice({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2)'}).os,'iOS');
});
test('independent pointers hold steering and throttle; cancelling one never sticks or releases the other',()=>{
 const touch=touchDriveInputs();
 assert.ok(touch.start(1,'go'));assert.ok(touch.start(2,'left'));
 assert.ok(touch.has('go')&&touch.has('left'));assert.equal(touch.mask(),5);
 assert.equal(touch.start(3,'go'),false);assert.equal(touch.end(1),false);assert.ok(touch.has('go'));
 assert.ok(touch.end(2));assert.equal(touch.has('left'),false);assert.ok(touch.has('go'));
 assert.ok(touch.start('key-brake','brake-reverse'));assert.ok(touch.has('brake-reverse'));
 assert.ok(touch.clear());assert.equal(touch.mask(),0);assert.equal(touch.end(3),false);
});

test('modal, pause and rotation release controller ownership until every driving input is neutral',()=>{
 const gate=rideGamepadGate();
 const pad={connected:true,axes:[0],buttons:Array.from({length:8},()=>({value:0,pressed:false}))};
 const set=(index,value)=>{pad.buttons[index]={value,pressed:value>.5};};
 set(7,1);assert.equal(gate.read(pad),pad);
 gate.suspend();assert.equal(gate.read(pad),null);assert.equal(gate.read(undefined),null);
 set(7,0);set(6,1);assert.equal(gate.read(pad),null);
 set(6,0);set(2,1);assert.equal(gate.read(pad),null);
 set(2,0);pad.axes[0]=.7;assert.equal(gate.read(pad),null);
 pad.axes[0]=.04;set(7,.02);assert.equal(gate.read(pad),null); // neutral sample only arms
 set(7,1);assert.equal(gate.read(pad),pad);
 gate.suspend();gate.suspend();assert.equal(gate.read(pad),null);
 set(7,0);assert.equal(gate.read(pad),null);assert.equal(gate.read(pad),pad);
});
