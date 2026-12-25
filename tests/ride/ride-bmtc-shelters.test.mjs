import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  classifyBmtcShelter, bmtcShelterFootprint, buildBmtcShelter, createBmtcShelterLayer,
} from '../../src/ride/bmtc-shelters.ts';

test('BMTC shelter classification does not infer a canopy from a mapped stop',()=>{
 assert.equal(classifyBmtcShelter(),'pole');
 assert.equal(classifyBmtcShelter({shelter:'unknown'}),'pole');
 assert.equal(classifyBmtcShelter({shelter:'YES'}),'open-steel');
 assert.equal(classifyBmtcShelter({shelter:true}),'open-steel');
 assert.equal(classifyBmtcShelter({design:'glazed'}),'glazed');
 assert.equal(classifyBmtcShelter({shelter:'no',design:'glazed'}),'pole');
 assert.equal(classifyBmtcShelter({shelter:false,design:'open-steel'}),'pole');
});

test('four compact, grounded recipes fit their placement envelopes and only the glazed type uses glass',()=>{
 const sizes=[];
 for(const kind of ['pole','irr-cantilever','open-steel','glazed']){
  const m=buildBmtcShelter(kind),bounds=m.opaque.boundingBox,f=bmtcShelterFootprint(kind);
  const d=bounds.getSize(new T.Vector3());
  assert.equal(!!m.glass,kind==='glazed');
  assert.ok(Math.abs(bounds.min.y)<.004,kind);
  assert.ok(d.x<=f.width+.045&&d.z<=f.depth+.07&&d.y<=f.height+.035,kind);
  assert.ok(m.opaque.attributes.position.count/3<900,kind);
  assert.ok(m.opaque.attributes.position.array.every(Number.isFinite));
  sizes.push(m.opaque.attributes.position.count);
  m.opaque.dispose();m.glass?.dispose();
 }
 assert.equal(new Set(sizes).size,4);
});

test('nearby layer uses bounded instancing, valid yaw, and no DOM signs headlessly',()=>{
 const parent=new T.Group(),layer=createBmtcShelterLayer(parent,{cap:3,labelCap:3,radius:100});
 const base={y:0,z:0,yaw:0,name:'Static stop label'};
 const items=[
  {...base,x:400,id:'far',kind:'glazed'},
  {...base,x:11,id:'near',kind:'irr-cantilever',yaw:Math.PI/2},
  {...base,x:12,id:'near-pole',kind:'pole'},
  {...base,x:18,id:'near-glass',kind:'glazed'},
  {...base,x:24,id:'outer',kind:'open-steel'},
  {...base,x:NaN,id:'invalid',kind:'open-steel'},
 ];
 assert.deepEqual(layer.update(items,9,0),{visible:3,shelters:2,poles:1,labels:0});
 assert.equal(layer.group.children.length,4);
 const m=new T.Matrix4();
 const shell=layer.group.children.find(c=>c.name==='irr-cantilever BMTC shell');
 shell.getMatrixAt(0,m);
 assert.ok(Math.abs(m.elements[12]-11)<.001&&m.elements[8]>.99);
 assert.equal(layer.update(items,20_000,0).visible,0);
 assert.ok(layer.group.children.every(c=>!c.visible));
 layer.dispose();layer.dispose();
 assert.equal(parent.children.length,0);
});

import {readFileSync as read} from 'node:fs';
import {createCityStream,eglBusStop,hudsonBusStop,readySpawn} from '../../src/ride/city-stream.ts';
import {fitStopShelter,mappedShelterKind} from '../../src/ride/bmtc-stop-placement.ts';
import {streetLife} from '../../src/ride/street-life.ts';
import {GET as roads} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('canopy footprint avoids the road and falls back to a pole if sidewalk space is tight',()=>{
 const street={a:[0,-50],b:[0,50],x:0,z:0},flat=()=>.12;
 const sheltered=fitStopShelter({x:4,z:0},street,'open-steel',(x)=>x>3.15&&x<7,flat);
 assert.ok(sheltered.x>4);
 assert.equal(sheltered.kind,'open-steel');
 assert.ok(Math.abs(Math.sin(sheltered.yaw)+1)<1e-9);
 assert.equal(fitStopShelter({x:4,z:0},street,'open-steel',(x)=>x>3.75&&x<4.25,flat).kind,'pole');
 assert.equal(fitStopShelter({x:4,z:0},street,'open-steel',()=>false,flat),null);
});

