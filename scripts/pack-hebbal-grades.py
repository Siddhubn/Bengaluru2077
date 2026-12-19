#!/usr/bin/env python3
"""Replay the bounded Hebbal grade helper on an already pinned city archive."""
from collections import Counter
from functools import cache
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import runpy

def pack(old,new):
    source=json.loads((old/'manifest.json').read_text())
    if source.get('sourceSha256')!='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544':
        raise ValueError('Hebbal profile requires pinned December 1 source')
    @cache
    def shard(i):return (old/f'streets-{i:02}.bin').read_bytes()
    cells={}
    for row in source['tiles']:
        i=row['offset']; member=shard(row['shard'])[i:i+row['bytes']]
        if hashlib.sha256(member).hexdigest()!=row['sha256']:raise ValueError('Source member hash mismatch')
        d=json.loads(gzip.decompress(member));cells[row['id']]=d
    stats=Counter(source['stats'])
    helper=runpy.run_path(str(Path(__file__).with_name('ride-hebbal-grades.py')))
    source['gradeStarts']+=helper['hebbal_profiles'](cells,stats)
    source['stats']=dict(stats)
    source['tiles']=[]
    new.mkdir(parents=True,exist_ok=True)
    b=bytearray();i=0
    dump=lambda r:json.dumps(r,separators=(',',':'),ensure_ascii=False).encode()
    def save():
        (new/f'streets-{i:02}.bin').write_bytes(b);b.clear()
    for tile,data in sorted(cells.items()):
        raw=dump(data); enc=gzip.compress(raw,compresslevel=9,mtime=0)
        assert len(raw)<=900_000 and len(enc)<=300_000
        if b and len(b)+len(enc)>5_500_000:save();i+=1
        source['tiles'].append(dict(id=tile,shard=i,offset=len(b),bytes=len(enc),expandedBytes=len(raw),
             sha256=hashlib.sha256(enc).hexdigest()))
        b.extend(enc)
    if b:save()
    (new/'manifest.json').write_bytes(dump(source)+b"\n")
    print(source['stats'],source['gradeStarts'][-1],flush=True)
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('old',type=Path);a.add_argument('new',type=Path)
    p=a.parse_args();pack(p.old,p.new)

