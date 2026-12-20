#!/usr/bin/env python3
"""Pack source-mapped public street details from the same PBF as the city ride."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import importlib.util
import math
from pathlib import Path

SIBLING = Path(__file__).with_name("pack-city-buildings.py")
SPEC = importlib.util.spec_from_file_location("city_boundary", SIBLING)
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)
GRID = 600
MAX_RAW = 900_000
MAX_GZIP = 300_000
SHARD_LIMIT = 5_500_000
VERSION = 1
DETAIL_TAGS = frozenset("""highway footway path cycleway crossing crossing:markings crossing_ref crossing:signals
crossing:island barrier kerb kerb:height material width area area:highway traffic_island
surface segregated lit tactile_paving tunnel bridge layer foot access sidewalk name name:kn""".split())
WALK = {"footway", "pedestrian", "steps"}
BARRIERS = {"kerb", "guard_rail", "bollard", "jersey_barrier"}
ZEBRA = {"zebra", "zebra:double", "zebra:bicolour", "zebra:paired"}

def snapshot(path):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != BASE.PIN:
            raise ValueError("Source must match the pinned city snapshot")

def tags_for(tags):
    return {k: value for k in sorted(DETAIL_TAGS)
            if (value := tags.get(k)) and len(value) <= 120}

def zebra(tags):
    # Explicit negatives/other markings are authoritative over older aliases.
    marking = tags.get("crossing:markings")
    return bool(marking in ZEBRA or (marking in (None, "yes") and
                "zebra" in (tags.get("crossing"), tags.get("crossing_ref"))))

def crossing_geometry(tags, node=False):
    if tags.get("crossing") in ("no", "informal", "unmarked"):
        return False
    if node:
        return tags.get("highway") == "crossing"
    return (tags.get("highway") in ("footway","path","pedestrian","cycleway")
            and any(tags.get(k) == "crossing" for k in ("footway", "path", "cycleway")))

def footpath(tags):
    h = tags.get("highway")
    if tags.get("area") == "yes" or tags.get("foot", tags.get("access")) in ("no", "private"):
        return False
    return h in WALK or (h == "path" and tags.get("foot") in ("yes", "designated", "permissive"))

def tile(p):
    return (math.floor(p[0] / GRID), math.floor(p[1] / GRID))

def rounded(p):
    return tuple(round(x, 2) for x in p)

def cut_segments(coords):
    """Split lines at actual grid intersections, preserving shared endpoints."""
    current = None
    run = []
    for a, b in zip(coords, coords[1:]):
        if a == b:
            continue
        split = [0., 1.]
        for u, v in zip(a, b):
            if abs(v-u) < 1e-9:
                continue
            lo, hi = sorted((u, v))
            for k in range(math.floor(lo / GRID)+1, math.ceil(hi / GRID)):
                t = (GRID*k-u)/(v-u)
                if 1e-9 < t < 1-1e-9:
                    split.append(t)
        split.sort()
        at = lambda t: tuple(u+t*(v-u) for u,v in zip(a,b))
        for p, q in zip(split, split[1:]):
            owner = tile(at((p+q)/2))
            p, q = rounded(at(p)), rounded(at(q))
            if p == q:
                continue
            if current != owner or run[-1:] != [p]:
                if len(run) > 1:
                    yield current, run
                current, run = owner, [p]
            run.append(q)
    if len(run) > 1:
        yield current, run

def unpack_geom(geom, kind):
    if geom.geom_type == kind and not geom.is_empty:
        yield geom
    elif hasattr(geom, "geoms"):
        for g in geom.geoms:
            yield from unpack_geom(g, kind)

def extract(path, output):
    import osmium
    from shapely import prepare
    from shapely.geometry import LineString, Point, Polygon, box
    snapshot(path)
    city, boundary_version = BASE.build_boundary(path)
    prepare(city)
    x0,z0,x1,z1 = city.bounds
    within_box = lambda p: x0<=p[0]<=x1 and z0<=p[1]<=z1
    cells = defaultdict(list)
    stats = Counter()
    nodes = {}
    # Do a dedicated tagged-node pass so association works independent of tag
    # serialization. Do not invent orientation or lengths for point crossings.
    reader = osmium.FileProcessor(str(path),osmium.osm.NODE).with_filter(
        osmium.filter.KeyFilter("highway","barrier"))
    for n in reader:
        t = tags_for(n.tags)
        kind = "zebra" if crossing_geometry(t, node=True) and zebra(t) else (
            t.get("barrier") if t.get("barrier") in BARRIERS and
            (t.get("barrier")!="kerb" or t.get("kerb") not in ("no","flush","lowered")) else None)
        if kind is None or not n.location.valid():
            continue
        p=BASE.project(n.lat,n.lon)
        if not within_box(p) or not city.covers(Point(p)):
            continue
        entry = {"id":n.id,"type":"node","kind":kind,"point":rounded(p),"tags":t}
        cells[tile(p)].append(entry)
        stats[kind + "Nodes"] += 1
        if kind == "zebra":
            nodes[n.id] = entry

    reader = osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY).with_locations(
        "flex_mem").with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(
        osmium.filter.KeyFilter("highway","barrier"))
    for w in reader:
        t=tags_for(w.tags)
        is_crossing=crossing_geometry(t)
        inherited_node = next((nodes[n.ref] for n in w.nodes if n.ref in nodes), None) if is_crossing and t.get("crossing:markings") in (None,"yes") else None
        has_zebra=is_crossing and (zebra(t) or bool(inherited_node))
        barrier=t.get("barrier")
        kind = "zebra" if has_zebra else barrier if barrier in BARRIERS-{"bollard"} and (
            barrier!="kerb" or t.get("kerb") not in ("no","flush","lowered")) else (
                "footpath" if footpath(t) and not is_crossing else None)
        if kind is None:
            continue
        if not all(n.location.valid() for n in w.nodes):
            stats["missingLocation"] += 1
            continue
        data=[BASE.project(n.lat,n.lon) for n in w.nodes]
        if len(data)<2:
            continue
        xs,zs=zip(*data)
        if max(xs)<x0 or min(xs)>x1 or max(zs)<z0 or min(zs)>z1:
            continue
        way=LineString(data)
        if way.length < .20:
            continue
        pieces = [way] if city.covers(way) else unpack_geom(way.intersection(city), "LineString")
        wrote = False
        for piece in pieces:
            for owner,points in cut_segments(piece.coords):
                item={"id":w.id,"type":"way","kind":kind,"points":points,"tags":t}
                if has_zebra and inherited_node and not zebra(t):
                    item["markingSource"]={"id":inherited_node["id"],"type":"node","tags":inherited_node["tags"]}
                cells[owner].append(item)
                stats[kind+"Runs"]+=1
                wrote=True
        if wrote:
            stats[kind+"Ways"]+=1
            if has_zebra:
                for n in w.nodes:
                    entry=nodes.get(n.ref)
                    if entry is not None:
                        entry["pairedWay"]=min(entry.get("pairedWay",w.id),w.id)

    # Area assembly handles multipolygon islands, including exclusions. No
    # reserve is inferred based on parallel carriageways or painted lanes.
    reader=osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY|osmium.osm.RELATION).with_locations(
        "flex_mem").with_areas(osmium.filter.KeyFilter("area:highway")).with_filter(
        osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(osmium.filter.KeyFilter("area:highway"))
    for area in reader:
        t=tags_for(area.tags)
        if t.get("area:highway") != "traffic_island":
            continue
        matched=False
        in_view=False
        for outer in area.outer_rings():
            if not all(n.location.valid() for n in outer):
                stats["invalidArea"]+=1
                continue
            p=[BASE.project(n.lat,n.lon) for n in outer]
            if not any(within_box(v) for v in p):
                continue
            in_view=True
            h=[]
            for inner in area.inner_rings(outer):
                if all(n.location.valid() for n in inner):
                    h.append([BASE.project(n.lat,n.lon) for n in inner])
            poly=Polygon(p,h)
            if not poly.is_valid or not .18 <= poly.area <= 250_000:
                stats["invalidArea"]+=1
                continue
            city_part=poly if city.covers(poly) else poly.intersection(city)
            for clip in unpack_geom(city_part,"Polygon"):
                minx,minz,maxx,maxz=clip.bounds
                for x in range(math.floor(minx/GRID),math.floor(maxx/GRID)+1):
                    for z in range(math.floor(minz/GRID),math.floor(maxz/GRID)+1):
                        b=box(x*GRID,z*GRID,(x+1)*GRID,(z+1)*GRID)
                        g=clip if b.covers(clip) else clip.intersection(b)
                        for part in unpack_geom(g,"Polygon"):
                            if part.area < .18:
                                continue
                            rings=[list(dict.fromkeys(map(rounded,part.exterior.coords)))]
                            rings += [list(dict.fromkeys(map(rounded,r.coords))) for r in part.interiors]
                            if len(rings[0]) < 3:
                                continue
                            rings=[r for r in rings if len(r)>2]
                            cells[x,z].append({"type":"way" if area.from_way() else "relation",
                                "id":area.orig_id(),"kind":"median","rings":rings,"tags":t})
                            stats["medianRuns"]+=1
                            matched=True
        if in_view and matched:
            stats["medianAreas"]+=1

    output.mkdir(parents=True,exist_ok=True)
    packed=bytearray()
    table=[]
    shard=0
    for (x,z),details in sorted(cells.items()):
        tid=f"{x}_{z}"
        details.sort(key=lambda d:(d["kind"],d["type"],d["id"], d.get("point") or d.get("points") or d.get("rings")))
        raw=BASE.dump({"id":tid,"version":VERSION,"features":details})
        member=gzip.compress(raw,compresslevel=7,mtime=0)
        if len(raw)>MAX_RAW or len(member)>MAX_GZIP:
            raise ValueError("Oversized street-detail tile: "+tid)
        if packed and len(packed)+len(member)>SHARD_LIMIT:
            (output/f"street-{shard:02}.bin").write_bytes(packed)
            packed.clear()
            shard+=1
        table.append({"id":tid,"count":len(details),"shard":shard,"offset":len(packed),"bytes":len(member),
                      "expandedBytes":len(raw),"sha256":hashlib.sha256(member).hexdigest()})
        packed.extend(member)
    if packed:
        (output/f"street-{shard:02}.bin").write_bytes(packed)
    else:
        raise ValueError("No street details found in city boundary")
    manifest={"version":VERSION,"origin":BASE.ORIGIN,"tileSize":GRID,"bounds":city.bounds,
        "boundaryId":BASE.CITY,"boundaryVersion":boundary_version,"sourceUrl":BASE.SOURCE,"sourceDate":"2026-12-01",
        "sourceSha256":BASE.PIN,"source":"OpenStreetMap contributors","license":"ODbL-1.0",
        "count":sum(t["count"] for t in table),"stats":dict(stats),"tiles":table}
    (output/"manifest.json").write_bytes(BASE.dump(manifest)+b"\n")
    print(manifest["stats"], len(table), "tiles", manifest["count"], "records", flush=True)

if __name__=="__main__":
    arg=argparse.ArgumentParser(description=__doc__)
    arg.add_argument("pbf",type=Path)
    arg.add_argument("output",type=Path,nargs="?",default=Path("data/ride-street-detail"))
    a=arg.parse_args()
    extract(a.pbf,a.output)

