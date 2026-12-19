#!/usr/bin/env python3
"""Pack mapped Bengaluru (OSM relation 7902476) exterior polygons in batches.

Requires osmium and shapely. Output: manifest and seekable files of gzip members;
each grid cell is encoded separately for bounded reads by /api/buildings.
"""
import argparse
from collections import Counter, defaultdict
from pathlib import Path
import hashlib
import gzip
import json
import math
import re
import sqlite3
import tempfile
import time

PIN = "0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544"
SOURCE = "https://builder.osmand.net/osm-extract/india_karnataka_asia/india_karnataka_asia.pbf"
CITY = 7902476
ORIGIN = (12.9716, 77.5946)
SCALE = math.pi * 6371008.8 / 180
GRID = 1200
SHARD = 5_500_000
MAX_TILE = 3_800_000
ROOFS = {"flat","gabled","hipped","half-hipped","pyramidal","dome","onion","skillion","round","mansard","gambrel","saltbox"}
CATEGORIES = {"no","construction","demolished","proposed","collapsed","ruins"}
# Do not treat generic tags such as man_made or building:levels as a footprint.

def dump(x):
    return json.dumps(x, separators=(",", ":"), ensure_ascii=False).encode("utf-8")

def project(lat, lon):
    return ((lon-ORIGIN[1])*SCALE*math.cos(math.radians(ORIGIN[0])), (ORIGIN[0]-lat)*SCALE)

def metric(v):
    m=re.fullmatch(r"(\d+(?:\.\d+)?)\s*(m|ft|')?",(v or "").strip(),re.I)
    if m:
        h=float(m[1])*(.3048 if m[2] and m[2].lower()!="m" else 1)
        return round(h,2) if 0<h<=350 else None
    return None

def levels(v):
    try:
        h=float(v or "")
        return h if 0<h<115 else None
    except ValueError:
        return None

def height(tags,part,area):
    kind=tags.get("building") or tags.get("building:part")
    floor=4.2 if kind in ("industrial","warehouse") else 3.5 if kind in ("office","commercial","retail") else 3.1
    base=metric(tags.get("min_height")) or (levels(tags.get("building:min_level")) or 0)*floor
    zv=metric(tags.get("height"))
    if zv and zv>base:
        return zv,round(base,2),"tag"
    lvl=levels(tags.get("building:levels"))
    rh=metric(tags.get("roof:height"))
    if lvl:
        return round(min(350,max(base+.6,lvl*floor+(rh if rh and rh<25 else 0))),2),round(base,2),"levels"
    baseline={"shed":3,"hut":3,"garage":3,"house":6,"detached":6,"residential":8,"apartments":12,
        "retail":7,"school":8,"office":11,"commercial":10,"industrial":8,"warehouse":8}.get(kind,7)
    if not part and area>650 and kind not in ("industrial","warehouse","shed","retail"):
        baseline+=3
    return round(min(350,base+baseline),2),round(base,2),"estimated"

def prune(coords):
    ring=[]
    for x,z in coords:
        p=(round(x,1),round(z,1))
        if not ring or p!=ring[-1]:ring.append(p)
    if len(ring)>1 and ring[0]==ring[-1]:ring.pop()
    return ring

def build_boundary(path):
    import osmium
    from shapely.geometry import LineString, MultiPolygon
    from shapely.ops import polygonize, unary_union
    rels=osmium.FileProcessor(str(path),osmium.osm.RELATION).with_filter(osmium.filter.IdFilter([CITY]))
    for r in rels:
        if r.id!=CITY:continue
        if (r.tags.get("boundary"),r.tags.get("admin_level"))!=("administrative","7"):
            raise ValueError("Bengaluru relation is not an administrative city-level boundary")
        ids={m.ref:m.role for m in r.members if m.type=="w" and m.role in ("outer","inner")}
        if any(m.type=="r" and m.role in ("outer","inner") for m in r.members):
            raise ValueError("Boundary contains nested polygon members; review source before extraction")
        version=r.version
        break
    else:raise ValueError("Bengaluru boundary relation is missing")
    if not ids:raise ValueError("No city boundary ways")
    tracks={"outer":[],"inner":[]};seen=set()
    reader=osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.IdFilter(list(ids)))
    for w in reader:
        k=ids[w.id]
        if not all(n.location.valid() for n in w.nodes):raise ValueError("Missing boundary nodes")
        tracks[k].append(LineString([project(n.lat,n.lon) for n in w.nodes]));seen.add(w.id)
    if seen!=set(ids):raise ValueError("Incomplete boundary ways")
    def rings(role):
        if not tracks[role]:return None
        p=list(polygonize(tracks[role]))
        if not p:raise ValueError("Boundary linework failed to close")
        g=unary_union(p)
        if abs(sum(l.length for l in tracks[role])-g.boundary.length)>2:
            raise ValueError("Boundary contains unmatched linework")
        return g
    outer,inner=rings("outer"),rings("inner")
    city=outer.difference(inner) if inner else outer
    if city.geom_type not in ("MultiPolygon","Polygon") or not city.is_valid or not 500e6<=city.area<=1000e6:
        raise ValueError("Projected municipal boundary fails sanity checks")
    return city,version

