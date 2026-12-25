import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {civicExteriorTile,civicRoofReplaced} from '../../src/ride/civic-exteriors.ts';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
const root=new URL('./data/ride-city/',repositoryFixtureUrl),read=name=>readFileSync(new URL(name,root)),m=JSON.parse(read('manifest.json'));
function tile(id){
 const t=m.tiles.find(t=>t.id===id), raw=read('streets-'+String(t.shard).padStart(2,'0')+'.bin');
 return decodeStreetTile(JSON.parse(gunzipSync(raw.subarray(t.offset,t.offset+t.bytes))),id,m);
}
test('landmark geometry contributes only to the expected district tiles',()=>{
 const skyline=civicExteriorTile('-4_1'),ttmc=civicExteriorTile('-4_2'),bm=civicExteriorTile('-5_-2'),ks=civicExteriorTile('-4_-2');
 assert.ok(skyline.shells>=5&&Math.max(...skyline.positions.filter((v,i)=>i%3===1))>20);
 assert.equal(ttmc.roofs,5);
 assert.ok(bm.roofs>=8&&ks.roofs>=1);
 for(const d of [skyline,ttmc,bm,ks]){
  assert.equal(d.positions.length,d.colors.length);
  assert.equal(d.positions.length%9,0);
  assert.ok(d.positions.every(Number.isFinite));
  assert.ok(d.positions.length<92000);
 }
 assert.deepEqual(civicExteriorTile('16_18').positions,[]);
 for(const id of [372018373,1031303742,1559237887])assert.equal(civicRoofReplaced(id),true);
 for(const id of [373566738,23494413,131487436,372031014])assert.equal(civicRoofReplaced(id),false);
});
test('posts stay off the mapped travel envelope where clear placement is unavailable',()=>{
 const blocked=civicExteriorTile('-5_-2',()=>false), open=civicExteriorTile('-5_-2',()=>true);
 assert.equal(blocked.posts,0);
 assert.ok(open.posts>20);
 assert.equal(open.roofs,blocked.roofs);
});
test('new starts are on existing surface ways, not within closed terminal sheds',()=>{
 for(const id of ['kr-market','kr-market-bus','majestic-rail']){
  const s=cityLandmarks.find(a=>a.id===id);
  const t=tile(Math.floor(s.x/600)+'_'+Math.floor(s.z/600));
  const road=t.roads.find(r=>r.id===s.wayId);
  assert.ok(road, id);
  assert.ok(t.index.isDrivable(s.x,s.z),id);
 }
});
