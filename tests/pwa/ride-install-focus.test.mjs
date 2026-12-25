import assert from 'node:assert/strict';
import test from 'node:test';
import {schedulePopupFocus} from '../../src/pwa/install-focus.ts';

function fixture(){
 const body={name:'body',connected:true},original={name:'old',connected:true},replacement={name:'new',connected:true},other={name:'other',connected:true};
 let active=body,trigger=original,available=true,id=0,done=0;
 const frames=new Map(),focused=[];
 const cancel=schedulePopupFocus({source:original,trigger:()=>trigger,available:()=>available,active:()=>active,body,
  focus:(...targets)=>{const target=targets.find(t=>t?.connected);if(target){active=target;focused.push(target.name);return true}return false},
  schedule:fn=>{frames.set(++id,fn);return id},cancel:key=>frames.delete(key),done:()=>done++});
 const tick=()=>{const current=[...frames.values()];frames.clear();current.forEach(fn=>fn())};
 return {original,replacement,other,body,focused,tick,cancel,remount:()=>{original.connected=false;trigger=replacement;active=body},move:to=>{active=to},block:()=>available=false,get active(){return active},get done(){return done}};
}
test('native install trigger remount recovers visible focus after prior success',()=>{
 const f=fixture();f.tick();assert.equal(f.active,f.original);
 f.remount();f.tick();assert.equal(f.active,f.replacement);
 f.tick();assert.equal(f.done,1);f.tick();assert.equal(f.focused.length,3);
});
test('removed opener is resolved against the current trigger, never stale DOM',()=>{
 const f=fixture();f.remount();f.tick();assert.equal(f.active,f.replacement);
});
test('pending focus never steals from another user-focused control or new owner',()=>{
 const f=fixture();f.tick();f.move(f.other);f.tick();assert.equal(f.active,f.other);assert.equal(f.done,1);
 const blocked=fixture();blocked.block();blocked.tick();assert.equal(blocked.active,blocked.body);assert.equal(blocked.done,1);
});
test('unmount or effect replacement cancels the queued restoration',()=>{
 const f=fixture();f.cancel();f.tick();assert.equal(f.active,f.body);assert.equal(f.focused.length,0);
});
