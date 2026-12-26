import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {cubbonWoodlandTrees,cubbonWoodlandTile,cubbonTreeParts} from '../../src/ride/cubbon-woodland.ts';
import {inFootprint} from '../../src/ride/streetscape.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

const world=JSON.parse(read('public/ride/world.json'));
const source=JSON.parse(read('src/ride/cubbon-woodland-data.json'));
function packedTile(dir,prefix){
 const m=JSON.parse(read('data/'+dir+'/manifest.json')),t=m.tiles.find(t=>t.id===cubbonWoodlandTile);
 const bytes=read('data/'+dir+'/'+prefix+String(t.shard).padStart(2,'0')+'.bin');
 return JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes)));
}
function distance(p,a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz+1e-12)));
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
}
test('Cubbon woodland cover is confined to two verified OSM rings and avoids every packed road, footway and building',()=>{
 const before=JSON.stringify(world.greens),rows=source.tiles[cubbonWoodlandTile],trees=cubbonWoodlandTrees(cubbonWoodlandTile,world.greens,()=>true);
 assert.equal(trees.length,68);assert.equal(JSON.stringify(world.greens),before);
 assert.deepEqual(trees,rows.map(r=>r.tree));assert.notEqual(trees[0],rows[0].tree);
 assert.equal(cubbonWoodlandTrees('0_0',world.greens,()=>true).length,0);
 assert.equal(cubbonWoodlandTrees(cubbonWoodlandTile,world.greens,()=>false).length,0);
 assert.equal(cubbonWoodlandTrees(cubbonWoodlandTile,world.greens.filter(g=>g.id!==372060601),()=>true).length,33);
 assert.equal(cubbonWoodlandTrees(cubbonWoodlandTile,world.greens.map(g=>g.id===372060957?{...g,rings:[g.rings[0].map(([x,z])=>[x+.3,z])]}:g),()=>true).length,35);
 const raw=packedTile('ride-city','streets-'),roads=[...raw.roads,...raw.walk,...raw.structures];
 const shells=packedTile('city-buildings','footprints-').buildings;
 for(const [i,row] of rows.entries()){
  const [x,z,h,c]=row.tree,p=[x,z],poly=source.woodlands.find(w=>w.id===row.woodland);
  assert.ok(poly&&inFootprint(p,[poly.ring]));assert.ok(h>=10&&h<=14.5&&Number.isInteger(c)&&c>=0&&c<5);
  assert.equal(Math.floor(x/600)+'_'+Math.floor(z/600),cubbonWoodlandTile);
  const parts=cubbonTreeParts(row.tree);assert.equal(parts.limbs.length,4);assert.equal(parts.crowns.length,4);
  assert.deepEqual(cubbonTreeParts(row.tree),parts);
  for(const l of parts.limbs){assert.ok(l.from.concat(l.to).every(Number.isFinite));assert.ok(l.to[1]>l.from[1]&&l.from[1]>=0&&l.to[1]<=h&&l.radiusScale>0);}
  for(const crown of parts.crowns){
   assert.ok(crown.at.concat(crown.scale).every(Number.isFinite)&&crown.scale.every(v=>v>0));
   assert.ok(Math.hypot(crown.at[0],crown.at[2])+Math.max(crown.scale[0],crown.scale[2])<=.401*h);
   assert.ok(crown.at[1]-crown.scale[1]>=.4*h&&crown.at[1]+crown.scale[1]<=h+1e-6);
  }

  for(const other of rows.slice(0,i))assert.ok(Math.hypot(x-other.tree[0],z-other.tree[1])>=6);
  for(const r of roads)for(let j=1;j<r[13].length;j++)assert.ok(distance(p,r[13][j-1],r[13][j])>=r[2]/2+1.6-1e-5,JSON.stringify([r[0],p]));
  for(const b of shells){assert.ok(!inFootprint(p,b.rings));for(const ring of b.rings)for(let j=0;j<ring.length;j++)assert.ok(distance(p,ring[j],ring[(j+1)%ring.length])>=2-1e-5);}
 }
});
test('Cubbon woodland uses the loaded district safety guard while the verified library road remains rideable',async()=>{
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,cityLandmarks.find(s=>s.id==='sampangirama-nagar-childrens-library'));
  const t=city.roads.get(cubbonWoodlandTile);assert.ok(t);
  const trees=cubbonWoodlandTrees(t.id,world.greens,(x,z)=>!t.index.isDrivable(x,z,-1.2)&&!t.walkSurface(x,z,.65)&&!t.form.isJunction(x,z)&&!city.waterAt(x,z));
  console.log('runtime woodland count',trees.length);
  assert.ok(trees.length>=55&&trees.length<=68,trees.length);
  for(const [x,z] of trees){assert.notEqual(city.citySurfaceAt(x,z,0,.75)?.kind,'road');assert.notEqual(city.citySurfaceAt(x,z,0,.75)?.kind,'footpath');assert.equal(city.buildingAt(x,z,1),undefined);}
  assert.equal(city.nearestRoad(spot.x,spot.z,8).road.id,52057928);
  assert.equal(city.citySurfaceAt(spot.x,spot.z,0,.75)?.kind,'road');
 }finally{city?.dispose();abort.abort();globalThis.fetch=saved;}
});
