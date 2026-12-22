#!/usr/bin/env python3
"""Generate the direction-checked Ragigudda–Silk Board ride profile overlay."""
import argparse
from collections import defaultdict
import hashlib
import importlib
import json
import math
from pathlib import Path

esteem = importlib.import_module('pack-esteem-corridor')
base = esteem.base
ROOT = Path(__file__).resolve().parents[1]

# Pinned OSM directed endpoints and relative levels. Actual shared source nodes,
# not XY crossings, authorize the road-to-road transitions in this table.
WAYS = {
    1458899351: (8239947075, 8239947055, 1),
    1458899350: (8239947055, 13379577436, 2),
    886153772: (13379577436, 12040966323, 1),
    1299917514: (12040966323, 12040966310, 1),
    1299932382: (12041127738, 12040966310, 1),
    519734960: (12040966310, 5067333236, 1),
    1299917512: (5067333236, 12057714071, 1),
    1299917517: (5067333236, 12041127735, 1),
    1301808818: (12041127735, 12167530150, 1),
    1254771465: (12969313170, 8239947031, 2),
    1351994264: (8239947031, 12969313169, 1),
    1422778330: (12969313169, 13075406639, 1),
    886153773: (12969313169, 13379577435, 1),
    1458899348: (13379577435, 8239947056, 2),
    1458899349: (8239947056, 8239947052, 1),
}
ENTRY = {
    8239947075: (1422513622, 1458899351, 'Ragigudda–Silk Board Flyover · eastbound'),
    12041127738: (1301808820, 1299932382, 'Silk Board · BTM entry ramp'),
    12969313170: (1411430413, 1254771465, 'Silk Board Ramp D · HSR to Ragigudda'),
}
EXIT = {
    12057714071: 1301808819,
    12167530150: 1314562830,
    8239947052: 1422513621,
    13075406639: 1422778329,
}
D = [1254771465, 1351994264]
HEIGHT = 5.6


def assert_source(pbf, atlas):
    with pbf.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != base.base.PIN:
            raise ValueError('Unexpected pinned OSM extract')
    m = json.loads((atlas/'manifest.json').read_text())
    if (m['sourceSha256'], m['boundaryId'], m['boundaryVersion'], m['version']) != (
            base.base.PIN, 7902476, 42, '20261201-v2'):
        raise ValueError('Unexpected pinned street atlas')
    raw = esteem.source_ways(pbf, {*WAYS, *(v[0] for v in ENTRY.values()), *EXIT.values()})
    for way, (tags, p) in raw.items():
        access = next((tags[k] for k in ('motorcycle', 'motor_vehicle', 'vehicle', 'access') if tags.get(k)), 'yes')
        if (tags.get('highway') not in ('primary', 'primary_link')
                or tags.get('oneway') != 'yes' or tags.get('oneway:motorcycle', 'yes') != 'yes'
                or tags.get('construction') or tags.get('tunnel', 'no') != 'no'
                or access not in base.PERMIT or any(tags.get(k) for k in base.RESTRICT)):
            raise ValueError(f'Changed source tags for {way}: {tags}')
        if way in WAYS:
            if (p[0][0], p[-1][0], int(tags.get('layer', '0'))) != WAYS[way] or tags.get('bridge') not in ('yes', 'viaduct'):
                raise ValueError(f'Changed grade connectivity {way}')
        elif tags.get('bridge','no') != 'no' or tags.get('layer','0') != '0':
            raise ValueError(f'Changed surface portal {way}')
    # Opening is corroborated by Afcons' April 2026 bulletin. The old '(u/c)'
    # is a stale name, not a construction or restricted highway tag.
    return m, raw


def easing(t):
    t = max(0, min(1, t))
    return t*t*(3-2*t)


def eased_linear(d, length, edge=35):
    # A bounded-slope central run, with eased derivatives at both ends.
    # Keeps the model below the nearby metro before the final road merge.
    d=max(0.,min(length,d))
    peak=1/(length-edge)
    if d<edge:
        return peak*d*d/(2*edge)
    if d>length-edge:
        return 1-peak*(length-d)**2/(2*edge)
    return peak*(d-edge/2)


