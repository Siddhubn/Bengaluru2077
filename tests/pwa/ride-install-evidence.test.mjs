import test from 'node:test';
import assert from 'node:assert/strict';
import {observeInstallEvidence} from '../../src/pwa/install-evidence.ts';
function fixture({remembered=true,standalone=false,relatedApps}={}){
 const target=new EventTarget();let marker=remembered,installed,deferred=null;
 const tracker=observeInstallEvidence({target,installedMode:()=>standalone,remembered:()=>marker,remember:value=>{marker=value},setInstalled:value=>{installed=value},setPrompt:value=>{deferred=value},relatedApps});
 function eligible(){const event=new Event('beforeinstallprompt',{cancelable:true});let called=0;Object.assign(event,{prompt:async()=>{called++},userChoice:Promise.resolve({outcome:'accepted'})});target.dispatchEvent(event);return {event,called:()=>called}}
 return {tracker,target,eligible,state:()=>({marker,installed,deferred})};
}
test('retained installed marker yields to fresh native eligibility after uninstall',async()=>{
 const f=fixture();assert.deepEqual(f.state(),{marker:true,installed:true,deferred:null});const p=f.eligible();assert.equal(p.event.defaultPrevented,true);
 assert.deepEqual(f.state(),{marker:false,installed:false,deferred:p.event});f.tracker.sync();assert.equal(f.state().installed,false);
 await f.state().deferred.prompt();assert.equal(p.called(),1);f.target.dispatchEvent(new Event('appinstalled'));
 assert.deepEqual(f.state(),{marker:true,installed:true,deferred:null});f.tracker.dispose();
});
test('genuine standalone mode suppresses installs even if eligibility event arrives',()=>{
 const f=fixture({standalone:true,remembered:false});f.eligible();assert.deepEqual(f.state(),{marker:true,installed:true,deferred:null});f.tracker.dispose();
});
test('late related-app result cannot restore a stale marker after fresh eligibility',async()=>{
 let resolve;const f=fixture({relatedApps:()=>new Promise(r=>{resolve=r})});const p=f.eligible();resolve([{platform:'webapp'}]);await Promise.resolve();
 assert.deepEqual(f.state(),{marker:false,installed:false,deferred:p.event});f.tracker.dispose();
});
test('related-app detection suppresses installs; empty results alone do not imply uninstall',async()=>{
 const installed=fixture({remembered:false,relatedApps:async()=>[{platform:'webapp'}]});await Promise.resolve();assert.deepEqual(installed.state(),{marker:true,installed:true,deferred:null});installed.tracker.dispose();
 const remembered=fixture({relatedApps:async()=>[]});await Promise.resolve();assert.deepEqual(remembered.state(),{marker:true,installed:true,deferred:null});remembered.tracker.dispose();
});
test('disposed observer cannot write stale markers',async()=>{
 let resolve;const f=fixture({remembered:false,relatedApps:()=>new Promise(r=>{resolve=r})});f.tracker.dispose();resolve([{platform:'webapp'}]);await Promise.resolve();f.eligible();assert.deepEqual(f.state(),{marker:false,installed:false,deferred:null});
});
