#!/usr/bin/env python3
"""Export the exact source polygon for distinguishing drive edges from city limits."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

spec=importlib.util.spec_from_file_location("buildings",Path(__file__).with_name("pack-city-buildings.py"))
base=importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

def run(path,out):
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=base.PIN:
            raise ValueError("Unexpected OSM snapshot")
    from shapely.geometry import MultiPolygon,Polygon
    g,v=base.build_boundary(path)
    polygons=list(g.geoms) if g.geom_type=="MultiPolygon" else [g]
    rings=[[[[round(x,2),round(z,2)] for x,z in ring.coords[:-1]] for ring in [p.exterior,*p.interiors]] for p in polygons]
    projected=MultiPolygon([Polygon(a[0],a[1:]) for a in rings])
    if not projected.is_valid or projected.hausdorff_distance(g)>.015:
        raise ValueError("City polygon diverges from source")
    out.write_text(json.dumps({"relation":base.CITY,"version":v,"sourceSha256":base.PIN,"polygons":rings},separators=(",",":"))+"\n")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("pbf",type=Path)
    p.add_argument("out",type=Path)
    a=p.parse_args()
    run(a.pbf,a.out)
