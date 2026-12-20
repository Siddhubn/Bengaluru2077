#!/usr/bin/env python3
"""Extract the pinned Hebbal Lake multipolygon (including islands) and local anchors."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

S=importlib.util.spec_from_file_location("buildings",Path(__file__).with_name("pack-city-buildings.py"))
B=importlib.util.module_from_spec(S)
S.loader.exec_module(B)
REL=8754543
POINTS={54963084:"Baptist Hospital",148852231:"Esteem Mall"}

def pack(path,out):
    import osmium
    from shapely.geometry import Polygon
    from shapely.ops import polygonize,unary_union
    from shapely.geometry import LineString
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=B.PIN:
            raise ValueError("Invalid source snapshot")
    for rel in osmium.FileProcessor(str(path),osmium.osm.RELATION).with_filter(osmium.filter.IdFilter([REL])):
        if rel.id!=REL or rel.tags.get("natural")!="water" or rel.tags.get("water")!="lake":
            raise ValueError("Expected named Hebbal Lake multipolygon")
        members={p.ref:p.role for p in rel.members if p.type=="w" and p.role in ("outer","inner")}
        lake_name=rel.tags.get("name")
        version=rel.version
        break
    else:
        raise ValueError("Missing Hebbal Lake")
    tracks={"outer":[],"inner":[]}
    places=[]
    for w in osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.IdFilter([*members,*POINTS])):
        if w.id not in members and w.id not in POINTS:
            continue
        pts=[B.project(n.lat,n.lon) for n in w.nodes if n.location.valid()]
        if w.id in members:
            tracks[members[w.id]].append(LineString(pts))
        else:
            p=Polygon(pts)
            if not p.is_valid:p=p.buffer(0)
            if not p.is_empty:
                c=p.representative_point()
                places.append({"id":w.id,"name":POINTS[w.id],"nameKn":w.tags.get("name:kn",""),"x":round(c.x,2),"z":round(c.y,2)})
    g=unary_union(list(polygonize(tracks["outer"]))).difference(unary_union(list(polygonize(tracks["inner"]))))
    city,city_version=B.build_boundary(path)
    if g.geom_type!="Polygon" or len(g.interiors)!=3 or not g.is_valid or not city.covers(g):
        raise ValueError("The mapped lake perimeter or its islands did not validate")
    r=[B.prune(g.exterior.coords),*[B.prune(v.coords) for v in g.interiors]]
    c=g.representative_point()
    body={"sourceSha256":B.PIN,"cityBoundaryVersion":city_version,
        "lake":{"id":REL,"version":version,"name":lake_name,"nameKn":"ಹೆಬ್ಬಾಳ ಕೆರೆ","kind":"water","rings":r,"x":round(c.x,2),"z":round(c.y,2),"areaM2":round(g.area)},
        "places":sorted(places,key=lambda p:p["id"])}
    out.write_text(json.dumps(body,separators=(",",":"),ensure_ascii=False)+"\n")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("pbf",type=Path);p.add_argument("out",type=Path)
    a=p.parse_args();pack(a.pbf,a.out)
