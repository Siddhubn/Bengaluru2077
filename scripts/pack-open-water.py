#!/usr/bin/env python3
"""Pack pinned OSM surface water polygons clipped to the mapped city."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import osmium
from shapely.geometry import Polygon, MultiPolygon
from shapely import make_valid, union_all
from shapely.prepared import prep

PIN="0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
ORIGIN=(12.9716,77.5946)
SCALE=math.pi*6371008.8/180
KEYS=("natural","waterway","landuse","water")
def core(t):
    return (t.get("natural")=="water" or t.get("landuse") in ("reservoir","basin")
            or t.get("waterway")=="riverbank"
            or t.get("area")=="yes" and t.get("waterway") in {"river","stream","canal","drain","ditch"})
def water(t):
    return core(t) and all(t.get(key) not in ("yes", "culvert", "building_passage") for key in ("tunnel","covered"))
def project(n):
    return ((n.lon-ORIGIN[1])*SCALE*math.cos(math.radians(ORIGIN[0])),(ORIGIN[0]-n.lat)*SCALE)
def polys(g):
    if g.geom_type=="Polygon" and not g.is_empty:
        yield g
    elif hasattr(g,"geoms"):
        for p in g.geoms: yield from polys(p)
def ring(coords):
    return [[round(x,1),round(z,1)] for x,z in coords]
def dump(doc):
    return json.dumps(doc,ensure_ascii=False,separators=(",",":"))+"\n"
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("pbf",type=Path)
    p.add_argument("--boundary",type=Path,default=Path("src/ride/city-boundary.json"))
    p.add_argument("--out",type=Path,default=Path("src/ride/open-water.json"))
    a=p.parse_args()
    with a.pbf.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=PIN: raise ValueError("Wrong snapshot")
    bound=json.loads(a.boundary.read_text())
    if bound["sourceSha256"]!=PIN: raise ValueError("Boundary from different snapshot")
    city=union_all([Polygon(r[0],r[1:]) for r in bound["polygons"]])
    prepared=prep(city)
    city_tolerance=prep(city.buffer(.08))
    filters=lambda:osmium.filter.KeyFilter(*KEYS)
    processor=osmium.FileProcessor(a.pbf).with_areas(filters()).with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(filters())
    found=[]; counts=Counter()
    for area in processor:
        if not water(area.tags): continue
        ident=("w" if area.from_way() else "r")+str(area.orig_id())
        for outer in area.outer_rings():
            geo=Polygon([project(n) for n in outer],
                        [[project(n) for n in inner] for inner in area.inner_rings(outer)])
            if geo.is_empty or not prepared.intersects(geo.envelope): continue
            counts["sourceComponents"]+=1
            if not geo.is_valid: geo=make_valid(geo); counts["invalidRepaired"]+=1
            for part in polys(geo if prepared.covers(geo) else geo.intersection(city)):
                if part.area>=2:
                    found.append((ident,area.tags.get("name:en") or area.tags.get("name"),part))
    print("extracted",len(found),counts,flush=True)
    for small_tol in (.7,1.1,1.6,2.5,3.5,5):
        rows=[]
        for ident,name,part in sorted(found,key=lambda q:(q[0],q[2].bounds)):
            tol=min(small_tol,1.0) if part.area>=20000 else min(small_tol,max(.15,math.sqrt(part.area)/16))
            simple=part.simplify(tol,preserve_topology=True)
            rs=[ring(simple.exterior.coords),*[ring(h.coords) for h in simple.interiors]]
            if len(set(map(tuple,rs[0])))<3: continue
            rs=[rs[0],*[r for r in rs[1:] if len(set(map(tuple,r)))>=3]]
            packed=Polygon(rs[0],rs[1:])
            if not packed.is_valid:
                rs=[[[round(x,3),round(z,3)] for x,z in q.coords] for q in (simple.exterior,*simple.interiors)]
                packed=Polygon(rs[0],rs[1:])
            if not packed.is_valid: continue
            # Simplification can cross an administrative notch. Keep source vertices there.
            if not city_tolerance.covers(packed):
                rs=[[[round(x,3),round(z,3)] for x,z in q.coords] for q in (part.exterior,*part.interiors)]
                packed=Polygon(rs[0],rs[1:])
                if not packed.is_valid: continue
            row={"id":ident,"bbox":[round(v,3) for v in packed.bounds],"rings":rs}
            if name: row["name"]=name
            rows.append(row)
        full={"version":1,"source":{"attribution":"© OpenStreetMap contributors","license":"ODbL-1.0",
            "snapshot":"2026-12-01","sha256":PIN,"boundaryRelation":bound["relation"],
            "boundaryVersion":bound["version"],"url":"https://www.openstreetmap.org/copyright",
            "limits":"Mapped surface water polygons; no inference from unmapped land or linear waterways."},
            "origin":ORIGIN,"polygons":rows}
        content=dump(full)
        if len(content.encode())<=600000: break
    a.out.write_text(content)
    print(len(rows),len(content.encode()),"bytes",small_tol,flush=True)
if __name__=="__main__": main()
