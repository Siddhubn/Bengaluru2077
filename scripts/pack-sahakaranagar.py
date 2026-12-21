#!/usr/bin/env python3
"""Generate visual-only Sahakaranagar landscape from the pinned Karnataka extract."""
import argparse
import hashlib
import importlib.util
import json
import math
import random
from pathlib import Path

import osmium
from shapely import make_valid
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.prepared import prep

mod = importlib.util.spec_from_file_location('tiles', Path(__file__).with_name('pack-hebbal-scenery.py'))
tiles = importlib.util.module_from_spec(mod)
mod.loader.exec_module(tiles)

PIN = '0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
PARKS = [249189384, 310909648, 552430276, 594570786]
PLAY = [1288366074, 200864657]
TEMPLE_SITE = 781846361
TEMPLE_SHELL = 1278156592
PATH = 689305698
AREA = (-1660, -10440, -765, -9945)

def project(location):
    scale = math.pi * 6371008.8 / 180
    return ((location.lon - 77.5946) * scale * math.cos(math.radians(12.9716)),
            (12.9716 - location.lat) * scale)

def owner(x,z):
    return f'{math.floor(x/600)}_{math.floor(z/600)}'

def poly(points):
    return make_valid(Polygon(points))

def rounds(points):
    return [[round(x,2), round(z,2)] for x,z in points]

def polys(g):
    if g.is_empty:
        return
    if g.geom_type == 'Polygon':
        if g.area > 1:
            yield [rounds(g.exterior.coords[:-1]), *[rounds(h.coords[:-1]) for h in g.interiors if Polygon(h).area > .10]]
    elif hasattr(g,'geoms'):
        for v in g.geoms:
            yield from polys(v)

def generate(root,pbf):
    with pbf.open('rb') as fh:
        if hashlib.file_digest(fh,'sha256').hexdigest() != PIN:
            raise ValueError('Unexpected source revision')
    ids = PARKS + PLAY + [TEMPLE_SITE,TEMPLE_SHELL,PATH]
    ways = {}
    proc = osmium.FileProcessor(str(pbf),osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.IdFilter(ids))
    for w in proc:
        if not w.is_way():
            continue
        points = [project(n.location) for n in w.nodes if n.location.valid()]
        if len(points) < 3:
            raise ValueError(f'Incomplete geometry for {w.id}')
        ways[w.id] = points
    if set(ways) != set(ids):
        raise ValueError('Missing one of the verified Sahakaranagar features')
    land = box(*AREA)
    padded = land.buffer(80)
    bounds = padded.bounds
    street,walk,buildings,water = [],[],[],[]
    for t in tiles.reader(root/'data/ride-city','streets',bounds):
        for row, target in ([*( (r,street) for r in t['roads']+t['structures']),*( (r,walk) for r in t['walk'] if r[0]!=PATH)]):
            axis = LineString(row[13])
            if axis.intersects(padded):
                target.append(axis.buffer(row[2]/2+.19))
    for t in tiles.reader(root/'data/city-buildings','footprints',land.buffer(1250).bounds):
        for b in t['buildings']:
            g=make_valid(Polygon(b['rings'][0],b['rings'][1:]))
            if g.intersects(padded):
                buildings.append(g)
    for p in json.loads((root/'public/ride/open-water.json').read_text())['polygons']:
        if box(*p['bbox']).intersects(padded):
            water.append(make_valid(Polygon(p['rings'][0],p['rings'][1:])))
    street = unary_union(street)
    no_paving = unary_union([street,*buildings,*water])
    path = LineString(ways[PATH])
    playground = unary_union([poly(ways[i]) for i in PLAY])
    green = unary_union([poly(ways[i]) for i in PARKS])
    no_trees = unary_union([street.buffer(3.55),unary_union(walk).buffer(2.4),
                           path.buffer(3.9),playground.buffer(2),unary_union(buildings+water).buffer(3.5)])
    eligible = prep(green.buffer(-1.4).difference(no_trees))
    out={}
    def slot(tile):
        return out.setdefault(tile, {'trees':[],'areas':[]})
    def add(area_id,surface,g):
        if g.is_empty:
            return
        for ix in range(math.floor(g.bounds[0]/600),math.floor(g.bounds[2]/600)+1):
            for iz in range(math.floor(g.bounds[1]/600),math.floor(g.bounds[3]/600)+1):
                ring_list=list(polys(g.intersection(box(ix*600,iz*600,(ix+1)*600,(iz+1)*600))))
                for rings in ring_list:
                    slot(f'{ix}_{iz}')['areas'].append({'id':area_id,'surface':surface,'rings':rings})
    for i in PARKS:
        add(i,'lawn',poly(ways[i]).difference(no_paving))
    for i in PLAY:
        add(i,'play',poly(ways[i]).difference(no_paving))
    # Suppress decorative layers within road/footprint outlines. No new paths.
    add(PATH,'path',path.buffer(.74,cap_style='flat',join_style='round').intersection(poly(ways[PARKS[0]])).difference(no_paving))
    for ix in range(math.floor(AREA[0]/8.8),math.ceil(AREA[2]/8.8)):
        for iz in range(math.floor(AREA[1]/8.8),math.ceil(AREA[3]/8.8)):
            rng=random.Random(f'Sahakara:{ix}:{iz}')
            x,z=(round((i+rng.uniform(.18,.82))*8.8,2) for i in (ix,iz))
            if eligible.contains(Point(x,z)):
                points=slot(owner(x,z))['trees']
                if len(points)<150:
                    points.append([x,z,round(rng.uniform(3.8,8.1),2),rng.randrange(5)])
    site=poly(ways[TEMPLE_SITE])
    if not site.covers(poly(ways[TEMPLE_SHELL])):
        raise ValueError('Temple model no longer matches the verified compound')
    return {'sourceSha256':PIN,'temple':{'siteId':TEMPLE_SITE,'id':TEMPLE_SHELL,'ring':rounds(ways[TEMPLE_SHELL][:-1])},'tiles':out}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('root','pbf','out'):
        parser.add_argument(name,type=Path)
    args=parser.parse_args()
    args.out.write_text(json.dumps(generate(args.root,args.pbf),separators=(',',':'))+'\n')
