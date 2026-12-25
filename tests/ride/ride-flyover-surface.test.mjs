import test from 'node:test';
import assert from 'node:assert/strict';
import {deckEdgeFrames,deckEdgePoint} from '../../src/ride/road-deck-ribbon.ts';
import {flyoverSupportIndex} from '../../src/ride/flyover-collision.ts';
import {chooseDriveSurface,gradeHits} from '../../src/ride/grade-contact.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';

const deck=(id,points,profile,nodeIds,width=8,level=1)=>({id,part:0,kind:'road',motor:true,grade:'flyover',height:5.2,level,points,profile,nodeIds,width});

test('same-way tile pieces and adjacent verified ramps share matching edge and divider positions',()=>{
 const inDeck=deck(500,[[0,0],[0,15]],[2,3],[4,0],7.6);
 const outDeck=deck(500,[[0,15],[3,29]],[3,4],[0,5],7.6);
 for(const fraction of [-1,1,1.04,-1.04,.3]){
  const p=deckEdgePoint(inDeck,deckEdgeFrames(inDeck,[inDeck,outDeck]),1,fraction);
  const q=deckEdgePoint(outDeck,deckEdgeFrames(outDeck,[inDeck,outDeck]),0,fraction);
  assert.deepEqual(p,q,'road edge, fascia, and paint must meet across tile ownership');
 }
 const a=deck(600,[[0,0],[0,12]],[2,3],[8,9],7);
 const b=deck(601,[[0,12],[-1,27]],[3,4],[9,10],9);
 const redo=deckEdgeFrames(a,[a,b]);
 assert.deepEqual(deckEdgePoint(a,redo,1,1),deckEdgePoint(b,deckEdgeFrames(b,[a,b]),0,1));
 const unrelated={...b,nodeIds:[91,10]};
 assert.notDeepEqual(deckEdgePoint(a,deckEdgeFrames(a,[a,unrelated]),1,1),deckEdgePoint(b,deckEdgeFrames(b,[a,b]),0,1));
 const overhead={...b,level:2};
 assert.equal(deckEdgeFrames(a,[a,overhead])[1].halfWidth,3.5);
});

test('an existing ground road stays selected under the flyover even when both share plan coordinates',()=>{
 const over=deck(1,[[-40,0],[40,0]],[5.2,5.2],[100,101]);
 const hits=gradeHits([over],0,0);
 assert.equal(chooseDriveSurface(true,hits,0)?.height,0);
 assert.equal(chooseDriveSurface(true,hits,5.2)?.grade?.road.id,1);
 assert.equal(chooseDriveSurface(false,hits,0),undefined);
});

test('rendered flyover footings stop a low rider but not a rider on the deck above',()=>{
 const shaft={type:'shaft',center:[1,2,3],dimensions:[2,4,1],yaw:Math.PI/2,chamfer:.12};
 const cap={type:'portal-cap',center:[1,4.2,3],dimensions:[20,.4,1],yaw:0};
 const support=flyoverSupportIndex([shaft,cap]);
 assert.ok(support(1,3,0)&&support(1,3.8,0));
 assert.ok(!support(1.8,3,0)&&!support(1,3,5.2)&&!support(8,3,3.2));
 const stub={insideCity:()=>true,citySurfaceAt:(_x,_z,y)=>({height:y,kind:'road'}),
  detailCoverage:()=>'loaded',buildingCoverage:()=>'loaded',contactDetail:()=>false,contactMetro:()=>false,buildingAt:()=>undefined};
 assert.equal(cityRideContact(stub,1,3,0,undefined,support).blockedBy,'road-support');
 assert.equal(cityRideContact(stub,1,3,5.2,undefined,support).blockedBy,null);
});
