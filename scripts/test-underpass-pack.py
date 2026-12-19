#!/usr/bin/env python3
"""Whole-archive geometry regression plus isolated short underpass safeguards."""
from collections import Counter
from functools import cache
from pathlib import Path
import argparse, gzip, hashlib, json, math, runpy
M=runpy.run_path(str(Path(__file__).with_name("pack-underpasses.py")))

def unpack(path):
    m=json.loads((path/"manifest.json").read_text())
    @cache
    def shard(i):return (path/f"streets-{i:02}.bin").read_bytes()
    def decode(r):
        o=r["offset"];member=shard(r["shard"])[o:o+r["bytes"]]
        assert hashlib.sha256(member).hexdigest()==r['sha256']
        d=gzip.decompress(member);assert len(d)==r['expandedBytes']
        p=json.loads(d);assert p['id']==r['id'] and p['version']==m['version']
        return p
    return m,{r['id']:decode(r) for r in m['tiles']}

def check(old,new):
    from shapely.geometry import LineString
    from shapely.ops import unary_union
    mo,ao=unpack(old);mn,an=unpack(new)
    assert ao.keys()==an.keys() and mo['gradeStarts']==mn['gradeStarts'][:len(mo['gradeStarts'])]
    s=Counter()
    starts=mn['gradeStarts'][len(mo['gradeStarts']):]
    tunnels=[x['wayId'] for x in starts]
    assert len(tunnels)==len(set(tunnels)) and len(tunnels)>15 and 52032737 in tunnels
    cuts={}
    for tile,a in ao.items():
        b=an[tile]
        assert all(a[k]==b[k] for k in ('walk','signals','land'))
        assert len(a['roads'])==len(b['roads'])
        assert len(a['structures'])<=len(b['structures'])
        for r,q in zip(a['structures'],b['structures']):
            if r==q:continue
            assert r[:16]==q[:16] and q[0] in tunnels and len(r)==16
            assert q[16]==[-M['DROP']]*len(r[13])
            s['tunnels']+=1
        extra=b['structures'][len(a['structures']):]
        byid={}
        for q in extra:
            assert q[10]==-1 and q[11]==0 and q[3]==1 and q[15]=={'tag':'approach','motor':True}
            assert q[16][0:1] in ([0],[-M['DROP']]) and set([q[16][0],q[16][-1]])=={0,-M['DROP']}
            assert len(q[13])==len(q[14])==len(q[16]) and M['check_slope'](q)
            byid[q[0]]=q
            flat=0 if q[16][0]==0 else -1
            cuts[tuple(q[13][flat])]=q[0]
        for r,q in zip(a['roads'],b['roads']):
            if r==q:continue
            d=byid.pop(r[0]);assert r[0]==q[0] and r[:13]==q[:13]
            assert r[13][0]==q[13][0] or r[13][-1]==q[13][-1]
            assert ({p for p in r[14] if p} == {p for p in [*q[14],*d[14]] if p}),r[0]
            geom=LineString(r[13])
            reb=unary_union([LineString(q[13]),LineString(d[13])])
            assert geom.hausdorff_distance(reb)<.012
            assert abs(geom.length-reb.length)<.08
            s['approaches']+=1
        assert not byid
    assert s['approaches']==2*len(starts) and s['tunnels']>=len(starts)
    assert all((r['x'],r['z']) in cuts and r['level']==-1 for r in starts)
    print(f"PASS: {len(ao)} hash-checked tiles, {len(starts)} complete mapped underpass routes, {s['approaches']} independently reversible approaches, {s['tunnels']} mapped tunnel runs; prior geometry unchanged.")
    print("New routes:",[(x['wayId'],x['label']) for x in starts])

if __name__=='__main__':
    assert not M['source_eligible']({'highway':'primary','oneway':'yes','tunnel':'yes','access':'private'},True)
    assert not M['source_eligible']({'highway':'primary','oneway':'yes','tunnel':'culvert'},True)
    assert not M['source_eligible']({'highway':'construction','oneway':'yes','tunnel':'yes'},True)
    assert not M['source_eligible']({'highway':'primary','oneway':'yes','tunnel':'yes','motor_vehicle:conditional':'no @ (sunset-sunrise)'},True)
    assert M['source_eligible']({'highway':'primary_link','oneway':'yes','tunnel':'yes'},True)
    s=M['radius_profile']
    assert s(0)==0 and s(55)==4.75 and max((s(t+.5)-s(t))/.5 for t in range(55))<.1
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('old',type=Path);a.add_argument('new',type=Path)
    x=a.parse_args();check(x.old,x.new)

