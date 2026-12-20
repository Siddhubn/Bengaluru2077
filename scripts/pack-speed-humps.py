#!/usr/bin/env python3
"""Match explicitly mapped traffic-calming nodes to the exact packed motor-road node IDs."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import json
import math
from pathlib import Path
import re

import osmium

KINDS = {"hump": (3.7, .10), "bump": (1.2, .075), "table": (5.6, .085)}
PIN = "0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"


def metres(v, lo, hi):
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(m|cm|mm)?", v or "")
    if not match:
        return None
    val = float(match[1]) * {"m": 1, None: 1, "cm": .01, "mm": .001}[match[2]]
    return val if lo <= val <= hi else None


def pack(pbf, roads_path, out):
    with pbf.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != PIN:
            raise ValueError("Source PBF is not the pinned city snapshot")
    manifest = json.loads((roads_path / "manifest.json").read_text())
    if (manifest["sourceSha256"], manifest["boundaryId"]) != (PIN, 7902476):
        raise ValueError("Packed road provenance doesn't match the PBF")
    tags = {}
    # Use the map tag, not proximity, routing heuristics or names.
    parser = osmium.FileProcessor(str(pbf), osmium.osm.NODE)
    for node in parser.with_filter(osmium.filter.KeyFilter("traffic_calming")):
        t = node.tags
        kind = t.get("traffic_calming")
        if kind in KINDS and t.get("layer", "0") == "0" and t.get("construction") not in ("yes", kind):
            tags[node.id] = (kind, metres(t.get("length"), .65, 12), metres(t.get("height"), .035, .19))
    approaches = defaultdict(dict)
    shards = {}
    for tile in manifest["tiles"]:
        shard = tile["shard"]
        if shard not in shards:
            shards[shard] = (roads_path / f"streets-{shard:02}.bin").read_bytes()
        off = tile["offset"]
        raw = json.loads(gzip.decompress(shards[shard][off:off + tile["bytes"]]))
        for road in raw["roads"]:
            if road[1] in ("motorway", "motorway_link") or road[10] != 0:
                continue
            xy, ids = road[13:15]
            for i, osm_id in enumerate(ids):
                if osm_id not in tags:
                    continue
                for side in (i-1, i+1):
                    if not 0 <= side < len(xy):
                        continue
                    p, q = xy[i], xy[side]
                    dx, dz = q[0] - p[0], q[1] - p[1]
                    dist = math.hypot(dx, dz)
                    if dist < .10:
                        continue
                    key = (road[0], tuple(q))
                    approaches[osm_id][key] = (road[0], p, dx/dist, dz/dist, road[2], tile["id"])
    rows = []
    stats = Counter()
    for osm_id, paths in sorted(approaches.items()):
        candidates = list(paths.values())
        a = candidates[0]
        opposite = [b for b in candidates[1:] if a[2]*b[2] + a[3]*b[3] < -.85]
        # Require two aligned approaches, with no significant third leg. Junction
        # nodes, grade-separated routes and unsupported geometries are not guessed.
        if not opposite or any(abs(a[2]*b[2] + a[3]*b[3]) < .85 for b in candidates):
            stats["ambiguousSkipped"] += 1
            continue
        b = min(opposite, key=lambda b: a[2]*b[2] + a[3]*b[3])
        ux, uz = a[2] - b[2], a[3] - b[3]
        norm = math.hypot(ux, uz)
        ux, uz = ux/norm, uz/norm
        if ux < 0 or (ux == 0 and uz < 0):
            ux, uz = -ux, -uz
        kind, length, height = tags[osm_id]
        x, z = a[1]
        owner = f"{math.floor(x/600)}_{math.floor(z/600)}"
        # Runtime loads original road tile runs; prefer the coordinate owner
        # when present, otherwise the canonical adjacent run at a seam.
        owner = owner if any(p[5] == owner for p in candidates) else min(p[5] for p in candidates)
        rows.append([osm_id, kind, x, z, round(ux, 6), round(uz, 6), round(max(1.4, min(a[4], b[4])-0.16), 2), length or KINDS[kind][0], height or KINDS[kind][1], sorted({a[0], b[0]}), owner, int(length is not None) + 2*int(height is not None)])
        stats[kind] += 1
    payload = {"source":{"sha256":PIN,"boundaryRelation":7902476,"date":manifest["sourceDate"],"license":"ODbL-1.0"},"stats":dict(stats),"humps":rows}
    out.write_text(json.dumps(payload, separators=(",",":"))+"\n")
    print(stats)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pbf", type=Path)
    p.add_argument("--road-data", type=Path, default=Path("data/ride-city"))
    p.add_argument("--out", type=Path, default=Path("src/ride/speed-humps.json"))
    a = p.parse_args()
    pack(a.pbf, a.road_data, a.out)
