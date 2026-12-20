#!/usr/bin/env python3
"""Build the Esteem Mall corridor overlay against the pinned Bengaluru street atlas."""
import argparse
from collections import defaultdict
import gzip
import hashlib
import importlib
import json
import math
from pathlib import Path
import re

base = importlib.import_module('pack-ride-city')
ORIGIN = Path(__file__).resolve().parents[1]
CONDITION = 'no @ (2027 Sep 04 >=)'
# Source way ID: ordered entry and exit OSM nodes. The overlay is a snapshot
# of permission in December 2026, not a real-time driving advisory.
SURFACE = {
    1554182748: (6887861210, 11913650424),
    1289169664: (11913650424, 11954211381),
    1554182749: (12553535777, 2611179274),
    1289169665: (11954211382, 2611179106),
    1284167425: (2611179106, 2611179103),
    971335093: (2611179103, 6856463604),
    369845100: (6856463604, 8989801914),
    971335104: (8989801913, 332955193),
    1278555484: (332955193, 2408528591),
}
GRADES = {
    369868961: (11954211381, 3736935195, 6.0, 'Esteem Mall–Yelahanka Flyover · northbound'),
    369845099: (2611179274, 11954211382, 6.0, 'Esteem Mall–Yelahanka Flyover · southbound'),
    377857854: (1748652054, 282767981, 2.4, 'Bellary Road · Hebbal northbound bridge'),
    377832185: (2937058864, 1748652096, 2.4, 'Bellary Road · Hebbal southbound bridge'),
    971335103: (8989801911, 8989801910, .85, 'Bellary Road · Esteem Mall northbound bridge'),
    971335101: (8989801909, 8989801908, .85, 'Bellary Road · Esteem Mall local bridge'),
    971335105: (8989801914, 8989801913, .85, 'Bellary Road · Esteem Mall southbound bridge'),
}
FUTURE = {*SURFACE, 369868961, 369845099, 971335105}


def source_ways(path, wanted):
    import osmium
    reader = (osmium.FileProcessor(str(path), osmium.osm.WAY | osmium.osm.NODE)
              .with_locations('flex_mem').with_filter(osmium.filter.KeyFilter('highway')))
    result = {}
    for w in reader:
        if w.is_node() or w.id not in wanted:
            continue
        nodes = [(n.ref, base.base.project(n.lat, n.lon)) for n in w.nodes]
        result[w.id] = (dict(w.tags), nodes)
        if wanted == result.keys():
            return result
    raise ValueError(f'Missing OSM ways: {wanted - result.keys()}')


def payload(tile, shards):
    shard = shards[tile['shard']]
    start, end = tile['offset'], tile['offset'] + tile['bytes']
    raw = shard[start:end]
    if hashlib.sha256(raw).hexdigest() != tile['sha256']:
        raise ValueError(f'Wrong fixture bytes for {tile["id"]}')
    return json.loads(gzip.decompress(raw))


def surface_runs(way, tags, nodes):
    def val(key):
        return tags.get(key, '')
    lanes = int(val('lanes'))
    width = round(lanes * 3.05, 2)
    speed = int(val('maxspeed')) if re.fullmatch(r'[1-9][0-9]?', val('maxspeed')) else 0
    sidewalk = val('sidewalk') if val('sidewalk') in ('yes', 'both', 'left', 'right') else ''
    meta = [way, 'trunk', width, 1, lanes, val('surface'), speed, val('name'),
            val('name:kn'), sidewalk, 0, 0, 0]
    owner, points, ids = None, [], []
    for (p_id, p), (q_id, q) in zip(nodes, nodes[1:]):
        count = max(1, math.ceil(math.dist(p, q)/74))
        end, end_id = p, p_id
        for i in range(1, count+1):
            start, start_id = end, end_id
            end = q if i == count else tuple(a + (b-a)*i/count for a,b in zip(p,q))
            end_id = q_id if i == count else 0
            key = base.tile(*(sum(pair)/2 for pair in zip(start,end)))
            a, b = ([round(n,2) for n in point] for point in (start,end))
            if a == b:
                continue
            if key != owner or points[-1] != a:
                if points:
                    yield owner, meta + [points, ids]
                owner, points, ids = key, [a], [start_id]
            points.append(b)
            ids.append(end_id)
    if points:
        yield owner, meta + [points, ids]


