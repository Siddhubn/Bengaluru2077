#!/usr/bin/env python3
"""Supplement selected source-verified named underpasses without repacking city shards.

Exact source ways and road portals only; the modeled vertical profile is not a survey.
Usage: python scripts/pack-underpass-gaps.py /path/to/pinned-karnataka.pbf
"""
from collections import defaultdict
from functools import cache
from pathlib import Path
from math import atan2, dist
import argparse, gzip, hashlib, json, re, runpy

ROOT=Path(__file__).resolve().parent.parent
H=runpy.run_path(str(ROOT/'scripts/pack-underpasses.py'))
HALF=H['HALF']; DROP=H['DROP']; PIN=H['PIN']
# Both directions: Star Circle, Rajajinagar Entrance, Kogilu, Jayadeva, Tagore.
# Names and public motor-road tags are independently checked in the pinned source.
TARGETS={95661829,95664214,95933749,95935341,177971562,237188321,
         40692574,40692577,328774396,328774400}

def load_cells(root):
    manifest=json.loads((root/'manifest.json').read_text())
    if manifest['sourceSha256']!=PIN or manifest['boundaryId']!=7902476:raise ValueError('Wrong source')
    @cache
    def shard(i):return (root/f'streets-{i:02}.bin').read_bytes()
    cells={}
    for t in manifest['tiles']:
        o=t['offset'];raw=shard(t['shard'])[o:o+t['bytes']]
        if hashlib.sha256(raw).hexdigest()!=t['sha256']:raise ValueError('Damaged tile '+t['id'])
        cells[t['id']]=json.loads(gzip.decompress(raw))
    return manifest,cells

