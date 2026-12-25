import test from 'node:test';
import assert from 'node:assert/strict';
import {createRideBenchmark,buildRideBenchmarkReport} from '../../src/ride/ride-benchmark.ts';

test('benchmark records exact nearest-rank percentiles, totals, and gauge peaks',()=>{
 let clock=10;const recorder=createRideBenchmark(()=>clock);
 [10,20,30,40,100].forEach(ms=>recorder.sample('frame.interval',ms));
 recorder.count('street.requests',2);recorder.count('street.requests');recorder.gauge('roads',5);recorder.gauge('roads',3);
 clock+=15;
 assert.deepEqual(recorder.snapshot(),{elapsedMs:15,sampleLimit:4096,timings:{'frame.interval':{count:5,sampled:5,totalMs:200,p50Ms:30,p95Ms:100,maxMs:100}},counters:{'street.requests':3},gauges:{roads:{last:3,max:5}}});
});
test('benchmark bounds retained samples and ignores invalid timings',()=>{
 let clock=0;const recorder=createRideBenchmark(()=>clock);
 for(let i=1;i<=5000;i++)recorder.sample('frame',i);
 recorder.sample('frame',NaN);recorder.sample('frame',-1);
 const s=recorder.snapshot().timings.frame;
 assert.equal(s.count,5000);assert.equal(s.sampled,4096);assert.equal(s.maxMs,5000);assert.equal(s.totalMs,12502500);
 assert.equal(recorder.measure('mesh',()=>{clock+=7;return 'result';}),'result');
 assert.equal(recorder.snapshot().timings.mesh.p95Ms,7);
 clock+=1;recorder.reset();assert.deepEqual(recorder.snapshot(),{elapsedMs:0,sampleLimit:4096,timings:{},counters:{},gauges:{}});
});

test('driving metrics exclude paused frames, relocation and previous reset interval',()=>{
 const recorder=createRideBenchmark(()=>0);
 recorder.rideFrame({x:0,z:0},0,0);
 recorder.rideFrame({x:3,z:4},20,0);
 recorder.rideFrame(undefined,400,0);
 recorder.rideFrame({x:20,z:20},600,0);
 recorder.rideFrame({x:23,z:24},650,0);
 recorder.rideFrame({x:2000,z:2000},670,1);
 recorder.rideFrame({x:2003,z:2004},700,1);
 const snapshot=recorder.snapshot();
 assert.equal(snapshot.counters['ride.distanceM'],15);
 assert.equal(snapshot.counters['ride.activeMs'],100);
 assert.equal(snapshot.timings['ride.frameInterval'].count,3);
 recorder.reset();
 recorder.rideFrame({x:9000,z:9000},1000,1);
 assert.deepEqual(recorder.snapshot().counters,{});
});
test('manual report allowlists device metadata and excludes secrets and arbitrary extra fields',()=>{
 const recorder=createRideBenchmark(()=>0);recorder.sample('launch.firstRender',100);
 const report=buildRideBenchmarkReport(recorder,{
  start:'majestic',quality:'Low',street:'On',environment:'Live',handling:'balanced',controls:'Touch',
  device:'Android',viewport:{width:800,height:400,dpr:2,secret:'omit-me'},canvas:{width:800,height:400},
  cookie:'omit-me',url:'omit-me'
 });
 assert.equal(report.schema,1);assert.equal(report.source,'in-app-manual');
 assert.equal(report.metadata.quality,'Low');assert.equal(report.metrics.timings['launch.firstRender'].p95Ms,100);
 assert.ok(!JSON.stringify(report).includes('omit-me'));
});
