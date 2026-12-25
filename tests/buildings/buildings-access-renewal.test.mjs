import assert from 'node:assert/strict';
import test from 'node:test';
import {buildingsAccessHref,parseBuildingsView} from '../../src/app/buildings/access-view.ts';
import {flatScene} from '../../src/app/buildings/flat-scene.ts';

const target=(search,view)=>new URL(new URL(buildingsAccessHref(search,view),'https://local').searchParams.get('next'),'https://local');
test('building re-entry preserves only bounded map coordinates, zoom and view mode',()=>{
 const u=target('?lat=12.978&lon=77.64&span=1400&flat=1&code=private&next=https://evil.test');
 assert.equal(u.pathname,'/buildings');
 assert.deepEqual(parseBuildingsView(u.search),{lat:12.978,lon:77.64,span:1400,flat:true});
 assert.equal(u.searchParams.has('code'),false);assert.equal(u.searchParams.has('next'),false);
 assert.equal(target('?lat=999&lon=77&span=1500').search,'');
 assert.equal(target('?lat=12&lon=77&span=Infinity').searchParams.has('span'),false);
 assert.deepEqual(parseBuildingsView(target('',{lat:13,lon:77.5,span:3000,flat:true}).search),{lat:13,lon:77.5,span:3000,flat:true});
});
const tick=()=>new Promise(r=>setTimeout(r,0));
const manifest={origin:[12.9716,77.5946],bounds:[-1200,-1200,12000,12000],tileSize:1200,tiles:['0_0','0_1','1_0','1_1','4_4'].map(id=>({id,count:1})),count:5,source:'fixture',region:'Fixture'};
function fixture(){
 const names=['Path2D','ResizeObserver','devicePixelRatio','requestAnimationFrame','cancelAnimationFrame','fetch'];
 const old=names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]);
 class Path{moveTo(){}lineTo(){}closePath(){}rect(){}}
 class Observer{observe(){}disconnect(){}}
 Object.assign(globalThis,{Path2D:Path,ResizeObserver:Observer,devicePixelRatio:1,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}});
 const canvas={getContext:()=>({}),getBoundingClientRect:()=>({width:800,height:600,x:0,z:0})};
 return {canvas,restore(){for(const [n,d] of old){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}}};
}
test('flat engine latches 401 expiry, aborts in-flight work and does not retry after expiry',async()=>{
 const f=fixture(),requests=[],statuses=[];let expired=0,scene;
 globalThis.fetch=(input,opts)=>new Promise(resolve=>requests.push({input,signal:opts.signal,resolve}));
 try{
  scene=flatScene(f.canvas,manifest,s=>statuses.push(s),()=>{},()=>expired++);
  scene.viewTo({x:600,z:600,span:2000,flat:true});
  assert.equal(requests.length,3);
  requests[0].resolve(new Response(null,{status:401}));await tick();
  assert.equal(expired,1);assert.ok(requests.every(r=>r.signal.aborted));
  requests.slice(1).forEach(r=>r.resolve(new Response(null,{status:401})));await tick();
  scene.retry();scene.viewTo({x:5400,z:5400,span:2000,flat:true});await tick();
  assert.equal(requests.length,3);assert.equal(expired,1);assert.equal(statuses.at(-1).failed,0);
 }finally{scene?.destroy();f.restore();}
});
test('ordinary flat tile failures remain retryable and never trigger renewal',async()=>{
 const f=fixture(),statuses=[];let fail=true,expired=0,requests=0,scene;
 globalThis.fetch=async input=>{
  requests++;const id=new URL(input,'https://local').searchParams.get('tile');
  return fail?new Response(null,{status:503}):Response.json({id,buildings:[{id:1,type:'way',h:10,basis:'tag',rings:[[[1,1],[2,1],[2,2]]]}]});
 };
 try{
  scene=flatScene(f.canvas,manifest,s=>statuses.push(s),()=>{},()=>expired++);
  scene.viewTo({x:600,z:600,span:2000,flat:true});
  for(let i=0;i<5;i++)await tick();
  assert.ok(statuses.at(-1).failed>0);const before=requests;assert.equal(expired,0);
  fail=false;scene.retry();for(let i=0;i<5;i++)await tick();
  assert.ok(requests>before);assert.equal(statuses.at(-1).failed,0);assert.ok(statuses.at(-1).shown>0);assert.equal(expired,0);
 }finally{scene?.destroy();f.restore();}
});