def generate(pbf, atlas):
    manifest, source = assert_source(pbf, atlas)
    pieces = defaultdict(list)
    arrivals, departures = set(), set()
    shards = {}
    portals = set(ENTRY) | set(EXIT)
    for tile in manifest['tiles']:
        key = tile['id']
        x,z = map(int,key.split('_'))
        # This group lies near the mapped southern city centre.
        if not (-4<=x<=8 and 8<=z<=13):
            continue
        shard=tile['shard']
        if shard not in shards:
            shards[shard] = (atlas / f'streets-{shard:02d}.bin').read_bytes()
        record = esteem.payload(tile, shards)
        for r in record['roads']:
            for a,b in zip(r[14],r[14][1:]):
                for p,q in base.grades.traversal(a,b,r[3]):
                    if p in portals:
                        departures.add((p,r[0],tuple(r[13][r[14].index(p)])))
                    if q in portals:
                        arrivals.add((q,r[0],tuple(r[13][r[14].index(q)])))
        for part,r in enumerate(record['structures']):
            if r[0] not in WAYS:
                continue
            if not (r[10]==WAYS[r[0]][2] and not r[11] and r[3]==1 and len(r)==16
                    and r[15].get('motor') and r[15].get('tag') in ('yes','viaduct')):
                raise ValueError(f'Unexpected packed grade data {key}/{part}')
            pieces[r[0]].append((key,part,r))
    # Chain tile-owner pieces by identical source/synthetic endpoint. Positive
    # OSM node IDs are audited independently against the pinned source.
    chains = {}
    lengths = {}
    coordinates = {}
    for way,(origin,exit,_) in WAYS.items():
        runs={(tuple(r[13][0]),r[14][0]):(key,part,r) for key,part,r in pieces[way]}
        if len(runs)!=len(pieces[way]):
            raise ValueError(f'Duplicate packed pieces for {way}')
        cursor=next((k for k in runs if k[1]==origin),None)
        if cursor is None:
            raise ValueError(f'Missing origin for {way}')
        chain=[]; d=0.
        while cursor in runs:
            key,part,r=runs.pop(cursor)
            distances=[d]
            for p,q in zip(r[13],r[13][1:]):
                distances.append(distances[-1]+math.dist(p,q))
            d=distances[-1]
            chain.append((key,part,r,distances))
            for p,n in zip(r[13],r[14]):
                if not n:
                    continue
                if coordinates.setdefault(n, tuple(p)) != tuple(p):
                    raise ValueError(f'Non-coincident source node {n}')
            cursor=(tuple(r[13][-1]),r[14][-1])
        if runs or cursor[1]!=exit:
            raise ValueError(f'Broken source chain for {way}')
        for n in (origin,exit):
            actual=next(p for nid,p in source[way][1] if nid==n)
            if math.dist(actual,coordinates[n])>.016:
                raise ValueError(f'Packed node differs from source {n}')
        chains[way]=chain;lengths[way]=d

    for n,(surface,way,_) in ENTRY.items():
        if (n,surface,coordinates[n]) not in arrivals or source[surface][1][-1][0]!=n:
            raise ValueError(f'Missing directed at-grade entry {n}')
    for n,surface in EXIT.items():
        if (n,surface,coordinates[n]) not in departures or source[surface][1][0][0]!=n:
            raise ValueError(f'Missing directed at-grade exit {n}')
    # Reachability from real at-grade arrivals and to real at-grade departures;
    # disconnected ends cannot be opened as orphaned segments.
    forward,reverse=defaultdict(set),defaultdict(set)
    for a,b,_ in WAYS.values():
        forward[a].add(b);reverse[b].add(a)
    def reached(initial,graph):
        nodes=set(initial);pending=list(initial)
        while pending:
            for n in graph[pending.pop()]-nodes:
                nodes.add(n);pending.append(n)
        return nodes
    if not all(a in reached(ENTRY,forward) and b in reached(EXIT,reverse)
               for a,b,_ in WAYS.values()):
        raise ValueError('Unresolved directional branch')

    def profile(way,d):
        a,b,_=WAYS[way]; length=lengths[way]
        if way in D:
            # Afcons reports a maximum 28 m height for the D connector.
            # Model its 909 m source chain with a 425 m climb from HSR,
            # a short top section over the existing rail and Hosur flyover,
            # and a continuous descent to the lower double deck.
            s=d+(lengths[D[0]] if way==D[1] else 0)
            total=sum(lengths[w] for w in D)
            return (28*easing(s/425) if s<425 else
                    28 if s<=520 else 28-(28-HEIGHT)*eased_linear(s-520,total-620))
        # Lower road and the separate A/B/C/E ramps retain their relative
        # geometry but share one road deck datum. OSM layer tags jump at
        # Jayadeva, where the EXISTING Yellow Line model stays at 11.2m:
        # 11.2m road height would incorrectly place motorcycles on the rail.
        ratio=1.
        if a in ENTRY:
            ratio=min(ratio,d/min(100,length))
        if b in EXIT:
            ratio=min(ratio,(length-d)/min(100,length))
        return HEIGHT*easing(ratio)

    tiles=defaultdict(lambda:{'roads':[],'grades':[]})
    node_heights={}
    for way,chain in chains.items():
        for key,part,r,ds in chain:
            ys=[round(profile(way,d),3) for d in ds]
            for a,b,d,e in zip(ys,ys[1:],ds,ds[1:]):
                if abs(b-a)>(e-d)*.10+.0011:
                    raise ValueError(f'Grade too steep {way}/{key}')
            for n,y in zip(r[14],ys):
                if n and abs(node_heights.setdefault(n,y)-y)>.0011:
                    raise ValueError(f'Grade discontinuity at source node {n}')
            tiles[key]['grades'].append([part,way,ys])
    if any(node_heights[n]!=0 for n in portals):
        raise ValueError('At-grade portal elevation mismatch')
    starts=[]
    for n,(_,way,label) in ENTRY.items():
        row=chains[way][0][2];a,b=row[13][:2]
        starts.append(dict(x=a[0],z=a[1],heading=round(math.atan2(b[0]-a[0],a[1]-b[1]),5),
                           wayId=way,nodeId=n,level=WAYS[way][2],span=round(lengths[way]),label=label))
    return dict(version=1,atlasVersion=manifest['version'],sourceDate=manifest['sourceDate'],
                sourceSha256=manifest['sourceSha256'],boundaryId=manifest['boundaryId'],license=manifest['license'],
                starts=starts,tiles={key:tiles[key] for key in sorted(tiles)})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf',type=Path)
    parser.add_argument('--atlas',type=Path,default=ROOT/'data/ride-city')
    parser.add_argument('--output',type=Path,default=ROOT/'data/ride-city/silk-board-corridor.json')
    a=parser.parse_args()
    model=generate(a.pbf,a.atlas)
    a.output.write_text(json.dumps(model,ensure_ascii=False,separators=(',',':'))+'\n')
    print(f'Silk Board corridor: {len(model["tiles"])} tiles, {len(WAYS)} source ways and {len(model["starts"])} starts')
