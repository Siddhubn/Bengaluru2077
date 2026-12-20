#!/usr/bin/env python3
"""Extract complete directional Metro rail routes from the pinned Karnataka OSM snapshot."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import osmium

PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
ROUTES={1798771:'purple',7841331:'purple',1798772:'green',7842287:'green',19421927:'yellow',19421944:'yellow'}
ORIGIN=(12.9716,77.5946)
SCALE=math.pi*6371008.8/180
TRANSITION_RADIUS=430

def ordered_ways(refs,ways,stops):
    """Find the single orientation that preserves exact whole-way joins and station order."""
    choices=[[]]
    for ref in refs:
        points=ways[ref][0]
        choices=[old+[oriented] for old in choices for oriented in [points,list(reversed(points))]
                 if not old or old[-1][-1][0]==oriented[0][0]]
        if not choices: raise ValueError(f'Disconnected source way {ref}')
    for segments in choices:
        points=segments[0]+[p for s in segments[1:] for p in s[1:]]
        offsets={p[0]:i for i,p in enumerate(points)}
        if all(s in offsets for s in stops) and [offsets[s] for s in stops]==sorted(offsets[s] for s in stops):
            return segments
    raise ValueError('Source station members are missing or disagree with ordered track geometry')

def pack(pbf):
    with pbf.open('rb') as file:
        if hashlib.file_digest(file,'sha256').hexdigest()!=PIN:raise ValueError('Wrong PBF revision')
    relations={}
    for r in osmium.FileProcessor(pbf,osmium.osm.RELATION).with_filter(osmium.filter.IdFilter(set(ROUTES))):
        if r.tags.get('route')!='subway' or r.tags.get('network')!='Namma Metro' or r.tags.get('ref','').lower()!=ROUTES[r.id]:
            raise ValueError(f'Metro relation provenance mismatch {r.id}')
        relations[r.id]=(
            [m.ref for m in r.members if m.type=='w'],
            [m.ref for m in r.members if m.type=='n' and m.role=='stop'],
            r.tags.get('from',''),r.tags.get('to',''))
    if set(relations)!=set(ROUTES):raise ValueError('Missing Metro relations')
    wanted={w for refs,_,_,_ in relations.values() for w in refs}
    ways={}
    for w in osmium.FileProcessor(pbf,osmium.osm.NODE|osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.IdFilter(wanted)):
        t=w.tags
        if t.get('railway')!='subway' or t.get('construction') or t.get('service') or t.get('access')=='private':
            raise ValueError(f'Unsupported Metro track {w.id}')
        level=int(t.get('layer','0'))
        if t.get('bridge','no') not in ('no',''):level=max(level,1)
        if t.get('tunnel','no') not in ('no',''):level=min(level,-1)
        level=max(-4,min(4,level))
        points=[[n.ref,round((n.lon-ORIGIN[1])*SCALE*math.cos(math.radians(ORIGIN[0])),2),round((ORIGIN[0]-n.lat)*SCALE,2)] for n in w.nodes]
        ways[w.id]=(points,level)
    stop_ids={s for points,_ in ways.values() for s,_,_ in points}
    names={}
    for n in osmium.FileProcessor(pbf,osmium.osm.NODE).with_filter(osmium.filter.IdFilter(stop_ids)):
        t=n.tags
        if t.get('network')=='Namma Metro' and t.get('public_transport')=='stop_position' and t.get('railway')=='stop':
            names[n.id]=(t.get('name:en') or t.get('name') or t.get('name:kn') or '')
    routes=[]
    for rid,line in ROUTES.items():
        refs,stops,origin,destination=relations[rid]
        previous=None;ways_out=[];points=[]
        for ref,segment in zip(refs,ordered_ways(refs,ways,stops)):
            first=len(points)-1 if previous is not None else 0
            points+=segment if previous is None else segment[1:]
            ways_out.append([ref,first,len(points)-1,ways[ref][1]])
            previous=ref
        # Some relations omit the terminal member even though the actual
        # network-tagged stop_position exists on this exact directed track.
        terminal=[]
        positions={p[0]:i for i,p in enumerate(points)}
        for endpoint,direction in [(origin,-1),(destination,1)]:
            if names.get(stops[0 if direction<0 else -1])==endpoint:continue
            last=positions[stops[0 if direction<0 else -1]]
            match=[p for p,i in positions.items() if (i-last)*direction>0 and names.get(p)==endpoint]
            if len(match)==1:
                p=match[0];terminal.append(p)
                stops=([p]+stops) if direction<0 else (stops+[p])
        routes.append(dict(id=rid,line=line,origin=origin,destination=destination,points=points,ways=ways_out,stops=[[p,names.get(p,'')] for p in stops],terminalAdditions=terminal))
    return dict(source=dict(date='2026-12-01',sha256=PIN,license='ODbL-1.0',origin=ORIGIN),routes=routes)

def deck_profiles(data):
    # Deck elevations are modeled from clamped OSM layers; XY and topology are unchanged.
    rows={}
    for r in data['routes']:
        allpts=r['points']; distances=[0]
        for a,b in zip(allpts,allpts[1:]):distances.append(distances[-1]+math.hypot(b[1]-a[1],b[2]-a[2]))
        base=r['ways'][0][3]*5.6
        events=[[distances[b[1]],(b[3]-a[3])*5.6] for a,b in zip(r['ways'],r['ways'][1:]) if a[3]!=b[3]]
        for wid,start,end,level in r['ways']:
            local=[(d,dy) for d,dy in events if distances[start]-TRANSITION_RADIUS<d<distances[end]+TRANSITION_RADIUS]
            if not local:continue
            floor=base+sum(dy for d,dy in events if d<=distances[start]-TRANSITION_RADIUS)
            if wid in rows:raise ValueError(f'Metro track way {wid} shared among independent elevation models')
            rows[wid]=[round(floor,5),[[round(d,5),round(dy,5)] for d,dy in local],
              [[*allpts[i][1:],*allpts[i+1][1:],round(distances[i],5)] for i in range(start,end)
               if any(distances[i]-TRANSITION_RADIUS<d<distances[i+1]+TRANSITION_RADIUS for d,dy in local)]]
    return rows

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('pbf',type=Path);p.add_argument('output',type=Path);p.add_argument('deck',type=Path)
    args=p.parse_args()
    data=pack(args.pbf)
    args.output.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
    args.deck.write_text(json.dumps(deck_profiles(data),separators=(',',':'))+'\n')
