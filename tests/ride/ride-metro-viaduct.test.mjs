import test from 'node:test';
import assert from 'node:assert/strict';
import {metroDeckFrames,metroDeckNeighbors,metroDeckUnderside,drawMetroViaduct,METRO_TRACK_GAUGE,METRO_RAIL_TOP} from '../../src/ride/metro-viaduct.ts';
import {METRO_RAIL_TOP as TRAIN_TOP} from '../../src/ride/metro-deck-profile.ts';
import {metroFurniture} from '../../src/ride/street-furniture.ts';

const track=(id,points,nodeIds)=>({id,points,nodeIds,kind:'rail',className:'subway',width:2,height:5.6});
test('metro deck resolves exact shared nodes and does not weld nearby independent tracks',()=>{
 const a=track(1,[[0,0],[0,5]],[1,8]), b=track(2,[[0,5],[1,11]],[8,12]), other=track(3,[[0,5],[0,13]],[99,16]);
 assert.deepEqual(metroDeckNeighbors(a,[a,b,other]),{prev:undefined,next:[1,11]});
 assert.deepEqual(metroDeckNeighbors(b,[a,b,other]),{prev:[0,0],next:undefined});
 assert.equal(metroDeckNeighbors(a,[a,other]).next,undefined);
 const l=metroDeckFrames(a.points,()=>5.6,undefined,b.points[1]).at(-1);
 const r=metroDeckFrames(b.points,()=>5.6,a.points[0]).at(0);
 assert.deepEqual(l,r);
 const cut=track(1,[[0,0],[0,5]],[1,null]),continuation=track(1,[[0,5],[0,9]],[null,33]);
 assert.deepEqual(metroDeckNeighbors(cut,[cut,continuation]).next,[0,9]);
});

test('rails run at standard gauge over a modeled ramp; hidden tunnels stay off the street',()=>{
 const f=track(1,[[0,0],[0,6],[0,12]],[2,3,4]);
 const quads=[];
 const spans=drawMetroViaduct(f,(_id,_x,z)=>5.6+z*.04,(...vertices)=>quads.push(vertices));
 assert.equal(spans,2);
 assert.ok(quads.length>50&&quads.length<120);
 assert.ok(quads.flatMap(q=>q.slice(0,4)).flat().every(Number.isFinite));
 assert.equal(METRO_RAIL_TOP,TRAIN_TOP);
 const rail=quads.filter(q=>q[4]===0x868a84&&q[0][2]===0);
 assert.equal(rail.length,2);
 assert.ok(Math.abs(Math.abs(rail[0][0][0]-rail[1][0][0])-METRO_TRACK_GAUGE)<1e-8);
 assert.ok(Math.abs(rail[0][1][1]-5.6-.24-METRO_RAIL_TOP)<1e-8);
 assert.equal(drawMetroViaduct(f,()=>-11.2,()=>assert.fail('buried rail was drawn')),0);
});

test('bearing pads touch the soffit and pier plinths meet the ground',()=>{
 const mesh={positions:[],colors:[]};
 const height=8.3;
 metroFurniture(mesh,{center:[0,0],columns:[[0,0]],cap:[[-2,0],[2,0]],height,heading:0,source:'mapped-pier',track:7});
 assert.equal(mesh.positions.length,mesh.colors.length);
 const ys=mesh.positions.filter((_,i)=>i%3===1);
 assert.ok(Math.min(...ys)<0);
 assert.ok(Math.abs(Math.max(...ys)-metroDeckUnderside(height)-.012)<1e-8);
});
