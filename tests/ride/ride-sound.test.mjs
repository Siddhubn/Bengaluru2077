import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRideSound,rideSoundMix} from '../../src/ride/sound.ts';

const pose=(patch={})=>({rpm:1200,speed:0,rideSurface:'road',grounded:true,reversing:false,brakePressure:0,tireSlip:0,...patch});
test('sound mix responds to RPM, throttle, speed, grip, surface and cover',()=>{
 const idle=rideSoundMix(pose(),0,0,false,true);
 assert.equal(idle.engineHz,20);assert.equal(idle.roadG,0);assert.equal(idle.rainG,0);assert.equal(idle.windG,0);
 const road=rideSoundMix(pose({speed:18,rpm:4000}),.9,.7,false,true);
 const ground=rideSoundMix(pose({speed:18,rpm:4000,rideSurface:'ground',brakePressure:1,tireSlip:.7}),.9,.7,true,false);
 assert.ok(road.engineHz>idle.engineHz&&road.engineG>idle.engineG&&road.motorHz>idle.motorHz);
 assert.ok(ground.roadG>road.roadG&&ground.roadHz<road.roadHz&&ground.brakeG>road.brakeG);
 assert.ok(ground.rainG<road.rainG&&ground.windG<road.windG&&ground.cityG===0);
 const reverse=rideSoundMix(pose({speed:1,reversing:true}),0,0,false,false);
 assert.ok(reverse.engineG<idle.engineG&&reverse.roadG>0);
 assert.equal(rideSoundMix(pose({speed:12,grounded:false,brakePressure:1}),0,0,false,false).brakeG,0);
});
test('Web Audio is opt-in and gates foreground, pause, mute and teardown',async()=>{
 const contexts=[],params=[],changes=[];
 class Param{constructor(){this.value=0;this.targets=[];params.push(this);}setTargetAtTime(v){this.targets.push(v);}cancelScheduledValues(){}setValueAtTime(){}exponentialRampToValueAtTime(){}}
 class Node{constructor(){for(const field of ['gain','frequency','Q','threshold','knee','ratio'])this[field]=new Param();}connect(){return this;}disconnect(){}setPeriodicWave(){}start(){}stop(){}}
 class Context{
  constructor(){this.state='suspended';this.sampleRate=20;this.destination=new Node();this.currentTime=1;contexts.push(this);}
  resume(){this.state='running';return Promise.resolve();}
  suspend(){this.state='suspended';return Promise.resolve();}
  close(){this.state='closed';return Promise.resolve();}
  createDynamicsCompressor(){return new Node();}
  createGain(){return new Node();}
  createBiquadFilter(){return new Node();}
  createPeriodicWave(){}
  createOscillator(){return new Node();}
  createBuffer(channels,length){const data=Array.from({length:channels},()=>new Float32Array(length));return {getChannelData:i=>data[i]};}
  createBufferSource(){return new Node();}
 }
 globalThis.window={AudioContext:Context};
 try{
  const sound=createRideSound(value=>changes.push(value),()=>assert.fail('unexpected fallback'));
  sound.update(0,pose(),0,0,false,false,false);
  assert.equal(contexts.length,0);
  await sound.toggle();
  const master=params.find(p=>p.targets.includes(.63));
  assert.ok(master);
  sound.setVisible(false);assert.equal(master.targets.at(-1),0);
  sound.setVisible(true);assert.equal(master.targets.at(-1),.63);
  sound.update(100,pose(),0,0,false,false,true);assert.equal(master.targets.at(-1),0);
  sound.update(150,pose(),0,0,false,false,false);assert.equal(master.targets.at(-1),.63);
  await sound.toggle();assert.equal(master.targets.at(-1),0);
  assert.deepEqual(changes,[true,false]);
  sound.dispose();assert.equal(contexts[0].state,'closed');
 }finally{delete globalThis.window;}
});
test('unsupported audio catches failure and signals its nonblocking fallback',async()=>{
 globalThis.window={};
 try{
  let active=true,failed=false;
  const sound=createRideSound(v=>{active=v;},()=>{failed=true;});
  await sound.toggle();
  assert.equal(active,false);assert.equal(failed,true);
  sound.dispose();
 }finally{delete globalThis.window;}
});
