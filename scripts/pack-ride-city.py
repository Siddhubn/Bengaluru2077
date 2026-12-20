#!/usr/bin/env python3
"""Build local ride tiles from the exact same ODbL snapshot and boundary as Buildings."""
import argparse
from collections import defaultdict, Counter
import gzip
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re

spec = importlib.util.spec_from_file_location("buildings", Path(__file__).with_name("pack-city-buildings.py"))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
GRADE_SPEC = importlib.util.spec_from_file_location("grades", Path(__file__).with_name("ride-grade-profiles.py"))
grades = importlib.util.module_from_spec(GRADE_SPEC)
GRADE_SPEC.loader.exec_module(grades)
GRID=600
ROAD_CLASSES={
    "motorway":12,"trunk":10,"primary":10,"secondary":8,"tertiary":7,
    "residential":5.5,"unclassified":5.5,"living_street":4,"service":4,
}
ROAD_CLASSES.update({k+"_link":5.5 for k in ("motorway","trunk","primary","secondary","tertiary")})
WALK={"footway","pedestrian","path","steps"}
PERMIT={"yes","designated","permissive","destination"}
RESTRICT=("motorcycle:conditional","motor_vehicle:conditional","vehicle:conditional","access:conditional","oneway:conditional","oneway:motorcycle:conditional")

def tile(x,z):return f"{math.floor(x/GRID)}_{math.floor(z/GRID)}"

def lines(g):
    if g.geom_type=="LineString" and not g.is_empty:
        yield g
    elif hasattr(g,"geoms"):
        for q in g.geoms:yield from lines(q)

