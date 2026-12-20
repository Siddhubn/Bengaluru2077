#!/usr/bin/env python3
"""Validate pier geometry and association labels without the game renderer."""
import argparse
import json
import math
from pathlib import Path
import runpy

M=runpy.run_path(str(Path(__file__).with_name("pack-metro-piers.py")))
classify=M["category"]
assert classify({"railway":"subway","tunnel":"yes","layer":"2"}) is None
assert classify({"railway":"subway","bridge":"yes"}) == ("mapped",1)
assert classify({"railway":"construction","construction":"subway","layer":"2"}) == ("construction",2)
assert classify({"railway":"proposed","bridge":"yes"}) is None
assert classify({"railway":"rail","bridge":"yes"}) is None
a=(0,0);b=(20,0); track=(a,b,1,"mapped",2,(10,11))
road=((0,6),(20,6),2,"road",1,(40,41))
assert M["associated"]((5,6),12,[track],[road]) is None
assert M["associated"]((0,0),10,[track],[road])["evidence"] == "shared-node"
assert M["associated"]((10,2),12,[track],[road])["evidence"] == "proximity"
assert M["associated"]((10,14),12,[track],[road]) is None
if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf",type=Path)
    parser.add_argument("outputs",type=Path,default=Path("expanded"),nargs="?")
    args=parser.parse_args()
    import osmium
    from shapely import prepare
    from shapely.geometry import Point
    meta=json.loads((args.outputs/"metro-piers-source.json").read_text())
    rows={}
    for state,filename in (("mapped","metro-piers.json"),("construction","metro-piers-construction.json")):
        part=json.loads((args.outputs/filename).read_text())
        assert len(part)==meta["stats"][state] and all(r['state']==state for r in part)
        for r in part:
            assert r["id"] not in rows and len(r['point'])==2 and all(math.isfinite(p) for p in r['point'])
            assert 0<=r["distance"]<=meta["maxProximityMetres"] and r["level"]>0 and r["trackId"]>0
            rows[r["id"]]=r
    base=M["BASE"]
    city,version=base.build_boundary(args.pbf)
    assert version==meta["boundaryVersion"]
    prepare(city)
    seen=set()
    for n in osmium.FileProcessor(str(args.pbf),osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(rows))):
        r=rows[n.id]
        assert n.tags.get("bridge:support")=="pier" and n.location.valid()
        p=base.project(n.lat,n.lon)
        assert city.covers(Point(p)) and all(abs(t-s)<=.005001 for t,s in zip(r['point'],p))
        seen.add(n.id)
    assert seen==rows.keys()
    nearby=[r for i,r in rows.items() if 13111685124<=i<=13111685157]
    assert len(nearby)==34 and all(r['state']=="mapped" and r["distance"]<=8 for r in nearby)
    # Three separately tagged piers at a single station span, not deduplicated
    # by the coincident longitude or snapped to the line.
    ids=(13111685124,13111685144,13111685146)
    assert max(rows[i]['point'][0] for i in ids)-min(rows[i]['point'][0] for i in ids)<.5
    assert len({round(rows[i]['point'][1]) for i in ids})==3
    print(f"PASS: lookup rules, all {len(rows)} exact points/IDs, municipal boundary, distinct Indiranagar supports.")
