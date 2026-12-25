import test from 'node:test';
import assert from 'node:assert/strict';
import {planRoadBents,flyoverStyle,flyoverFinish} from '../../src/ride/road-bents.ts';
const f={kind:'road',motor:true,height:7,width:8,grade:'flyover',points:[[0,0],[11,0],[60,0],[110,0]],profile:[0,4,7,7],startPortal:true};
test('offset shafts rescue a span where a ground lane excludes a centre support',()=>{
 const solids=planRoadBents(f,'hebbal',(x,z,r,bottom)=>bottom>1||Math.abs(z)>r+.1);
 assert.ok(solids.some(s=>s.type==='shaft'));
 assert.ok(solids.filter(s=>s.type==='shaft').every(s=>Math.abs(s.center[2])>1));
});
test('entire bent is omitted when low cap or bearing can encroach on another occupied envelope',()=>{
 const solids=planRoadBents({...f,startPortal:false},'domlur',(x,z,r,bottom,top)=>top<2);
 assert.deepEqual(solids,[]);
});
test('only explicitly mapped terminal flag enables short surface-return geometry',()=>{
 assert.ok(planRoadBents(f,'concrete',()=>true).some(s=>s.type==='return'));
 assert.ok(!planRoadBents({...f,startPortal:false},'concrete',()=>true).some(s=>s.type==='return'));
 assert.deepEqual(planRoadBents({...f,kind:'rail'},'concrete',()=>true),[]);
});
test('never promotes a generic road named after a neighbourhood into a referenced bridge',()=>{
 assert.equal(flyoverStyle({name:'Domlur Main Road'}),'concrete');
 assert.equal(flyoverStyle({name:'Domlur Flyover'}),'domlur');
 assert.equal(flyoverStyle({name:'Richmond Circle Flyover'}),'richmond');
 assert.equal(flyoverStyle({name:undefined},true),'hebbal');
});
test('outside-road portal straddles a fully occupied street but skips if another deck intersects the crosshead',()=>{
 const flat={...f,profile:[6.5,6.5,6.5,6.5],startPortal:false};
 const clearance=(x,z,r,bottom)=>bottom>4.1||Math.abs(z)>4.4+r;
 const p=planRoadBents(flat,'domlur',clearance).find(s=>s.type==='portal-cap');
 assert.ok(p&&p.dimensions[0]<=22&&p.dimensions[0]>flat.width);
 const blocked=(x,z,r,bottom)=>clearance(x,z,r,bottom)&&!(bottom>4.1&&Math.abs(z-2.7)<r);
 assert.ok(!planRoadBents(flat,'domlur',blocked).some(s=>s.type==='portal-cap'));
});

import {flyoverDetailStations} from '../../src/ride/road-bents.ts';
test('road detail stations do not double place on a shared tile boundary',()=>{
 const whole=flyoverDetailStations([0,-2],[0,34],8).map(u=>Math.round(-2+36*u));
 const a=flyoverDetailStations([0,-2],[0,16],8).map(u=>Math.round(-2+18*u));
 const b=flyoverDetailStations([0,16],[0,34],8).map(u=>Math.round(16+18*u));
 assert.deepEqual([...a,...b],whole);
});

test('Hebbal shafts can use an off-centre reservation between busy ground carriageways',()=>{
 const deck={...f,width:10,profile:[7,7,7,7],startPortal:false};
 const footprintClear=(x,z,r,bottom)=>bottom>4.1||(z-r>=2.5&&z+r<=4.6);
 const s=planRoadBents(deck,'hebbal',footprintClear);
 const shaft=s.find(s=>s.type==='shaft'),cap=s.find(s=>s.type==='cap');
 assert.ok(shaft&&cap);
 assert.ok(shaft.center[2]>3.2&&shaft.center[2]<4.2);
 assert.ok(Math.abs(shaft.center[2])+shaft.dimensions[0]/2<=cap.dimensions[0]/2);
 assert.ok(!s.some(s=>s.type==='portal-cap'));
});

test('bearing faces connect the concrete crosshead to the deck soffit',()=>{
 const s=planRoadBents({...f,profile:[7,7,7,7]},'hebbal',()=>true);
 const cap=s.find(s=>s.type==='cap'),bearing=s.find(s=>s.type==='bearing');
 assert.ok(cap&&bearing);
 assert.ok(Math.abs(cap.center[1]+cap.dimensions[1]/2-bearing.center[1]+bearing.dimensions[1]/2)<1e-6);
 assert.ok(Math.abs(bearing.center[1]+bearing.dimensions[1]/2-(7-1.18))<1e-6);
});

test('only the two mapped Airport Road decks use the corridor-specific pier spacing',()=>{
 const n=flyoverStyle({id:369868961,name:'Bellary Road'});
 const s=flyoverStyle({id:369845099,name:'Bellary Road'});
 assert.equal(n,'airport');
 assert.equal(s,n);
 assert.equal(flyoverFinish(n).span,29.3);
 assert.equal(flyoverStyle({id:377857854,name:'Bellary Road'}),'concrete');
});

test('Richmond, Domlur and the mapped Yeshwanthpur Circle use single-pier bents when unobstructed',()=>{
 const flat={...f,profile:[7,7,7,7],startPortal:false};
 const y=flyoverStyle({id:378425665,name:'Yeshwantpura Circle Flyover'});
 assert.equal(y,'yeshwanthpur');
 assert.equal(flyoverStyle({id:378468045}),y);
 assert.equal(flyoverStyle({id:1,name:'Yeshwantpura Circle Flyover'}),'concrete');
 assert.equal(flyoverFinish('richmond').span,20);
 const widths=['domlur','richmond',y].map(style=>{
  const solids=planRoadBents(flat,style,()=>true);
  const shafts=solids.filter(x=>x.type==='shaft');
  assert.ok(shafts.length>0&&shafts.every(s=>s.center[2]===0));
  assert.equal(shafts.length,solids.filter(x=>x.type==='cap').length);
  return shafts[0].dimensions[0];
 });
 assert.equal(new Set(widths).size,3);
});
