import test from 'node:test';
import assert from 'node:assert/strict';
import {flatScene} from '../../src/app/buildings/flat-scene.ts';
import {requestBuildingTile} from '../../src/app/buildings/tile-request.ts';
import {RideRequestTimeout} from '../../src/ride/request-deadline.ts';
import {AccessExpiredError} from '../../src/auth/client-access.ts';
const tick=()=>new Promise(r=>setTimeout(r,0));
const record={id:1,type:'way',h:10,basis:'tag',rings:[[[1,1],[2,1],[2,2]]]};
const response=id=>Response.json({id,buildings:[record]});

test('parent cancellation and request deadline are independently classified, including a stuck response body',async()=>{
 const prev=globalThis.fetch,parent=new AbortController();let child;
 globalThis.fetch=async(_url,{signal})=>{child=signal;return {ok:true,status:200,json:()=>new Promise(()=>{})};};
 try{
  const pending=requestBuildingTile('0_0',1,parent.signal,1000);
  await tick();parent.abort(new Error('obsolete view'));
  await assert.rejects(pending,/obsolete view/);assert.ok(child.aborted);
  const next=new AbortController();
  await assert.rejects(requestBuildingTile('0_0',1,next.signal,15),RideRequestTimeout);
  assert.ok(child.aborted);assert.equal(next.signal.aborted,false,'timeout does not look like a view cancellation');
 }finally{globalThis.fetch=prev;}
});
test('bounded request rejects invalid tile and HTTP failure; healthy retry returns original records',async()=>{
 const prev=globalThis.fetch,p=new AbortController();
 try{
  globalThis.fetch=async()=>new Response(null,{status:503});
  await assert.rejects(requestBuildingTile('0_0',1,p.signal),/unavailable/);
  globalThis.fetch=async()=>response('incorrect');
  await assert.rejects(requestBuildingTile('0_0',1,p.signal),/Unexpected tile/);
  globalThis.fetch=async()=>response('0_0');
  assert.deepEqual(await requestBuildingTile('0_0',1,p.signal),[record]);
 }finally{globalThis.fetch=prev;}
});
const manifest={origin:[12.9716,77.5946],bounds:[-1200,-1200,12000,12000],tileSize:1200,tiles:['0_0','4_4'].map(id=>({id,count:1})),count:2,source:'fixture',region:'Fixture'};
function fixture(){
 const names=['Path2D','ResizeObserver','devicePixelRatio','requestAnimationFrame','cancelAnimationFrame','fetch'];
 const old=names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]);
 class Path{moveTo(){}lineTo(){}closePath(){}rect(){}}
 class Observer{observe(){}disconnect(){}}
 Object.assign(globalThis,{Path2D:Path,ResizeObserver:Observer,devicePixelRatio:1,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}});
 const canvas={getContext:()=>({}),getBoundingClientRect:()=>({width:800,height:600,x:0,z:0})};
 return {canvas,restore(){for(const [n,d] of old){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}}};
}
test('flat engine A→B→A automatically replaces obsolete request, ignores late stale completion',async()=>{
 const f=fixture(),requests=[],statuses=[];let scene;
 globalThis.fetch=(input,opts)=>new Promise((resolve,reject)=>requests.push({id:new URL(input,'http://test').searchParams.get('tile'),signal:opts.signal,resolve,reject}));
 try{
  scene=flatScene(f.canvas,manifest,s=>statuses.push(s),()=>{});
  const a={x:600,z:600,span:500,flat:true},b={x:5400,z:5400,span:500,flat:true};
  scene.viewTo(a);assert.equal(requests.length,1);
  // The old transport ignores the abort until the view has already returned.
  scene.viewTo(b);scene.viewTo(a);
  assert.equal(requests[0].signal.aborted,true);
  assert.equal(requests[1].signal.aborted,true);
  for(let i=0;i<5;i++)await tick();
  assert.deepEqual(requests.map(r=>r.id),['0_0','4_4','0_0']);
  assert.equal(statuses.at(-1).failed,0);
  requests[0].resolve(Response.json({id:'0_0',buildings:[{...record,id:999}]}));
  requests[1].reject(Error('late rejection'));
  await tick();assert.equal(statuses.at(-1).shown,0);
  requests[2].resolve(response('0_0'));
  for(let i=0;i<5;i++)await tick();
  assert.equal(statuses.at(-1).shown,1);assert.equal(statuses.at(-1).failed,0);assert.equal(statuses.at(-1).loading,0);
 }finally{scene?.destroy();f.restore();}
});

