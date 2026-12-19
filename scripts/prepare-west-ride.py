#!/usr/bin/env python3
"""Extract the West Bengaluru ride candidate from SHA-pinned OSM PBF."""
import argparse
import hashlib
import json
from pathlib import Path
from math import cos, radians, pi

SOURCE = "https://builder.osmand.net/osm-extract/india_karnataka_asia/india_karnataka_asia.pbf"
DIGEST = "0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
ORIGIN = (12.9716, 77.5946)
BOUNDS = (-3770, -1280, 1510, 940)
SCALE = pi * 6371008.8 / 180
KEYS = (
    "highway","service","access","vehicle","motor_vehicle","motorcycle","motorcycle:conditional",
    "motor_vehicle:conditional","vehicle:conditional","access:conditional","oneway:conditional",
    "bridge","tunnel","layer","construction","area","junction","oneway","oneway:motorcycle",
    "width","lanes","surface","maxspeed","sidewalk","lit","railway","traffic_signals",
    "building","building:use","building:levels","height","min_height","building:min_level",
    "building:material","building:colour","roof:material","roof:colour","roof:height",
    "roof:shape","roof:orientation","roof:direction","natural","water","landuse","leisure","name","name:kn",
)
ROADS = {
    "primary","secondary","tertiary","residential","unclassified","living_street","service",
    "primary_link","secondary_link","tertiary_link","trunk","trunk_link","motorway","motorway_link",
}
RAIL = {"rail","subway","light_rail","tram"}


def project(lat, lon):
    return [round((lon - ORIGIN[1]) * SCALE * cos(radians(ORIGIN[0])), 2),
            round((ORIGIN[0] - lat) * SCALE, 2)]


def intersects(points):
    if not points:
        return False
    xs, zs = zip(*points)
    w,n,e,s = BOUNDS
    return min(xs) <= e and max(xs) >= w and min(zs) <= s and max(zs) >= n


def tags(osm_tags):
    return {k:v for k in KEYS if (v := osm_tags.get(k)) and len(v) <= 150}


def build(path):
    import osmium
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest() != DIGEST:
            raise ValueError("PBF does not match the pinned December 1, 2026 snapshot")
    ways, rings, signals = [], [], []
    location_filter = osmium.filter.KeyFilter("highway","railway","building","natural","water","landuse","leisure")
    for item in osmium.FileProcessor(str(path), osmium.osm.NODE|osmium.osm.WAY).with_locations("flex_mem").with_filter(location_filter):
        if item.is_node():
            if item.tags.get("highway")=="traffic_signals" and item.location.valid():
                p=project(item.lat,item.lon)
                if intersects([p]): signals.append([item.id,p,tags(item.tags)])
            continue
        kind=item.tags.get("highway")
        road=kind in ROADS or item.tags.get("railway") in RAIL
        land=(item.tags.get("building") is not None or item.tags.get("water") is not None
              or item.tags.get("natural") in ("water","wood") or item.tags.get("landuse") in ("reservoir","grass")
              or item.tags.get("leisure") in ("park","garden"))
        if not (road or land) or len(item.nodes)<2:
            continue
        # Cheap lon/lat window before allocating projected points for the state.
        if not any(n.location.valid() and 12.961 < n.lat < 12.984 and 77.559 < n.lon < 77.61 for n in item.nodes):
            continue
        if not all(n.location.valid() for n in item.nodes):
            continue
        t=tags(item.tags)
        points=[project(n.lat,n.lon) for n in item.nodes]
        if not intersects(points):
            continue
        if road: ways.append([item.id,[n.ref for n in item.nodes],points,t])
        if land and len(points)>=4 and item.nodes[0].ref == item.nodes[-1].ref:
            rings.append([item.id,points[:-1],t])
    return dict(license="ODbL-1.0",source=SOURCE,sha256=DIGEST,snapshot="2026-12-01",origin=ORIGIN,bounds=BOUNDS,
                ways=sorted(ways),rings=sorted(rings),signals=sorted(signals))


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("pbf",type=Path)
    cli.add_argument("output",type=Path)
    args=cli.parse_args()
    x=build(args.pbf)
    args.output.write_text(json.dumps(x,separators=(",",":"),ensure_ascii=False)+"\n")
    print({k:len(x[k]) for k in ("ways","rings","signals")})
