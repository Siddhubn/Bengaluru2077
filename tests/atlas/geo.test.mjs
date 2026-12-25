import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ORIGIN,project,inverse,distance,polygonArea,buildingHeight,inside} from '../../atlas/geo.js';
test('local projection preserves north, scale, and round-trip coordinates', ()=>{
  assert.deepEqual(project({lat:ORIGIN[0],lon:ORIGIN[1]}),[0,0]);
  const f={lat:13.113542,lon:77.678536};
  const [x,z]=project(f);assert.ok(x>0&&z<0);
  const back=inverse(x,z);assert.ok(Math.abs(f.lat-back.lat)<1e-9&&Math.abs(f.lon-back.lon)<1e-9);
  const line=distance({lat:12.97,lon:77.59},{lat:12.98,lon:77.59});
  assert.ok(line>1110&&line<1114);
});
test('area and bounds handle either winding', ()=>{
  const square=[[0,0],[10,0],[10,10],[0,10]];
  assert.equal(polygonArea(square),100);assert.equal(polygonArea(square.reverse()),100);
  assert.equal(inside({lat:12.974,lon:77.59},[12.96,77.58,12.99,77.61]),true);
  assert.equal(inside({lat:13.2,lon:77.68},[12.96,77.58,12.99,77.61]),false);
});
test('heights respect explicit units, floors and deterministic estimates', ()=>{
  assert.ok(Math.abs(buildingHeight({height:'100 ft'},300).height-30.48)<.001);
  assert.equal(buildingHeight({height:'22.2 m','building:levels':'3'},300).height,22.2);
  assert.equal(buildingHeight({height:'unknown','building:levels':'3'},300).basis,'Estimated from tagged floors');
  assert.equal(buildingHeight({height:'-922',building:'shed'},300).height,3);
});
