// Offline validation for the fixed v1.2.0 Bengaluru area inventory.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const catalogue = read('../../src/ride/ride-area-data.json');
const manifest = read('../../data/ride-city/manifest.json');
assert.equal(catalogue.sourceDate, '2026-12-01', 'Pinned catalogue changed; reconcile inventory.');
assert.equal(manifest.version, '20261201-v2', 'Pinned road manifest changed; reconcile inventory.');
const anchors = new Map(catalogue.places.map(([id, , , , name]) => [id, name]));
const roadTiles = new Set(manifest.tiles.map(({ id }) => id));
assert.equal(anchors.size, 1099);
assert.equal(roadTiles.size, 2099);
const norm = (s) => s.normalize('NFKD').toLowerCase().replace(/\W/g, '').replace(/ward$/, '').replace(/nagara/g, 'nagar').replace(/palya/g, 'palaya');
const wardCounts = { central: 63, east: 50, north: 72, south: 72, west: 112 };
const seenAnchors = new Map(), seenTiles = new Set(), seenIssues = new Set(), seenWards = new Set();
let matched = 0, residual = 0, noAnchor = 0;
const issue = n => { assert(Number.isInteger(n) && n > 141); seenIssues.add(n); };
for (const [corp, count] of Object.entries(wardCounts)) {
  const { corporation, wards } = read('wards-' + corp + '.json');
  assert.equal(corporation.toLowerCase(), corp);
  assert.equal(wards.length, count);
  for (const ward of wards) {
    const key = corporation + ' ' + ward.ward;
    assert(!seenWards.has(key)); seenWards.add(key);
    assert(ward.roadTileIds.length > 0);
    for (const tile of ward.roadTileIds) { assert(roadTiles.has(tile)); seenTiles.add(tile); }
    if (!ward.anchors.length) noAnchor++;
    const nameMatches = ward.anchors.filter(a => norm(a.name) === norm(ward.name)).map(a => a.issue);
    if (nameMatches.length) {
      matched++;
      assert.equal(ward.scopeType, 'name-matched-anchor');
      assert.deepEqual(ward.scopeIssues, nameMatches);
    } else {
      residual++;
      assert.equal(ward.scopeType, 'residual-ward');
      assert.equal(ward.scopeIssues.length, 1);
    }
    ward.scopeIssues.forEach(issue);
    for (const a of ward.anchors) {
      assert.equal(anchors.get(a.id), a.name);
      assert.equal(a.sourceType, a.id === 1273000956 ? 'way' : 'node');
      assert(!seenAnchors.has(a.id));
      seenAnchors.set(a.id, a.issue); issue(a.issue);
    }
  }
}
assert.equal(seenWards.size, 369);
assert.equal(noAnchor, 51);
assert.equal(matched, 132);
assert.equal(residual, 237);
assert.deepEqual(new Set(seenAnchors.keys()), new Set(anchors.keys()));
assert.deepEqual(seenTiles, roadTiles);
const { sourceDate, newNodes, areaCandidates } = read('places-latest.json');
assert.equal(sourceDate, '2026-12-24T21:21:14Z');
assert.equal(newNodes.length, 3);
for (const node of newNodes) {
  assert(!seenAnchors.has(node.id)); seenAnchors.set(node.id, node.issue);
  issue(node.issue);
}
assert.equal(areaCandidates.length, 95);
const polygonKeys = new Set(), unmatchedIssues = new Set();
let matchedPolygons = 0;
for (const p of areaCandidates) {
  const key = p.sourceType + ' ' + p.id;
  assert(!polygonKeys.has(key)); polygonKeys.add(key);
  assert(p.areaKm2 > 0);
  if (p.sameNameNodeWithin500mOfPolygon.length) {
    matchedPolygons++;
    const relatedIssues = p.sameNameNodeWithin500mOfPolygon.map(([id, , distance]) => {
      assert(distance <= 500 && distance >= 0);
      assert(seenAnchors.has(id)); return seenAnchors.get(id);
    });
    assert.deepEqual(p.scopeIssues, relatedIssues);
  } else {
    assert.equal(p.scopeIssues.length, 1);
    unmatchedIssues.add(p.scopeIssues[0]);
  }
  p.scopeIssues.forEach(issue);
}
assert.equal(matchedPolygons, 51);
assert.equal(unmatchedIssues.size, 43);
const bemlWay = areaCandidates.find(p => p.sourceType === 'way' && p.id === 38233405);
const bemlRel = areaCandidates.find(p => p.sourceType === 'relation' && p.id === 19971627);
assert.deepEqual(bemlWay.scopeIssues, bemlRel.scopeIssues);
assert.equal(bemlWay.sourceAlias, 'relation 19971627');
assert.equal(bemlRel.sourceAlias, 'way 38233405');
assert.equal(seenIssues.size, 1382);
console.log('Verified 369 wards, 1099 pinned anchors, 2099 road tiles, 3 newer nodes, 95 polygons and 1382 issue scopes.');
