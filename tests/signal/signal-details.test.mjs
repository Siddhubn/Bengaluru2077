import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Scene} from '../../atlas/three.module.js';
import {inverse} from '../../atlas/geo.js';
import {addVidhanaSoudha,VIDHANA} from '../../atlas/landmark-detail.js';
import {sampleParkCanopy,createParkCanopy} from '../../atlas/park-canopy.js';

test('Vidhana Soudha is geographically anchored and its detail has a bounded height',()=>{
  const scene=new Scene(),detail=addVidhanaSoudha(scene);
  assert.equal(scene.children.length,1);
  const position=inverse(...detail.anchor);
  assert.ok(Math.abs(position.lat-VIDHANA.lat)<.0000001);
  assert.ok(Math.abs(position.lon-VIDHANA.lon)<.0000001);
  const b=new Box3().setFromObject(detail.group,true);
  assert.ok(b.max.y-b.min.y>42 && b.max.y-b.min.y<51);
  assert.ok(detail.group.children.every(o=>o.geometry.attributes.position.array.every(Number.isFinite)));
  detail.update({enabled:false,reveal:1});assert.equal(detail.group.visible,false);
  detail.update({enabled:true,reveal:.6,cameraDistance:1500});
  assert.equal(detail.group.visible,true);
  assert.equal(detail.group.children.at(-1).visible,false);
  detail.dispose();
  assert.equal(scene.children.length,0);
});

test('canopy is deterministic and respects park boundaries, building, water, road and holes',()=>{
  const ring=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d],[x,z]].map(([x,z])=>inverse(x,z));
  const data={elements:[
    {id:1,tags:{leisure:'park'},geometry:ring(-120,-120,240,240),holes:[ring(-30,50,60,50)]},
    {id:2,tags:{highway:'primary'},geometry:[inverse(0,-120),inverse(0,120)]},
    {id:3,tags:{building:'yes'},geometry:ring(-70,-70,40,40)},
    {id:4,tags:{natural:'water'},geometry:ring(30,-60,50,30)},
  ]};
  const trees=sampleParkCanopy(data);
  assert.ok(trees.length>20);assert.deepEqual(trees,sampleParkCanopy(data));
  for(const {x,z} of trees){
    assert.ok(Math.abs(x)>8.999 && x>-116 && x<116 && z>-116 && z<116);
    assert.ok(!(x>-70&&x<-30&&z>-70&&z<-30));
    assert.ok(!(x>30&&x<80&&z>-60&&z<-30));
    assert.ok(!(x>-30&&x<30&&z>50&&z<100));
  }
  const scene=new Scene(), vegetation=createParkCanopy(scene);
  assert.equal(vegetation.ingest('central',data),trees.length);
  assert.equal(vegetation.ingest('central',data),0);
  vegetation.forget('central');
  assert.equal(vegetation.group.children.length,0);
  vegetation.dispose();
  assert.equal(scene.children.length,0);
});
