import assert from 'node:assert/strict';
import test from 'node:test';
import {planMetroSupports} from '../../src/ride/metro-supports.ts';

const track=(id,x,level=2)=>({id,level,height:level*5.6,kind:'rail',className:'subway',width:3.05,points:[[x,-45],[x,45]]});

test('mapped centre shaft stays exact, with bearing centers following both same-height tracks',()=>{
 const f=track(41,-2.5),g=track(42,2.5),hi=track(43,5.6,3);
 const [s]=planMetroSupports([f,g,hi],()=>false,[{id:77,point:[0,0],trackId:f.id,level:2}]).filter(x=>x.pierId===77);
 assert.deepEqual(s.columns,[[0,0]]);
 assert.deepEqual(s.bearings,[[-2.5,0],[2.5,0]]);
 assert.ok(Math.max(...s.cap.map(p=>p[0]))>2.5&&Math.min(...s.cap.map(p=>p[0]))<-2.5);
 assert.equal(s.height,11.2);
});

test('nearby post tied to a nonparallel or different-level rail never suppresses the modeled deck',()=>{
 const lower=track(41,0),upper=track(42,4,3),cross={...track(43,0),points:[[-15,0],[15,0]]};
 const s=planMetroSupports([lower,upper,cross],()=>true,[{id:7,point:[0,0],trackId:lower.id,level:2}]);
 assert.deepEqual(s.find(p=>p.pierId===7).bearings,[[0,0]]);
 assert.ok(s.some(p=>p.track===upper.id&&p.source==='modeled-column'));
});

test('synthetic portal feet remain outside carriageways and cannot pass through a lower mapped flyover',()=>{
 const rails=[track(41,-2.5),track(42,2.5)];
 const low={...track(99,-12,1),kind:'road',className:'secondary',width:26};
 const clear=(x)=>x<-8||x>8;
 const allowed=planMetroSupports(rails,clear);
 assert.ok(allowed.some(p=>p.source==='modeled-portal'&&p.bearings.length===2));
 assert.ok(allowed.every(p=>p.columns.every(q=>clear(q[0]))));
 const protectedDeck=planMetroSupports([...rails,low],clear);
 assert.ok(protectedDeck.length>0,'an unobstructed shoulder may safely hold a cantilever');
 assert.ok(protectedDeck.every(p=>p.columns.every(q=>q[0]>8)),'no shaft lands in the lower flyover');
 assert.ok(protectedDeck.every(p=>p.columns.length===1));
});

test('Indiranagar’s three source-aligned support rows keep their exact coordinates',async()=>{
 const {readFileSync}=await import('node:fs');
 const {gunzipSync}=await import('node:zlib');
 const {decodeStreetTile}=await import('../../src/ride/city-stream.ts');
 const manifest=JSON.parse(readFileSync('data/ride-city/manifest.json','utf8'));
 const ref=manifest.tiles.find(t=>t.id==='8_-2');
 const archive=readFileSync('data/ride-city/streets-'+String(ref.shard).padStart(2,'0')+'.bin');
 const packed=JSON.parse(gunzipSync(archive.subarray(ref.offset,ref.offset+ref.bytes)));
 const tile=decodeStreetTile(packed,ref.id,manifest);
 for(const [id,point] of [[13111685124,[4840.14,-739.89]],[13111685144,[4840.14,-755.92]],[13111685146,[4839.77,-749.34]]]){
  const m=tile.metro.find(s=>s.pierId===id);
  assert.deepEqual(m?.columns,[point]);
  assert.ok(m?.bearings.length>=1);
  assert.ok(m?.height>10.5&&m.height<12);
 }
});
