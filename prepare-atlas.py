#!/usr/bin/env python3
"""Derive static, ODbL Bengaluru district tiles from a local OSM PBF."""
import argparse
import collections
import json
from pathlib import Path
import re
import time


ATTR = "© OpenStreetMap contributors"
COPYRIGHT = "https://www.openstreetmap.org/copyright"
PROVIDER = "https://builder.osmand.net/osm-extract/india_karnataka_asia/"
CENTRAL = ("central", "Central Bengaluru", (12.960,77.582,12.984,77.608))
NETWORK = ("network", "Metropolitan network", (12.811,77.449,13.233,77.791))
# Tile centers are seed windows, not purported feature coordinates.
DISTRICTS = [
    ("majestic", "Majestic", (12.965,77.562,12.984,77.583)),
    ("palace", "Palace Grounds", (12.989,77.580,13.009,77.608)),
    ("lalbagh", "Lalbagh & South End", (12.938,77.571,12.960,77.596)),
    ("ulsoor", "Ulsoor & MG Road", (12.966,77.608,12.988,77.628)),
    ("indiranagar", "Indiranagar", (12.963,77.628,12.985,77.650)),
    ("koramangala", "Koramangala & Silk Board", (12.915,77.610,12.942,77.642)),
    ("bellandur", "Bellandur Lake & Outer Ring Road", (12.921,77.652,12.954,77.693)),
    ("whitefield", "Whitefield", (12.955,77.733,12.995,77.764)),
    ("manyata", "Manyata & Hebbal", (13.025,77.584,13.057,77.632)),
    ("electronic-city", "Electronic City", (12.832,77.644,12.858,77.685)),
    ("airport", "Kempegowda International Airport", (13.183,77.681,13.209,77.739)),
    ("malleshwaram", "Malleshwaram & IISc", (12.988,77.548,13.028,77.574)),
]
CURATED = {
    "central": [("Vidhana Soudha", r"^vidhana sou(dha|dha metro)$", "government"),
        ("Cubbon Park", r"^(cubbon park|sri chamarajendra park)$", "park"),
        ("UB City", r"^ub city$", "landmark"),
        ("M. Chinnaswamy Stadium", r"chinnaswamy stadium", "stadium"),
        ("Visvesvaraya Museum", r"visvesvaraya industrial.*museum", "museum"),
        ("Church Street", r"^church street$", "street")],
    "majestic": [("Majestic", r"^(nadaprabhu kempegowda.*|majestic)$", "transport")],
    "palace": [("Bengaluru Palace", r"^(bangalore|bengaluru) palace$", "landmark")],
    "lalbagh": [("Lalbagh Botanical Garden", r"^lal\s?bagh (botanical gardens?|gardens?)$", "park"),
        ("South End Circle", r"^south end circle$", "transport")],
    "ulsoor": [("Ulsoor Lake", r"^(ulsoor|halasuru) lake$", "water"),
        ("MG Road", r"^(mg road|mahatma gandhi road|m\.g\. road)$", "street")],
    "indiranagar": [("Indiranagar", r"^indira\s?nagar$", "neighbourhood")],
    "koramangala": [("Koramangala", r"^koramangala$", "neighbourhood"),
         ("Silk Board Junction", r"(central silk board|silk board junction)", "transport")],
    "bellandur": [("Bellandur Lake", r"^bellandur lake$", "water"),
        ("Bellandur", r"^bellandur$", "neighbourhood")],
    "whitefield": [("Whitefield", r"^whitefield$", "neighbourhood"),
        ("ITPL", r"^(itpl|international tech park.*)$", "technology")],
    "manyata": [("Manyata Tech Park", r"^(manyata|manayata).*(tech|business).*park$", "technology"),
        ("Hebbal", r"^hebbal$", "neighbourhood")],
    "electronic-city": [("Electronic City", r"^electronic(s)? city$", "neighbourhood")],
    "airport": [("Kempegowda International Airport", r"^kempegowda international airport$", "airport")],
    "malleshwaram": [("Indian Institute of Science", r"^indian institute of science$", "education"),
        ("ISKCON Temple", r"^iskcon temple$", "landmark"),
        ("Malleshwaram", r"^mall(e|a)shwaram$", "neighbourhood")],
}
DETAIL = [CENTRAL, *DISTRICTS]
FIELDS = set("""name name:en name:kn building height building:levels highway railway station
subway service tunnel bridge natural water leisure landuse area aeroway aerodrome amenity
tourism historic place office man_made railway:traffic_mode construction proposed razed
construction:railway proposed:railway disused:railway opening_date public_transport operator wikidata
width lanes oneway layer covered surface access maxspeed junction
building:part min_height building:min_level roof:shape roof:height roof:direction roof:orientation""".split())
ROAD = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified",
        "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "service",
        "living_street", "pedestrian", "footway", "cycleway", "track", "steps", "path"}