test('real EGL plates produce three road-facing shelters with simulated traffic switched off',async()=>{
 const readData=path=>new Response(read(path,'utf8'));
 const routes={'/api/ride-city':roads,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>readData('public/ride/open-water.json'),
  '/ride/bmtc.json':()=>readData('public/ride/bmtc.json')};
 const native=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 let stream,life,recovery;
 try{
  stream=await createCityStream(abort.signal);
  const spot=await readySpawn(stream,eglBusStop);
  assert.equal(spot.road,'Inner Ring Road');
  for(let i=0;i<80;i++){
   stream.update(spot.x,spot.z,0,0,true);
   if(stream.buildingCoverage(spot.x,spot.z)==='loaded'&&stream.waterCoverage()==='loaded'&&stream.details.size)break;
   await new Promise(r=>setTimeout(r,18));
  }
  assert.equal(stream.buildingCoverage(spot.x,spot.z),'loaded');
  life=streetLife(stream,()=>0);
  life.draw(spot.x,spot.z,0,8,false);
  await new Promise(r=>setTimeout(r,20));
  const [cars,walkers,,, ,stops,,shelters]=life.draw(spot.x,spot.z,0,8,false);
  assert.equal(cars,0);assert.equal(walkers,0);
  assert.equal(stops,3);assert.equal(shelters,3);
  const cluster=life.group.getObjectByName('irr-cantilever BMTC shell');
  assert.equal(cluster?.count,3);
  assert.equal(mappedShelterKind('n597363270'),'open-steel');
  assert.equal(mappedShelterKind('n2405375289'),'glazed');
  assert.equal(mappedShelterKind('n2405375288'),'open-steel');
  assert.equal(mappedShelterKind('n2406537323'),'pole');
  assert.equal(mappedShelterKind('unknown'),'pole');
  const expectedBerths=life.busBerths;
  life.dispose();life=undefined;
  // Same real city and source: a transient failure must not suppress
  // ordinary traffic or require recreating the street-life instance.
  let attempts=0,now=0;
  routes['/ride/bmtc.json']=()=>++attempts===1?new Response(null,{status:503}):readData('public/ride/bmtc.json');
  recovery=streetLife(stream,()=>0,{now:()=>now});
  recovery.draw(spot.x,spot.z,0,8,true);
  for(let i=0;i<40&&recovery.busData!=='retrying';i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(recovery.busData,'retrying');
  const [ambient,,,,,missing]=recovery.draw(spot.x,spot.z,0,8,true);
  assert.ok(ambient>0);assert.equal(missing,0);
  now=1999;recovery.draw(spot.x,spot.z,0,8,false);assert.equal(attempts,1);
  now=2000;recovery.draw(spot.x,spot.z,0,8,false);
  for(let i=0;i<40&&recovery.busData!=='ready';i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(recovery.busData,'ready');assert.equal(attempts,2);
  const [,,,,,restored,,restoredShelters]=recovery.draw(spot.x,spot.z,0,8,false);
  assert.equal(restored,3);assert.equal(restoredShelters,3);
  assert.equal(recovery.busBerths,expectedBerths);
  assert.equal(recovery.group.getObjectByName('irr-cantilever BMTC shell')?.count,3);
  now=60_000;recovery.draw(spot.x,spot.z,0,8,true);assert.equal(attempts,2);
  const hudson=await readySpawn(stream,hudsonBusStop);
  for(let i=0;i<80;i++){
   stream.update(hudson.x,hudson.z,0,0,true);
   if(stream.buildingCoverage(hudson.x,hudson.z)==='loaded'&&stream.waterCoverage()==='loaded'&&stream.details.size)break;
   await new Promise(r=>setTimeout(r,18));
  }
  recovery.draw(hudson.x,hudson.z,0,8,true);
  assert.ok(recovery.busBerths>0,'recovered data must supply actual boarding berths at Hudson Circle');
  assert.equal(attempts,2);
 }finally{recovery?.dispose();life?.dispose();stream?.dispose();abort.abort();globalThis.fetch=native;}
});
