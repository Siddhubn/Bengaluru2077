#!/usr/bin/env python3
"""Replay the Hebbal scenery placement from checked-in ODbL shards (.json + .bin)."""
import argparse
import gzip
import json
import math
import random
from pathlib import Path

from shapely import make_valid
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.prepared import prep

HEBBAL = (-1540, -8900, -100, -7790)

def reader(base, stem, bounds):
    index = json.loads((base / 'manifest.json').read_text())
    size = index['tileSize']
    for tile in index['tiles']:
        x, z = (int(v) * size for v in tile['id'].split('_'))
        if not box(x, z, x + size, z + size).intersects(box(*bounds)):
            continue
        with (base / f"{stem}-{tile['shard']:02}.bin").open('rb') as fp:
            fp.seek(tile['offset'])
            yield json.loads(gzip.decompress(fp.read(tile['bytes'])))

def scenery(root):
    lake = json.loads((root / 'src/ride/hebbal-landmarks.json').read_text())['lake']
    outer, *holes = lake['rings']
    water_data = json.loads((root / 'public/ride/open-water.json').read_text())
    water = unary_union([make_valid(Polygon(p['rings'][0], p['rings'][1:])) for p in water_data['polygons']
                         if box(*p['bbox']).intersects(box(*HEBBAL))])
    banned, eligible = [water.buffer(1.4)], [Polygon(r).buffer(-4) for r in holes]
    street_dir = root / 'data/ride-city'
    # Street geometry and width match the rendered roads. Guard existing
    # ramps, rail, paths, mapped buildings and water, not only asphalt.
    streetArea = (HEBBAL[0]-45, HEBBAL[1]-45, HEBBAL[2]+45, HEBBAL[3]+45)
    for tile in reader(street_dir, 'streets', streetArea):
        for row in tile['roads'] + tile['walk'] + tile['structures']:
            if len(row[13]) > 1:
                banned.append(LineString(row[13]).buffer(row[2]/2+3.9))
        eligible.extend(make_valid(Polygon(r)) for k,r in tile['land'] if k=='green' and len(r)>2)
    # Look one cell beyond the planting bounds for owner-based footprints.
    pad = 1200
    for tile in reader(root / 'data/city-buildings', 'footprints',
                       (HEBBAL[0]-pad, HEBBAL[1]-pad, HEBBAL[2]+pad, HEBBAL[3]+pad)):
        for b in tile['buildings']:
            if not b['rings'] or len(b['rings'][0])<3:
                continue
            shape = make_valid(Polygon(b['rings'][0], b['rings'][1:]))
            if shape.intersects(box(*streetArea)):
                banned.append(shape.buffer(3.8))
    # Reconstruct the visual, non-surveyed canopy only in pinned green areas
    # and the three mapped dry islands, never by filling the road shoulders.
    region = unary_union(eligible).intersection(box(*HEBBAL)).difference(unary_union(banned))
    allows = prep(region)
    tiles = {}
    for ix in range(math.floor(HEBBAL[0]/11), math.ceil(HEBBAL[2]/11)):
        for iz in range(math.floor(HEBBAL[1]/11), math.ceil(HEBBAL[3]/11)):
            rng = random.Random(f"hebbal-canopy-{ix}:{iz}")
            x, z = (round((i+rng.uniform(.19,.81))*11, 2) for i in (ix,iz))
            if allows.contains(Point(x,z)):
                key = f"{math.floor(x/600)}_{math.floor(z/600)}"
                rows = tiles.setdefault(key, [])
                if len(rows)<98:
                    rows.append([x,z,round(rng.uniform(3.6,8.4),2),rng.randrange(5)])
    return tiles

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('root', type=Path)
    p.add_argument('out', type=Path)
    a = p.parse_args()
    a.out.write_text(json.dumps(scenery(a.root), separators=(',', ':')) + '\n')
