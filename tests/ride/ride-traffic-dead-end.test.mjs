import assert from 'node:assert/strict';
import test from 'node:test';
import {streetLife} from '../../src/ride/street-life.ts';

const street=(id,a,b)=>({id,kind:'residential',width:2.4,oneway:1,lanes:1,points:[[0,a],[0,b]],nodeIds:[id,id+1],widthBasis:'OSM width'});
const tile=(id,roads)=>({id,bounds:[-3,-1,3,110],roads,walk:[],structures:[],signals:[]});
function fixture({connected=true}={}){
 const a=tile('0_0',[street(1,0,60)]);
 // Short segments form a real mapped continuation out of the near view;
 // ambient spawning cannot start on these short segments themselves.
 const b=tile('0_1',Array.from({length:8},(_,i)=>street(10+i,60+i*6,66+i*6)));
 let blocked=false;
 const city={roads:new Map([['0_0',a],...(connected?[['0_1',b]]:[])]),buildings:new Map(),details:new Map(),serial:1,
  waterCoverage:()=> 'loaded',isDrivable:(x,z)=>Math.abs(x)<=1.2&&z>=0&&z<=108,
  contactDetail:(x,z)=>blocked&&z>59.2,contactMetro:()=>false,
  rideSurfaceAt:()=>({height:0}),accessExpired:false,expireAccess(){}};
 return {city,connect(on){if(on)city.roads.set('0_1',b);else city.roads.delete('0_1');city.serial++;},block(on){blocked=on;city.serial++;}};
}
const simulate=(life,seconds,z=0,visible=()=>true,y=0)=>{let last;for(let i=0;i<Math.ceil(seconds/.05);i++)last=life.draw(0,z,.05,1,true,y,'Low',visible);return last;};
async function isolated(run){
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response(null,{status:503});
 try{await run();}finally{globalThis.fetch=original;}
}

test('proved nearby terminal chain never continually spawns a blocking motor vehicle; delayed real connection restores traffic',()=>isolated(()=>{
 const f=fixture({connected:false}),life=streetLife(f.city,()=>0,{now:()=>0});
 try{
  // Before the fix the same bounded narrow road produced one stationary
  // actor at z=59 for 100+ simulated seconds with the rider behind it.
  assert.equal(simulate(life,30)[0],0);
  assert.equal(life.contact(0,59,0),null);
  f.connect(true);
  assert.equal(simulate(life,1)[0],1,'valid newly streamed exit permits ordinary traffic');
  assert.equal(life.draw(0,0,.05,1,false,0,'Low',()=>true)[0],0);
  assert.equal(life.contact(0,30,0),null,'Street life off retains its existing behavior');
 }finally{life.dispose();}
}));

test('already spawned vehicle waits visibly at a lost connection and resumes through the real adjacent lane when it returns',()=>isolated(()=>{
 const f=fixture(),life=streetLife(f.city,()=>0,{now:()=>0});
 try{
  assert.equal(life.draw(0,0,0,1,true,0,'Low',()=>true)[0],1);
  f.connect(false);
  simulate(life,20);
  assert.deepEqual(life.contact(0,59,0),[0,0]);
  // The player approaches the stopped actor; it never pops out in view
  // or stops colliding simply because an idle deadline has elapsed.
  assert.equal(simulate(life,20,55)[0],1);
  assert.deepEqual(life.contact(0,59,0),[0,0]);
  assert.equal(life.stalledNearRider,true);
  assert.equal(life.contact(0,59,5),null,'other grade does not collide');
  f.connect(true);
  simulate(life,.05,55);
  assert.ok(life.contact(0,59,0),'replan starts smoothly from existing pose');
  simulate(life,4,55);
  assert.equal(life.contact(0,59,0),null,'real connected movement clears original obstruction');
  assert.equal(life.stalledNearRider,false);
 }finally{life.dispose();}
}));

test('blocked turn preserves visible collision, retires only after continuous off-view idle, and avoids nearby respawn',()=>isolated(()=>{
 const f=fixture(),life=streetLife(f.city,()=>0,{now:()=>0});
 try{
  assert.equal(life.draw(0,0,0,1,true,0,'Low',()=>true)[0],1);
  f.block(true);
  simulate(life,20);
  assert.deepEqual(life.contact(0,59,0),[0,0]);
  simulate(life,10,55,()=>true);
  assert.equal(life.stalledNearRider,true);
  assert.equal(simulate(life,.5,55,()=>false)[0],1,'short camera absence does not remove it');
  assert.equal(simulate(life,.1,55,()=>true)[0],1,'visibility restarts off-view dwell');
  assert.equal(simulate(life,.5,55,()=>false)[0],1);
  assert.equal(simulate(life,.5,55,()=>false)[0],0,'stationary and continuously off-camera now retires');
  assert.equal(life.contact(0,59,0),null);
  assert.equal(life.stalledNearRider,false);
  assert.equal(simulate(life,10,55,()=>true)[0],0,'no new actor in proven nearby blocked chain');
  // The blocked connection is genuinely restored, permitting traffic again.
  f.block(false);
  assert.equal(simulate(life,1,0,()=>true)[0],1);
 }finally{life.dispose();}
}));

test('a coincident elevated lane is never invented as a continuation of a ground dead end',()=>isolated(()=>{
 const f=fixture({connected:false});
 f.city.roads.set('grade',{...tile('grade',[]),structures:[{id:9,kind:'road',className:'residential',width:2.4,widthBasis:'OSM width',oneway:1,lanes:1,level:1,points:[[0,60],[0,108]],nodeIds:[2,9],profile:[5,5]}]});
 const life=streetLife(f.city,()=>0,{now:()=>0});
 try{
  assert.equal(simulate(life,20)[2],1,'the grade still supports its own traffic');
  for(let z=0;z<=108;z++)assert.equal(life.contact(0,z,0),null,'no vehicle on nearby ground dead end');
  assert.ok(life.contact(0,107,5),'same-grade collision remains enabled at upper endpoint');
 }finally{life.dispose();}
}));