def pack(pbf,out):
    import osmium
    from shapely import prepare
    from shapely.geometry import LineString, Point
    with pbf.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=base.PIN:raise ValueError("Unexpected snapshot")
    city,version=base.build_boundary(pbf); prepare(city)
    x0,z0,x1,z1=city.bounds
    cache=defaultdict(lambda:{"roads":[],"walk":[],"signals":[],"structures":[],"land":[]})
    lens=Counter(); stats=Counter()
    reader=osmium.FileProcessor(str(pbf),osmium.osm.NODE|osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.KeyFilter("highway","railway","natural","leisure","landuse"))
    for w in reader:
        t=w.tags
        kind=t.get("highway") or ""
        if w.is_node():
            if kind=="traffic_signals" and w.location.valid():
                x,z=base.project(w.lat,w.lon)
                if x0<=x<=x1 and z0<=z<=z1 and city.covers(Point(x,z)):
                    cache[tile(x,z)]["signals"].append([w.id,round(x,2),round(z,2)]);stats["signals"]+=1
            continue
        rail=t.get("railway") in ("rail","light_rail","subway","tram")
        land=("water" if t.get("natural")=="water" or t.get("landuse")=="reservoir" else
              "green" if t.get("natural")=="wood" or t.get("leisure") in ("park","garden") or t.get("landuse") in ("grass","forest") else "")
        if not(kind in ROAD_CLASSES or kind in WALK or rail or land):continue
        ll=[(n.lat,n.lon) for n in w.nodes if n.location.valid()]
        if len(ll)!=len(w.nodes) or len(ll)<2:continue
        # Prefilter bounds, retaining segments that cross the entire city extent.
        if max(x[0] for x in ll)<12.82 or min(x[0] for x in ll)>13.16 or max(x[1] for x in ll)<77.44 or min(x[1] for x in ll)>77.79:continue
        pts=[base.project(a,b) for a,b in ll]
        xx,zz=zip(*pts)
        if min(xx)>x1 or max(xx)<x0 or min(zz)>z1 or max(zz)<z0:continue
        def val(k):return (t.get(k) or "")[:120]
        if land and len(pts)>3 and pts[0]==pts[-1]:
            from shapely.geometry import Polygon
            p=Polygon(pts)
            if p.is_valid and 150 < p.area < 1_500_000 and city.covers(p):
                # One owner by centroid; tile browser requests include neighboring tiles.
                c=p.centroid; simple=p.simplify(.9,preserve_topology=True)
                cache[tile(c.x,c.y)]["land"].append([land,base.prune(simple.exterior.coords)])
                stats[land]+=1
        if not(kind in ROAD_CLASSES or kind in WALK or rail) or val("area")=="yes":continue
        access=next((val(k) for k in ("motorcycle","motor_vehicle","vehicle","access") if val(k)),"yes")
        pedestrian=next((val(k) for k in ("foot","access") if val(k)),"yes")
        bridge,tunnel=val("bridge"),val("tunnel")
        try:layer=int(val("layer") or "0")
        except ValueError:layer=0
        vertical= (min(layer,-1) if tunnel not in ("","no","building_passage") else max(layer,1) if bridge not in ("","no") else layer)
        if rail or vertical:
            bucket="structures"
        elif kind in WALK and pedestrian in PERMIT:bucket="walk"
        elif kind in ROAD_CLASSES and access in PERMIT and not any(val(k) for k in RESTRICT) and not val("construction"):bucket="roads"
        else:continue
        if t.get("oneway:motorcycle"):
            direction=val("oneway:motorcycle")
        else:direction=val("oneway")
        oneway=-1 if direction=="-1" else 1 if direction in ("yes","1","true") or not direction and (val("junction") in ("roundabout","circular") or kind=="motorway") else 0
        lanes=int(val("lanes")) if re.fullmatch(r"[1-9]",val("lanes")) else 0
        tagged_width=base.metric(val("width"))
        width=(tagged_width if tagged_width and 1.5<=tagged_width<=35 else
               min(27,max(3,lanes*3.05)) if lanes else ROAD_CLASSES.get(kind,2))
        maxspeed=int(val("maxspeed")) if re.fullmatch(r"[1-9][0-9]?",val("maxspeed")) else 0
        sidewalk=val("sidewalk")
        # Renderer uses +normal for OSM way-left.
        if sidewalk not in ("yes","both","left","right"):sidewalk=""
        meta=[w.id,kind or val("railway"),round(width,2),oneway,lanes,val("surface"),maxspeed,val("name"),val("name:kn"),sidewalk,
              min(4,max(-4,vertical)),int(rail),int(bool(tagged_width and 1.5<=tagged_width<=35))]
        way=LineString(pts)
        if way.length<.2:continue
        pieces=[way] if city.covers(way) else list(lines(city.intersection(way)))
        original={point:n.ref for point,n in zip(pts,w.nodes)}
        for piece in pieces:
            current=None;run=[];ids=[]
            def flush():
                if len(run)>1:
                    r=meta+[run[:],ids[:]]
                    if bucket=="structures":
                        tag=tunnel if tunnel not in ("","no") else bridge if bridge not in ("","no") else "layer"
                        r.append({"tag":tag,"motor":bool(kind in ROAD_CLASSES and access in PERMIT and not any(val(k) for k in RESTRICT) and not val("construction") and not rail)})
                    cache[current][bucket].append(r)
                    stats[bucket+"Runs"]+=1
            coords=list(piece.coords)
            for a,b in zip(coords,coords[1:]):
                length=math.dist(a,b)
                if length<.06:continue
                n=math.ceil(length/(8 if bucket=="structures" else 74))
                for k in range(n):
                    def at(i):return a if i==0 else b if i==n else (a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n)
                    p,q=at(k),at(k+1)
                    key=tile((p[0]+q[0])/2,(p[1]+q[1])/2)
                    s,e=[round(v,2) for v in p],[round(v,2) for v in q]
                    if s==e:continue
                    if key!=current or run and run[-1]!=s:
                        flush();current=key;run=[s];ids=[original.get(p,0)]
                    elif not run:
                        run=[s];ids=[original.get(p,0)]
                    run.append(e);ids.append(original.get(q,0));lens[bucket]+=math.dist(p,q)
            flush()
        if pieces:stats[bucket+"Ways"]+=1
    starts=grades.grade_profiles(cache,stats)
    out.mkdir(parents=True,exist_ok=True)
    version_tag="20261201-v2"; tiles=[]; packed=bytearray();shard=0
    def write():
        (out/f"streets-{shard:02}.bin").write_bytes(packed)
    for k,records in sorted(cache.items()):
        raw=base.dump({"id":k,"version":version_tag,**records}); enc=gzip.compress(raw,compresslevel=9,mtime=0)
        if len(raw)>900_000 or len(enc)>300_000:raise ValueError(f"Oversized tile {k}: {len(raw)}")
        if packed and len(packed)+len(enc)>5_500_000:
            write();packed.clear();shard+=1
        tiles.append({"id":k,"shard":shard,"offset":len(packed),"bytes":len(enc),"expandedBytes":len(raw),"sha256":hashlib.sha256(enc).hexdigest()})
        packed.extend(enc)
    if packed:write()
    manifest={"version":version_tag,"boundaryId":base.CITY,"boundaryVersion":version,"tileSize":GRID,
              "origin":base.ORIGIN,"bounds":city.bounds,"sourceDate":"2026-12-01","sourceSha256":base.PIN,
              "license":"ODbL-1.0","gradeStarts":starts,"stats":dict(stats,**{k+"Metres":round(v) for k,v in lens.items()}),"tiles":tiles}
    (out/"manifest.json").write_bytes(base.dump(manifest)+b"\n")
    print(manifest["stats"],len(tiles),"tiles",shard+1,"shards")

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("pbf",type=Path);p.add_argument("output",type=Path)
    a=p.parse_args();pack(a.pbf,a.output)
