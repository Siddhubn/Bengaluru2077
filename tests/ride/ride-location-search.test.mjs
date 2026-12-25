import {repositoryFixtureUrl} from '../project-root.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {detectRideDevice,rideNeedsRotation,usesLandscapeRide,usesTouchControls} from '../../src/ride/input-device.ts';
import {readFileSync} from 'node:fs';

const rows=buildRideLocationIndex([
 {id:'kr-market-bus',name:'KR Market · SJP Road bus terminus',nameKn:'ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ ಬಸ್ ನಿಲ್ದಾಣ',road:'SJP Road'},
 {id:'majestic-rail',name:'Majestic · KSR Bengaluru entrance',road:'Gubbi Thotadappa Road'},
 {id:'majestic',name:'Majestic · Kempegowda Bus Stand',nameKn:'ಮೆಜೆಸ್ಟಿಕ್'},
 {id:'kr-market',name:'KR Market · heritage frontage',nameKn:'ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ'},
 {id:'grade-52032737',name:'K.R. Circle Underpass',gradeLevel:-1,wayId:52032737},
 {id:'grade-172886625',name:'Tin Factory Flyover',gradeLevel:1},
 {id:'kr-market',name:'Duplicate elsewhere'},
]);
const best=(s)=>findRideLocations(rows,s)[0]?.id;
test('location search chooses the exact existing start or alias before incidental matches',()=>{
 for(const [input,id] of [['K.R. Market','kr-market'],['kr market bus','kr-market-bus'],
  ['flower market','kr-market'],['ksr','majestic-rail'],['majestic','majestic'],['kbs','majestic'],
  ['  road sjp ', 'kr-market-bus'],['gubbi thotadappa','majestic-rail'],['52032737','grade-52032737'],
  ['ಹೋಗೋಣ',undefined],['ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ','kr-market'],['KR Puram','grade-172886625']]){
  assert.equal(best(input),id,input);
 }
 assert.equal(findRideLocations(rows,'').length,6);
 assert.equal(findRideLocations(rows,'market',1).length,1);
 assert.equal(best('invented shortcut to nowhere'),undefined);
});
test('portrait blocks phone/tablet riding independently of keyboard overrides, not narrow desktops',()=>{
 const phone=detectRideDevice({userAgent:'Android 15 Mobile',primaryCoarse:true,touchPoints:4});
 const ipad=detectRideDevice({platform:'MacIntel',touchPoints:5});
 const desktop=detectRideDevice({platform:'Win32',touchPoints:10,width:430,height:760});
 assert.equal(usesLandscapeRide(phone),true);
 assert.equal(usesLandscapeRide(ipad),true);
 assert.equal(usesTouchControls('Keyboard',ipad,true),false);
 assert.equal(rideNeedsRotation(ipad,768,1024),true);
 assert.equal(rideNeedsRotation(ipad,1024,768),false);
 assert.equal(rideNeedsRotation(phone,390,840),true);
 assert.equal(rideNeedsRotation(phone,842,390,'landscape-primary'),false);
 assert.equal(rideNeedsRotation(phone,390,272,'portrait-primary'),true,'keyboard must not unlock riding');
 assert.equal(rideNeedsRotation(desktop,430,760),false);
 assert.equal(rideNeedsRotation(phone,390,390),true,'square viewport is not landscape');
});
test('install defaults to landscape without changing the protected ride start',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./public/manifest.webmanifest',repositoryFixtureUrl)));
 assert.equal(manifest.orientation,'landscape');
 assert.equal(manifest.start_url,'/play');
});