test('a normal red-signal stop on a connected lane does not become a dead-end retirement',()=>isolated(()=>{
 const f=fixture(),road=f.city.roads.get('0_0').roads[0];
 f.city.roads.get('0_0').signals=[{id:25,x:0,z:50,kind:'traffic_signals'}];
 f.city.nearestRoad=()=>({road,a:road.points[0],b:road.points[1]});
 const life=streetLife(f.city,()=>0,{now:()=>0});
 try{
  assert.equal(simulate(life,10,0,()=>false)[0],1);
  const contacts=Array.from({length:25},(_,i)=>life.contact(0,25+i,0)).filter(Boolean);
  assert.ok(contacts.length>0,'red signal retains a real stopped vehicle before the light');
  assert.ok(contacts.some(v=>Math.hypot(...v)<.15),'vehicle has braked at the signal');
  assert.equal(life.stalledNearRider,false);
  simulate(life,12,0,()=>true);
  assert.equal(life.contact(0,47,0),null,'green phase resumes normal traffic');
 }finally{life.dispose();}
}));

test('mapped BMTC stop still boards for its full dwell even on a nearby terminal road',async()=>{
 const old=globalThis.fetch,stop={id:'n1',kind:'bus_stop',name:'Disposable mapped curb',bmtc:true,x:5,z:80};
 globalThis.fetch=async()=>Response.json({version:1,stops:[stop]});
 const road={...street(1,0,100),kind:'primary',width:8,lanes:2};
 const city={roads:new Map([['0_0',tile('0_0',[road])]]),buildings:new Map(),details:new Map(),serial:1,
  waterCoverage:()=> 'loaded',buildingCoverage:()=> 'loaded',nearestRoad:()=>null,
  isDrivable:(x,z)=>Math.abs(x)<=4&&z>=0&&z<=100,contactDetail:()=>false,contactMetro:()=>false,
  rideSurfaceAt:()=>({height:0}),accessExpired:false,expireAccess(){}};
 const life=streetLife(city,()=>0,{now:()=>0});
 try{
  life.draw(0,20,0,4,false);
  for(let i=0;i<40&&life.busData!=='ready';i++)await new Promise(r=>setTimeout(r,2));
  assert.equal(life.busData,'ready');
  let dwelling=false;
  for(let i=0;i<1200;i++){
   const metrics=life.draw(0,20,.05,4,true,0,'Low',()=>false);
   if(metrics[3]){dwelling=true;break;}
  }
  assert.equal(dwelling,true,'actual bus reaches mapped berth');
  assert.ok(life.contact(2.5,75.59,0),'bus remains solid while serving');
  for(let i=0;i<120;i++)assert.equal(life.draw(0,20,.05,4,true,0,'Low',()=>false)[3],1,'at least six seconds of dwell retained out of view');
  assert.equal(life.stalledNearRider,false);
  for(let i=0;i<50;i++)life.draw(0,20,.05,4,true,0,'Low',()=>false);
  assert.equal(life.draw(0,20,0,4,true,0,'Low',()=>false)[3],0,'normal eight-second dwell completes');
 }finally{life.dispose();globalThis.fetch=old;}
});

test('a short multi-segment nearby cul-de-sac is rejected rather than merely moving the obstruction upstream',()=>isolated(()=>{
 const f=fixture({connected:false});
 f.city.roads.set('0_0',tile('0_0',[street(1,0,30),street(2,30,50),street(3,50,75)]));
 const life=streetLife(f.city,()=>0,{now:()=>0});
 try{assert.equal(simulate(life,30)[0],0);assert.equal(life.contact(0,74,0),null);}
 finally{life.dispose();}
}));

test('a connection that becomes blocked after departure is revalidated before entering the curve',()=>isolated(()=>{
 const f=fixture(),life=streetLife(f.city,()=>0,{now:()=>0});
 try{
  life.draw(0,0,0,1,true,0,'Low',()=>true);
  let near=false;
  for(let i=0;i<400;i++){
   life.draw(0,0,.05,1,true,0,'Low',()=>true);
   if(life.contact(0,45,0)){near=true;break;}
  }
  assert.equal(near,true,'actor approaches the already planned connection');
  f.block(true);
  simulate(life,20);
  assert.deepEqual(life.contact(0,59,0),[0,0],'actor stops rather than following stale blocked turn');
  assert.equal(life.contact(0,64,0),null);
 }finally{life.dispose();}
}));

test('converging mapped paths to a nearby terminal are not mistaken for a traffic loop',()=>isolated(()=>{
 const f=fixture({connected:false});
 const segment=(id,a,b)=>({...street(id,0,1),points:[a,b]});
 f.city.roads.set('0_0',tile('0_0',[
  segment(1,[0,0],[0,25]),segment(2,[0,25],[-4,40]),segment(3,[0,25],[4,40]),
  segment(4,[-4,40],[0,55]),segment(5,[4,40],[0,55]),segment(6,[0,55],[0,75])
 ]));
 f.city.isDrivable=()=>true; // every listed road/turn fit, but no invented edge
 const life=streetLife(f.city,()=>0,{now:()=>0});
 try{assert.equal(simulate(life,20)[0],0,'merging routes still lead only to the same nearby terminal');}
 finally{life.dispose();}
}));
