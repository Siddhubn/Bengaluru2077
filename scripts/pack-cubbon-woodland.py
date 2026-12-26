#!/usr/bin/env python3
"""Generate representative canopy for two mapped Cubbon woodland parcels.

Input is the small public OSM API bbox response from 26 Dec 2026; actual
woodland boundaries are pinned. No individual tree positions are inferred
as surveyed, and there are no road, footway, building, or collision edits.
"""
import argparse
import gzip
import hashlib
import json
import math
import random
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
IDS=(372060601,372060957)
TILE="-1_-1"
SNAPSHOT="d09bd7a14c078dd9016ee062def3914b38f9d9b430f8c063bed66a2d97e38ab3"
SUBSET="6a334fecd7f1e6e151e3107d34e5b74506caca2084bc44df9884b5794ce83992"
S=6371008.8*math.pi/180


def distance(p,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]
    t=min(1,max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz+1e-12)))
    return math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz)


def edges(ring):
    return zip(ring,ring[1:]+ring[:1])


def inside(p,r):
    x,z=p
    return sum((a[1]>z)!=(b[1]>z) and x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0] for a,b in edges(r))%2==1


def edge_distance(p,r):
    return min(distance(p,a,b) for a,b in edges(r))


def footprint_near(p,rings,margin):
    return (inside(p,rings[0]) and not any(inside(p,r) for r in rings[1:])) or any(edge_distance(p,r)<margin for r in rings)


def tile(directory,prefix,id):
    manifest=json.loads((ROOT/"data"/directory/"manifest.json").read_text())
    row=next(t for t in manifest["tiles"] if t["id"]==id)
    with (ROOT/"data"/directory/f"{prefix}-{row['shard']:02d}.bin").open("rb") as f:
        f.seek(row["offset"])
        raw=f.read(row["bytes"])
    expanded=gzip.decompress(raw)
    # Street manifest hashes compressed bytes; building manifest hashes expanded JSON.
    if hashlib.sha256(expanded if directory=="city-buildings" else raw).hexdigest()!=row["sha256"]:
        raise ValueError("Packed tile revision mismatch")
    return json.loads(expanded)


def generate(osm):
    raw=osm.read_bytes()
    digest=hashlib.sha256(raw).hexdigest()
    if digest not in (SNAPSHOT,SUBSET):
        raise ValueError("Expected the documented OSM snapshot or its pinned two-way subset")
    records=json.loads(raw)["elements"]
    nodes={r["id"]:r for r in records if r["type"]=="node"}
    ways={r["id"]:r for r in records if r["type"]=="way"}
    world=json.loads((ROOT/"public/ride/world.json").read_text())
    greens={g["id"]:g for g in world["greens"]}
    streets=tile("ride-city","streets",TILE)
    footprints=tile("city-buildings","footprints",TILE)["buildings"]
    roads=streets["roads"]+streets["walk"]+streets["structures"]
    water=[p["rings"] for p in json.loads((ROOT/"public/ride/open-water.json").read_text())["polygons"]
           if p["bbox"][0]<=-380 and p["bbox"][2]>=-570 and p["bbox"][1]<=-370 and p["bbox"][3]>=-550]
    woodlands=[]
    trees=[]
    for id in IDS:
        way=ways[id]
        ring=greens[id]["rings"][0]
        current=[[round((nodes[i]["lon"]-77.5946)*S*math.cos(math.radians(12.9716)),2),round((12.9716-nodes[i]["lat"])*S,2)] for i in way["nodes"][:-1]]
        if way["tags"].get("natural")!="wood" or len(ring)!=len(current) or not any(
            all(math.dist(q,ring[(i+step*j)%len(ring)])<.08 for j,q in enumerate(current))
            for i in range(len(ring)) for step in (1,-1)):
            raise ValueError(f"Woodland outline mismatch {id}")
        woodlands.append({"id":id,"version":way["version"],"updated":way["timestamp"],"ring":ring})
        # Bounded, reproducible patch-level canopy sampling. Do not map
        # representative trees as source nodes or claim true trunk positions.
        rnd=random.Random(id)
        loX=min(p[0] for p in ring);hiX=max(p[0] for p in ring)
        loZ=min(p[1] for p in ring);hiZ=max(p[1] for p in ring)
        for i in range(math.floor(loX/9),math.ceil(hiX/9)):
            for j in range(math.floor(loZ/9),math.ceil(hiZ/9)):
                p=[round(i*9+4.5+rnd.uniform(-2,2),2),round(j*9+4.5+rnd.uniform(-2,2),2)]
                if not inside(p,ring) or edge_distance(p,ring)<1.2:
                    continue
                if any(distance(p,a,b)<r[2]/2+1.6 for r in roads for a,b in zip(r[13],r[13][1:])):
                    continue
                if any(footprint_near(p,b["rings"],2.0) for b in footprints if b["rings"]) or any(footprint_near(p,r,1.5) for r in water):
                    continue
                if any(math.dist(p,t["tree"][:2])<6 for t in trees):
                    continue
                # Height/crown size is a visual estimate of the mature
                # foliage visible in the December photograph, not a survey.
                trees.append({"woodland":id,"tree":[*p,round(rnd.uniform(10,14.5),2),rnd.randrange(5)]})
    if not 12<=len(trees)<=96:
        raise ValueError("Unexpected canopy count")
    return {"source":"OpenStreetMap contributors","license":"ODbL-1.0","retrieved":"2026-12-26",
            "sourceUrl":"https://api.openstreetmap.org/api/0.6/map.json?bbox=77.5875,12.9705,77.5947,12.9789",
            "sourceSha256":SNAPSHOT,"woodlands":woodlands,"tiles":{TILE:trees},
            "note":"Representative patch-level canopy, not surveyed trees; source polygons preserved."}


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--osm-map",type=Path,default=ROOT/"docs/areas/cubbon-woodland-osm-source.json")
    p.add_argument("--output",type=Path,default=ROOT/"src/ride/cubbon-woodland-data.json")
    a=p.parse_args()
    result=generate(a.osm_map)
    a.output.write_text(json.dumps(result,separators=(",",":"))+"\n")
    print({k:len(v) for k,v in result["tiles"].items()})
