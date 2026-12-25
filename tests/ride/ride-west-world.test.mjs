import {repositoryFixtureUrl} from '../project-root.mjs';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoadIndex,createRideNavigator} from '../../src/ride/world.ts';
import {direction,eligibility,roadRuns} from '../../scripts/build-west-ride.mjs';
const load=file=>JSON.parse(fs.readFileSync(new URL(file,repositoryFixtureUrl)));
const world=load('./public/ride/world-west.json');
const central=load('./public/ride/world.json');

test('west pilot expands surface gameplay while retaining the central exterior landmarks',()=>{
 assert.ok(world.stats.projectedGameAreaKm2>3*central.stats.projectedGameAreaKm2);
 assert.ok(world.stats.buildings>central.stats.buildings*2);
 for(const id of [5284317,446900,52032473,52058543]){
  assert.deepEqual(world.buildings.find(b=>b.id===id),central.buildings.find(b=>b.id===id));
 }
 assert.equal(world.source.west.snapshot,'2026-12-01');
 assert.equal(world.coverage.topology,'OSM raw node IDs');
 assert.ok(world.buildings.filter(b=>b.heightBasis==='Estimated').length>0);
});
test('directed central-to-Majestic route crosses the previous boundary without discontinuities',()=>{
 const index=createRoadIndex(world), nav=createRideNavigator(world,index);
 const a=world.landmarks.find(x=>x.id==='vidhana'), z=world.landmarks.find(x=>x.id==='majestic');
 for(const [from,to] of [[a,z],[z,a]]){
  const route=world.routes.find(r=>r.from===from.id&&r.to===to.id);
  assert.ok(route.distance>1600&&route.distance<7000);
  const waySet=new Set(route.wayIds);
  const roadNodes=new Set(world.roads.filter(r=>waySet.has(r.id)).flatMap(r=>r.nodeIds));
  assert.ok(route.nodeIds.every(n=>roadNodes.has(n)&&n>10_000));
  assert.ok(route.points.some(([x])=>x<central.bounds[0]-650)&&route.points.some(([x])=>x>central.bounds[0]));
  for(let i=1;i<route.points.length;i++){
   const [ax,az]=route.points[i-1],[bx,bz]=route.points[i],len=Math.hypot(bx-ax,bz-az),n=Math.max(1,Math.ceil(len/2));
   for(let j=0;j<=n;j++)assert.ok(index.isDrivable(ax+(bx-ax)*j/n,az+(bz-az)*j/n,.5));
  }
  assert.ok(nav.routeFrom(from.x,from.z,to.id)?.distance>1500);
 }
});
test('graph never joins a projected overlap without the same source OSM node',()=>{
 const roads=[
  {id:1,name:'Main',points:[[-10,0],[0,0],[10,0]],nodeIds:[1,2,3],width:4,oneway:0},
  {id:2,name:'Other',points:[[0,-10],[0,0],[0,10]],nodeIds:[4,5,6],width:4,oneway:0},
 ], bounds=[-30,-30,30,30],landmarks=[{id:'end',nodeId:6}];
 assert.equal(createRideNavigator({roads,bounds,landmarks}).routeFrom(-8,0,'end'),null);
 assert.equal(roadRuns([1,2],[[0,0],[50,0]],bounds).length,0);
 assert.equal(direction({oneway:'-1'}),-1);
 assert.equal(direction({junction:'roundabout','oneway:motorcycle':'no'}),0);
 for(const t of [{layer:'1'},{bridge:'yes'},{tunnel:'yes'},{motorcycle:'no'},{'motorcycle:conditional':'no @ (night)'},{service:'driveway'}]){
  assert.equal(eligibility({highway:'residential',...t}),false);
 }
});
