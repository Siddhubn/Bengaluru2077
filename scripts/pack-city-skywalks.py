#!/usr/bin/env python3
"""Pack pedestrian overpasses from the pinned Bengaluru PBF, with source IDs."""
import importlib.util
import hashlib
import json
import sys
from pathlib import Path
from collections import defaultdict
import osmium
from shapely import STRtree
from shapely.geometry import LineString, MultiPoint, Point

source = Path(__file__).with_name("pack-city-buildings.py")
spec = importlib.util.spec_from_file_location("city", source)
city_base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(city_base)
PBF = Path(sys.argv[1])
with PBF.open("rb") as fp:
    if hashlib.file_digest(fp,"sha256").hexdigest()!=city_base.PIN: raise ValueError("Unexpected OSM snapshot")
boundary, version = city_base.build_boundary(PBF)
if version != 42: raise ValueError("Unexpected municipal boundary version")
low_x, low_z, high_x, high_z = boundary.bounds
road_types = set("motorway trunk primary secondary tertiary unclassified residential living_street service motorway_link trunk_link primary_link secondary_link tertiary_link".split())
ped_types = set("footway pedestrian path steps".split())
roads, bridges = [], []
by_node = defaultdict(list)
for w in osmium.FileProcessor(str(PBF), osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter("highway", "railway")):
    t = dict(w.tags)
    h, rail, bridge = t.get("highway"), t.get("railway"), t.get("bridge")
    pedestrian = h in ped_types and t.get("foot") != "no"
    is_road = (h in road_types or rail in {"rail","light_rail","subway"}) and t.get("tunnel") in (None,"no","false") and bridge in (None,"no")
    if not (pedestrian or is_road) or len(w.nodes) < 2 or not all(n.location.valid() for n in w.nodes): continue
    pts = [city_base.project(n.lat,n.lon) for n in w.nodes]
    xb,zb = zip(*pts)
    if max(xb)<low_x or min(xb)>high_x or max(zb)<low_z or min(zb)>high_z: continue
    if pedestrian:
        keys = ("name","name:kn","bridge:name","bridge","layer","level","width","height","maxheight","material","covered","access","foot","incline","conveying","wheelchair","description","location","ref","highway")
        entry = (w.id,t,{k:t[k] for k in keys if k in t},tuple(n.ref for n in w.nodes),pts)
        if h=="steps":
            for node in (w.nodes[0].ref,w.nodes[-1].ref): by_node[node].append(entry)
        if bridge not in (None,"no","construction","proposed","movable") and h!="steps": bridges.append(entry)
    if is_road:
        roads.append((w.id,t,LineString(pts)))
tree = STRtree([r[2] for r in roads])
for id,t,tags,nodes,pts in sorted(bridges, key=lambda row: row[0]):
    geom = LineString(pts)
    if geom.length<6 or not boundary.covers(geom): continue
    cross=[]
    for k in tree.query(geom,predicate="crosses"):
        wid,rt,rg=roads[k]
        p=geom.intersection(rg)
        points = [p] if isinstance(p,Point) else p.geoms if isinstance(p,MultiPoint) else []
        for q in points:
            m=geom.project(q)
            if .75<m<geom.length-.75:
                cross.append((wid,rt.get("name"),rt.get("highway"),rt.get("railway"),round(q.x,2),round(q.y,2)))
    if cross:
        steps=[[(s[0],s[2],s[4]) for s in by_node[n] if s[1].get("bridge") != "no"] for n in [nodes[0],nodes[-1]]]
        center=geom.interpolate(.5,normalized=True)
        scale=city_base.SCALE
        lat=city_base.ORIGIN[0]-center.y/scale
        import math
        lon=city_base.ORIGIN[1]+center.x/(scale*math.cos(math.radians(city_base.ORIGIN[0])))
        print(json.dumps(dict(id=id,tags=tags,n=nodes,pts=pts,cross=cross,steps=steps,loc=[round(lat,6),round(lon,6)]),ensure_ascii=False,separators=(",",":")))
