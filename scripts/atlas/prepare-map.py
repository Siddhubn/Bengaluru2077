"""Convert public OSM API map XML tiles to the compact viewer snapshot."""
import argparse
import json
from pathlib import Path
from xml.etree import ElementTree

BBOX = [12.960, 77.582, 12.984, 77.608]  # south, west, north, east
QUIET_ROADS = {"footway", "path", "steps", "service", "track", "pedestrian", "cycleway"}


def select(tags):
    if tags.get("building") not in (None, "no"):
        return {k: tags[k] for k in ("building", "height", "building:levels") if k in tags}
    if tags.get("highway") and tags["highway"] not in QUIET_ROADS:
        return {"highway": tags["highway"]}
    if tags.get("railway") in {"subway", "light_rail"}:
        return {"railway": tags["railway"]}
    if tags.get("natural") == "water":
        return {"natural": "water"}
    if tags.get("leisure") == "park":
        return {"leisure": "park"}
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tiles", type=Path, nargs="+")
    parser.add_argument("--date", required=True, help="UTC snapshot date (YYYY-MM-DD)")
    parser.add_argument("--output", type=Path, default=Path("atlas/bengaluru-osm.json"))
    args = parser.parse_args()

    nodes, ways = {}, {}
    for path in args.tiles:
        root = ElementTree.parse(path).getroot()
        if root.tag != "osm":
            raise ValueError(f"{path} is not an OSM map response")
        for node in root.iterfind("node"):
            nodes[node.attrib["id"]] = dict(lat=round(float(node.attrib["lat"]), 6),
                                            lon=round(float(node.attrib["lon"]), 6))
        for way in root.iterfind("way"):
            tags = select({tag.attrib["k"]: tag.attrib["v"] for tag in way.iterfind("tag")})
            if tags:
                ways[int(way.attrib["id"])] = tags, [n.attrib["ref"] for n in way.iterfind("nd")]

    south, west, north, east = BBOX
    elements = []
    for id_, (tags, refs) in sorted(ways.items()):
        if not all(ref in nodes for ref in refs):
            continue
        if "building" in tags and (len(refs) < 4 or refs[0] != refs[-1]):
            continue
        points = [nodes[ref] for ref in refs]
        if len(points) < 2 or not any(
            south <= p["lat"] <= north and west <= p["lon"] <= east for p in points
        ):
            continue
        elements.append(dict(id=id_, tags=tags, geometry=points))
    missing = {kind for kind in ("building", "highway", "railway")
               if not any(kind in w["tags"] for w in elements)}
    if missing:
        raise ValueError(f"Map layers missing: {', '.join(sorted(missing))}")
    snapshot = dict(
        attribution="© OpenStreetMap contributors",
        license="ODbL-1.0",
        source="https://www.openstreetmap.org/copyright",
        captured=args.date, bbox=BBOX, elements=elements,
    )
    args.output.write_text(json.dumps(snapshot, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
