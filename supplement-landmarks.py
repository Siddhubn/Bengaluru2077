"""Recover selected landmark multipolygons from the same Karnataka OSM extract."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import shutil

from osgeo import ogr

SELECTION = {
    5284317: ("Vidhana Soudha","government","central"),
    1857615: ("Ulsoor Lake","water","ulsoor"),
    19751547: ("Bellandur Lake","water","bellandur"),
    9676004: ("Indian Institute of Science","education","malleshwaram"),
}
PERMITTED_FIELDS = {"name","name:en","name:kn","building","building:levels","height","tourism","natural","water","amenity","leisure"}
HSTORE = re.compile(r'("(?:[^"\\]|\\.)*")=>("(?:[^"\\]|\\.)*")')
def unquote(v):
    return v[1:-1].replace(r'\"','"').replace(r'\\','\\')

def feature_tags(feature):
    raw=feature.items()
    t={k:v for k,v in raw.items() if k in PERMITTED_FIELDS and v}
    for k,v in HSTORE.findall(raw.get("other_tags") or ""):
        k=unquote(k)
        if k in PERMITTED_FIELDS and k not in t: t[k]=unquote(v)
    return t

def geom_json(g):
    return [dict(lat=round(y,6),lon=round(x,6)) for x,y,*_ in g.GetPoints()]

def write(p,d):
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")

def patch(gpkg, source, dest):
    shutil.copytree(source,dest,dirs_exist_ok=True)
    index=json.loads((dest / "atlas.json").read_text())
    modification={}
    dataset=ogr.Open(str(gpkg))
    layer=dataset.GetLayerByName("multipolygons")
    layer.SetAttributeFilter("osm_id IN ("+",".join(map(str,SELECTION))+")")
    done=set()
    for row in layer:
        id_=int(row.GetField("osm_id"))
        label,category,tile=SELECTION[id_]
        geoms=row.GetGeometryRef()
        faces=list(geoms) if geoms.GetGeometryName()=="MULTIPOLYGON" else [geoms]
        if not faces: continue
        poly=max(faces,key=lambda g:g.GetArea())
        tags=feature_tags(row)
        if tags.get("name")!=label:
            raise ValueError(f"Unexpected landmark: {tags}")
        pts=geom_json(poly.GetGeometryRef(0))
        assert len(pts)>3 and pts[0]==pts[-1]
        e=dict(type="relation",id=id_,tags=tags,geometry=pts)
        if poly.GetGeometryCount()>1:
            e["holes"]=[geom_json(poly.GetGeometryRef(i)) for i in range(1,poly.GetGeometryCount())]
        assert category!="water" or tags.get("natural")=="water"
        for id_tile in [tile]+(["network"] if category=="water" else []):
            modification.setdefault(id_tile,[]).append(e)
        centroid=poly.PointOnSurface()
        lat,lon=round(centroid.GetY(),6),round(centroid.GetX(),6)
        idx=next(t for t in index["tiles"] if t["id"]==tile)
        s,w,n,east=idx["bbox"]
        if not (s<=lat<=n and w<=lon<=east):
            loc=next(p for p in pts if s<=p["lat"]<=n and w<=p["lon"]<=east)
            lat,lon=loc["lat"],loc["lon"]
        index["places"].append(dict(id=f"relation-{id_}",name=label,lat=lat,lon=lon,featured=True,
            category=category,tile=tile,sourceUrl=f"https://www.openstreetmap.org/relation/{id_}",
            **({"kn":tags["name:kn"]} if "name:kn" in tags else {})))
        done.add(id_)
    assert done==set(SELECTION),f"Missing OSM relations: {set(SELECTION)-done}"
    for name,features in modification.items():
        file=dest/(name+".json")
        data=json.loads(file.read_text())
        data["elements"].extend(features)
        write(file,data)
        next(t for t in index["tiles"] if t["id"]==name)["features"]=len(data["elements"])
    write(dest/"atlas.json",index)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("gpkg",type=Path); p.add_argument("source",type=Path); p.add_argument("dest",type=Path)
    args=p.parse_args()
    ogr.UseExceptions()
    patch(args.gpkg,args.source,args.dest)
