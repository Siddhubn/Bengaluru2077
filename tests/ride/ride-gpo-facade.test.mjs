import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tsImport} from 'tsx/esm/api';
const {gpoId,gpoFront,gpoRenderRing,gpoRenderHeights,buildGpoFacade}=await tsImport('./src/ride/gpo-facade.ts',repositoryFixtureUrl);
const {coversSurfaceStreet}=await tsImport('./src/ride/streetscape.ts',repositoryFixtureUrl);
const w=JSON.parse(readFileSync(new URL('./public/ride/world.json',repositoryFixtureUrl)));
const west=JSON.parse(readFileSync(new URL('./public/ride/world-west.json',repositoryFixtureUrl)));
const shell=w.buildings.find(b=>b.id===gpoId),ring=shell.rings[0];

test('GPO rounds the frontage only on the render copy without covering a mapped road',()=>{
 const src=structuredClone(ring),p=gpoRenderRing(ring);
 assert.deepEqual(ring,src);assert.equal(p.length,27);
 assert.equal(p[0],ring[0]);
 assert.deepEqual(p.slice(14),ring.slice(2));
 assert.ok(p.slice(1,14).some(([x,z])=>z<-1094&&x<45));
 for(const region of [w,west])assert.equal(coversSurfaceStreet([p],region.roads),false);
 assert.equal(gpoRenderRing(src.slice(1)).length,14);
});

test('GPO stone details batch into one finite in-game mesh and reject unrelated anchors',()=>{
 const o=buildGpoFacade(ring,52.7,3,-1078.9);
 assert.deepEqual(o.position.toArray(),[52.7,3,-1078.9]);
 assert.equal(o.children.length,1);
 const m=o.children[0],g=m.geometry,p=g.attributes.position;
 assert.ok(p.count>=5000&&p.count<50000,p.count);
 assert.ok(p.array.every(Number.isFinite));
 assert.equal(p.count,g.attributes.color.count);
 g.computeBoundingBox();
 assert.ok(g.boundingBox.min.y>=0&&g.boundingBox.max.y<23);
 assert.equal(buildGpoFacade(ring.map(([x,z])=>[x+300,z]),0,0,0).children.length,0);
 assert.ok(gpoFront.yaw< -2&&gpoFront.distance<100);
 g.dispose();m.material.dispose();
});

test('source height tags stay intact and rendered GPO roof heights remain joined',()=>{
 assert.equal(shell.height,30);
 const parts=new Map(w.buildingParts.filter(p=>p.parentId===gpoId).map(p=>[p.id,p]));
 assert.equal(parts.size,6);
 assert.equal(parts.get(373276963).height,36);
 const p=id=>gpoRenderHeights(parts.get(id));
 assert.equal(gpoRenderHeights(shell).height,p(373276965).minHeight);
 assert.equal(p(373276965).height,p(373276963).minHeight);
 assert.equal(p(373276971).height,p(373276960).minHeight);
 assert.equal(p(373276972).height,p(373276967).minHeight);
 assert.ok(p(373276963).height>p(373276960).height);
 assert.equal(gpoRenderHeights({id:999,height:42}).height,42);
});
