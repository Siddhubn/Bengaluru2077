#!/usr/bin/env python3
"""Extract public locality anchors for the ride HUD from the pinned OSM snapshot."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import osmium
from shapely.geometry import MultiPolygon, Point, Polygon

PIN = "0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
GATE = 1273000956
KINDS = ("neighbourhood", "quarter", "suburb", "village", "hamlet")


def project(lat, lon):
    scale = math.pi * 6371008.8 / 180
    return (round((lon - 77.5946) * scale * math.cos(math.radians(12.9716)), 2),
            round((12.9716 - lat) * scale, 2))


def write(pbf, root):
    with pbf.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != PIN:
            raise ValueError("Unexpected Karnataka source extract")
    boundary = json.loads((root / "src/ride/city-boundary.json").read_text())
    if boundary["sourceSha256"] != PIN or boundary["relation"] != 7902476:
        raise ValueError("Snapshot and city boundary do not match")
    city = MultiPolygon([Polygon(outer, holes) for outer, *holes in boundary["polygons"]])
    x0, z0, x1, z1 = city.bounds
    places = []
    for n in osmium.FileProcessor(str(pbf), osmium.osm.NODE).with_filter(osmium.filter.TagFilter(*[("place", k) for k in KINDS])):
        x, z = project(n.lat, n.lon)
        if not (x0 <= x <= x1 and z0 <= z <= z1) or not city.covers(Point(x, z)):
            continue
        name = (n.tags.get("name:en") or n.tags.get("name") or n.tags.get("name:kn") or "").strip()
        if name and len(name) <= 85:
            places.append([n.id, x, z, n.tags["place"], name])
    gate = None
    for w in osmium.FileProcessor(str(pbf), osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.IdFilter([GATE])):
        if w.is_way() and w.id == GATE:
            points = [project(n.lat, n.lon) for n in w.nodes]
            pin = Polygon(points).centroid
            gate = [GATE, round(pin.x, 2), round(pin.y, 2), "junction", w.tags["name"]]
    if gate is None or len(places) < 100:
        raise ValueError("The snapshot lacks the expected locality anchors")
    return {"sourceDate": "2026-12-01", "license": "ODbL-1.0", "relation": 7902476, "places": sorted([*places, gate])}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pbf", type=Path)
    p.add_argument("root", type=Path)
    p.add_argument("output", type=Path)
    a = p.parse_args()
    a.output.write_text(json.dumps(write(a.pbf, a.root), ensure_ascii=False, separators=(",", ":")) + "\n")
