#!/usr/bin/env python3
"""Extract attributed Central Bangalore building outlines/parts from the pinned OSM PBF."""
import argparse
import hashlib
import json
from pathlib import Path

def infra():
    import importlib.util
    spec = importlib.util.spec_from_file_location("ride_infra", Path(__file__).with_name("prepare-ride-infrastructure.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

SHARED = infra()
DETAIL_TAGS = (
    "building", "building:part", "building:levels", "building:min_level", "building:architecture",
    "building:material", "building:colour", "height", "min_height", "roof:shape", "roof:height",
    "roof:levels", "roof:orientation", "roof:direction", "roof:material", "roof:colour",
    "name", "name:kn", "amenity", "office", "leisure", "tourism",
)
ENRICH_TAGS = ("building:part","building:architecture","building:material","building:colour",
               "roof:shape","roof:height","roof:orientation","roof:direction","roof:material","roof:colour",
               "min_height","building:min_level")

def bounds_overlap(geo):
    pts = [SHARED.point(p["lat"], p["lon"]) for p in geo]
    w,n,e,s = SHARED.BOUNDS
    return max(p[0] for p in pts)>=w and min(p[0] for p in pts)<=e and max(p[1] for p in pts)>=n and min(p[1] for p in pts)<=s

def read_ring(ring):
    if len(ring)<4 or not all(p.location.valid() for p in ring):
        return []
    return [dict(lat=n.lat,lon=n.lon) for n in ring]

def build(pbf):
    import osmium
    with pbf.open("rb") as f:
        digest=hashlib.file_digest(f,"sha256").hexdigest()
    if digest!=SHARED.DIGEST:
        raise ValueError(f'Unexpected source hash: {digest}')
    rows=[]
    area_filter=osmium.filter.KeyFilter("building","building:part")
    processor=osmium.FileProcessor(str(pbf)).with_locations("flex_mem").with_areas(area_filter)
    for a in processor.with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(osmium.filter.KeyFilter("building","building:part")):
        tags=SHARED.select_tags(a.tags,DETAIL_TAGS)
        if tags.get("building:part") in (None,"no") and not any(k in tags for k in ENRICH_TAGS):
            continue
        shape=[]
        for outer in a.outer_rings():
            geo=read_ring(outer)
            if not geo or not bounds_overlap(geo):
                continue
            shape.append(dict(geometry=geo,holes=[h for ring in a.inner_rings(outer) if (h:=read_ring(ring))]))
        if not shape:continue
        rows.append(dict(type="way" if a.from_way() else "relation",id=a.orig_id(),tags=tags,polygons=shape))
    local_ids={(o["type"][0],o["id"]) for o in rows}
    groups=[]
    reader=osmium.FileProcessor(str(pbf),osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(('type','building')))
    for r in reader:
        members=[(m.type,m.ref,m.role) for m in r.members]
        if not any((kind,ref) in local_ids for kind,ref,_ in members):continue
        groups.append(dict(id=r.id,tags=SHARED.select_tags(r.tags,DETAIL_TAGS),members=members))
    return dict(source=SHARED.SOURCE,sha256=digest,snapshot=SHARED.SNAPSHOT,license="ODbL-1.0",attribution="© OpenStreetMap contributors",
                origin=SHARED.ORIGIN,bounds=SHARED.BOUNDS,areas=sorted(rows,key=lambda r:(r["type"],r["id"])),
                groups=sorted(groups,key=lambda r:r["id"]))

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("pbf",type=Path)
    p.add_argument("--output",type=Path,default=Path(__file__).with_name("ride-building-detail-source.json"))
    a=p.parse_args();data=build(a.pbf)
    a.output.write_text(json.dumps(data,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
    print(f'{len(data["areas"])} detailed areas, {len(data["groups"])} building relations, {a.output.stat().st_size} bytes.')

if __name__=="__main__":main()
