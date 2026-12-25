import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fetchAtlasIndex} from '../../atlas/atlas-index.js';
import {isAtlasAccessExpired} from '../../atlas/atlas-access.js';
const pending=()=>new Promise(()=>{});
const actual=JSON.parse(readFileSync(new URL('./atlas/atlas-layout.json',repositoryFixtureUrl)));

test('an abort-ignoring manifest request is independently bounded and aborts transport',async()=>{
  let signal;
  await assert.rejects(fetchAtlasIndex('fixture',{timeoutMs:20,fetcher:(_,{signal:s})=>{signal=s;return pending();}}),/timed out/);
  assert.equal(signal.aborted,true);
});
test('the same deadline bounds an abort-ignoring response body; a late result cannot publish',async()=>{
  let signal,resolveBody;
  const result=fetchAtlasIndex('fixture',{timeoutMs:20,fetcher:async(_,{signal:s})=>{
    signal=s;return {status:200,ok:true,json:()=>new Promise(r=>{resolveBody=r;})};
  }});
  await assert.rejects(result,/timed out/);
  assert.equal(signal.aborted,true);
  resolveBody(actual);
  await Promise.resolve();
  const fresh=await fetchAtlasIndex('fixture',{fetcher:async()=>Response.json(actual)});
  assert.equal(fresh.places.length,106);
});
test('parent access cancellation settles stalled fetch immediately, without fallback publication',async()=>{
  const parent=new AbortController();let signal;
  const result=fetchAtlasIndex('fixture',{signal:parent.signal,timeoutMs:8000,fetcher:(_,{signal:s})=>{signal=s;return pending();}});
  parent.abort(new Error('Access stopped'));
  await assert.rejects(result,/Access stopped/);assert.equal(signal.aborted,true);
  let called=false;
  await assert.rejects(fetchAtlasIndex('fixture',{signal:parent.signal,fetcher:()=>{called=true;return pending();}}),/Access stopped/);
  assert.equal(called,false);
});
test('protected 401 remains an access error; 503 and malformed index remain ordinary failures',async()=>{
  await assert.rejects(fetchAtlasIndex('fixture',{fetcher:async()=>new Response(null,{status:401})}),isAtlasAccessExpired);
  await assert.rejects(fetchAtlasIndex('fixture',{fetcher:async()=>new Response(null,{status:503})}),/Manifest unavailable/);
  await assert.rejects(fetchAtlasIndex('fixture',{fetcher:async()=>Response.json({...actual,places:[{name:4,lat:12,lon:77}]})}),/Invalid manifest/);
});
