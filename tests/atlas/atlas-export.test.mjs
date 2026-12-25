import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAtlasExport,createAttributedAtlasPng,encodeAtlasPng} from '../../atlas/atlas-export.js';

test('export waits for an actual render and re-waits after context restoration',async()=>{
 let state,downloads=0,captures=0;
 const exportState=createAtlasExport(next=>state=next);
 const capture=()=>{captures++;return new Blob(['png']);},download=()=>downloads++;
 assert.equal(state.disabled,true);assert.equal(await exportState.save(capture,download),false);assert.equal(captures,0);
 exportState.rendered();assert.equal(state.disabled,false);
 assert.equal(await exportState.save(capture,download),true);assert.equal(downloads,1);
 assert.match(state.message,/download requested/i);
 exportState.unavailable('Graphics context lost.');assert.equal(state.disabled,true);
 exportState.loading('Restored; waiting for a rendered frame.');assert.equal(state.disabled,true);
 assert.equal(await exportState.save(capture,download),false);assert.equal(downloads,1);
 exportState.rendered();assert.equal(state.disabled,false);
});
test('null blobs and canvas failures give feedback and do not leave the button busy',async()=>{
 let state,downloads=0;
 const exporter=createAtlasExport(next=>state=next);exporter.rendered();
 assert.equal(await exporter.save(()=>null,()=>downloads++),false);
 assert.equal(state.disabled,false);assert.match(state.message,/could not export/i);
 exporter.rendered();assert.match(state.message,/could not export/i);
 assert.equal(await exporter.save(()=>{throw Error('canvas error');},()=>downloads++),false);
 assert.equal(downloads,0);assert.equal(state.disabled,false);
 assert.equal(await exporter.save(()=>new Blob(['png']),()=>{throw Error('download error');}),false);
 assert.match(state.message,/could not export/i);
 await assert.rejects(encodeAtlasPng({toBlob(cb){cb(null)}}),/Image unavailable/);
 await assert.rejects(encodeAtlasPng({toBlob(){throw Error('tainted')}}),/tainted/);
});
test('losing the context cancels a pending image and fresh render permits a new one',async()=>{
 let state,downloads=0,resolve;
 const exporter=createAtlasExport(next=>state=next);exporter.rendered();
 const task=exporter.save(()=>new Promise(done=>resolve=done),()=>downloads++);
 assert.equal(state.disabled,true);assert.equal(await exporter.save(()=>new Blob(['duplicate']),()=>downloads++),false);
 exporter.unavailable('Context lost');exporter.loading('Restoring');exporter.rendered();
 resolve(new Blob(['old image']));assert.equal(await task,false);assert.equal(downloads,0);
 assert.equal(state.disabled,false);
 assert.equal(await exporter.save(()=>new Blob(['new image']),()=>downloads++),true);assert.equal(downloads,1);
});
test('captured image includes mode, OSM contributors, and elevation attribution and restores scenario visibility',async()=>{
 const text=[],scenarioMesh={visible:true},source={width:1000,height:720};
 const canvas={getContext:()=>({drawImage(s){assert.equal(s,source)},fillRect(){},
   fillText(s){text.push(s)},measureText(s){return {width:s.length*7}}}),toBlob(cb,kind){assert.equal(kind,'image/png');cb(new Blob(['png']))}};
 const args={render:()=>assert.equal(scenarioMesh.visible,false),source,scenarioMesh,mode:'natural',signal:false,
   location:{lat:12.97,lon:77.59},elevation:{attribution:'Copernicus elevation source'},createCanvas:()=>canvas};
 assert.ok((await createAttributedAtlasPng(args)).size);assert.ok(scenarioMesh.visible);
 assert.equal(canvas.width,source.width);assert.equal(canvas.height,source.height);
 assert.ok(text.some(s=>s.includes('NATURAL')));assert.ok(text.some(s=>s.includes('© OpenStreetMap contributors')));assert.ok(text.some(s=>s.includes('Copernicus')));
 await assert.rejects(createAttributedAtlasPng({...args,render(){throw Error('context lost')}}),/context lost/);
 assert.ok(scenarioMesh.visible);
 await assert.rejects(createAttributedAtlasPng({...args,createCanvas:()=>({getContext:()=>null})}),/canvas unavailable/);
 assert.ok(scenarioMesh.visible);
});
test('canonical static markup starts both exports disabled with live descriptions',()=>{
 const html=readFileSync(new URL('./atlas/index.html',repositoryFixtureUrl),'utf8');
 assert.match(html,/<button id="postcard"[^>]*disabled[^>]*aria-describedby="postcard-export-status"/);
 assert.match(html,/<button id="signal-frame"[^>]*disabled[^>]*aria-describedby="signal-export-status"/);
 for(const name of ['postcard-export-status','signal-export-status'])assert.match(html,new RegExp('id="'+name+'"[^>]*role="status"'));
});
