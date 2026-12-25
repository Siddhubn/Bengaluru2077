import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(p)=>JSON.parse(readFileSync(new URL(p,repositoryFixtureUrl),'utf8'));
const data=read('./public/ride/bmtc.json');
const city=read('./src/ride/city-boundary.json');
test('bus map uses the game city snapshot and includes genuine mapped stops',()=>{
 const ids=new Set(data.stops.map(s=>s.id));
 assert.ok(data.stops.length>1000);
 assert.equal(ids.size,data.stops.length);
 assert.equal(data.source.sha256,city.sourceSha256);
 assert.equal(data.source.boundaryRelation,city.relation);
 assert.equal(data.source.license,'ODbL-1.0');
 assert.ok(data.stops.every(s=>/^[nw][1-9]\d*$/.test(s.id)&&s.name&&[s.x,s.z].every(Number.isFinite)&&typeof s.bmtc==='boolean'));
});
test('published route references resolve to grounded stops and intact line segments',()=>{
 const ids=new Map(data.stops.map(s=>[s.id,s]));
 assert.ok(data.routes.length>0);
 for(const r of data.routes){
  assert.match(r.id,/^r[1-9]\d*$/);
  assert.ok(new Set(r.stops).size>=2 && r.stops.every(s=>ids.get(s)?.bmtc));
  assert.ok(r.paths.length && r.paths.every(p=>p.length>1&&p.every(x=>x.length===2&&x.every(Number.isFinite))));
 }
});
