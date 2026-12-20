#!/usr/bin/env python3
"""Retain explicit public-transport shelter evidence from the pinned OSM snapshot."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import osmium

PIN = '0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'


def extract(pbf, stop_data):
    with pbf.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != PIN:
            raise ValueError('Wrong OSM snapshot')
    stops = {s['id']: s for s in stop_data['stops'] if s['kind'] != 'stop_position'}
    explicit = {}
    nearby = {}
    cell = 8
    for k, p in stops.items():
        nearby.setdefault((math.floor(p['x']/cell), math.floor(p['z']/cell)), []).append((k, p))
    for typ, entity in [('n', osmium.osm.NODE), ('w', osmium.osm.WAY)]:
        ids = [int(k[1:]) for k in stops if k.startswith(typ)]
        for source in osmium.FileProcessor(pbf, entity).with_filter(osmium.filter.IdFilter(ids)):
            t = source.tags
            flag = t.get('shelter')
            if flag in ('yes', 'no') or t.get('covered') == 'yes' and flag != 'no':
                explicit[typ + str(source.id)] = flag if flag in ('yes','no') else 'yes'
    # Independent point shelters match only one nearby platform. Exclude
    # ambiguous/duplicate platforms instead of sharing a canopy across a road.
    plane = math.pi * 6371008.8 / 180
    for source in osmium.FileProcessor(pbf, osmium.osm.NODE).with_filter(osmium.filter.TagFilter(('amenity','shelter'))):
        if source.tags.get('shelter_type') not in ('public_transport', 'bus_stop') or not source.location.valid():
            continue
        x = (source.location.lon - 77.5946) * plane * math.cos(math.radians(12.9716))
        z = (12.9716 - source.location.lat) * plane
        a, b = math.floor(x/cell), math.floor(z/cell)
        matches = []
        for i in range(a-1, a+2):
            for j in range(b-1, b+2):
                matches.extend((math.hypot(x-p['x'],z-p['z']),k) for k,p in nearby.get((i,j), ()))
        matches.sort()
        if matches and matches[0][0] <= 4 and (len(matches)==1 or matches[1][0]-matches[0][0] >= 2):
            explicit.setdefault(matches[0][1], 'yes')
    return {'sourceSha256': PIN, 'flags': dict(sorted(explicit.items()))}


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('pbf',type=Path)
    args.add_argument('--stops',type=Path,default=Path('public/ride/bmtc.json'))
    args.add_argument('--out',type=Path,default=Path('src/ride/bmtc-shelter-evidence.json'))
    a = args.parse_args()
    result = extract(a.pbf, json.loads(a.stops.read_text()))
    a.out.write_text(json.dumps(result,separators=(',',':'))+'\n')
    print({flag:list(result['flags'].values()).count(flag) for flag in ('yes','no')})