def canonical_outer(r):
    # Exact coordinate dedup across ID representations, independent of ring
    # start and winding. Ignore repeated closing nodes. Only identical outer
    # outlines collide; do not merge merely overlapping adjacent footprints.
    i=min(range(len(r)),key=r.__getitem__)
    a=r[i:]+r[:i]; b=[a[0],*reversed(a[1:])]
    return hashlib.blake2b(dump(min(a,b)),digest_size=16).digest()

def make_polygon(outer,holes):
    from shapely.geometry import Polygon
    from shapely import make_valid
    g=Polygon(outer,holes)
    if g.is_valid:return [g],False
    geom=make_valid(g)
    if geom.geom_type=="Polygon":return [geom],True
    return [p for p in getattr(geom,"geoms",[]) if p.geom_type=="Polygon"],True

def extract(path,out):
    import osmium
    from shapely import prepare
    from shapely.geometry import box
    started=time.monotonic()
    with path.open("rb") as file:
        if hashlib.file_digest(file,"sha256").hexdigest()!=PIN:
            raise ValueError("PBF does not match the December 1 project snapshot")
    city,version=build_boundary(path);bounds=city.bounds;prepare(city)
    print(f"Bengaluru relation {CITY} v{version}: {city.area/1e6:.2f} km2",flush=True)
    # A conservative geographic prefilter for the Bangalore vicinity. The
    # actual municipal inclusion decision uses the pinned polygon below.
    minX,minZ,maxX,maxZ=bounds
    lonM=SCALE*math.cos(math.radians(ORIGIN[0]))
    geo=(ORIGIN[1]+(minX-500)/lonM,ORIGIN[0]-(maxZ+500)/SCALE,
        ORIGIN[1]+(maxX+500)/lonM,ORIGIN[0]-(minZ-500)/SCALE)
    stats=Counter()
    area_reader=osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY|osmium.osm.RELATION).with_locations("flex_mem").with_areas(
        osmium.filter.KeyFilter("building","building:part")).with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(
        osmium.filter.KeyFilter("building","building:part"))
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        conn=sqlite3.connect(Path(tmp)/"mapped.db")
        conn.executescript("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; CREATE TABLE ext (hash BLOB PRIMARY KEY, x INTEGER, z INTEGER, part INTEGER, score INTEGER, body BLOB);")
        insert="""INSERT INTO ext VALUES (?,?,?,?,?,?)
         ON CONFLICT(hash) DO UPDATE SET x=excluded.x,z=excluded.z,score=excluded.score,body=excluded.body
         WHERE excluded.score>ext.score"""
        for area in area_reader:
            tags=area.tags
            kind=tags.get("building")
            ptag=tags.get("building:part")
            is_part=bool(ptag and ptag not in CATEGORIES)
            good=bool(kind and kind not in CATEGORIES)
            if not (good or is_part):continue
            part=int(is_part and not good)
            for outer in area.outer_rings():
                if not any(geo[0]<=n.lon<=geo[2] and geo[1]<=n.lat<=geo[3] for n in outer):
                    continue
                o=prune(project(n.lat,n.lon) for n in outer)
                if len(o)<3:stats["invalidRings"]+=1;continue
                xx,zz=zip(*o)
                if max(xx)<minX or min(xx)>maxX or max(zz)<minZ or min(zz)>maxZ:continue
                try:
                    hs=[prune(project(n.lat,n.lon) for n in h) for h in area.inner_rings(outer)]
                    polys,repaired=make_polygon(o,[h for h in hs if len(h)>=3])
                except (ValueError,RuntimeError):
                    stats["invalidRings"]+=1
                    continue
                if repaired:stats["repairedGeometries"]+=1
                if not polys:stats["invalidRings"]+=1
                for poly in polys:
                    if poly.is_empty or poly.area<.15:stats["degeneratePolygons"]+=1;continue
                    center=poly.representative_point()
                    if not city.covers(center):stats["boundaryExcluded"]+=1;continue
                    rendered=poly if city.covers(poly) else poly.intersection(city)
                    if rendered is not poly:stats["boundaryClipped"]+=1
                    collection=[rendered] if rendered.geom_type=="Polygon" else [p for p in getattr(rendered,"geoms",[]) if p.geom_type=="Polygon"]
                    for geom in collection:
                        rings=[prune(geom.exterior.coords)]+[prune(h.coords) for h in geom.interiors]
                        if geom.area<.15 or len(rings[0])<3:stats["degeneratePolygons"]+=1;continue
                        rings=[r for r in rings if len(r)>=3]
                        c=geom.representative_point();x=math.floor(c.x/GRID);z=math.floor(c.y/GRID)
                        h,base,basis=height(tags,part,geom.area)
                        # Preserve raw source ID and source representation.
                        is_way=area.from_way()
                        item={"id":area.orig_id(),"type":"way" if is_way else "relation","h":h,"basis":basis,"rings":rings}
                        if base:item["base"]=base
                        if part:item["part"]=True
                        for sk,dk in (("name","n"),("name:kn","kn"),("roof:shape","roof"),("building:colour","colour"),("building:material","material")):
                            val=tags.get(sk)
                            if not val or len(val)>120:continue
                            if dk=="roof" and val not in ROOFS:continue
                            if dk=="colour" and not re.fullmatch(r"#[a-fA-F0-9]{6}|[a-z]{3,16}",val):continue
                            item[dk]=val
                        rh=metric(tags.get("roof:height"))
                        if "roof" in item and rh:item["roofHeight"]=rh
                        score=(100 if not is_way else 0)+len(rings)*5+(3 if basis=="tag" else 1 if basis=="levels" else 0)
                        key=canonical_outer(rings[0])+bytes([part])
                        conn.execute(insert,(key,x,z,part,score,dump(item)))
                        stats["candidates"]+=1
                        if stats["candidates"]%50000==0:
                            print(f"{stats['candidates']} in-boundary candidates",flush=True);conn.commit()
        conn.commit()
        cells=conn.execute("SELECT x,z,COUNT(*),SUM(part) FROM ext GROUP BY x,z ORDER BY z,x").fetchall()
        total=sum(c[2] for c in cells); part_count=sum(c[3] for c in cells)
        if not 20_000<total<2_000_000 or not 100<len(cells)<2000:raise ValueError("City extraction counts look invalid")
        conn.execute("CREATE INDEX xy ON ext(x,z)")
        shard=-1;stream=None;table=[];written=0
        try:
            for x,z,n,parts in cells:
                tid=f"{x}_{z}"
                records=[b for (b,) in conn.execute("SELECT body FROM ext WHERE x=? AND z=? ORDER BY hash",(x,z))]
                payload=b'{"id":'+dump(tid)+b',"buildings":['+b",".join(records)+b"]}"
                if len(payload)>MAX_TILE:raise ValueError("Oversized tile "+tid)
                member=gzip.compress(payload,compresslevel=7,mtime=0)
                if stream is None or written+len(member)>SHARD:
                    if stream:stream.close()
                    shard+=1;written=0;stream=(out/f"footprints-{shard:02d}.bin").open("wb")
                stream.write(member)
                table.append({"id":tid,"count":n,"parts":parts,"shard":shard,"offset":written,"bytes":len(member),
                    "expandedBytes":len(payload),"sha256":hashlib.sha256(payload).hexdigest()})
                written+=len(member)
        finally:
            if stream:stream.close()
    polys=[city] if city.geom_type=="Polygon" else list(city.geoms)
    stats["sameOutlineDeduplicated"]=stats["candidates"]-total
    outline=[prune(p.exterior.coords) for p in polys]
    manifest={"version":1,"region":"Bengaluru municipal area","source":"OpenStreetMap contributors","license":"ODbL-1.0",
        "sourceUrl":SOURCE,"sourceDate":"2026-12-01","sourceSha256":PIN,"boundaryId":CITY,"boundaryVersion":version,
        "projection":"local equirectangular (metres)","origin":ORIGIN,"bounds":bounds,"boundary":outline,
        "areaKm2":round(city.area/1e6,2),"tileSize":GRID,"count":total,"outlineCount":total-part_count,"buildingParts":part_count,
        "stats":dict(stats),"tiles":table}
    (out/"manifest.json").write_bytes(dump(manifest)+b"\n")
    print(f"Packed {total} records ({total-part_count} outlines; {part_count} parts), {len(table)} tiles, {shard+1} shards in {time.monotonic()-started:.1f}s.",flush=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf",type=Path)
    parser.add_argument("output",type=Path,nargs="?",default=Path("data/city-buildings"))
    args=parser.parse_args()
    extract(args.pbf,args.output)
