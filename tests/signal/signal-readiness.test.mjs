import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../atlas/three.module.js';
import {CHAPTERS,DURATION,createCitySignal,sampleShot} from '../../atlas/signal.js';
import {createAtlasExport} from '../../atlas/atlas-export.js';

function fixture(t,{reduced=false,loaded=['central','network']}={}){
 class Element{
  constructor(){this.attrs=new Map();this.children=[];this.textContent='';this.hidden=false;this.value='0';}
  setAttribute(k,v){this.attrs.set(k,v);}
  getAttribute(k){return this.attrs.get(k);}
  append(b){this.children.push(b);}
  focus(){}
 }
 const before=globalThis.document,nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
 const root={dataset:{signal:'ready'},style:{setProperty(){}}};
 globalThis.document={body:root,getElementById:el,createElement:()=>new Element(),querySelector:()=>new Element(),addEventListener(){}};
 t.after(()=>{globalThis.document=before;});
 const ready=new Set(loaded),errors=new Set(),requests=[],retries=[];
 const camera=new T.PerspectiveCamera(),orbit={target:new T.Vector3(),enabled:true};
 const shared=Object.fromEntries(['uSignal','uSignalPhase','uSignalRadius','uSignalXray','uSignalGrain'].map(k=>[k,{value:0}]));
 shared.uSignalOrigin={value:new T.Vector2()};
 let exportState;const images=createAtlasExport(s=>exportState=s);
 const signal=createCitySignal({camera,orbit,shared,request:ids=>requests.push(ids),ready:id=>ready.has(id),failed:id=>errors.has(id),retry:id=>{retries.push(id);errors.delete(id);},
  invalidate:()=>images.loading(),reset:()=>{},guard:p=>p,overlay:()=>{},canPlay:()=>true,reduced});
 // Model the renderer hand-off: the controller cannot enable export until the
 // destination is ready AND the proposed frame has actually been drawn.
 const tick=now=>{
  const state=signal.tick(now);
  if(state?.waiting){state.failed?images.unavailable('Retry sector'):images.loading();}
  else if(state?.refresh)images.rendered();
  return state;
 };
 const click=id=>el(id).onclick(),chapter=i=>el('signal-chapters').children[i].onclick();
 const seek=value=>{el('signal-time').value=String(value);el('signal-time').oninput({target:el('signal-time')});};
 return {signal,ready,errors,requests,retries,camera,orbit,root,el,click,chapter,seek,tick,images,exportState:()=>exportState};
}
const close=(a,b)=>Math.abs(a-b)<1e-7;
const positionMatches=(actual,expected)=>assert.ok(actual.distanceTo(expected)<1e-6);

test('continuous chapter crossing waits before committing time/camera, retries destination and resumes without catching up',t=>{
 const f=fixture(t);f.signal.enter(false);f.seek(19.9);f.tick(1);
 const last=f.camera.position.clone();assert.equal(f.el('signal-sector').textContent,'Reconstruction');assert.equal(f.exportState().disabled,false);
 f.click('signal-play');f.tick(2);
 const wait=f.tick(2.3);
 assert.equal(wait.waiting,true);assert.equal(wait.refresh,false);assert.ok(close(f.signal.time,19.9));assert.ok(close(f.signal.selectedTime,20.2));
 assert.equal(f.requests.at(-1)[0],'whitefield');positionMatches(f.camera.position,last);
 assert.equal(f.el('signal-sector').textContent,'Reconstruction');assert.match(f.el('signal-state').textContent,/Loading mapped sector.*Innovation/);
 assert.equal(f.el('signal-time').value,'19.90');assert.equal(f.exportState().disabled,true);
 f.errors.add('whitefield');assert.equal(f.tick(50).failed,true);assert.equal(f.el('signal-retry').hidden,false);
 f.click('signal-retry');assert.deepEqual(f.retries,['whitefield']);
 assert.equal(f.tick(60).waiting,true);assert.ok(close(f.signal.time,19.9));assert.equal(f.exportState().disabled,true);
 f.ready.add('whitefield');const good=f.tick(100);
 assert.equal(good.waiting,false);assert.ok(close(f.signal.time,20.2));assert.equal(good.exportWaiting,false);
 positionMatches(f.camera.position,sampleShot(20.2,{jump:false}).position);
 assert.equal(f.el('signal-sector').textContent,'Innovation District');assert.equal(f.exportState().disabled,false);
 f.tick(100.2);assert.ok(close(f.signal.time,20.4));
});

