#!/usr/bin/env python3
"""Replay Windsor Bridge visual-only local data from the pinned Bengaluru shards."""
import argparse, hashlib, importlib.util, json, math, random
from pathlib import Path
import osmium
from shapely import make_valid, affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.prepared import prep

spec=importlib.util.spec_from_file_location('tiles',Path(__file__).with_name('pack-hebbal-scenery.py'))
tiles=importlib.util.module_from_spec(spec);spec.loader.exec_module(tiles)
PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
BRIDGE=188340332; OUTLINE=1306479995; HOTEL=192032070; LION=11391167242
REGION=(-1470,-2780,-760,-2180)
def project(l):
    s=math.pi*6371008.8/180
    return [round((l.lon-77.5946)*s*math.cos(math.radians(12.9716)),2),round((12.9716-l.lat)*s,2)]
def tile(x,z):return f'{math.floor(x/600)}_{math.floor(z/600)}'
def generate(root,pbf,ways=None):
    lion=[-1033.09,-2459.58]
    if ways is None:
        with pbf.open('rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest()!=PIN:raise ValueError('Unexpected source revision')
        ways={}
        for o in osmium.FileProcessor(str(pbf),osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.IdFilter([BRIDGE,OUTLINE,HOTEL,LION])):
            if o.is_way():ways[o.id]=[project(n.location) for n in o.nodes if n.location.valid()]
            if o.is_node() and o.id==LION:
                if o.tags.get("name")!="Make In India":raise ValueError("Changed artwork anchor")
                lion=project(o.location)
    if set(ways)!={BRIDGE,OUTLINE,HOTEL}:raise ValueError('Missing source geometry')
    zone=box(*REGION);roads=[];tightRoads=[];greens=[];buildings=[];hotel=None
    for t in tiles.reader(root/'data/ride-city','streets',zone.buffer(90).bounds):
        for r in t['roads']+t['walk']+t['structures']:
            g=LineString(r[13])
            if g.intersects(zone.buffer(90)):
                roads.append(g.buffer(r[2]/2+3.3));tightRoads.append(g.buffer(r[2]/2+.55))
        for k,r in t['land']:
            if k=='green' and len(r)>2:greens.append(make_valid(Polygon(r)))
    for t in tiles.reader(root/'data/city-buildings','footprints',zone.buffer(1200).bounds):
        for b in t['buildings']:
            g=make_valid(Polygon(b['rings'][0],b['rings'][1:]))
            if g.intersects(zone):buildings.append(g.buffer(3.0))
            if b['id']==HOTEL and b['type']=='way':hotel=b
    if not hotel or hotel['h']!=10:raise ValueError('Hotel shell changed; review facade scale')
    previous=[]
    for filename in ('palace-grounds-data.json','guttahalli-data.json'):
        for q in json.loads((root/'src/ride'/filename).read_text())['tiles'].values():
            previous.extend(Point(t[0],t[1]).buffer(5.7) for t in q.get('trees',[]))
    water=[]
    for p in json.loads((root/'public/ride/open-water.json').read_text())['polygons']:
        if box(*p['bbox']).intersects(zone):water.append(make_valid(Polygon(p['rings'][0],p['rings'][1:])).buffer(2.5))
    # Place the published 22 ft monument in its actual green traffic island;
    # the mapped node is near the edge, so center the model three metres inward.
    # This is an approximate visual orientation, not a new traffic island.
    center=[lion[0],round(lion[1]+3,2)]
    plinth=affinity.translate(affinity.rotate(box(-3.48,-.95,3.48,.95),90,origin=(0,0)),*center)
    if not unary_union(greens).difference(unary_union(tightRoads)).covers(plinth):
        raise ValueError('Mapped artwork clearance changed')
    allowed=prep(unary_union(greens).intersection(zone).difference(unary_union(roads+buildings+previous+water+[plinth.buffer(3.2)])))
    result={}
    for ix in range(math.floor(REGION[0]/9.5),math.ceil(REGION[2]/9.5)):
        for iz in range(math.floor(REGION[1]/9.5),math.ceil(REGION[3]/9.5)):
            rng=random.Random(f'windsor:{ix}:{iz}')
            x,z=[round((i+rng.uniform(.22,.78))*9.5,2) for i in (ix,iz)]
            if allowed.contains(Point(x,z)):
                t=result.setdefault(tile(x,z),[])
                if len(t)<65:t.append([x,z,round(rng.uniform(5.0,10.2),2),rng.randrange(5)])
    # Packed shell ring (decimetre precision) exactly matches renderer. OSM
    # full polygon is useful for the bridge slab, never a new route surface.
    return {'sourceSha256':PIN,'hotel':{'id':HOTEL,'height':hotel['h'],'ring':hotel['rings'][0]},
            'bridge':{'id':BRIDGE,'outlineId':OUTLINE,'line':ways[BRIDGE],'ring':ways[OUTLINE][:-1]},
            'lion':{'id':LION,'anchor':lion,'center':center},'trees':result}
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    for n in ('root','pbf','out'):ap.add_argument(n,type=Path)
    a=ap.parse_args();a.out.write_text(json.dumps(generate(a.root,a.pbf),separators=(',',':'))+'\n')
