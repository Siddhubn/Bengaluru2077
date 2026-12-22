#!/usr/bin/env python3
"""Pack bounded Guttahalli park/street exterior artwork from the pinned map."""
import argparse, hashlib, importlib.util, json, math, random
from pathlib import Path

import osmium
from shapely import make_valid
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.prepared import prep

spec=importlib.util.spec_from_file_location('tiles',Path(__file__).with_name('pack-hebbal-scenery.py'))
tiles=importlib.util.module_from_spec(spec);spec.loader.exec_module(tiles)
PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
AREA=(-2410,-4050,-1210,-2720)
PARKS=[1164638921,1176949708,402011848,113782048,38858245]
PLAY=[1441634659,221353983]
TREE=9759859728
MUTT=221316386
POST=346266426
TEMPLE=1340207896
CIRCLE=1461979689
STREETS={36771116,323658586,503306670,503306671,130302883,36771118,1014966693,1092320619,1104576977,1165563347,503306672,503306673,237184184,503306668,1278975053}

def project(p):
 s=math.pi*6371008.8/180
 return ((p.lon-77.5946)*s*math.cos(math.radians(12.9716)),(12.9716-p.lat)*s)
def owner(x,z):return f'{math.floor(x/600)}_{math.floor(z/600)}'
def rounds(ps):return [[round(x,2),round(z,2)] for x,z in ps]
def poly(ps):return make_valid(Polygon(ps))
def polys(g):
 if g.is_empty:return
 if g.geom_type=='Polygon':
  if g.area>1:yield [rounds(g.exterior.coords[:-1]),*[rounds(h.coords[:-1]) for h in g.interiors if Polygon(h).area>.2]]
 elif hasattr(g,'geoms'):
  for child in g.geoms:yield from polys(child)
def lines(g):
 if g.is_empty:return
 if g.geom_type=='LineString':
  if g.length>3:yield rounds(g.coords)
 elif hasattr(g,'geoms'):
  for child in g.geoms:yield from lines(child)
def read_osm(pbf):
 with pbf.open('rb') as f:
  if hashlib.file_digest(f,'sha256').hexdigest()!=PIN:raise ValueError('Unexpected source revision')
 ids=[*PARKS,*PLAY,TREE,MUTT,POST,TEMPLE,CIRCLE]
 result={}
 for o in osmium.FileProcessor(str(pbf),osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.IdFilter(ids)):
  result[o.id]=[project(o.location)] if o.is_node() else [project(n.location) for n in o.nodes if n.location.valid()]
 if set(result)!=set(ids):raise ValueError('Missing Guttahalli feature')
 return result

