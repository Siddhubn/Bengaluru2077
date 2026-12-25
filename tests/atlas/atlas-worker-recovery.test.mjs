import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {GeometryWorkerError,workerClient} from '../../atlas/tile-store.js';

function fixture(t){
  const previous=globalThis.Worker,workers=[];
  let refuse=false;
  globalThis.Worker=class {
    constructor(){
      if(refuse)throw new Error('Worker blocked');
      workers.push(this);this.messages=[];this.terminated=0;
    }
    postMessage(message){if(this.throwPost)throw new Error('Worker post failed');this.messages.push(message);}
    terminate(){this.terminated++;}
    respond(out){this.onmessage({data:out});}
  };
  t.after(()=>{globalThis.Worker=previous;});
  return {workers,refuse:value=>{refuse=value;}};
}
const tile={id:'central'},errors=GeometryWorkerError;
const listeners=controller=>getEventListeners(controller.signal,'abort').length;

test('fatal worker failure settles all pending jobs, removes abort listeners, and ignores old generation messages',async t=>{
  const {workers}=fixture(t),effects=[];
  const load=workerClient((...args)=>effects.push(args),{protectedAtlas:true});
  const a=new AbortController(),b=new AbortController(),first=workers[0];
  const one=load(tile,'v',a.signal),two=load({id:'network'},'v',b.signal);
  const oldMessage=first.onmessage,oldError=first.onerror;
  assert.equal(listeners(a),1);assert.equal(listeners(b),1);
  const rejected=Promise.all([assert.rejects(one,errors),assert.rejects(two,errors)]);
  oldError();await rejected;
  assert.equal(first.terminated,1);assert.equal(listeners(a),0);assert.equal(listeners(b),0);
  a.abort();b.abort();assert.equal(first.messages.length,2);
  await assert.rejects(load(tile,'v',new AbortController().signal),errors);
  assert.equal(workers.length,1,'no implicit restart');
  assert.equal(load.restart(),true);assert.equal(load.unavailable(),false);
  assert.equal(load.restart(),true);assert.equal(workers.length,2);
  const current=workers[1],c=new AbortController(),retry=load(tile,'v',c.signal,'high');
  const id=current.messages[0].id;
  assert.equal(current.messages[0].protectedAtlas,true);assert.equal(current.messages[0].priority,'high');
  oldMessage({data:{id,error:'stale response'}});
  oldMessage({data:{type:'effects',tile:'central',effects:{old:true}}});
  oldError();assert.equal(current.terminated,0);assert.deepEqual(effects,[]);
  current.respond({id,geom:'fresh'});assert.equal((await retry).geom,'fresh');
  assert.equal(listeners(c),0);
  current.respond({type:'effects',tile:'central',effects:{fresh:true}});assert.deepEqual(effects,[['central',{fresh:true}]]);
});

test('startup and replacement constructor failures require explicit retry without blocking a later healthy worker',async t=>{
  const f=fixture(t);f.refuse(true);
  const load=workerClient(),a=new AbortController();
  assert.equal(load.unavailable(),true);
  await assert.rejects(load(tile,'v',a.signal),errors);assert.equal(listeners(a),0);
  assert.equal(load.restart(),false);
  f.refuse(false);assert.equal(load.restart(),true);
  const first=f.workers[0],p=load(tile,'v',a.signal);
  const rejected=assert.rejects(p,errors);first.onmessageerror();await rejected;
  f.refuse(true);assert.equal(load.restart(),false);assert.equal(first.terminated,1);
  f.refuse(false);assert.equal(load.restart(),true);
  const second=f.workers[1],retry=load(tile,'v',a.signal);
  second.respond({id:second.messages[0].id,geom:'ok'});assert.equal((await retry).geom,'ok');
});

test('normal cancellation stays scoped to the job, healthy Retry keeps the worker, and canceled responses cannot revive jobs',async t=>{
  const {workers}=fixture(t),load=workerClient(),worker=workers[0];
  const a=new AbortController(),b=new AbortController(),one=load(tile,'v',a.signal),two=load(tile,'v',b.signal);
  const [first,second]=worker.messages;
  assert.equal(load.restart(),true);assert.equal(workers.length,1);
  const reason=new Error('canceled');const rejected=assert.rejects(one,e=>e===reason);a.abort(reason);await rejected;
  assert.deepEqual(worker.messages[2],{type:'cancel',id:first.id});assert.equal(listeners(a),0);
  worker.respond({id:first.id,error:'stale'});worker.respond({id:second.id,geom:'ok'});
  assert.equal((await two).geom,'ok');assert.equal(listeners(b),0);assert.equal(worker.terminated,0);
  await assert.rejects(load(tile,'v',a.signal),e=>e===reason);assert.equal(worker.messages.length,3);
});

test('postMessage failures retire once and clean all jobs, including a failed cancellation post',async t=>{
  const {workers}=fixture(t),load=workerClient(),a=new AbortController(),b=new AbortController();
  const one=load(tile,'v',a.signal),first=workers[0];first.throwPost=true;
  const two=load(tile,'v',b.signal);
  await Promise.all([assert.rejects(one,errors),assert.rejects(two,errors)]);
  assert.equal(first.terminated,1);assert.equal(listeners(a),0);assert.equal(listeners(b),0);
  load.restart();const second=workers[1],three=load(tile,'v',a.signal),four=load(tile,'v',b.signal);
  second.throwPost=true;const canceled=new Error('canceled');
  const finished=Promise.all([assert.rejects(three,e=>e===canceled),assert.rejects(four,errors)]);
  a.abort(canceled);await finished;
  assert.equal(second.terminated,1);assert.equal(listeners(a),0);assert.equal(listeners(b),0);
});
