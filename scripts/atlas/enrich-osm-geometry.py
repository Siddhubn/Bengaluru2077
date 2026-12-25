"""Join six-decimal endpoint-matched OSM tags to the atlas's already retained ways.

Use the exact parent snapshot; source ODbL attribution is preserved. The output is
optional geometry metadata, not new coverage or an authoritative lane/roof survey.
"""
import argparse
import collections
import gzip
import hashlib
import json
from pathlib import Path

SOURCE = 'https://builder.osmand.net/osm-extract/india_karnataka_asia/india_karnataka_asia.pbf'
SHA256 = '0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
FIELDS = ('width', 'lanes', 'oneway', 'layer', 'covered', 'surface', 'maxspeed',
          'min_height', 'building:min_level', 'roof:shape', 'roof:height',
          'roof:direction', 'roof:orientation')
KINDS = ('highway', 'railway', 'building')

def signature(pts, tags):
    if len(pts) < 2: return None
    return (*pts[0], *pts[-1], *(tags.get(key) for key in KINDS))

def build(source, atlas, output):
    import osmium
    with source.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    if digest != SHA256:
        raise ValueError(f'Snapshot hash differs from docs/data/Map-data.md: {digest}')

    expected = collections.defaultdict(set)
    files = sorted(atlas.glob('tile-*.json.gz'))
    if not files: raise ValueError('No compressed atlas files')
    for path in files:
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            dataset = json.load(f)
        for item in dataset['elements']:
            tags = item['tags']
            geometry = item.get('geometry', [])
            if item['type'] != 'way' or not geometry or not any(key in tags for key in KINDS):
                continue
            key = signature([(p['lat'],p['lon']) for p in (geometry[0],geometry[-1])], tags)
            expected[item['id']].add(key)
    ways = {}
    counts = collections.Counter()
    reader = osmium.FileProcessor(str(source), osmium.osm.NODE | osmium.osm.WAY).with_locations('flex_mem')
    for way in reader.with_filter(osmium.filter.KeyFilter(*FIELDS)):
        if way.id not in expected: continue
        if len(way.nodes) < 2: continue
        bounds = [way.nodes[0], way.nodes[-1]]
        if not all(n.location.valid() for n in bounds): continue
        key = signature([(round(n.lat,6),round(n.lon,6)) for n in bounds], way.tags)
        if key not in expected[way.id]: continue
        tags = {k:v for k in FIELDS if (v:=way.tags.get(k)) and len(v)<120}
        if tags:
            ways[way.id] = [*key, tags]
            counts.update(tags.keys())
    if not ways: raise ValueError('No endpoint-matched geometry tags')
    output.write_bytes(gzip.compress((json.dumps({
        'source':SOURCE,'sha256':digest,'snapshot':'2026-12-01',
        'attribution':'© OpenStreetMap contributors','license':'ODbL-1.0',
        'counts':dict(sorted(counts.items())), 'ways':dict(sorted(ways.items()))
    },ensure_ascii=False,separators=(',',':'))+'\n').encode(),compresslevel=9,mtime=0))
    print(f'{len(ways):,} enriched ways ({output.stat().st_size:,} bytes): {dict(sorted(counts.items()))}')

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path,help='Pinned OsmAnd Karnataka OSM PBF')
    p.add_argument('--atlas',type=Path,default=Path('atlas'),help='Published atlas tile directory')
    p.add_argument('--output',type=Path,default=Path('atlas/osm-way-tags.json.gz'))
    a = p.parse_args()
    build(a.source,a.atlas,a.output)
