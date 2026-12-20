#!/usr/bin/env python3
"""Export mapped surface bus stops and explicitly BMTC OSM route directions."""
import argparse,hashlib,json,math,re
from pathlib import Path
import osmium
from shapely.geometry import Polygon,Point,LineString
from shapely import union_all
from shapely.prepared import prep
PIN="0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
ORIGIN=(12.9716,77.5946)
SCALE=math.pi*6371008.8/180
def pt(n):
    return [round((n.lon-ORIGIN[1])*SCALE*math.cos(math.radians(ORIGIN[0])),2),round((ORIGIN[0]-n.lat)*SCALE,2)]
def bmtc(tags):
    return bool(re.search(r'\bBMTC\b|Bangalore Metropolitan Transport Corporation|Bengaluru Metropolitan Transport Corporation', ' '.join(tags.get(k,'') for k in ('operator','network','operator:short','network:short','operator:en','network:en')), re.I))
def ordered(raw):
    """Join contiguous member ways without guessing between missing members."""
    chunks=[]
    for i,line in enumerate(raw):
        if not line:
            if chunks and chunks[-1]: chunks.append([])
            continue
        if chunks and chunks[-1]:
            p=chunks[-1][-1][0]
            if line[-1][0]==p: line=line[::-1]
            if line[0][0]==p:
                chunks[-1].extend(line[1:]);continue
        next_=raw[i+1] if i+1<len(raw) else None
        if next_ and line[0][0] in (next_[0][0],next_[-1][0]): line=line[::-1]
        if chunks and not chunks[-1]:chunks[-1]=line.copy()
        else: chunks.append(line.copy())
    return [[p for _,p in c] for c in chunks if len(c)>1]
def export(raw,boundary):
    b=json.loads(boundary.read_text())
    if b['sourceSha256']!=PIN:raise ValueError('Boundary pin mismatch')
    shape=union_all([Polygon(r[0],r[1:]) for r in b['polygons']]); city=prep(shape)
    stops={k:{'id':k,**v} for k,v in raw['stops'].items() if city.covers(Point(v['x'],v['z']))}
    routes=[]
    def lines(g):
        if g.geom_type=='LineString' and not g.is_empty:yield g
        elif hasattr(g,'geoms'):
            for c in g.geoms:yield from lines(c)
    for r in raw['routes']:
        service=[s for s in r['stops'] if s in stops]
        paths=[]
        for p in r['paths']:
            for g in lines(LineString(p).intersection(shape)):
                if g.length>=30: paths.append([[round(x,2),round(z,2)] for x,z in g.simplify(1).coords])
        if len(dict.fromkeys(service))>=2 and paths:routes.append({**r,'stops':service,'paths':paths})
    return dict(version=1, origin=ORIGIN, source={'attribution':'© OpenStreetMap contributors','license':'ODbL-1.0','snapshot':'2026-12-01','sha256':PIN,'url':'https://www.openstreetmap.org/copyright','boundaryRelation':b['relation'],'boundaryVersion':b['version'],'limits':'Mapped stop positions; explicitly tagged BMTC route directions only. Not a complete or live timetable.'},stops=list(stops.values()),routes=routes)
def extract(pbf):
    with pbf.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=PIN:raise ValueError('Wrong PBF pin')
    rels={}; service=set(); ways=set()
    for r in osmium.FileProcessor(pbf,osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(('route','bus'))):
        if not bmtc(r.tags) or r.tags.get('type')!='route':continue
        stops=[m.type+str(m.ref) for m in r.members if m.role.startswith(('stop','platform')) and m.type in ('n','w')]
        ws=[m.ref for m in r.members if m.type=='w' and m.role in ('','forward','backward')]
        if len(stops)<2 or not ws:continue
        rels[r.id]=(r.tags.get('ref',''),r.tags.get('name',''),stops,ws)
        service.update(stops);ways.update(ws)
    print('explicit source relations',len(rels),'way refs',len(ways),flush=True)
    data={}; tracks={}
    def put(key,t,p):
        if not (-26700<p[0]<30000 and -34000<p[1]<28000):return
        row={'x':p[0],'z':p[1],'name':t.get('name:en') or t.get('name') or t.get('name:kn') or 'Mapped bus stop','bmtc':bmtc(t) or key in service}
        row["kind"]=t.get("public_transport") if t.get("public_transport") in ("platform","stop_position") else "bus_stop"
        if t.get('name:kn'):row['nameKn']=t['name:kn']
        data[key]=row
    for n in osmium.FileProcessor(pbf,osmium.osm.NODE).with_filter(osmium.filter.TagFilter(('highway','bus_stop'),('bus','yes'))):
        key='n'+str(n.id)
        if n.location.valid() and (n.tags.get('highway')=='bus_stop' or key in service or n.tags.get('public_transport') in ('stop_position','platform')):
            put(key,n.tags,pt(n.location))
    nodeids={int(s[1:]) for s in service if s.startswith('n') and s not in data}
    for n in osmium.FileProcessor(pbf,osmium.osm.NODE).with_filter(osmium.filter.IdFilter(nodeids)):
        if n.location.valid():put('n'+str(n.id),n.tags,pt(n.location))
    needed=ways|{int(s[1:]) for s in service if s.startswith('w')}
    for w in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(needed)):
        if not all(n.location.valid() for n in w.nodes):continue
        line=[(n.ref,pt(n.location)) for n in w.nodes]
        if len(line)<2:continue
        key='w'+str(w.id)
        if key in service:put(key,w.tags,[sum(v[1][i] for v in line)/len(line) for i in (0,1)])
        if w.id in ways and w.tags.get('highway') not in ('construction','proposed'):tracks[w.id]=line
    routes=[]
    for id_,(ref,name,stops,ws) in sorted(rels.items()):
        routes.append(dict(id='r'+str(id_),ref=ref,name=name,stops=stops,paths=ordered([tracks.get(w) for w in ws])))
    return {'stops':data,'routes':routes}
def save(path,doc):
    path.write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n')
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('pbf',type=Path);p.add_argument('--boundary',type=Path)
    p.add_argument('--intermediate',type=Path);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    raw=json.loads(a.intermediate.read_text()) if a.intermediate and a.intermediate.exists() else extract(a.pbf)
    if a.intermediate:save(a.intermediate,raw)
    result=export(raw,a.boundary) if a.boundary else raw
    save(a.out,result);print(len(result['stops']),'stops',len(result['routes']),'route directions',a.out.stat().st_size)
if __name__=='__main__':main()
