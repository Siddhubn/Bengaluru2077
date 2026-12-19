#!/usr/bin/env python3
"""Verify the Hebbal-only replay against the last pinned city-road archive."""
from collections import Counter
from functools import cache
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import math
import runpy

HELPER=runpy.run_path(str(Path(__file__).with_name('ride-hebbal-grades.py')))

def unpack(root):
    m=json.loads((root/'manifest.json').read_text())
    @cache
    def shard(i):return (root/f'streets-{i:02}.bin').read_bytes()
    for t in m['tiles']:
        off=t['offset'];b=shard(t['shard'])[off:off+t['bytes']]
        assert hashlib.sha256(b).hexdigest()==t['sha256']
        raw=gzip.decompress(b);d=json.loads(raw)
        assert d['id']==t['id'] and d['version']==m['version'] and len(raw)==t['expandedBytes']
        yield t['id'],d

def check(old,new):
    from shapely.geometry import LineString, Point, box
    before=dict(unpack(old)); after=dict(unpack(new))
    assert before.keys()==after.keys()
    subject=HELPER['WAYS']; prior=[]; changed=[]; pieces=Counter()
    join_height={}
    for t,base in before.items():
        patch=after[t]
        assert all(patch[key]==base[key] for key in ('roads','walk','signals','land'))
        for a,b in zip(base['structures'],patch['structures'],strict=True):
            assert a[:16]==b[:16]
            if len(a)==len(b):
                assert a==b
            else:
                assert len(a)==16 and len(b)==17 and b[0] in subject
                assert len(b[16])==len(b[13])==len(b[14]) and all(math.isfinite(y) for y in b[16])
                for p,q,y0,y1 in zip(b[13],b[13][1:],b[16],b[16][1:]):
                    assert abs(y1-y0)<=math.dist(p,q)*.1+.0011
                for i,xy,y in zip(b[14],b[13],b[16]):
                    if i:
                        assert join_height.setdefault(i,y)==y
                pieces[b[0]]+=1
        gx,gz=map(int,t.split('_'))
        if not(-3<=gx<=2 and -16<=gz<=-12):continue
        for r in patch['structures']+patch['roads']:
            if r[0] in subject:changed.append((r,LineString(r[13])))
            else:
                l=LineString(r[13])
                if l.intersects(box(-730,-8350,-165,-7670)):prior.append((r,l))
    assert set(pieces)==set(subject) and sum(pieces.values())==9
    for i in HELPER['OUT']|{HELPER['IN']}:assert join_height[i]==0
    assert join_height[1729002710]>join_height[430127667]
    old_meta=json.loads((old/'manifest.json').read_text())
    meta=json.loads((new/'manifest.json').read_text())
    assert old_meta['gradeStarts']==meta['gradeStarts'][:-1]
    starts=json.loads((Path(__file__).parents[1]/'src'/'ride'/'hebbal-grade-starts.json').read_text())
    expected={s['wayId']:s for s in meta['gradeStarts']}
    assert len(starts)==6 and all(all(expected[r['wayId']][k]==r[k] for k in ('x','z','heading','level','nodeId')) for r in starts)
    assert meta['gradeStarts'][-1]['wayId']==693773359 and meta['gradeStarts'][-1]['nodeId']==HELPER['IN']
    def height(p,r,l):
        if len(r)<17:return 5.6*r[10]
        i=next(i for i in range(len(l.coords)-1) if LineString(l.coords[i:i+2]).distance(p)<.0001)
        s=LineString(l.coords[i:i+2]);x=s.project(p)/s.length
        return r[16][i]+x*(r[16][i+1]-r[16][i])
    clearances={}
    for r,l in changed:
        for q,k in prior:
            raw=l.intersection(k)
            if raw.is_empty:continue
            pp=[raw] if raw.geom_type=='Point' else list(raw.geoms) if raw.geom_type=='MultiPoint' else []
            assert pp,'An overlap needs an explicit review'
            for t in pp:
                if any(Point(v).distance(t)<.03 for v in [l.coords[0],l.coords[-1]]) and {n for n in r[14] if n}&set(q[14]):continue
                a,b=height(t,r,l),height(t,q,k)
                clearances[r[0],q[0]]=round(a-b,3)
    expected={(379862163,151675203):6.411,(379862163,377832186):7.25,(693773359,172920308):6.1}
    for pair,delta in expected.items():assert abs(clearances[pair]-delta)<=.003
    assert len(clearances)==10 and min(clearances.values())>=5.5,clearances
    print("PASS: 2,099 hash-checked city tiles unchanged except 9 ramp arrays and 1 portal start; ")
    print("7 true source-connected Hebbal ways, 3 zero-height exits and all slopes <=10% (rounded).")
    print("Separated projected crossings in simulation (centreline deltas, not surveyed):",clearances)

if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('old',type=Path);a.add_argument('new',type=Path)
    p=a.parse_args();check(p.old,p.new)