NETWORK_ROAD = {"motorway","trunk","primary","secondary","motorway_link","trunk_link","primary_link"}
RAIL = {"subway", "light_rail", "rail", "tram"}
PLACES = {"suburb","quarter","neighbourhood","town","city_district","locality","city"}
AMENITIES = {"hospital","clinic","school","university","college","library","arts_centre","place_of_worship","bus_station"}
TOURISM = {"museum","attraction","gallery","viewpoint","zoo","theme_park","artwork"}
GREEN = {"park","garden","nature_reserve","recreation_ground","pitch","golf_course"}
LAND = {"grass","forest","recreation_ground","village_green","meadow","commercial","retail","industrial"}
ROAD_NAMES = {x for x in ROAD if x != "service"} | {"footway", "path"}

def inside(p, b):
    return b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3]

def overlap(a, b):
    return a[0] <= b[2] and a[2] >= b[0] and a[1] <= b[3] and a[3] >= b[1]

def bounds(pts):
    yy, xx = zip(*pts)
    return min(yy), min(xx), max(yy), max(xx)

def name(t):
    return t.get("name:en") or t.get("name") or t.get("name:kn")

def rail_status(t):
    if t.get("railway") in {"proposed", "construction"}:
        return t["railway"] if t.get(t["railway"]) in RAIL else None
    for k in ("proposed", "construction"):
        if t.get(f"{k}:railway") in RAIL:
            return k
    return "mapped" if t.get("railway") in RAIL else None

def station(t):
    return (t.get("railway") in {"station","halt","tram_stop"} and
        (t.get("subway") == "yes" or t.get("station") in {"subway","light_rail"} or t.get("railway") == "tram_stop"))

def kind(t, is_way=True):
    if t.get("aeroway") == "aerodrome": return "airport"
    if station(t): return "metro"
    if t.get("railway") in {"station","halt"}: return "rail-station"
    if rail_status(t): return "rail"
    if t.get("leisure") == "stadium": return "stadium"
    if t.get("tourism") == "museum": return "museum"
    if t.get("historic") or t.get("tourism") in TOURISM: return "landmark"
    if t.get("amenity") in {"school","college","university"}: return "education"
    if t.get("amenity") in {"clinic","hospital"}: return "health"
    if t.get("amenity") in AMENITIES: return "amenity"
    if t.get("natural") == "water": return "water"
    if t.get("leisure") in GREEN or t.get("natural") in {"wood","wetland"}: return "park"
    if t.get("place") in PLACES: return "neighbourhood"
    if t.get("landuse") in LAND: return "land"
    if t.get("building") not in (None,"no"): return "building"
    if t.get("highway") in ROAD_NAMES: return "street"
    if is_way and t.get("aeroway") in {"runway","taxiway","apron","terminal"}: return "airport"
    return None

def simplify(pts, tolerance):
    # RDP in latitude/longitude degrees. The regional bounds make these axes comparable.
    if len(pts) <= 3: return pts
    keep = {0, len(pts)-1}
    todo = [(0, len(pts)-1)]
    t = tolerance ** 2
    while todo:
        i, j = todo.pop()
        y, x = pts[i]
        dy, dx = pts[j][0]-y, pts[j][1]-x
        d = dy*dy + dx*dx
        largest, winner = t, None
        for k in range(i+1,j):
            py, px = pts[k][0]-y, pts[k][1]-x
            u = min(1,max(0,(dy*py+dx*px)/d)) if d else 0
            delta = (py-u*dy)**2 + (px-u*dx)**2
            if delta > largest:
                largest, winner = delta, k
        if winner is not None:
            keep.add(winner)
            todo.extend([(i,winner),(winner,j)])
    if len(keep)<4 and pts[0]==pts[-1]: return pts
    return [pts[k] for k in sorted(keep)]

def export_tags(t):
    return {k:v for k,v in sorted(t.items()) if k in FIELDS}

def pts_json(pts): return [dict(lat=y,lon=x) for y,x in pts]