test('chapter and timeline seeks request direct frames, preserve last good frame while waiting, and do not jump back on resume',t=>{
 const f=fixture(t);f.signal.enter(true);f.tick(1);const prior=f.camera.position.clone();
 f.chapter(2);assert.ok(close(f.signal.selectedTime,20.02));assert.equal(f.el('signal-time').value,'20.02');
 f.tick(2);positionMatches(f.camera.position,prior);assert.equal(f.exportState().disabled,true);
 f.ready.add('whitefield');f.tick(3);positionMatches(f.camera.position,sampleShot(20.02,{jump:true}).position);
 assert.equal(f.el('signal-sector').textContent,'Innovation District');
 f.tick(3.2);positionMatches(f.camera.position,sampleShot(20.22,{jump:true}).position);
 assert.ok(f.camera.position.distanceTo(sampleShot(20.22,{jump:false}).position)>10000);
 f.seek(8.02);assert.equal(f.signal.playing,false);assert.equal(f.exportState().disabled,true);
 f.tick(4);positionMatches(f.camera.position,sampleShot(8.02,{jump:true}).position);
 assert.equal(f.el('signal-sector').textContent,'Reconstruction');assert.equal(f.el('signal-state').textContent,'Paused');
 f.chapter(4);f.tick(5);assert.match(f.el('signal-state').textContent,/Metro X-Ray/);
 f.chapter(6);f.tick(6);assert.match(f.el('signal-state').textContent,/Lakes and Green Spaces/);
 f.errors.add('ulsoor');f.tick(7);f.click('signal-retry');assert.equal(f.retries.at(-1),'ulsoor');
 f.ready.add('ulsoor');f.tick(8);positionMatches(f.camera.position,sampleShot(72.02,{jump:true}).position);
 assert.equal(f.el('signal-sector').textContent,'Lakes and Green Spaces');
 f.click('signal-prev');f.tick(9);positionMatches(f.camera.position,sampleShot(60.02,{jump:true}).position);
 assert.equal(f.el('signal-sector').textContent,'Connected Bengaluru');
});

test('reduced-motion next still and end replay stay direct, even while another selected chapter is waiting',t=>{
 const f=fixture(t,{reduced:true});f.signal.enter(true);f.tick(1);
 assert.equal(f.signal.playing,false);assert.equal(f.signal.time,5);
 f.click('signal-play');f.tick(2);assert.ok(close(f.signal.time,8.1));
 f.click('signal-play');f.tick(3);assert.ok(close(f.signal.selectedTime,20.1));assert.equal(f.signal.time,8.1);
 f.click('signal-play');f.tick(4);assert.ok(close(f.signal.time,35.1));positionMatches(f.camera.position,sampleShot(35.1,{jump:true}).position);
 f.ready.add('ulsoor');f.chapter(4);f.tick(5);assert.equal(f.signal.time,51);positionMatches(f.camera.position,sampleShot(51,{jump:true}).position);
 f.seek(DURATION);f.tick(6);assert.equal(f.el('signal-play').textContent,'Replay');assert.equal(f.el('signal-state').textContent,'Sequence complete');
 f.click('signal-play');f.tick(7);assert.equal(f.signal.time,0);assert.equal(f.el('signal-sector').textContent,'Acquisition');assert.equal(f.el('signal-state').textContent,'Paused');
});

test('all nine chapters play the full 125 seconds with natural transition camera, end pause and normal replay',t=>{
 const f=fixture(t,{loaded:CHAPTERS.map(chapter=>chapter.tile)});f.signal.enter(true);
 const chapters=new Set();for(let i=0;i<=500;i++){
  const frame=f.tick(i/4);
  assert.equal(frame.waiting,false);
  if(frame.refresh){chapters.add(frame.i);positionMatches(f.camera.position,sampleShot(f.signal.time,{jump:frame.i===0}).position);}
 }
 assert.equal(f.signal.time,DURATION);assert.equal(f.signal.playing,false);assert.equal(chapters.size,9);
 assert.equal(f.el('signal-clock').textContent,'2:05 / 2:05');assert.equal(f.el('signal-state').textContent,'Sequence complete');
 assert.equal(f.exportState().disabled,false);
 f.click('signal-play');f.tick(200);assert.equal(f.signal.time,0);assert.equal(f.signal.playing,true);
});

test('a sub-second boundary never rounds the visible timeline into the next chapter',t=>{
 const f=fixture(t);f.signal.enter(false);f.seek(19.999);f.tick(1);
 assert.equal(f.el('signal-sector').textContent,'Reconstruction');
 assert.equal(f.el('signal-time').value,'19.99');
 f.click('signal-play');f.tick(2);assert.equal(f.tick(2.1).waiting,true);
 assert.equal(f.el('signal-time').value,'19.99');assert.equal(f.signal.time,19.999);
});
