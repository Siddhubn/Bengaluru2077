#!/usr/bin/env python3
"""Windsor public U-turn deck; pinned packed roads remain immutable."""
import argparse, gzip, hashlib, json, math
from pathlib import Path
import osmium
from shapely.geometry import LineString
PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
TILE='-2_-5'; HEIGHT=5.12
UPPER={148319046,148319052,148319054,1128127939,257625432}
LOWER={1285088630,1285088631,1285088632,1285088633,1306480002,1306480003}
BRIDGE=188340332

def slice_row(r,a,b):
    return r[:13]+[r[13][a:b],r[14][a:b]]

def grade(row,begin,end,linear=False):
    pts,ids=row[13:15]; out=[pts[0]]; nodes=[ids[0]]
    for a,b,n in zip(pts,pts[1:],ids[1:]):
        pieces=math.ceil(math.dist(a,b)/7.9)
        for i in range(1,pieces+1):
            out.append(b if i==pieces else [round(a[axis]+(b[axis]-a[axis])*i/pieces,2) for axis in range(2)])
            nodes.append(n if i==pieces else 0)
    ds=[0.]
    for a,b in zip(out,out[1:]):ds.append(ds[-1]+math.dist(a,b))
    def y(d):
        u=d/ds[-1]
        return round(begin+(end-begin)*(u if linear else u*u*(3-2*u)),3)
    heights=[y(d) for d in ds]; heights[0],heights[-1]=begin,end
    assert all(abs(a-b)<=.101*math.dist(p,q) for a,b,p,q in zip(heights,heights[1:],out,out[1:]))
    meta=row[:13];meta[10]=1
    return meta+[out,nodes,{'tag':'layer','motor':True},heights]

def build(root,pbf):
    with pbf.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==PIN
    tags={}; refs={}
    for w in osmium.FileProcessor(str(pbf),osmium.osm.WAY).with_filter(osmium.filter.IdFilter(list(UPPER|LOWER|{BRIDGE,1330170443}))):
        tags[w.id]=dict(w.tags);refs[w.id]=[n.ref for n in w.nodes]
    assert tags[BRIDGE]['bridge']=='yes' and tags[BRIDGE]['oneway']=='yes' and tags[BRIDGE]['highway']=='tertiary'
    assert all(tags[n].get('oneway')=='yes' for n in UPPER-{257625432})
    assert tags[257625432]['highway']=='unclassified' and tags[257625432].get('oneway','no')=='no'
    assert all(tags[n].get('maxheight')=='4.5' for n in (1306480002,1306480003))
    assert refs[148319052][-1]==refs[148319046][0]==refs[257625432][-1] and refs[148319046][-1]==refs[BRIDGE][0] and refs[BRIDGE][-1]==refs[1128127939][0] and refs[1128127939][-1]==refs[148319054][0]
    assert refs[148319052][1]==refs[1330170443][0]==1989699932
    p=root/'data/ride-city';m=json.loads((p/'manifest.json').read_text());assert m['sourceSha256']==PIN
    t=next(t for t in m['tiles'] if t['id']==TILE);raw=(p/f"streets-{t['shard']:02}.bin").read_bytes();cell=json.loads(gzip.decompress(raw[t['offset']:t['offset']+t['bytes']]))
    roads={r[0]:r for r in cell['roads']};assert UPPER|LOWER<=roads.keys()
    for id in UPPER|LOWER:assert [n for n in roads[id][14] if n]==refs[id]
    # Preserve permissive service road at the exact original inbound portal, and flat exit.
    inbound=roads[148319052];outbound=roads[148319054]
    j=inbound[14].index(1989699932);k=outbound[14].index(574320756)
    ground=[slice_row(inbound,0,j+1),slice_row(outbound,k,len(outbound[13]))]
    elevated=[grade(slice_row(inbound,j,len(inbound[13])),0,HEIGHT),grade(roads[148319046],HEIGHT,HEIGHT),grade(roads[1128127939],HEIGHT,HEIGHT),grade(slice_row(outbound,0,k+1),HEIGHT,0),grade(roads[257625432],0,HEIGHT,True)]
    for r in elevated:
        if r[0]==148319046:continue # already adjacent to the crossed road, fully raised
        assert all(LineString(r[13]).distance(LineString(roads[q][13]))>(r[2]+roads[q][2])/2+.2 for q in LOWER)
    part=next(i for i,r in enumerate(cell['structures']) if r[0]==BRIDGE);bridge=cell['structures'][part]
    assert bridge[10:12]==[1,0] and bridge[15]['motor'] and len(bridge)==16 and [n for n in bridge[14] if n]==refs[BRIDGE]
    a,b=elevated[0][13][:2];span=round(sum(math.dist(p,q) for r in elevated[:4]+[bridge] for p,q in zip(r[13],r[13][1:])))
    start=dict(x=a[0],z=a[1],heading=round(math.atan2(b[0]-a[0],a[1]-b[1]),5),wayId=148319052,nodeId=1989699932,span=span,level=1,label='Windsor Manor Bridge Ramp')
    return dict(atlasVersion=m['version'],boundaryId=m['boundaryId'],sourceSha256=PIN,sourceDate=m['sourceDate'],license=m['license'],deckHeight=HEIGHT,starts=[start],tiles={TILE:dict(remove=sorted(UPPER),roads=ground,structures=elevated,grades=[[part,BRIDGE,[HEIGHT]*len(bridge[13])]])})
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('root',type=Path);ap.add_argument('pbf',type=Path);ap.add_argument('out',type=Path);a=ap.parse_args();a.out.write_text(json.dumps(build(a.root,a.pbf),separators=(',',':'))+'\n')
