#!/usr/bin/env python3
"""Pack visual-only Palace Grounds scenery from the pinned city snapshot."""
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

mod=importlib.util.spec_from_file_location('tiles',Path(__file__).with_name('pack-hebbal-scenery.py'))
tiles=importlib.util.module_from_spec(mod)
mod.loader.exec_module(tiles)
PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
PALACE=143384387
GARDEN=143384384
LAKE=175293916
WALLS=[172947359,172947360,172947363,172947364,172947366,172947367]
HALLS=[400449960,1338260828,1338260831,1338260832,1338260833]
AREA=(-1550,-4780,-20,-2630)

def project(l):
    scale=math.pi*6371008.8/180
    return ((l.lon-77.5946)*scale*math.cos(math.radians(12.9716)),(12.9716-l.lat)*scale)

def owner(x,z):return f'{math.floor(x/600)}_{math.floor(z/600)}'
def rnd(points):return [[round(x,2),round(z,2)] for x,z in points]
def poly(points):return make_valid(Polygon(points))
def lines(g):
    if g.geom_type=='LineString' and g.length>2:
        yield rnd(g.coords)
    elif hasattr(g,'geoms'):
        for q in g.geoms:yield from lines(q)

def generate(root,pbf,ways=None):
    if ways is None:
        with pbf.open('rb') as fh:
            if hashlib.file_digest(fh,'sha256').hexdigest()!=PIN:raise ValueError('Unexpected source revision')
        ids=[PALACE,GARDEN,LAKE,*WALLS,*HALLS]
        ways={}
        for o in osmium.FileProcessor(str(pbf),osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.IdFilter(ids)):
            if o.is_way():ways[o.id]=[project(n.location) for n in o.nodes if n.location.valid()]
        if set(ways)!=set(ids):raise ValueError('Incomplete Palace Grounds source geometry')
    area=box(*AREA)
    zone=area.buffer(80)
    roads,buildings,green=[],[],[]
    for t in tiles.reader(root/'data/ride-city','streets',zone.bounds):
        for r in t['roads']+t['walk']+t['structures']:
            g=LineString(r[13])
            if g.intersects(zone):roads.append(g.buffer(r[2]/2+2.1))
        for k,r in t['land']:
            if k=='green' and len(r)>2:green.append(poly(r))
    for t in tiles.reader(root/'data/city-buildings','footprints',zone.buffer(1200).bounds):
        for b in t['buildings']:
            g=make_valid(Polygon(b['rings'][0],b['rings'][1:]))
            if g.intersects(zone):buildings.append(g)
    water=[poly(ways[LAKE])]
    for p in json.loads((root/'public/ride/open-water.json').read_text())['polygons']:
        if box(*p['bbox']).intersects(zone):water.append(make_valid(Polygon(p['rings'][0],p['rings'][1:])))
    no_roads=unary_union(roads)
    no_buildings=unary_union(buildings)
    water_union=unary_union(water)
    wall_union=unary_union([LineString(ways[i]) for i in WALLS])
    garden=poly(ways[GARDEN])
    # Preserve the formal central lawn and all mapped ways/entrances. No
    # vegetation in the event hall courts unless there is a mapped green patch.
    eligible=prep(unary_union(green).intersection(area).difference(
        unary_union([no_roads.buffer(3),no_buildings.buffer(3.6),water_union.buffer(2.5),wall_union.buffer(2.5),garden.buffer(-5)])))
    out={}
    def slot(id):return out.setdefault(id,{'trees':[],'walls':[]})
    for ix in range(math.floor(AREA[0]/12.0),math.ceil(AREA[2]/12.0)):
        for iz in range(math.floor(AREA[1]/12.0),math.ceil(AREA[3]/12.0)):
            rng=random.Random(f'palace-grounds:{ix}:{iz}')
            x,z=(round((i+rng.uniform(.17,.83))*12.0,2) for i in (ix,iz))
            if eligible.contains(Point(x,z)):
                t=slot(owner(x,z))['trees']
                if len(t)<85:t.append([x,z,round(rng.uniform(5.2,10.8),2),rng.randrange(5)])
    for id in WALLS:
        wall=LineString(ways[id]).intersection(area).difference(no_roads.buffer(.65).union(no_buildings.buffer(.65)))
        if wall.is_empty:continue
        for ix in range(math.floor(wall.bounds[0]/600),math.floor(wall.bounds[2]/600)+1):
            for iz in range(math.floor(wall.bounds[1]/600),math.floor(wall.bounds[3]/600)+1):
                for r in lines(wall.intersection(box(ix*600,iz*600,(ix+1)*600,(iz+1)*600))):
                    slot(f'{ix}_{iz}')['walls'].append({'id':id,'points':r})
    # Photo geotags are camera positions, not measured corners. Approximate
    # frontage centres are inferred on the verified venue side of Bellary Rd.
    # Gate 6 is the double-arched Grand Castle/Royal Senate frontage.
    # Gate 4 is Gayatri Vihar Sagar's rectangular beam and columns.
    gates=[{'name':'THE GRAND CASTLE','kn':'ಅರಮನೆ ಮೈದಾನ · ೬','style':'double-arch','venue':1338260831,'center':[-1117,-3900],'width':11.4},
           {'name':'GAYATRI VIHAR SAGAR','kn':'ಅರಮನೆ ಮೈದಾನ · ೪','style':'beam','venue':1338260833,'center':[-1128,-4124],'width':10.4}]
    for g in gates:
        x,z=g['center']
        # A gate is an exterior marker, not an opened or newly drivable route.
        if no_roads.buffer(.05).covers(Point(x,z)):raise ValueError('Gate centre on mapped road')
        if poly(ways[g['venue']]).distance(Point(x,z))>29:raise ValueError('Gate outside verified venue frontage')
        slot(owner(x,z)).setdefault('gates',[]).append(g)
    palace_rings=rnd(ways[PALACE][:-1])
    return {'sourceSha256':PIN,'palace':{'id':PALACE,'ring':palace_rings,'height':10},'garden':{'id':GARDEN,'ring':rnd(ways[GARDEN][:-1])},'tiles':out}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for v in ('root','pbf','out'):p.add_argument(v,type=Path)
    a=p.parse_args()
    a.out.write_text(json.dumps(generate(a.root,a.pbf),separators=(',',':'))+'\n')
