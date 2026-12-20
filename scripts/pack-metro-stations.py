#!/usr/bin/env python3
"""Extract operational Bengaluru station exteriors and audited geometry sources."""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import re

import osmium
from shapely.geometry import Point, Polygon

from importlib import import_module
base = import_module('pack-city-buildings')
PIN = base.PIN
ROUTES = {1798771:'purple',7841331:'purple',1798772:'green',7842287:'green',
          19421927:'yellow',19421944:'yellow',21817259:'pink',21817260:'pink'}
COLORS={'#e542de':'purple','#8e24aa':'purple','#009933':'green','yellow':'yellow',
        '#ff49a7':'pink','#ffde00':'yellow','#ffd700':'yellow'}
PINK_AREAS={21817253,21817254,21817255,21817256,21817257,21817258}
REFERENCES = {
    9479561:'indiranagar',9479564:'mg-road',7840088:'majestic',7845649:'majestic',
    19421941:'jayadeva',21817253:'jayadeva',19421943:'rv-road',
    19421932:'electronic-city',9479566:'vidhana-soudha',9493248:'peenya',
}
def extract(pbf):
    with pbf.open('rb') as stream:
        if hashlib.file_digest(stream,'sha256').hexdigest()!=PIN:
            raise ValueError('Wrong PBF revision')
    boundary,version=base.build_boundary(pbf)
    areas={}; route_stops=defaultdict(set); route_ways=defaultdict(set)
    for obj in osmium.FileProcessor(pbf,osmium.osm.RELATION):
        t=obj.tags
        if t.get('network') != 'Namma Metro':continue
        if obj.id in ROUTES and t.get('route')=='subway':
            line=ROUTES[obj.id]
            for m in obj.members:
                if m.type=='n' and m.role=='stop':route_stops[m.ref].add(line)
                if m.type=='w':route_ways[m.ref].add(line)
        if t.get('public_transport')=='stop_area' and t.get('name') and not t.get('construction'):
            if (t.get('colour') or '').lower()=='#ff49a7' and obj.id not in PINK_AREAS:continue
            areas[obj.id]=(dict(t),[(m.type,m.ref,m.role) for m in obj.members])
    member_nodes={i for t,ms in areas.values() for k,i,_ in ms if k=='n'}
    member_ways={i for t,ms in areas.values() for k,i,_ in ms if k=='w'}
    def xy(p):
        return [round(a,2) for a in base.project(p.lat,p.lon)]
    nodes={n.id:(xy(n),dict(n.tags)) for n in osmium.FileProcessor(pbf,osmium.osm.NODE)
           .with_filter(osmium.filter.IdFilter(member_nodes)) if n.location.valid()}
    ways={};tracks=defaultdict(list)
    for w in osmium.FileProcessor(pbf,osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.IdFilter(member_ways|route_ways.keys())):
        if not all(n.location.valid() for n in w.nodes):continue
        coords=[(n.ref,xy(n)) for n in w.nodes]
        t=dict(w.tags)
        if w.id in member_ways:ways[w.id]=(coords,t)
        if w.id not in route_ways or t.get('railway')!='subway' or t.get('construction'):continue
        try:level=int(t.get('layer','0'))
        except ValueError:level=0
        if t.get('bridge','no')!='no':level=max(1,level)
        if t.get('tunnel','no')!='no':level=min(-1,level)
        for i,(nid,p) in enumerate(coords):
            if nid in member_nodes:
                a=coords[max(0,i-1)][1]; b=coords[min(len(coords)-1,i+1)][1]
                dx,dz=b[0]-a[0],b[1]-a[1]; ln=math.hypot(dx,dz)
                if ln>.2:tracks[nid].append((w.id,level,p,[round(dx/ln,6),round(dz/ln,6)],route_ways[w.id]))
    stations=[]; entrance_seen=set(); out=[]
    for rid,(tags,ms) in sorted(areas.items()):
        expected=COLORS.get(tags.get('colour','').lower())
        stops=[i for k,i,role in ms if k=='n' and role=='stop' and i in nodes]
        lines={v for i in stops for v in route_stops[i]}
        if expected=='pink':
            if rid not in PINK_AREAS:continue
            lines.add('pink')
        if expected and expected not in lines and any(expected in s[-1] for i in stops for s in tracks[i]):
            lines.add(expected)
        if expected and expected in lines: lines={expected}
        if not lines:continue
        physical=[(i,nodes[i][0]) for k,i,role in ms if k=='n' and i in nodes and nodes[i][1].get('railway')=='station']
        label=tags.get('short_name') or tags.get('name:en') or tags['name']
        label=re.sub(r' \((?:Purple|Green|Yellow|Pink) Line\)$','',label)
        kn=tags.get('name:kn','')
        points_by_level={}
        for line in sorted(lines):
            votes=[(i,tr) for i in stops for tr in tracks[i] if line in tr[-1] and (line in route_stops[i] or not route_stops[i])]
            unique={i:tr for i,tr in votes}
            if not unique:continue
            first=next(iter(unique.values()))
            xy_all=[tr[2] for tr in unique.values()]
            center=[round(sum(p[j] for p in xy_all)/len(xy_all),2) for j in range(2)]
            anchor=physical[0][1] if physical else center
            if not boundary.covers(Point(anchor)) or not boundary.covers(Point(center)):
                out.append([rid,line,label]);continue
            mode='underground' if first[1]<0 else 'elevated' if first[1]>0 else 'at-grade'
            forms=[]
            for k,i,role in ms:
                if k!='w' or i not in ways or mode=='underground':continue
                ring,t=ways[i]
                if role not in ('building','station','') or not t.get('building') or t.get('building') in ('construction','no') or len(ring)<5 or ring[0][0]!=ring[-1][0]:continue
                poly=Polygon([p for _,p in ring])
                if not poly.is_valid or not 250<=poly.area<=9000 or poly.distance(Point(center))>45:continue
                # Require the primary train enclosure to lie along the track rather than
                # importing any unrelated building or mapped street entrance as a roof.
                dx,dz=first[3]
                along=[(p[0]-center[0])*dx+(p[1]-center[1])*dz for _,p in ring]
                across=[(p[0]-center[0])*-dz+(p[1]-center[1])*dx for _,p in ring]
                if max(along)-min(along)<55 or max(across)-min(across)<6 or poly.distance(Point(center))>10:continue
                forms.append((poly.area,i,[p for _,p in ring[:-1]],t))
            _,wid,outline,btags=max(forms,default=(0,0,[],{}),key=lambda q:q[0])
            points_by_level[line]=dict(line=line,mode=mode,center=center,direction=first[3],
                tracks=[[i,tr[0],tr[1],tr[2]] for i,tr in unique.items()],
                footprint=dict(id=wid,ring=outline,height=base.metric(btags.get('height'))) if wid else None)
        if not points_by_level:continue
        entrances=[]
        for k,i,role in ms:
            if k!='n' or i not in nodes or i in entrance_seen:continue
            pos,t=nodes[i]
            if t.get('railway')!='subway_entrance' or t.get('access') in ('private','no') or t.get('construction'):continue
            if not boundary.covers(Point(pos)):continue
            try:
                if float(t.get('level','0'))>0:continue
            except ValueError:
                continue
            entrance_seen.add(i)
            ref=t.get('ref') or t.get('loc_ref') or ''
            # A few interchange nodes use the corridor name for ref; sign the
            # mapped physical gate letter, not a potentially unopen line.
            if not re.fullmatch(r'[A-Z][0-9]?',ref):
                match=re.match(r'^([A-Z][0-9]?)\s*:', t.get('name',''))
                ref=match[1] if match else ''
            entrances.append(dict(id=i,at=pos,ref=ref,elevator=t.get('highway')=='elevator'))
        stations.append(dict(id=rid,name=label,kn=kn,reference=REFERENCES.get(rid),bodies=list(points_by_level.values()),entrances=entrances))
    # Assign a shared interchange polygon to its closest track.
    footprints=defaultdict(list)
    for row in stations:
        for b in row['bodies']:
            if b['footprint']:footprints[b['footprint']['id']].append(b)
    for matches in footprints.values():
        if len(matches)<2:continue
        center=Polygon(matches[0]['footprint']['ring']).centroid
        for b in sorted(matches,key=lambda x:center.distance(Point(x['center'])))[1:]:
            b['footprint']=None
    return dict(source=dict(date='2026-12-01',pbf=PIN,city=base.CITY,boundaryVersion=version,
                 license='ODbL-1.0',publishedLines=['purple','green','yellow','pink'],
                 pinkOperationalAreas=sorted(PINK_AREAS),outside=out),stations=stations)

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('pbf',type=Path)
    ap.add_argument('output',type=Path)
    args=ap.parse_args()
    data=extract(args.pbf)
    args.output.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
