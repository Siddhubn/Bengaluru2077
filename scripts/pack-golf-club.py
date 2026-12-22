#!/usr/bin/env python3
"""Replay Bangalore Golf Course exterior from pinned OSM golf features + city shards."""
import argparse,hashlib,importlib.util,json,math,random
from pathlib import Path
import osmium
from shapely import make_valid
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,substring
from shapely.prepared import prep

spec=importlib.util.spec_from_file_location('tiles',Path(__file__).with_name('pack-hebbal-scenery.py'))
tiles=importlib.util.module_from_spec(spec);spec.loader.exec_module(tiles)
PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
COURSE=36982901
REGION=(-1700,-2650,-540,-1300)
def project(p):
 s=math.pi*6371008.8/180
 return [round((p.lon-77.5946)*s*math.cos(math.radians(12.9716)),2),round((12.9716-p.lat)*s,2)]
def relevant(p):return 77.578<=p.lon<=77.590 and 12.983<=p.lat<=12.996
def read_osm(pbf):
 with pbf.open('rb') as f:
  if hashlib.file_digest(f,'sha256').hexdigest()!=PIN:raise ValueError('Unexpected source revision')
 result=[]
 for o in osmium.FileProcessor(str(pbf),osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.KeyFilter('golf','barrier','leisure','natural','name')):
  if o.is_node():
   if not (o.tags.get('golf') or o.tags.get('barrier')=='gate' or 'Golf Club' in o.tags.get('name','')):continue
   if relevant(o.location):result.append([o.id,'node',dict(o.tags),[project(o.location)]])
   continue
  t=o.tags
  if not (t.get('golf') or t.get('leisure')=='golf_course' or t.get('barrier') or t.get('natural')=='water' or t.get('name') or t.get('leisure') in ('pitch','swimming_pool')):continue
  nodes=[n.location for n in o.nodes if n.location.valid()]
  if len(nodes)>1 and any(relevant(n) for n in nodes):result.append([o.id,'way',dict(t),[project(n) for n in nodes]])
 return result
def polygon(ps):return make_valid(Polygon(ps))
def owner(x,z):return f'{math.floor(x/600)}_{math.floor(z/600)}'
def rounds(ps):return [[round(x,2),round(z,2)] for x,z in ps]
def polys(g):
 if g.is_empty:return
 if g.geom_type=='Polygon':
  if g.area>.4:yield [rounds(g.exterior.coords[:-1]),*[rounds(h.coords[:-1]) for h in g.interiors if Polygon(h).area>.1]]
 elif hasattr(g,'geoms'):
  for c in g.geoms:yield from polys(c)
def lines(g):
 if g.is_empty:return
 if g.geom_type=='LineString':
  if g.length>1.1:yield rounds(g.coords)
 elif hasattr(g,'geoms'):
  for c in g.geoms:yield from lines(c)
def tileclips(g):
 if g.is_empty:return
 for ix in range(math.floor(g.bounds[0]/600),math.floor(g.bounds[2]/600)+1):
  for iz in range(math.floor(g.bounds[1]/600),math.floor(g.bounds[3]/600)+1):
   yield f'{ix}_{iz}',g.intersection(box(ix*600,iz*600,(ix+1)*600,(iz+1)*600))