def polygon_pt(pts):
    # Mean of the ring's vertices, used only as a search camera target.
    chosen = pts[:-1] if len(pts) > 1 and pts[0]==pts[-1] else pts
    n = len(chosen)
    return tuple(round(sum(p[k] for p in chosen)/n,6) for k in (0,1))

def inside_pt(pts, bbox):
    mid = polygon_pt(pts)
    if inside(mid,bbox): return mid
    return next((p for p in pts if inside(p,bbox)), None)

def approximate_area(bb):
    # Ranking only, not a per-feature area measurement.
    return ((bb[2]-bb[0]) * (bb[3]-bb[1]))

def gaz_record(name_,t,typ,id_,p,cat,tile):
    k = t.get("name:kn")
    return dict(id=f'{typ}-{id_}',name=name_,**({"kn":k} if k else {}),lat=p[0],lon=p[1],
                category=cat,tile=tile,sourceUrl=f"https://www.openstreetmap.org/{typ}/{id_}")

class Atlas:
    def __init__(self):
        self.data = {id_:{} for id_,_,_ in [*DETAIL,NETWORK]}
        self.places = {}
        self.highlights = {}

    def gather(self,typ,id_,t,p,cat,tile,bb=None):
        n = name(t)
        if not n: return
        if cat in {"metro","rail-station","neighbourhood","education","health","park","water","museum","stadium","airport","landmark"}:
            bbox = bb or (*p,*p)
            score = (2 if station(t) else 0, (1 if typ=="relation" else 0), approximate_area(bbox), bool(t.get("name:kn")))
            key = (tile,cat,n.lower().strip())
            if key not in self.places or self.places[key][0] < score:
                self.places[key] = score,gaz_record(n,t,typ,id_,p,cat,tile)
        for label,pattern,category in CURATED.get(tile,[]):
            if any(re.search(pattern, x, flags=re.I) for x in (n,t.get("name",""),t.get("name:en",""))):
                score = (cat == category, (typ=="node" if category in {"transport","neighbourhood"} else typ!="node"),
                         approximate_area(bb) if bb else 0, bool(t.get("name:kn")))
                if label not in self.highlights or self.highlights[label][0] < score:
                    self.highlights[label] = score,{**gaz_record(label,t,typ,id_,p,category,tile),"featured":True}

    def node(self,n):
        if not n.location.valid(): return
        p = round(n.location.lat,6),round(n.location.lon,6)
        if not inside(p,NETWORK[2]) or not n.tags.get("name") and not n.tags.get("name:en"): return
        t = export_tags(dict(n.tags))
        cat = kind(t,False)
        if not cat: return
        matches = [tile for tile,_,b in DETAIL if inside(p,b)]
        choices = matches or ["network"]
        for tile in choices:
            self.gather("node",n.id,t,p,cat,tile)
            if cat in {"metro","rail-station"} or tile!="network" and cat in {"education","health","neighbourhood","landmark","museum","stadium","airport"}:
                self.data[tile]["n",n.id] = dict(type="node",id=n.id,lat=p[0],lon=p[1],tags=t)
        if cat in {"metro","rail-station"}:
            self.data["network"]["n",n.id] = dict(type="node",id=n.id,lat=p[0],lon=p[1],tags=t)

    def way(self,w):
        raw = w.tags
        # Most of the state extract is neither a candidate map layer nor a curated search item.
        if not any(raw.get(x) for x in ("building","highway","railway","construction:railway","proposed:railway",
            "natural","leisure","landuse","aeroway","historic","amenity","tourism","place")): return
        t = export_tags(dict(raw))
        cat = kind(t)
        if not cat: return
        pts = [(v.lat,v.lon) for v in w.nodes if v.location.valid()]
        if len(pts)<2: return
        bb = bounds(pts)
        if not overlap(bb,NETWORK[2]): return
        pts = [(round(y,6),round(x,6)) for y,x in pts]
        closed = pts[0]==pts[-1] and len(pts)>=4
        state = rail_status(t)
        if state: t["atlas:rail_status"] = state
        typ = "way"; key = "w",w.id
        for tile,_,b in DETAIL:
            if not overlap(bb,b): continue
            p = inside_pt(pts,b)
            if p and name(t): self.gather(typ,w.id,t,p,cat,tile,bb)
            if t.get("building") and not closed:
                # Do not accidentally render a non-extrudable outline as a placement.
                continue
            if t.get("highway") and t["highway"] not in ROAD: continue
            if closed or cat in {"rail","street","airport"}:
                self.data[tile][key] = dict(type=typ,id=w.id,tags=t,geometry=pts_json(pts))
        if (t.get("highway") in NETWORK_ROAD or cat in {"rail","airport"}
           or (closed and cat in {"water","park"} and approximate_area(bb)>0.000009)):
            if name(t):
                p = inside_pt(pts,NETWORK[2])
                if p: self.gather(typ,w.id,t,p,cat,"network",bb)
            if not t.get("building"):
                self.data["network"][key] = dict(type=typ,id=w.id,tags=t,geometry=pts_json(simplify(pts,0.00008)))

