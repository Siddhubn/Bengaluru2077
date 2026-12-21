#!/usr/bin/env python3
"""Pack Kodigehalli scenery from the pinned OSM extract; no gameplay data writes."""
import argparse
import hashlib
import importlib.util
import json
import math
import random
from pathlib import Path

import osmium
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

loader = importlib.util.spec_from_file_location("scenery", Path(__file__).with_name("pack-sahakaranagar.py"))
scenery = importlib.util.module_from_spec(loader)
loader.loader.exec_module(scenery)

PLATFORMS = [674699436, 674699437]
PARK, JUNCTION, CROSSING, HALT = 594572531, 1273000956, 11449185283, 2340693280
WEST_LANE, EAST_LANE = 1233786389, 556976550
SOURCE_BOUNDS = (-2300, -10525, -80, -9420)


def generate(root, pbf):
    with pbf.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != scenery.PIN:
            raise ValueError("Unexpected Karnataka source extract")
    ids = [*PLATFORMS, PARK, JUNCTION, CROSSING, HALT]
    ways, nodes = {}, {}
    for item in osmium.FileProcessor(str(pbf), osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.IdFilter(ids)):
        if item.is_way() and item.id in ids:
            ways[item.id] = scenery.poly([scenery.project(n.location) for n in item.nodes])
        if item.is_node() and item.id in ids:
            nodes[item.id] = scenery.project(item.location)
    if set(ways) != {*PLATFORMS, PARK, JUNCTION} or set(nodes) != {CROSSING, HALT}:
        raise ValueError("Missing mapped Kodigehalli feature")

    regions = [ways[PARK].buffer(45), ways[JUNCTION].buffer(48), Point(nodes[HALT]).buffer(130)]
    focus = unary_union(regions)
    roads, builds, rails = {}, [], []
    for tile in scenery.tiles.reader(root / "data/ride-city", "streets", SOURCE_BOUNDS):
        for row in tile["roads"] + tile["walk"] + tile["structures"]:
            if len(row[13]) < 2:
                continue
            road = LineString(row[13])
            if not road.intersects(focus):
                continue
            if row[1] == "rail":
                rails.append(road.buffer(row[2] / 2 + .55))
            elif row[10] == 0:
                roads.setdefault(row[0], (road, row[2]))
    for tile in scenery.tiles.reader(root / "data/city-buildings", "footprints", focus.buffer(1250).bounds):
        for item in tile["buildings"]:
            b = Polygon(item["rings"][0], item["rings"][1:])
            if b.intersects(focus):
                builds.append(scenery.make_valid(b))
    hard = unary_union([*builds, *rails, *(axis.buffer(w / 2 + .32) for axis, w in roads.values())])

    by_tile = {}
    def slot(key):
        return by_tile.setdefault(key, {"trees": [], "platforms": [], "boards": [], "islands": [], "crossings": []})
    def spread(kind, key, geom):
        x0, z0, x1, z1 = geom.bounds
        for i in range(math.floor(x0 / 600), math.floor(x1 / 600) + 1):
            for j in range(math.floor(z0 / 600), math.floor(z1 / 600) + 1):
                cell = box(i * 600, j * 600, (i + 1) * 600, (j + 1) * 600)
                for rings in scenery.polys(geom.intersection(cell)):
                    slot(f"{i}_{j}")[kind].append({"id": key, "rings": rings})

    # Platform slabs use mapped shapes, trimmed to the area around the halt and
    # not through active tracks, buildings, mapped stairs or public roads.
    halt = Point(nodes[HALT])
    for key in PLATFORMS:
        geom = ways[key].intersection(halt.buffer(108)).difference(hard)
        spread("platforms", key, geom)
        # Compact station board on the far side from the rails, near the mapped
        # halt node. The nearest public street remains untouched.
        pts = list(ways[key].exterior.coords)
        a,b = max(zip(pts,pts[1:]), key=lambda ab:math.dist(*ab))
        dx,dz = b[0]-a[0],b[1]-a[1]
        scale = math.hypot(dx,dz)
        dx,dz = dx/scale,dz/scale
        if dx < 0:
            dx,dz = -dx,-dz
        for offset in (0, 6, -6, 12, -12, 18, -18, 24, -24, 32, -32, 44, -44):
            center = Point(geom.centroid.x+offset*dx, geom.centroid.y+offset*dz)
            ends = LineString([(center.x-2.4*dx,center.y-2.4*dz),(center.x+2.4*dx,center.y+2.4*dz)])
            if geom.buffer(-.40).covers(ends):
                slot(scenery.owner(center.x,center.y))["boards"].append({
                    "id": key, "center": scenery.rounds([(center.x,center.y)])[0],
                    "along": [round(dx,5),round(dz,5)]})
                break

    # Model the reported refuge only in the mapped gap between the ground
    # carriageways. Keep the junction connector and the zebra mouth clear.
    _, zref = nodes[CROSSING]
    for z0,z1 in [(zref-13, zref-2.5), (zref+2.5, zref+10.5), (zref+18, zref+32)]:
        goal = box(-132.2, z0, -128.9, z1)
        island = goal.intersection(ways[JUNCTION]).difference(hard.buffer(.24)).buffer(-.15).buffer(.15)
        if island.area >= 4:
            spread("islands", JUNCTION, island)
    for source in [WEST_LANE, EAST_LANE]:
        axis,w = roads[source]
        # Align the staged markings along the same latitude as the mapped
        # crossing point; the west road curves sharply at the junction.
        projected = axis.intersection(LineString([(-170, zref),(-85,zref)]))
        if projected.geom_type != "Point" or projected.is_empty:
            continue
        at = axis.project(projected)
        if at < 2 or at > axis.length-2:
            continue
        center = axis.interpolate(at)
        a,b = axis.interpolate(at-1.8),axis.interpolate(at+1.8)
        length = a.distance(b)
        slot(scenery.owner(center.x,center.y))["crossings"].append({
            "id": CROSSING, "road": source, "center": scenery.rounds([(center.x,center.y)])[0],
            "along": [round((b.x-a.x)/length,5),round((b.y-a.y)/length,5)],"width":w})

    # Trees stay inside the mapped public park; count and species are artwork.
    plantable = ways[PARK].buffer(-2).difference(hard.buffer(2.2))
    x0,z0,x1,z1 = ways[PARK].bounds
    for i in range(math.floor(x0/6.7), math.ceil(x1/6.7)):
        for j in range(math.floor(z0/6.7), math.ceil(z1/6.7)):
            rand = random.Random(f"kodigehalli:{i}:{j}")
            x,z = (round((v+rand.uniform(.22,.78))*6.7,2) for v in (i,j))
            if plantable.contains(Point(x,z)):
                slot(scenery.owner(x,z))["trees"].append([x,z,round(rand.uniform(4.1,8.6),2),rand.randrange(5)])
    if sum(len(t["boards"]) for t in by_tile.values()) != 2 or not any(t["islands"] and t["crossings"] for t in by_tile.values()):
        raise ValueError("Insufficient geometry or clearance at the halt or the Gate")
    return {"sourceDate":"2026-12-01","park":PARK,"junction":JUNCTION,"halt":HALT,"underpass":674699434,"tiles":by_tile}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(generate(args.root, args.pbf), separators=(",", ":"))+"\n")