def generate(root,pbf,features=None):
 features=features if features is not None else read_osm(pbf)
 course=polygon(next(ps for id,kind,t,ps in features if id==COURSE and kind=='way' and t.get('leisure')=='golf_course'))
 zone=course.buffer(180);road_shapes=[];public_roads=[];buildings=[];shells=[];water=[];park=[]
 for t in tiles.reader(root/'data/ride-city','streets',zone.bounds):
  for r in t['roads']+t['walk']+t['structures']:
   if len(r[13])>1:
    g=LineString(r[13])
    if g.intersects(zone):
     road_shapes.append(g.buffer(r[2]/2+.75))
     if r[7] in ('Sankey Road','Kumara Krupa Road','Crescent Road','Palace Road'):public_roads.append(g)
  for k,r in t['land']:
   if len(r)>2 and k=='green':
    g=polygon(r)
    if g.intersects(zone):park.append(g)
 for t in tiles.reader(root/'data/city-buildings','footprints',zone.buffer(1250).bounds):
  for b in t['buildings']:
   if b['rings'] and len(b['rings'][0])>=3:
    g=make_valid(Polygon(b['rings'][0],b['rings'][1:]))
    if g.intersects(zone):buildings.append(g)
    if b['id'] in (346788089,437538193,346788210,346788172) and b.get('type')=='way' and course.covers(g.representative_point()):shells.append((b,g))
 for p in json.loads((root/'public/ride/open-water.json').read_text())['polygons']:
  if box(*p['bbox']).intersects(zone):water.append(make_valid(Polygon(p['rings'][0],p['rings'][1:])))
 roads=unary_union(road_shapes);houses=unary_union(buildings);waters=unary_union(water)
 no_paint=unary_union([roads,houses,waters]);out={};surfaces=[];tree_bans=[];counts={};flags=[]
 def slot(key):return out.setdefault(key,{'trees':[],'areas':[],'edges':[],'flags':[],'shells':[],'boards':[]})
 def area(id,k,g):
  for key,part in tileclips(g):
   for rings in polys(part):slot(key)['areas'].append({'id':id,'kind':k,'rings':rings})
 for id,kind,t,ps in sorted(features,key=lambda v:v[0]):
  k=t.get('golf')
  if kind!='way' or k not in ('fairway','green','bunker','tee','rough','driving_range') or len(ps)<4 or ps[0]!=ps[-1]:continue
  g=polygon(ps)
  if not course.buffer(1).covers(g.representative_point()):continue
  g=g.intersection(course).difference(no_paint)
  if g.is_empty:continue
  surfaces.append((id,k,g));counts[k]=counts.get(k,0)+1
  if k!='rough':tree_bans.append(g.buffer(3.9))
 # The PBF has all 18 golf-hole centerlines and tee/pin nodes, but no
 # surveyed fairway outlines. Model a modest, curved mown strip along each
 # centerline (estimated width); merge them before tessellation.
 holes=[];tee_nodes={tuple(ps[0]):(id,ps[0]) for id,k,t,ps in features if k=='node' and t.get('golf')=='tee'}
 pins={tuple(ps[0]):(id,ps[0]) for id,k,t,ps in features if k=='node' and t.get('golf')=='pin'}
 for id,k,t,ps in sorted(features,key=lambda v:v[0]):
  if k!='way' or t.get('golf')!='hole' or len(ps)<2:continue
  line=LineString(ps)
  if not course.covers(line.interpolate(.5,normalized=True)):continue
  lo=min(14,line.length*.12);hi=line.length-min(9,line.length*.10)
  stem=substring(line,lo,hi)
  width=8.0 if t.get('par')=='3' else 10.8
  fair=stem.buffer(width,quad_segs=8).intersection(course).difference(no_paint)
  holes.append(fair)
  if tuple(ps[0]) in tee_nodes:
   nid,pos=tee_nodes[tuple(ps[0])]
   tee=Point(*pos).buffer(3.1,quad_segs=8).intersection(course).difference(no_paint)
   if not tee.is_empty:
    surfaces.append((nid,'tee',tee));tree_bans.append(tee.buffer(2.8));counts['tee']=counts.get('tee',0)+1
  if tuple(ps[-1]) in pins:
   nid,pos=pins[tuple(ps[-1])]
   if course.covers(Point(*pos)) and not no_paint.covers(Point(*pos)):
    slot(owner(*pos))['flags'].append({'id':nid,'at':pos});counts['pin']=counts.get('pin',0)+1
 counts['hole']=len(holes)
 if holes:
  fair=unary_union(holes)
  surfaces.append((COURSE,'fairway',fair));tree_bans.append(fair.buffer(4.0))
 # Source building footprints stay exactly as packed; facade trims are
 # restricted to on-course shells. Their unnamed functions are not inferred.
 for b,g in sorted(shells,key=lambda x:x[0]['id']):
  x,z=g.centroid.coords[0]
  slot(owner(x,z))['shells'].append({'id':b['id'],'ring':b['rings'][0],'height':b['h'],'center':[x,z]})
 # Course is visual ground only; draw short-grass layers over the rough base,
 # excluding the other mapped polygons to prevent z-fighting and preserve water.
 detail=unary_union([g for _,_,g in surfaces])
 area(COURSE,'rough',course.difference(unary_union([no_paint,detail])))
 priority=['rough','driving_range','fairway','tee','green','bunker']
 for id,k,g in surfaces:
  higher=unary_union([h for i,t,h in surfaces if priority.index(t)>priority.index(k)])
  shape=g.difference(higher)
  area(id,k,shape)
  if k=='fairway':
   # Wide alternately mown stripes clipped to the true fairway footprint.
   for i in range(math.floor(shape.bounds[0]/8),math.ceil(shape.bounds[2]/8)) if not shape.is_empty else []:
    if i%2==0:area(id,'stripe',shape.intersection(box(i*8,shape.bounds[1],(i+1)*8,shape.bounds[3])))

 # Actual mapped boundary barriers only, clipped where streets, footways,
 # buildings or water meet them. Green net panels are visual estimates on
 # mapped fence stretches next to the public road (not a new blocking wall).
 gate_clear=unary_union([Point(*ps[0]).buffer(3.4) for id,k,t,ps in features if k=='node' and t.get('barrier')=='gate' and course.boundary.distance(Point(*ps[0]))<8])
 net_zone=unary_union(public_roads).buffer(19)
 for id,kind,t,ps in sorted(features,key=lambda v:v[0]):
  tag=t.get('barrier')
  if kind!='way' or tag not in ('fence','wall','hedge') or len(ps)<2:continue
  g=LineString(ps).intersection(course.boundary.buffer(7)).difference(unary_union([no_paint.buffer(.4),gate_clear]))
  chunks=[('net',g.intersection(net_zone)),('fence',g.difference(net_zone))] if tag=='fence' else [(tag,g)]
  for style,chunk in chunks:
   for key,part in tileclips(chunk):
    for pts in lines(part):slot(key)['edges'].append({'id':id,'kind':style,'points':pts})
 # Photo reference shows a white board with red club lettering. Place
 # an indicative board on the course side of the mapped western gate, but
 # do not assert a surveyed guardhouse position. Leave the opening clear.
 western_gate=next((Point(*ps[0]) for i,k,t,ps in features if i==10994350143 and k=='node'),None)
 if western_gate is not None:
  candidates=[]
  for key,t in out.items():
   for e in t['edges']:
    line=LineString(e['points'])
    if line.length<4 or western_gate.distance(line)>15:continue
    for d in range(2,int(line.length)-1):
     a=line.interpolate(d-1.3);b=line.interpolate(d+1.3);m=line.interpolate(d)
     if not 4.1<western_gate.distance(m)<12:continue
     if no_paint.distance(LineString([a,b]))<.45:continue
     candidates.append((western_gate.distance(m),key,rounds([a.coords[0],b.coords[0]])))
  if candidates:
   _,key,pts=min(candidates);slot(key)['boards'].append({'gate':10994350143,'points':pts})
 # Existing area-specific trees retained; no trees on golf playing surfaces.
 previous=[]
 for filename in ('palace-grounds-data.json','guttahalli-data.json','windsor-data.json'):
  d=json.loads((root/'src/ride'/filename).read_text())
  rows=d['tiles'].values() if 'tiles' in d else d['trees'].values()
  for q in rows:previous.extend(Point(t[0],t[1]).buffer(5.6) for t in (q['trees'] if isinstance(q,dict) else q))
 banned=unary_union([roads.buffer(3),houses.buffer(4),waters.buffer(3),*tree_bans,*previous])
 eligible=prep(unary_union([course,*park]).intersection(course.buffer(80)).difference(banned))
 for ix in range(math.floor((course.bounds[0]-80)/10),math.ceil((course.bounds[2]+80)/10)):
  for iz in range(math.floor((course.bounds[1]-80)/10),math.ceil((course.bounds[3]+80)/10)):
   rng=random.Random(f'bgc:{ix}:{iz}')
   x,z=(round((i+rng.uniform(.22,.78))*10,2) for i in (ix,iz))
   if eligible.contains(Point(x,z)):
    t=slot(owner(x,z))['trees']
    if len(t)<82:t.append([x,z,round(rng.uniform(5.4,11.3),2),rng.randrange(5)])
 return {'sourceSha256':PIN,'courseId':COURSE,'courseArea':round(course.area),'featureCounts':counts,'tiles':out}

if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__)
 for n in ('root','pbf','out'):p.add_argument(n,type=Path)
 a=p.parse_args();a.out.write_text(json.dumps(generate(a.root,a.pbf),separators=(',',':'))+'\n')
