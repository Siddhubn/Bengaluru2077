import test from 'node:test';
import assert from 'node:assert/strict';
import {createRideBenchmark} from './src/ride/ride-benchmark.ts';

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
