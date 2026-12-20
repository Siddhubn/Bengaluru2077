import test from 'node:test';
import assert from 'node:assert/strict';
import {bridgeSection,roadBridge,safeRoadPier,sameLevelSeam} from './src/ride/road-viaduct.ts';
const way={id:1,kind:'road',motor:true,grade:'flyover',height:6,width:7,points:[[0,0],[8,0]],profile:[0,6]};
test('road mesh planner rejects rail, tunnels and scenery without ride profiles',()=>{
 assert.equal(roadBridge(way),true);
 for(const data of [{kind:'rail'},{grade:'underpass'},{profile:[]},{motor:false}])assert.ok(!roadBridge({...way,...data}));
});
test('parapets and soffit vary continuously at the street portal and retain matching interior section',()=>{
 for(const h of [0,.001,.1,1,1.75,4,8]){
  for(const hebbal of [true,false]){
   const v=bridgeSection(3.5,h,hebbal),n=bridgeSection(3.5,h+.001,hebbal);
   assert.ok(v.bottom>=-h&&v.bottom<=0);
   assert.ok(Math.abs(n.parapet-v.parapet)<.002);
   assert.ok(Math.abs(n.bottom-v.bottom)<.002);
  }
 }
 assert.equal(bridgeSection(3.5,0).parapet,0);
 assert.ok(bridgeSection(3.5,4).parapet>.7);
});
test('only another drivable road deck at a matching height opens a parapet seam',()=>{
 const road={...way,level:1,nodeIds:[9,10],profile:[5,5]};
 const ramp={...road,id:2,points:[[0,0],[8,3]],nodeIds:[9,11]};
 assert.equal(sameLevelSeam(road,[{...ramp,nodeIds:[99,11]}],4,3,5),false,'a projected join is not an actual merge');
 assert.equal(sameLevelSeam(road,[{...ramp,level:2}],4,3,5),false,'another level cannot remove a parapet');
 assert.equal(sameLevelSeam(road,[ramp],4,3,5),true);
 assert.equal(sameLevelSeam(road,[ramp],4,3,0),false);
 assert.equal(sameLevelSeam(road,[{...ramp,kind:'rail'}],4,3,5),false);
 assert.equal(sameLevelSeam(road,[ramp],4,7.2,5),false);
});
test('pier base rejects a blocked corner even when the centre is clear',()=>{
 assert.equal(safeRoadPier(()=>true,0,0,0,1,5),true);
 assert.equal(safeRoadPier((x,z)=>x<.65||z<.55,0,0,0,1,5),false);
 assert.equal(safeRoadPier(()=>true,0,0,0,0,5),false);
});
