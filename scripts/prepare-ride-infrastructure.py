#!/usr/bin/env python3
"""Extract exact road-signal nodes and tagged infrastructure ways from pinned OSM PBF.

Run with pyosmium: python scripts/prepare-ride-infrastructure.py karnataka.osm.pbf
The versioned compact extract is a build input, not something browsers download.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path

SOURCE = "https://builder.osmand.net/osm-extract/india_karnataka_asia/india_karnataka_asia.pbf"
DIGEST = "0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
SNAPSHOT = "2026-12-01"
ORIGIN = (12.9716, 77.5946)
SCALE = math.pi * 6371008.8 / 180
BOUNDS = (-560, -1130, 1450, 535)
MOTOR = {
    "motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street",
    "service", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
}
RAIL = {"subway", "light_rail", "rail", "tram"}
NEARBY = {
    "Richmond Circle Flyover": 800,
    "KR Circle Underpass": 450,
    "Maharani College Underpass": 900,
}
SIGNAL_TAGS = ("highway", "name", "name:kn", "traffic_signals", "traffic_signals:direction", "direction")
WAY_TAGS = ("highway", "railway", "name", "name:kn", "bridge", "tunnel", "layer", "width", "lanes", "oneway", "service", "access", "covered")


def point(lat, lon):
    return (round((lon-ORIGIN[1]) * SCALE * math.cos(math.radians(ORIGIN[0])), 2),
            round((ORIGIN[0]-lat) * SCALE, 2))


def inside(p, margin=0):
    x, z = p
    return BOUNDS[0]-margin <= x <= BOUNDS[2]+margin and BOUNDS[1]-margin <= z <= BOUNDS[3]+margin


def enabled(value):
    return value not in (None, "", "no", "0", "false")


def tagged_grade(t):
    return enabled(t.get("bridge")) or enabled(t.get("tunnel")) or t.get("layer") in {
        "-5", "-4", "-3", "-2", "-1", "1", "2", "3", "4", "5",
    }


def select_tags(tags, allowed):
    return {k: v for k in allowed if (v := tags.get(k)) and len(v) < 150}


def build(source):
    import osmium
    with source.open("rb") as file:
        observed = hashlib.file_digest(file, "sha256").hexdigest()
    if observed != DIGEST:
        raise ValueError(f"Incorrect pinned input. Expected {DIGEST}, received {observed}")
    nodes, ways = [], []
    reader = osmium.FileProcessor(str(source), osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    for item in reader.with_filter(osmium.filter.KeyFilter("highway", "railway")):
        if item.is_node():
            if item.tags.get("highway") == "traffic_signals" and item.location.valid() and inside(point(item.lat, item.lon)):
                nodes.append(dict(type="node", id=item.id, lat=item.lat, lon=item.lon, tags=select_tags(item.tags, SIGNAL_TAGS)))
            continue
        tags = select_tags(item.tags, WAY_TAGS)
        if tags.get("highway") not in MOTOR and tags.get("railway") not in RAIL:
            continue
        if not tagged_grade(tags) or len(item.nodes) < 2 or not all(n.location.valid() for n in item.nodes):
            continue
        points = [(n.ref, n.lat, n.lon) for n in item.nodes]
        margin = NEARBY.get(tags.get("name"), 0) if tags.get("highway") in MOTOR else 0
        if not any(inside(point(lat, lon), margin) for _, lat, lon in points):
            continue
        ways.append(dict(type="way", id=item.id, nodes=[i for i, _, _ in points], tags=tags,
                         geometry=[dict(lat=lat, lon=lon) for _, lat, lon in points]))
    return dict(source=SOURCE, sha256=DIGEST, snapshot=SNAPSHOT, attribution="© OpenStreetMap contributors", license="ODbL-1.0",
                bounds=BOUNDS, origin=ORIGIN, signals=sorted(nodes, key=lambda n:n["id"]),
                structures=sorted(ways, key=lambda w:w["id"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("ride-infrastructure-source.json"))
    args = parser.parse_args()
    data = build(args.pbf)
    args.output.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False)+"\n", encoding="utf-8")
    print(f'{len(data["signals"])} signal nodes, {len(data["structures"])} tagged structures; {args.output.stat().st_size} B')


if __name__ == "__main__":
    main()
