import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectRideDevice, usesTouchControls, touchDriveInputs} from './src/ride/input-device.ts';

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
