import assert from 'node:assert/strict';
import test from 'node:test';
import {cockpitEntry,cockpitEscapeAction,preserveChangedCockpitFocus} from '../../src/ride/cockpit-panel-focus.ts';
test('ordinary cockpit panels have distinct focus entry controls',()=>{
 assert.deepEqual(cockpitEntry,{setup:'ride-setup-close',details:'ride-details-close',tools:'ride-tools-first'});
 assert.equal(new Set(Object.values(cockpitEntry)).size,3);
});
test('Escape preserves native controls, consumed events, IME and held repeats',()=>{
 assert.equal(cockpitEscapeAction(true,false,false,false),'leave-native');
 assert.equal(cockpitEscapeAction(false,false,false,false),'close');
 for(const native of [true,false]){
  assert.equal(cockpitEscapeAction(native,true,false,false),'ignore');
  assert.equal(cockpitEscapeAction(native,false,true,false),'ignore');
  assert.equal(cockpitEscapeAction(native,false,false,true),'ignore');
 }
});

test('deferred panel return never steals newly chosen visible focus',()=>{
 const oldElement=globalThis.HTMLElement,oldStyle=globalThis.getComputedStyle;
 class ElementFixture {
  constructor({connected=true,hidden=false,disabled=false}={}){this.isConnected=connected;this.hidden=hidden;this.disabled=disabled;}
  closest(){return this.hidden?this:null;}
  matches(){return this.disabled;}
  getClientRects(){return this.hidden?[]:[{}];}
 }
 globalThis.HTMLElement=ElementFixture;
 globalThis.getComputedStyle=()=>({visibility:'visible'});
 try{
  const source=new ElementFixture(),body=new ElementFixture(),next=new ElementFixture();
  assert.equal(preserveChangedCockpitFocus(source,next,body),true);
  assert.equal(preserveChangedCockpitFocus(source,body,body),false);
  assert.equal(preserveChangedCockpitFocus(source,source,body),false);
  assert.equal(preserveChangedCockpitFocus(source,new ElementFixture({connected:false}),body),false);
  assert.equal(preserveChangedCockpitFocus(source,new ElementFixture({hidden:true}),body),false);
  assert.equal(preserveChangedCockpitFocus(source,new ElementFixture({disabled:true}),body),false);
  assert.equal(preserveChangedCockpitFocus(source,null,body),false);
 }finally{
  if(oldElement===undefined)delete globalThis.HTMLElement;else globalThis.HTMLElement=oldElement;
  if(oldStyle===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=oldStyle;
 }
});