def generate(path, atlas):
    from shapely.geometry import LineString
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest() != base.base.PIN:
            raise ValueError('Unexpected pinned OSM extract')
    city, version = base.base.build_boundary(path)
    manifest = json.loads((atlas / 'manifest.json').read_text())
    if (manifest['sourceSha256'],manifest['boundaryId'],manifest['boundaryVersion']) != (base.base.PIN,base.base.CITY,version):
        raise ValueError('Atlas and municipal boundary provenance mismatch')
    way_specs = {**SURFACE, **{w:spec[:2] for w,spec in GRADES.items()}}
    raw = source_ways(path, way_specs.keys())
    overlay = defaultdict(lambda: {'roads':[], 'grades':[]})
    for w,(tags,nodes) in raw.items():
        endpoints = nodes[0][0], nodes[-1][0]
        restriction = {k:v for k in base.RESTRICT if (v:=tags.get(k))}
        access = next((tags[k] for k in ('motorcycle','motor_vehicle','vehicle','access') if tags.get(k)), 'yes')
        if (endpoints != way_specs[w] or tags.get('highway') != 'trunk' or tags.get('oneway') != 'yes'
                or tags.get('oneway:motorcycle', 'yes') != 'yes' or tags.get('construction')
                or tags.get('tunnel','no') != 'no' or access not in base.PERMIT
                or restriction != ({'motorcycle:conditional':CONDITION} if w in FUTURE else {})
                or tags.get('bridge','no') != ('yes' if w in GRADES else 'no')
                or tags.get('layer','0') != ('1' if w in GRADES else '0')
                or not city.covers(LineString([p for _,p in nodes]))):
            raise ValueError(f'Open source alignment, access or boundary no longer matches {w}')
        if w in SURFACE:
            for key,row in surface_runs(w,tags,nodes):
                overlay[key]['roads'].append(row)

    pieces = defaultdict(list)
    origins, exits = set(), set()
    shards = {i:(atlas / f'streets-{i:02}.bin').read_bytes() for i in {t['shard'] for t in manifest['tiles']}}
    allowed_nodes = {n for a,b in way_specs.values() for n in (a,b)}
    for tile in manifest['tiles']:
        key = tile['id']
        x,z = map(int,key.split('_'))
        if not (-3<=x<=1 and -24<=z<=-10):
            continue
        record = payload(tile,shards)
        if key in overlay and {r[0] for r in record['roads']}.intersection(r[0] for r in overlay[key]['roads']):
            raise ValueError(f'Duplicate overlay roadway in {key}')
        for r in record['roads'] + overlay.get(key,{}).get('roads',[]):
            for a,b in zip(r[14],r[14][1:]):
                for entry,exit in base.grades.traversal(a,b,r[3]):
                    if entry in allowed_nodes:
                        exits.add((entry,tuple(r[13][r[14].index(entry)])))
                    if exit in allowed_nodes:
                        origins.add((exit,tuple(r[13][r[14].index(exit)])))
        for part,r in enumerate(record['structures']):
            if r[0] in GRADES:
                if r[10]!=1 or r[11] or r[3]!=1 or len(r)!=16 or r[15] != {'tag':'yes','motor':r[0] not in FUTURE}:
                    raise ValueError(f'Unexpected packed structure metadata in {key}/{part}')
                pieces[r[0]].append((key,part,r))
    if not set(overlay).issubset({m['id'] for m in manifest['tiles']}):
        raise ValueError('Overlay must belong to a loaded base tile')

    starts = []
    for way,(origin,exit,height,label) in GRADES.items():
        runs = {(tuple(r[13][0]),r[14][0]):(key,part,r) for key,part,r in pieces[way]}
        entry = next((k for k in runs if k[1]==origin), None)
        head = entry
        chain = []
        length = 0
        while head in runs:
            key,part,r = runs.pop(head)
            d = [length]
            for a,b in zip(r[13],r[13][1:]):
                d.append(d[-1] + math.dist(a,b))
            length = d[-1]
            chain.append((key,part,r,d))
            head = (tuple(r[13][-1]),r[14][-1])
        if not chain or runs or head[1]!=exit or (origin,entry[0]) not in origins or (exit,head[0]) not in exits:
            raise ValueError(f'Unclosed direction-correct portals for {way}')
        # Illustrative vertical envelopes; OSM has horizontal alignment, not cross sections.
        # Long decks use a 100 m approach; short crossings use their available transition.
        ramp = min(100,length/2)
        def profile(d):
            u = max(0,min(1,d/ramp,(length-d)/ramp))
            return round(height*u*u*(3-2*u),3)
        for key,part,r,d in chain:
            z = [profile(p) for p in d]
            if any(abs(b-a)>(y-x)*.10+.0011 for a,b,x,y in zip(z,z[1:],d,d[1:])):
                raise ValueError(f'Grade envelope too steep for {way}')
            overlay[key]['grades'].append([part,way,z])
        a,b = chain[0][2][13][:2]
        starts.append(dict(x=a[0],z=a[1],heading=round(math.atan2(b[0]-a[0],a[1]-b[1]),5),
                           wayId=way,nodeId=origin,level=1,span=round(length),label=label))

    return dict(version=1,atlasVersion=manifest['version'],sourceDate=manifest['sourceDate'],
                sourceSha256=manifest['sourceSha256'],boundaryId=manifest['boundaryId'],
                license=manifest['license'],starts=starts,
                tiles={key:overlay[key] for key in sorted(overlay)})


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('pbf',type=Path)
    p.add_argument('--atlas',type=Path,default=ORIGIN/'data'/'ride-city')
    p.add_argument('--output',type=Path,default=ORIGIN/'data'/'ride-city'/'esteem-corridor.json')
    args = p.parse_args()
    model = generate(args.pbf,args.atlas)
    args.output.write_text(json.dumps(model, ensure_ascii=False, separators=(',',':'))+'\n')
    print(f'Esteem corridor: {len(model["tiles"])} tiles; {len(model["starts"])} grade starts')