def profile(cells,pbf):
    groups=defaultdict(list);road_ends=defaultdict(list);node_refs=defaultdict(list);original_pos={}
    for tile,c in cells.items():
        for k in ('roads','structures'):
            for i,r in enumerate(c[k]):
                original_pos[id(r)]=(tile,k,i)
                for n in r[14]:
                    if n:node_refs[n].append(r)
                if k=='roads':
                    for pos in (0,-1):road_ends[(tuple(r[13][pos]),r[14][pos],pos)].append((tile,r))
                elif r[10]<0 and not r[11] and r[1] in H['DRIVE'] and r[15]['motor'] and len(r)==16 and r[15]['tag']=='yes' and r[3]==1 and re.search(r'\bunderpass\b',r[7],re.I):
                    groups[r[0]].append((tile,r))
    if not TARGETS<=groups.keys():raise ValueError('Underpass inventory changed')
    # Resolve a unique real source portal. If the 55m ramp crosses a tile split,
    # only continue on the SAME OSM way and matching centimetre-rounded endpoint.
    def approach(tunnel,portal,sense):
        point,node=portal;near=-1 if sense=='entry' else 0;far=0 if sense=='entry' else -1
        if not node or len(node_refs[node])!=2:return None,'portal is not uniquely connected'
        matches=road_ends[(point,node,near)]
        if len(matches)!=1:return None,'missing directional packed approach'
        tile,r=matches[0]
        if not same_class_name(tunnel,r):return None,'different class or road name'
        way=r[0];chain=[];total=0
        while True:
            if any(x is r for _,x in chain):return None,'approach loops'
            chain.append((tile,r));total+=H['distlist'](r[13])[-1]
            if total>=HALF+8:break
            p,n=tuple(r[13][far]),r[14][far]
            matching=[(t,s) for t,s in road_ends[(p,n,near)] if s[0]==way and same_class_name(tunnel,s)]
            if len(matching)!=1 or (n and len(node_refs[n])!=2):return None,'short approach, no unique same-way continuation'
            tile,r=matching[0]
        return chain,None
    def same_class_name(tunnel,r):
        # All selected differences in width are class/lanes estimates, not a
        # measured width discrepancy; original widths remain untouched.
        return r[10]==0 and r[3]==1 and r[1]==tunnel[1] and H['clean'](r[7])==H['clean'](tunnel[7]) and abs(r[2]-tunnel[2])<=4
    def stage(chain,sense):
        output=[];near_distance=0.
        for tile,r in chain:
            ps,ns=r[13],r[14];d=H['distlist'](ps)[-1]
            window=min(d,HALF-near_distance)
            if window<=0:break
            if window<d:
                a,b=H['split'](ps,ns,d-window if sense=='entry' else window)
                keep,edit=(a,b) if sense=='entry' else (b,a)
                left=H['fixed'](r,*keep)
            else:
                edit=ps,ns;left=None
            ep,en=H['render_samples'](*edit)
            ds=H['distlist'](ep)
            # Normalize the centimetre-rounded split to the continuous ramp
            # arclength. At any packed seam both sides use the same distance.
            distances=[near_distance+window*(1-v/ds[-1] if sense=='entry' else v/ds[-1]) for v in ds]
            h=[round(-H['radius_profile'](HALF-v),3) or 0 for v in distances]
            if not all(not n or len(node_refs[n])==(2 if i in (0,len(en)-1) else 1)
                       for i,n in enumerate(en) if n and (0<i<len(en)-1 or left is None)):
                return None
            ramp=H['fixed'](r,ep,en,-1,h,'approach')
            output.append((tile,r,left,ramp))
            near_distance+=window
            if near_distance>=HALF-.001:break
        if not output or abs(near_distance-HALF)>.001 or output[-1][2] is None:return None
        if not all(H['check_slope'](r) for _,_,_,r in output):return None
        return output

    plans={};audit={}
    for way,v in sorted(groups.items()):
        ordered=H['profile_parts'](v)
        if not ordered or any(r[10]!=-1 for _,r in v):audit[way]='ambiguous or non--1 layer';continue
        v,start,end=ordered; r=v[0][1]
        a,reason_a=approach(r,start,'entry');b,reason_b=approach(r,end,'exit')
        if not a or not b:audit[way]='; '.join(x for x in (reason_a,reason_b) if x);continue
        if way not in TARGETS:
            audit[way]='outside verified selection; inspect operational status and crossing constraints';continue
        left,right=stage(a,'entry'),stage(b,'exit')
        if not left or not right:
            audit[way]='unsafe ramp branch, cut or slope';continue
        plans[way]=(v,left,right)
    ids=set(plans)
    for v,a,b in plans.values():ids.update(r[0] for _,r,_,_ in a+b)
    tags=H['raw_tags'](pbf,ids)
    patches=defaultdict(lambda:{'roads':[],'grades':[]})
    starts=[];coverage=[]
    touched=set()
    for way,(v,a,b) in sorted(plans.items()):
        # Raw public motor eligibility and source name. No explicit width tag
        # mismatches are waived: the accepted differences are estimates.
        if not H['source_eligible'](tags.get(way,{}),True) or tags[way].get('layer')!='-1':
            audit[way]='source tunnel access or layer unsupported';continue
        if any(not H['source_eligible'](tags.get(r[0],{}),False) or tags[r[0]].get('width') or tags[way].get('width') for _,r,_,_ in a+b):
            audit[way]='source approach access or explicit width unsupported';continue
        if any(id(r) in touched for _,r,_,_ in a+b):
            audit[way]='shared approach';continue
        tunnel=[H['fixed'](r,r[13],r[14],-1,[-DROP]*len(r[13]),'yes') for _,r in v]
        changes=[r for _,_,_,r in reversed(a)]+tunnel+[r for _,_,_,r in b]
        originals={id(r) for _,r in v}|{id(r) for _,r,_,_ in a+b}
        crossings=H['check_crossings'](changes,cells,originals)
        if not crossings:
            audit[way]='unverified crossing or insufficient clearance';continue
        # Apply edits only to these exact source rows; preserve all other roads,
        # geometry, node IDs, widths, modes, scenery and existing profiles.
        for tile,src,keep,ramp in a+b:
            _,_,idx=original_pos[id(src)]
            patches[tile]['roads'].append({'index':idx,'original':src,'keep':keep,'ramp':ramp})
            at=next(i for i,x in enumerate(cells[tile]['roads']) if x is src)
            if keep is None:cells[tile]['roads'].pop(at)
            else:cells[tile]['roads'][at]=keep
            cells[tile]['structures'].append(ramp)
            touched.add(id(src))
        for (tile,orig),out in zip(v,tunnel):
            _,_,idx=original_pos[id(orig)]
            patches[tile]['grades'].append({'index':idx,'original':orig,'profile':out[16]})
            at=next(i for i,x in enumerate(cells[tile]['structures']) if x is orig)
            cells[tile]['structures'][at]=out
        length=round(sum(H['distlist'](r[13])[-1] for r in changes))
        flat=a[-1][2];pa,pb=flat[13][-2:]
        # Separate directions have unique source way IDs even where names match.
        starts.append({'wayId':way,'nodeId':flat[14][-1],'x':pb[0],'z':pb[1],
                       'heading':round(atan2(pb[0]-pa[0],pa[1]-pb[1]),5),
                       'span':length,'level':-1,'label':tunnel[0][7]})
        audit[way]='profiled'
        coverage.append({'wayId':way,'entryWays':list(dict.fromkeys(r[0] for _,r,_,_ in a)),
                         'exitWays':list(dict.fromkeys(r[0] for _,r,_,_ in b)),
                         'modelledMetres':length,'verifiedProjectedCrossings':crossings})
    print(json.dumps({'coverage':coverage,'audit':audit},indent=2))
    return dict(patches),starts,coverage,audit

def pack(pbf,out):
    manifest,cells=load_cells(ROOT/'data/ride-city')
    tiles,starts,coverage,audit=profile(cells,pbf)
    if not starts:raise ValueError('No verified supplementary underpasses')
    overlay={'version':1,'atlasVersion':manifest['version'],'sourceDate':manifest['sourceDate'],
             'sourceSha256':PIN,'boundaryId':manifest['boundaryId'],'license':manifest['license'],
             'starts':starts,'coverage':coverage,'audit':audit,'tiles':tiles}
    out.write_text(json.dumps(overlay,ensure_ascii=False,separators=(',',':'))+'\n')
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('pbf',type=Path)
    p.add_argument('--output',type=Path,default=ROOT/'data/ride-city/underpass-gap.json')
    a=p.parse_args();pack(a.pbf,a.output)
