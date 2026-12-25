import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
const {buildingRoof}=await tsImport('./src/ride/building-volumes.ts',repositoryFixtureUrl);
const ring=Array.from({length:14},(_,i)=>[10+3*Math.cos(i*Math.PI/7),8+2*Math.sin(i*Math.PI/7)]);
test('a tagged onion roof uses the correct base, top and no horizontal extent outside its source profile',()=>{
 const o=buildingRoof([ring],{part:true,minHeight:30,height:39,roofShape:'onion'});
 assert.equal(o.eaves,30);
 const points=o.faces.flat();
 assert.ok(points.length>100);
 assert.equal(Math.max(...points.map(p=>p[1])),39);
 for(const [x,y,z] of points)assert.ok(x>=7&&x<=13&&z>=6&&z<=10&&y>=30&&y<=39);
});
test('untyped, invalid or courtyard building rings never get inferred dome geometry',()=>{
 assert.equal(buildingRoof([ring],{height:18}),null);
 assert.equal(buildingRoof([ring,[[9,8],[10,9],[10,8]]],{height:18,roofShape:'onion'}),null);
 assert.equal(buildingRoof([ring],{part:true,roofDirection:'12',minHeight:15,height:17,roofShape:'dome'}),null);
});
test('a source-tagged court gable reaches the tagged roof top within its original footprint',()=>{
 const court=[[0,0],[12,0],[13,1],[13,5],[0,5]];
 const roof=buildingRoof([court],{height:28,minHeight:25,roofShape:'gabled',part:true,roofOrientation:'across'});
 assert.equal(roof.eaves,25);assert.ok(roof.gables.length>=4);
 assert.ok(Math.max(...roof.faces.flat().map(p=>p[1]))>27.99);
 for(const [x,y,z] of roof.faces.flat())assert.ok(x>=0&&x<=13&&z>=0&&z<=5&&y>=25&&y<=28);
});
