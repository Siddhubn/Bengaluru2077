#!/usr/bin/env python3
"""Extract source-mapped pier points near Bengaluru's elevated Metro ways."""
import argparse
from collections import Counter, defaultdict
import hashlib
import importlib.util
import json
import math
from pathlib import Path

SP = importlib.util.spec_from_file_location("base", Path(__file__).with_name("pack-city-buildings.py"))
BASE = importlib.util.module_from_spec(SP)
SP.loader.exec_module(BASE)
MATCH = 13
GRID = 120
RAIL = {"subway","light_rail","monorail"}
ROAD = {"motorway","trunk","primary","secondary","tertiary","motorway_link","trunk_link","primary_link","secondary_link","tertiary_link","residential","unclassified","service"}
LANES = ("bridge:support", "railway", "construction", "construction:railway", "bridge",
         "layer", "tunnel", "highway", "ref", "material", "name")

def flag(v):
    return bool(v) and v not in ("no","false","0")

def category(t):
    layer = t.get("layer","0").strip()
    try:
        grade=int(layer)
    except ValueError:
        return None
    if flag(t.get("tunnel")) or grade<0:
        return None
    if grade==0 and flag(t.get("bridge")):
        grade=1
    if grade<=0 or grade>4:
        return None
    if t.get("railway") in RAIL:
        return ("mapped",grade)
    if (t.get("railway")=="construction" and (t.get("construction") in RAIL or
             t.get("construction:railway") in RAIL)) or t.get("construction:railway") in RAIL:
        return ("construction",grade)
    if t.get("highway") in ROAD:
        return ("road",grade)

def dist_to_segment(p,a,b):
    dx=b[0]-a[0]; dz=b[1]-a[1]
    sq=dx*dx+dz*dz
    if not sq:
        return math.dist(p,a)
    u=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/sq))
    return math.hypot(a[0]+dx*u-p[0],a[1]+dz*u-p[1])

def owners(a,b,pad=MATCH):
    for x in range(math.floor((min(a[0],b[0])-pad)/GRID),math.floor((max(a[0],b[0])+pad)/GRID)+1):
        for z in range(math.floor((min(a[1],b[1])-pad)/GRID),math.floor((max(a[1],b[1])+pad)/GRID)+1):
            yield x,z

def associated(point,sid,segments,near_road):
    if not segments:
        return None
    d, _, seg = min((dist_to_segment(point,s[0],s[1]),(s[2],s[3],s[4],i),s)
        for i,s in enumerate(segments))
    if d>MATCH:
        return None
    # Shared source nodes win over accidental planimetric crossings.
    shared=[s for s in segments if sid in s[5] and dist_to_segment(point,s[0],s[1])<.03]
    if shared:
        seg=min(shared,key=lambda s:(s[2],s[3],s[4]));d=0
    if not shared and any(dist_to_segment(point,q[0],q[1]) < min(5.0,d-2) for q in near_road):
        return None
    a,b,wid,state,level,_=seg
    return {"trackId":wid,"state":state,"level":level,"heading":round(math.atan2(b[0]-a[0],a[1]-b[1]),5),
            "distance":round(d,2),"evidence":"shared-node" if shared else "proximity"}

def pack(path,out):
    import osmium
    from shapely import prepare
    from shapely.geometry import Point
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=BASE.PIN:
            raise ValueError("PBF does not match project snapshot")
    city,version=BASE.build_boundary(path)
    prepare(city)
    x0,z0,x1,z1=city.bounds
    track=defaultdict(list);roads=defaultdict(list)
    reader=osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY).with_locations("flex_mem").with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter("railway","highway","construction:railway"))
    for w in reader:
        t={k:v for k in LANES if (v:=w.tags.get(k))}
        cat=category(t)
        if not cat or not all(n.location.valid() for n in w.nodes):
            continue
        src=[(BASE.project(n.lat,n.lon),n.ref) for n in w.nodes]
        if len(src)<2:
            continue
        dest=roads if cat[0]=="road" else track
        for (a,i),(b,j) in zip(src,src[1:]):
            if a==b or max(a[0],b[0])+MATCH<x0 or min(a[0],b[0])-MATCH>x1 or max(a[1],b[1])+MATCH<z0 or min(a[1],b[1])-MATCH>z1:
                continue
            segment=(a,b,w.id,*cat,(i,j))
            for key in owners(a,b):
                dest[key].append(segment)
    reader=osmium.FileProcessor(str(path),osmium.osm.NODE).with_filter(osmium.filter.TagFilter(("bridge:support","pier")))
    rows=[];stats=Counter()
    for n in reader:
        if not n.location.valid():
            continue
        p=BASE.project(n.lat,n.lon)
        if not(x0<=p[0]<=x1 and z0<=p[1]<=z1 and city.covers(Point(p))):
            continue
        stats["mappedCityPierNodes"]+=1
        key=math.floor(p[0]/GRID),math.floor(p[1]/GRID)
        m=associated(p,n.id,track.get(key,[]),roads.get(key,[]))
        if not m:
            stats["notAssociatedWithMetro"]+=1
            continue
        row={"id":n.id,"point":[round(v,2) for v in p],**m}
        for k in ("ref","material"):
            v=n.tags.get(k)
            if v and len(v)<80:
                row[k]=v
        rows.append(row)
        stats[m["state"]]+=1
        stats[m["evidence"]]+=1
        if 13111685124<=n.id<=13111685157:
            stats["indiranagarMatches"]+=1
    rows.sort(key=lambda r:r["id"])
    assert len({r["id"] for r in rows})==len(rows)
    out.mkdir(parents=True,exist_ok=True)
    (out/"metro-piers.json").write_bytes(BASE.dump([r for r in rows if r["state"]=="mapped"])+b"\n")
    (out/"metro-piers-construction.json").write_bytes(BASE.dump([r for r in rows if r["state"]=="construction"])+b"\n")
    manifest={"version":1,"source":"OpenStreetMap contributors","sourceDate":"2026-12-01","sourceSha256":BASE.PIN,
        "sourceUrl":BASE.SOURCE,"license":"ODbL-1.0","origin":BASE.ORIGIN,
        "boundaryId":BASE.CITY,"boundaryVersion":version,"maxProximityMetres":MATCH,"stats":dict(stats)}
    (out/"metro-piers-source.json").write_bytes(BASE.dump(manifest)+b"\n")
    print(manifest,flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("pbf",type=Path);p.add_argument("out",type=Path,nargs="?",default=Path("src/ride"))
    a=p.parse_args()
    pack(a.pbf,a.out)

