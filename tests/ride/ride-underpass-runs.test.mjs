import {test} from 'node:test';
import assert from 'node:assert/strict';
import {underpassRuns,underpassHasRoof} from '../../src/ride/underpass-runs.ts';
const structure=(id,points,profile,nodeIds,tag='yes')=>({id,points,profile,nodeIds,kind:'road',motor:true,height:-5.6,width:8,sourceTag:tag});
test('only the existing covered part of a graded underpass receives a ceiling and actual transitions',()=>{
 const f=structure(15,[[0,0],[0,12],[0,20],[0,26],[0,41]],[0,-3.6,-4.3,-4.4,0],[1,2,3,4,5]);
 const r=underpassRuns(f,[f]);
 assert.equal(r.length,3);
 assert.deepEqual(r.map(x=>[x.covered,x.startPortal,x.endPortal]),[[false,false,false],[true,true,true],[false,false,false]]);
 assert.equal(r[1].roofY,-.17);
 assert.equal(underpassHasRoof(f,2),false);
 assert.equal(underpassHasRoof(f,3),true);
 assert.equal(underpassRuns({...f,profile:undefined},[]).length,0);
 assert.ok(underpassRuns({...f,sourceTag:'layer'},[]).every(x=>!x.covered));
});
test('covered tile edges stay open-ended unless the adjoining mapped run is open at that node',()=>{
 const core=structure(1,[[0,600],[0,608]],[-4.6,-4.6],[null,11]);
 const earlier=structure(1,[[0,595],[0,600]],[-4.6,-4.6],[10,null]);
 const after=structure(2,[[0,608],[0,624]],[-4.6,-3.6],[11,12],'layer');
 const unjoined=structure(3,after.points,after.profile,[9,14],'layer');
 assert.deepEqual(underpassRuns(core,[earlier,unjoined]).map(x=>[x.startPortal,x.endPortal]),[[false,false]]);
 assert.deepEqual(underpassRuns(core,[earlier,after]).map(x=>[x.startPortal,x.endPortal]),[[false,true]]);
});