def generate(root,pbf,source=None):
 s=source or read_osm(pbf);area=box(*AREA);zone=area.buffer(80)
 road_shapes=[];main_lines=[];building_shapes=[];buildings=[];water=[]
 for t in tiles.reader(root/'data/ride-city','streets',zone.bounds):
  for r in t['roads']+t['walk']+t['structures']:
   if len(r[13])<2:continue
   g=LineString(r[13])
   if g.intersects(zone):
    road_shapes.append(g.buffer(r[2]/2+.35))
    if r[0] in STREETS:main_lines.append(g)
 for t in tiles.reader(root/'data/city-buildings','footprints',zone.buffer(1250).bounds):
  for b in t['buildings']:
   if not b['rings'] or len(b['rings'][0])<3:continue
   g=make_valid(Polygon(b['rings'][0],b['rings'][1:]))
   if g.intersects(zone):
    building_shapes.append(g)
    if g.intersects(area):buildings.append((b,g))
 for p in json.loads((root/'public/ride/open-water.json').read_text())['polygons']:
  if box(*p['bbox']).intersects(zone):water.append(make_valid(Polygon(p['rings'][0],p['rings'][1:])))
 roads=unary_union(road_shapes);houses=unary_union(building_shapes);waters=unary_union(water)
 no_art=unary_union([roads,houses,waters])
 corridor=unary_union(main_lines)
 road_safety=prep(roads.buffer(.25))
 park_union=unary_union([poly(s[i]) for i in PARKS]);play=unary_union([poly(s[i]) for i in PLAY])
 # Previous Palace Grounds artwork remains unchanged. Avoid double greenery
 # at the overlap and put new tree trunks away from mapped road/footpath edges.
 prior=json.loads((root/'src/ride/palace-grounds-data.json').read_text())
 existing=[Point(t[0],t[1]).buffer(4) for v in prior['tiles'].values() for t in v['trees']]
 existing_trees=unary_union(existing)
 eligible=prep(park_union.intersection(area).buffer(-1.2).difference(unary_union([roads.buffer(3),houses.buffer(3.4),waters.buffer(2.3),play.buffer(2.5),existing_trees,Point(*s[TREE][0]).buffer(6)])))
 out={}
 def slot(key):return out.setdefault(key,{'trees':[],'areas':[],'edges':[],'frontages':[]})
 def tileclips(g):
  if g.is_empty:return
  for ix in range(math.floor(g.bounds[0]/600),math.floor(g.bounds[2]/600)+1):
   for iz in range(math.floor(g.bounds[1]/600),math.floor(g.bounds[3]/600)+1):
    yield f'{ix}_{iz}',g.intersection(box(ix*600,iz*600,(ix+1)*600,(iz+1)*600))
 for i in PARKS+PLAY:
  shape=poly(s[i]).intersection(area).difference(no_art)
  for k,g in tileclips(shape):
   for rings in polys(g):slot(k)['areas'].append({'id':i,'surface':'lawn' if i in PARKS else 'play','rings':rings})
  # Generic low park kerb/fence along the entire clipped polygon perimeter,
  # not a surveyed fence or a route obstacle. Keep entrances/crossings clear.
  if i in [1164638921,1176949708]:
   for k,g in tileclips(poly(s[i]).boundary.difference(no_art.buffer(.65))):
    for ps in lines(g):slot(k)['edges'].append({'id':i,'points':ps})
 for ix in range(math.floor(AREA[0]/9.7),math.ceil(AREA[2]/9.7)):
  for iz in range(math.floor(AREA[1]/9.7),math.ceil(AREA[3]/9.7)):
   rng=random.Random(f'guttahalli:{ix}:{iz}')
   x,z=(round((k+rng.uniform(.17,.83))*9.7,2) for k in (ix,iz))
   if eligible.contains(Point(x,z)):
    t=slot(owner(x,z))['trees']
    if len(t)<65:t.append([x,z,round(rng.uniform(4.4,9.1),2),rng.randrange(5)])
 x,z=rounds(s[TREE])[0]
 # This single specimen is actually mapped. Species/height estimate not exact.
 if area.contains(Point(x,z)) and not no_art.buffer(1.5).covers(Point(x,z)):
  t=slot(owner(x,z));t['trees'].append([x,z,8.7,2]);t['banyan']=TREE
 # Small frontage bands/shades on actual low-rise building edges nearest one
 # of the named roads. Neither shops nor private owners are inferred.
 for b,g in sorted(buildings,key=lambda p:p[0]['id']):
  if b.get('type')!='way' or b.get('base',0)>0.4 or not (3.5<=b['h']<=14) or b.get('n') and b['id'] not in [MUTT,POST]:continue
  if not g.is_valid or g.geom_type!='Polygon' or g.area<32 or g.area>600:continue
  if corridor.distance(g)>16:continue
  ring=b['rings'][0]
  choices=[]
  for a,d in zip(ring,ring[1:]+ring[:1]):
   ln=LineString([a,d]);length=ln.length
   if not 4.5<=length<=30:continue
   mid=ln.interpolate(.5,normalized=True);x,z=mid.coords[0]
   dx=(d[0]-a[0])/length;dz=(d[1]-a[1])/length
   # Pick the external normal of the existing footprint.
   f=1 if not g.covers(Point(x-dz*.44,z+dx*.44)) else -1
   ext=Point(x-dz*f*.5,z+dx*f*.5)
   near=corridor.distance(ext)
   if near>16 or near>=corridor.distance(mid) or not (area.contains(ext)):continue
   if road_safety.intersects(ext):continue
   choices.append((near,-length,a,d,f))
  if not choices:continue
  near,_,a,d,f=min(choices)
  named=b['id'] in [MUTT,POST]
  # Bound geometry by the owning street tile; keep original buildings intact.
  mid=LineString([a,d]).interpolate(.5,normalized=True)
  key=owner(*mid.coords[0]);row=slot(key)['frontages']
  if len(row)>=36 and not named:continue
  rng=random.Random(f"guttahalli-front:{b['id']}")
  row.append({'id':b['id'],'a':a,'b':d,'face':f,'h':b['h'],'center':list(g.centroid.coords[0]),'tone':rng.randrange(5),'name':b.get('n','') if named else '', 'kn':b.get('kn','') if named else ''})
 return {'sourceSha256':PIN,'locality':{'guttahalli':461755005,'lowerOrchard':568282200,'vyalikaval':3422921187},'circle':{'id':CIRCLE,'ring':rounds(s[CIRCLE][:-1])},'temple':{'id':TEMPLE,'ring':rounds(s[TEMPLE][:-1])},'tiles':out}

if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__)
 for name in ('root','pbf','out'):p.add_argument(name,type=Path)
 a=p.parse_args()
 a.out.write_text(json.dumps(generate(a.root,a.pbf),separators=(',',':'))+'\n')
