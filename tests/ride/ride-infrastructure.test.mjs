import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
const {mappedRoof,layerStyle,addStreetInfrastructure}=await tsImport('./src/ride/infrastructure.ts',repositoryFixtureUrl);
test('source-tagged simple roofs stay within the outline and tagged height',()=>{
 const rectangle=[[0,0],[18,0],[18,7],[0,7]];
 for(const roofShape of ['gabled','hipped','pyramidal']){
  const r=mappedRoof([rectangle],{height:11,roofHeight:3,roofShape});
  assert.equal(r.eaves,8);assert.match(r.roofHeightBasis,/OSM/);
  assert.ok(r.faces.length>=4);
  for(const f of [...r.faces,...r.gables]) for(const [x,y,z] of f){
   assert.ok(x>=0&&x<=18&&z>=0&&z<=7&&y>=8&&y<=11);
  }
 }
 assert.equal(mappedRoof([rectangle,[[2,2],[4,2],[4,4],[2,4]]],{height:11,roofShape:'hipped'}),null);
 assert.equal(mappedRoof([rectangle],{height:11,roofShape:'hipped',roofDirection:'120'}),null);
 assert.equal(mappedRoof([rectangle],{height:11}),null);
});
test('elevated infrastructure stays at its nominal grade; tunnels do not get false surface decks',()=>{
 const parts=[
  {id:1,kind:'road',grade:'bridge',height:4.5,width:6,points:[[0,0],[0,20]]},
  {id:2,kind:'road',grade:'underpass',height:-4.5,width:6,points:[[0,0],[40,0]]},
 ];
 const {group,underground,dispose}=addStreetInfrastructure({structures:parts,signals:[],roads:[]},()=>0);
 const a=group.children[0].geometry.attributes.position;
 assert.ok(a.count>0);assert.equal(underground,1);
 assert.equal(layerStyle(parts[1]).below,true);
 for(let i=0;i<a.count;i++){assert.ok(Math.abs(a.getX(i))<4);assert.ok(a.getY(i)>3);}
 dispose();
});
