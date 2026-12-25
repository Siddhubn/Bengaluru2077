#!/usr/bin/env python3
"""Schema, integrity and size checks for derived static atlas files."""
import collections
import gzip
import json
import math
from pathlib import Path
import sys
import re

def read(p):
    payload = p.read_bytes()
    return json.loads(payload), len(payload), len(gzip.compress(payload, compresslevel=9,mtime=0))

def main(root):
    index, raw, gz = read(root / "atlas.json")
    assert index["license"] == "ODbL-1.0"
    assert index["attribution"]
    tiles = {t["id"]:t for t in index["tiles"]}
    assert len(tiles) == len(index["tiles"])
    assert sum(bool(t.get("overview")) for t in tiles.values())==1
    stations=set()
    all_ids=set()
    for id_, t in tiles.items():
        assert t["url"] in {f"data/{id_}.json",f"{id_}.json"}
        source, a,b = read(root / (id_ + ".json"))
        south,west,north,east=t["bbox"]
        assert south < north and west < east and north-south<1 and east-west<1
        assert t["bbox"] == source["bbox"] and t["features"] == len(source["elements"]) and t["features"] > 0
        assert source["captured"] == index["snapshot"] and source["license"] == index["license"]
        cnt = collections.Counter()
        ids=set()
        for e in source["elements"]:
            assert (e["type"],e["id"]) not in ids
            ids.add((e["type"],e["id"]))
            assert not ({'uid','user','changeset','visible','version','twitter','phone','email','website'} & (set(e) | set(e["tags"])))
            for point in e.get("geometry",[e]):
                assert math.isfinite(point["lat"]) and math.isfinite(point["lon"])
                assert 12.3<point["lat"]<14.2 and 76.7<point["lon"]<78.5
            if "building" in e["tags"] and "geometry" in e:
                assert e["geometry"][0]==e["geometry"][-1]
                cnt["buildings"]+=1
            if e["tags"].get("highway"): cnt["roads"]+=1
            if e["tags"].get("railway") or e["tags"].get("atlas:rail_status"): cnt["rail"]+=1
            if e["tags"].get("natural")=="water": cnt["water"]+=1
            if e["tags"].get("station")=="subway" or e["tags"].get("subway")=="yes": stations.add((e["type"],e["id"]))
        all_ids |= ids
        print(f"{id_:19} {t['features']:7,d} {a:10,d} B {b:9,d} gz  {dict(cnt)}")
        raw+=a; gz+=b
    for p in index["places"]:
        assert p["tile"] in tiles and p["name"] and p["category"]
        assert re.fullmatch(r"https://www\.openstreetmap\.org/(node|way|relation)/[0-9]+",p["sourceUrl"])
        south,west,north,east=tiles[p["tile"]]["bbox"]
        assert south <= p["lat"] <= north and west <= p["lon"] <= east, p
    uniq_places={p["id"] for p in index["places"]}
    print(f"Atlas files: {raw:,d} bytes raw; {gz:,d} bytes individually gzip-compressed at level 9")
    print(f"{len(all_ids):,d} unique geometric elements; {len(stations):,d} station-tagged elements; {len(uniq_places):,d} unique indexed OSM places")
    print(f"Featured: {len([p for p in index['places'] if p.get('featured')])}")
    print("PASS: manifest and tiles are readable, geometries and references are valid, and contributor/edit metadata are not present.")
if __name__=="__main__":
    main(Path(sys.argv[1] if len(sys.argv)>1 else "data"))
