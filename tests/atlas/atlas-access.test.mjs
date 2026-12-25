import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasAccessExpired,checkAtlasAccess,isAtlasAccessExpired,safeAtlasView,atlasFrameSrc,atlasAccessHref} from '../../atlas/atlas-access.js';
import {loadTileData} from '../../atlas/tile-data.js';
import {workerClient} from '../../atlas/tile-store.js';
const origin='https://fixture.invalid';
test('401 and followed same-origin access redirects are distinct from ordinary failures',()=>{
 assert.throws(()=>checkAtlasAccess({status:401,redirected:false},origin),AtlasAccessExpired);
 assert.throws(()=>checkAtlasAccess({status:200,redirected:true,url:origin+'/access?next=%2Fatlas'},origin),AtlasAccessExpired);
 for(const response of [{status:503},{status:404},{status:200,redirected:true,url:'https://other.invalid/access'},{status:200,redirected:true,url:origin+'/map'},{status:200,redirected:false,url:origin+'/access'}])assert.doesNotThrow(()=>checkAtlasAccess(response,origin));
});
test('map and paused film renewal and iframe URLs carry only bounded, whitelisted public view state',()=>{
 const query='lat=12.97&lon=77.6&distance=1450&mode=density&camera=street&layers=roads,evil,roads&secret=x&at=90&next=%2F%2Fevil.invalid';
 const target=new URL(new URL(atlasAccessHref('explore',query),origin).searchParams.get('next'),origin);
 assert.equal(target.pathname,'/explore');assert.deepEqual([...target.searchParams],[['lat','12.97'],['lon','77.6'],['distance','1450'],['camera','street'],['mode','density'],['layers','roads']]);
 assert.equal(atlasFrameSrc('explore',target.searchParams),'/atlas/index.html?lat=12.97&lon=77.6&distance=1450&camera=street&mode=density&layers=roads&view=explore');
 const film=new URL(new URL(atlasAccessHref('cinematic','at=77.25&code=xyz&view=evil'),origin).searchParams.get('next'),origin);
 assert.equal(film.pathname,'/cinematic');assert.equal(film.search,'?at=77.25');
 assert.equal(atlasFrameSrc('cinematic',film.searchParams),'/atlas/index.html?at=77.25');
 assert.equal(atlasFrameSrc('cinematic','at=999'),'/atlas/index.html');
 assert.equal(safeAtlasView('lat=0&lon=Infinity&camera=evil&distance=-50&next=evil','explore').size,0);
});
test('network tile loader propagates 401 separately from a 503 and retries without changing source payload',async()=>{
 const prior=globalThis.fetch,signal=new AbortController().signal,tile={id:'fixture',url:'fixture.json'};
 let status=401;
 globalThis.fetch=async()=>status===200?Response.json({elements:[]}):new Response(null,{status});
 try{
  await assert.rejects(loadTileData(tile,'fixture-62',origin,signal),isAtlasAccessExpired);
  status=503;await assert.rejects(loadTileData(tile,'fixture-62',origin,signal),e=>!isAtlasAccessExpired(e)&&/503/.test(e.message));
  status=200;assert.deepEqual((await loadTileData(tile,'fixture-62',origin,signal)).payload,{elements:[]});
 }finally{globalThis.fetch=prior;}
});
test('geometry worker client preserves the access code without classifying generic tile failures as expiry',async()=>{
 const prior=globalThis.Worker;let worker;
 globalThis.Worker=class {
  constructor(){worker=this;}
  postMessage(m){this.last=m;}
 };
 try{
  const load=workerClient(()=>{},{protectedAtlas:true}),signal=new AbortController().signal;
  const a=load({id:'x'},'v',signal);assert.equal(worker.last.protectedAtlas,true);
  worker.onmessage({data:{id:worker.last.id,error:'Map access expired',code:'atlas-access-expired'}});
  await assert.rejects(a,isAtlasAccessExpired);
  const b=load({id:'x'},'v',signal);worker.onmessage({data:{id:worker.last.id,error:'Map HTTP 503'}});
  await assert.rejects(b,e=>!isAtlasAccessExpired(e)&&/503/.test(e.message));
 }finally{globalThis.Worker=prior;}
});
test('optional protected supplemental tags report expiry, but ordinary network failure remains optional',async()=>{
 const prior=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response(null,{status:401});
  const expired=await import('../../atlas/osm-way-tags.js?access-test-expired');
  await assert.rejects(expired.loadWayTags(),isAtlasAccessExpired);
  globalThis.fetch=async()=>new Response(null,{status:503});
  const unavailable=await import('../../atlas/osm-way-tags.js?access-test-unavailable');
  assert.equal(await unavailable.loadWayTags(),null);
 }finally{globalThis.fetch=prior;}
});
