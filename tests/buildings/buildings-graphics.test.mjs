import test from 'node:test';
import assert from 'node:assert/strict';
import {flatScene} from '../../src/app/buildings/flat-scene.ts';

test('2D fallback does not mark graphics ready until a visible canvas draws and preserves a selected outline',async()=>{
 const names=['Path2D','ResizeObserver','devicePixelRatio','requestAnimationFrame','cancelAnimationFrame','fetch'];
 const old=names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]);
 let observed,visible=false,id=0,scene;
 const frames=new Map(),status=[],selected=[],strokes=[];
 const ctx={setTransform(){},fillRect(){},translate(){},scale(){},fill(){},stroke(){strokes.push(this.strokeStyle);}};
 class Path{moveTo(){}lineTo(){}closePath(){}rect(){}}
 class Observer{constructor(cb){observed=cb;}observe(){}disconnect(){}}
 Object.assign(globalThis,{Path2D:Path,ResizeObserver:Observer,devicePixelRatio:1,
  requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:n=>frames.delete(n)});
 const flush=()=>{for(const [n,f] of [...frames]){frames.delete(n);f();}};
 const m={origin:[12.9716,77.5946],bounds:[0,0,1200,1200],tileSize:1200,tiles:[{id:'0_0',count:1}],count:1,source:'fixture',region:'Fixture'};
 const feature={id:1,type:'way',h:10,basis:'tag',rings:[[[100,100],[200,100],[200,200]]]};
 globalThis.fetch=async()=>Response.json({id:'0_0',buildings:[feature]});
 const canvas={getContext:()=>ctx,getBoundingClientRect:()=>({width:visible?800:0,height:visible?600:0,x:0,y:0})};
 try{
  scene=flatScene(canvas,m,s=>status.push(s),v=>selected.push(v));
  scene.viewTo({x:150,z:150,span:500,flat:true});scene.select(feature);
  await new Promise(r=>setTimeout(r,0));flush();
  assert.equal(status.at(-1).graphics,'initializing');assert.deepEqual(selected.at(-1),feature);
  visible=true;observed();flush();
  assert.equal(status.at(-1).graphics,'ready');assert.equal(status.at(-1).shown,1);
  assert.ok(strokes.includes('#daffa9'),'same selected outline is highlighted on visible flat frame');
  scene.clear();flush();assert.equal(selected.at(-1),null);
  scene.destroy();scene.destroy();assert.equal(frames.size,0);
 }finally{scene?.destroy();for(const [n,d] of old){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}}
});