def write(path,doc):
    path.write_text(json.dumps(doc,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")

def existing(path):
    return json.loads(path.read_text(encoding="utf8"))

def main():
    import osmium

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("input", type=Path)
    ap.add_argument("--central", type=Path, required=True, help="The original central OSM JSON archived with v1.")
    ap.add_argument("--source-url", default=PROVIDER+"india_karnataka_asia.pbf")
    ap.add_argument("--date", required=True, help="Provider snapshot date (YYYY-MM-DD).")
    ap.add_argument("--output", type=Path, default=Path("data"))
    ap.add_argument("--url-prefix", default="data/", help="Relative tile URL prefix in the manifest (use empty for root hosting).")
    args = ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    app = Atlas()
    # Decode and cache node locations natively. Filter untagged/irrelevant records in
    # C++ before Python gets called for each statewide map object.
    needed = ("name","name:en","building","highway","railway","construction:railway","proposed:railway",
              "natural","leisure","landuse","aeroway","historic","amenity","tourism","place")
    records = osmium.FileProcessor(str(args.input), osmium.osm.NODE | osmium.osm.WAY)
    records = records.with_locations("flex_mem").with_filter(osmium.filter.KeyFilter(*needed))
    start=time.monotonic()
    for i,element in enumerate(records,1):
        if element.is_node(): app.node(element)
        else: app.way(element)
        if i % 250_000 == 0:
            print(f"read {i:,d} tagged objects ({time.monotonic()-start:.1f}s)",flush=True)
    return export(app,args)

def export(app,args):
    args.output.mkdir(parents=True,exist_ok=True)
    source = dict(attribution=ATTR,license="ODbL-1.0",source=COPYRIGHT,captured=args.date,sourceUrl=args.source_url)
    central = existing(args.central)
    # Latest details replace older duplicates; retain original source or ids for the remainder.
    fresh = app.data["central"]
    for x in central["elements"]:
        key = "w",x["id"]
        if key not in fresh:
            fresh[key] = dict(type="way",**x) if "type" not in x else x
    tiles=[]
    for id_,label,bbox in [*DETAIL,NETWORK]:
        els = list(app.data[id_].values())
        if not els: raise ValueError(f"empty tile: {id_}")
        meta={**source}
        if id_=="central": meta["baseSnapshot"]=central.get("captured")
        write(args.output/(id_+".json"),{**meta,"bbox":bbox,"elements":els})
        tiles.append(dict(id=id_,label=label,bbox=bbox,url=f"{getattr(args,'url_prefix','data/')}{id_}.json",features=len(els),**({"overview":True} if id_=="network" else {})))
    highlighted = [r for _,r in app.highlights.values()]
    ids = {r["id"] for r in highlighted}
    general = [r for _,r in app.places.values() if r["id"] not in ids]
    # A single search record per OSM object; prioritize locally detailed tiles.
    unique = {}
    for r in sorted(general,key=lambda r:r["tile"]=="network"):
        unique.setdefault(r["id"],r)
    featured_order = {k:i for i,(k,*_) in enumerate(sum(CURATED.values(),[]))}
    places = sorted(highlighted,key=lambda r:featured_order[r["name"]]) + sorted(unique.values(),key=lambda r:(r["category"],r["name"]))
    write(args.output/"atlas.json",{"snapshot":args.date,"baseSnapshot":central.get("captured"),
        "attribution":ATTR,"license":"ODbL-1.0","sourceUrl":args.source_url,"tiles":tiles,"places":places})
    print("tiles:",[(x["id"],x["features"]) for x in tiles]); print("places:",len(places))
    print("featured:",[r["name"] for r in highlighted])

if __name__ == "__main__": main()