test('manual retry covers late pre-click failures and retains successful in-flight data',async()=>{
 const f=fixture(),requests=[],statuses=[];let scene;
 const tiles=['0_0','1_0','0_1'].map(id=>({id,count:1}));
 globalThis.fetch=(input,opts)=>new Promise(resolve=>requests.push({id:new URL(input,'http://test').searchParams.get('tile'),signal:opts.signal,resolve}));
 try{
  scene=flatScene(f.canvas,{...manifest,tiles,count:3},s=>statuses.push(s),()=>{});
  scene.viewTo({x:1050,z:1050,span:1800,flat:true});assert.equal(requests.length,3);
  const [first,late,healthy]=requests;
  first.resolve(new Response(null,{status:503}));
  for(let i=0;i<4;i++)await tick();
  assert.equal(statuses.at(-1).failed,1);
  scene.retry();assert.equal(requests.length,4);
  assert.equal(requests[3].id,first.id);
  // Two old responses arrive after the click. A healthy response is kept;
  // an old failure may not consume the fresh attempt for that tile.
  late.resolve(new Response(null,{status:503}));
  healthy.resolve(response(healthy.id));requests[3].resolve(response(first.id));
  for(let i=0;i<5;i++)await tick();
  assert.equal(statuses.at(-1).failed,0);
  assert.equal(requests.length,5);assert.equal(requests[4].id,late.id);
  assert.equal(requests.filter(r=>r.id===healthy.id).length,1);
  requests[4].resolve(response(late.id));
  for(let i=0;i<5;i++)await tick();
  assert.equal(statuses.at(-1).readyTiles,3);
  assert.equal(statuses.at(-1).loading,0);
  assert.equal(statuses.at(-1).failed,0);
 }finally{scene?.destroy();f.restore();}
});

test('a timed-out 200 response body gets one fresh bounded attempt, without retrying other failures',async()=>{
 const old=globalThis.fetch,owner=new AbortController(),calls=[];
 try{
  globalThis.fetch=async(_input,{signal})=>{
   calls.push(signal);
   return calls.length===1?{ok:true,status:200,json:()=>new Promise(()=>{})}:response('0_0');
  };
  assert.deepEqual(await requestBuildingTile('0_0',1,owner.signal,20),[record]);
  assert.equal(calls.length,2);assert.equal(calls[0].aborted,true);assert.equal(calls[1].aborted,false);
  assert.equal(owner.signal.aborted,false);
  calls.length=0;
  globalThis.fetch=async(_input,{signal})=>{calls.push(signal);return {ok:true,status:200,json:()=>new Promise(()=>{})};};
  await assert.rejects(requestBuildingTile('0_0',1,owner.signal,15),RideRequestTimeout);
  assert.equal(calls.length,2);assert.ok(calls.every(signal=>signal.aborted));
  for(const status of [401,503]){
   calls.length=0;globalThis.fetch=async(_input,{signal})=>{calls.push(signal);return new Response(null,{status});};
   await assert.rejects(requestBuildingTile('0_0',1,owner.signal,100));
   assert.equal(calls.length,1);
  }
  calls.length=0;globalThis.fetch=async(_input,{signal})=>{calls.push(signal);return response('wrong-id');};
  await assert.rejects(requestBuildingTile('0_0',1,owner.signal,100),/Unexpected tile/);
  assert.equal(calls.length,1);
  // Access can expire while the first body is hanging. The second request
  // must surface 401 immediately rather than masking it as a tile failure.
  calls.length=0;
  globalThis.fetch=async(_input,{signal})=>{
   calls.push(signal);
   return calls.length===1?{ok:true,status:200,json:()=>new Promise(()=>{})}:new Response(null,{status:401});
  };
  await assert.rejects(requestBuildingTile('0_0',1,owner.signal,20),AccessExpiredError);
  assert.equal(calls.length,2);
 }finally{globalThis.fetch=old;}
});
test('view cancellation during a timed-out tile retry never publishes or starts a third request',async()=>{
 const old=globalThis.fetch,owner=new AbortController(),calls=[];
 let started;const secondStarted=new Promise(resolve=>started=resolve);
 try{
  globalThis.fetch=async(_input,{signal})=>{calls.push(signal);if(calls.length===2)started();return {ok:true,status:200,json:()=>new Promise(()=>{})};};
  const result=requestBuildingTile('0_0',1,owner.signal,50);
  const rejection=assert.rejects(result,/obsolete/);
  await secondStarted;
  assert.equal(calls.length,2);
  owner.abort(Error('obsolete'));
  await rejection;assert.equal(calls.length,2);assert.ok(calls.every(signal=>signal.aborted));
 }finally{globalThis.fetch=old;}
});
