#!/usr/bin/env python3
"""Convert audited PBF pedestrian crossings to ride world data.

Usage: python pack-city-skywalks.py karnataka.pbf | python finalize-city-skywalks.py
Requires the same shapely dependency as the other city extractors.
"""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import gzip
import json
import math
import sys

from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
REF = {
 "bbmp": "https://kla.kar.nic.in/council/Replies/starred/07122023/sq422_371_432%2807122023%29.pdf",
 "orion": "https://cdn.brigadegroup.com/articlevolumes/pdf/15011621125979ea807932e.pdf#page=8",
 "manyata": "https://embassygroup.com/press-release/escalator-skywalk-inaugurated-at-embassy-manyata-business-park/",
 "marathahalli": "https://www.mayapraxis.com/project/footbridge-varthur-road",
 "forum": "https://www.mayapraxis.com/project/footbridge-near-forum-mall",
}
# Identity comes from the OSM span geometry plus the specific location in the
# civic/developer record. When a photo feature is uncertain, defer to OSM tags.
NAMED = {
 323729567:("Marathahalli Skywalk","marathahalli","triangular"),
 609460156:("Forum / Nexus Koramangala skywalk, Hosur Road","forum","lattice"),
 346556958:("100 Feet Road skywalk, Indiranagar","bbmp",None),
 331683295:("CMH Road skywalk, Indiranagar",None,None),
 548797724:("Orion Mall skywalk, Dr. Rajkumar Road","orion",None),
 737089213:("Nagavara skywalk, Manyata Tech Park","manyata","roof"),
 835026121:("Kasturba Road museum skywalk","bbmp",None),
 779282848:("Maharani College skywalk, Sheshadri Road","bbmp",None),
 1215354167:("Ecospace skywalk, Outer Ring Road","bbmp",None),
 1375061439:("Cantonment Railway Station skywalk","bbmp",None),
 1113254270:("Tin Factory skywalk","bbmp",None),
}

def tiles(where):
 folder=ROOT/"data"/where
 manifest=json.loads((folder/"manifest.json").read_text())
 if manifest["sourceSha256"]!=SOURCE:raise ValueError("Road deck and skywalk snapshots differ")
 files={}
 for t in manifest["tiles"]:
    if t["shard"] not in files:files[t["shard"]]=(folder/("streets-%02d.bin"%t["shard"])).read_bytes()
    raw=files[t["shard"]][t["offset"]:t["offset"]+t["bytes"]]
    if sha256(raw).hexdigest()!=t["sha256"]:raise ValueError("Street tile checksum mismatch")
    yield json.loads(gzip.decompress(raw))

def width(v,default=3.0):
 value=(v or "").strip().removesuffix("m").strip()
 try:
  result=float(value)
  return round(result,2) if 1.2<=result<=7 else default
 except ValueError:
  return default

def pt(p):
 return [round(float(p[0]),2),round(float(p[1]),2)]

def compile_catalog(raw, streets):
 roads, half_widths, water = [], [], []
 for tile in streets:
  for row in tile["roads"]:
   g=LineString(row[13]);
   if g.length>.01:roads.append(g);half_widths.append(row[2]*.5)
  for row in tile["structures"]:
   # Piers must not land within the physical width of any surface railway.
   if row[11] and row[10]==0:
    g=LineString(row[13]);
    if g.length>.01:roads.append(g);half_widths.append(3.)
  for kind,ring in tile["land"]:
   if kind=="water" and len(ring)>=3:
    g=Polygon(ring)
    if g.is_valid:water.append(g)
 tree, water_tree=STRtree(roads),STRtree(water)
 def safe(p):
  return not len(water_tree.query(p,predicate="intersects")) and all(
    p.distance(roads[i])>half_widths[i]+1.45 for i in
    tree.query(p.buffer(26))
  )
 output=[]
 stair_ids=set()
 for r in sorted(raw,key=lambda x:x["id"]):
   way=r["id"];tags=r["tags"]
   if tags.get("layer") in ("-1","-2","-3","-4","0") or tags.get("access") in ("private","no") and tags.get("foot") not in ("yes","designated","permissive"):
    continue
   g=LineString(r["pts"]);
   if not 6<=g.length<=340: continue
   footbridge=any(c[2] not in (None,"service") for c in r["cross"]) or any(r["steps"]) or any(c[3] for c in r["cross"]) or bool(tags.get("name") or tags.get("bridge:name"))
   if not footbridge: continue
   label,ref,profile=NAMED.get(way,(tags.get("bridge:name") or tags.get("name"),None,None))
   cover=profile or ("roof" if tags.get("covered") in ("yes","arcade") or tags.get("bridge")=="covered" else "open")
   stairs=[]
   for i,options in enumerate(r["steps"]):
    anchor=r["pts"][0 if i==0 else -1]
    for sid, st, points in options:
     # Incline tagging can disambiguate stairs which rise from the bridge
     # into a building/station rather than descend to the street.
     reverse=points[-1]==anchor
     points=list(reversed(points)) if reverse else points
     if points[0]!=anchor or not 2<=LineString(points).length<=50:
      continue
     wrong=st.get("incline")=="down" if reverse else st.get("incline")=="up"
     if wrong or sid in stair_ids:continue
     stair_ids.add(sid)
     stairs.append({"id":sid,"points":list(map(pt,points)),"escalator":st.get("conveying") not in (None,"no"),"covered":st.get("covered")=="yes"})
   # Span clearance is intentionally a conservative game estimate, not OSM layer
   # treated as metres. Label the dimensions as tagged or estimated separately.
   deck=6.1 if any(c[3] for c in r["cross"]) else 5.75
   pads=[]
   if g.length>=34:
    for ds in range(18,int(g.length)-10,18):
     p=g.interpolate(ds)
     if safe(p): pads.append(pt([p.x,p.y]))
   item={
    "id":way,
    "points":list(map(pt,r["pts"])),
    "deck":deck,
    "width":width(tags.get("width")),
    "cover":cover,
    "endSupports":[safe(Point(r["pts"][0])),safe(Point(r["pts"][-1]))],
    "supports":pads,
    "stairs":stairs,
    "crossings":sorted({c[0] for c in r["cross"]}),
    "tags":tags,
    "deckBasis":"modeled",
    "widthBasis":"mapped" if width(tags.get("width"),-1)>0 else "modeled"
   }
   if label: item["label"]=label
   if ref: item["reference"]=REF[ref]
   output.append(item)
 return output

if __name__=="__main__":
 raw=[json.loads(line) for line in sys.stdin if line.strip()]
 if not raw:raise ValueError("Cannot pack an empty skywalk extraction")
 result={"source":"OpenStreetMap contributors","license":"ODbL 1.0","sourceDate":"2026-12-01","sourceSha256":SOURCE,
   "boundaryId":7902476,"boundaryVersion":42,"skywalks":compile_catalog(raw,tiles("ride-city"))}
 dest=ROOT/"src"/"ride"/"skywalks.json"
 dest.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
 print(f"Wrote {len(result['skywalks'])} mapped spans; {sum(len(r['stairs']) for r in result['skywalks'])} mapped access approaches.",file=sys.stderr)
