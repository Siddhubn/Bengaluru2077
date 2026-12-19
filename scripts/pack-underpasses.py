#!/usr/bin/env python3
"""Profile public named underpasses on uniquely connected OSM road approaches."""
from collections import Counter, defaultdict
from math import atan2, dist, floor, ceil
from pathlib import Path
from functools import cache
import argparse, gzip, hashlib, json, math, re

PIN='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'
HALF=55.0
DROP=4.75
WIDTH_MATCH=1.6
DRIVE={'trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link'}
ACCESS={'yes','designated','permissive'}
RESTRICTIONS=('access','vehicle','motor_vehicle','motorcycle')
def key(p,n):return (tuple(p),n)
def clean(t):return ' '.join(t.casefold().split())
def distlist(ps):
    ds=[0.]
    for a,b in zip(ps,ps[1:]):ds.append(ds[-1]+dist(a,b))
    return ds

def source_eligible(tags, tunnel):
    if tags.get('highway') not in DRIVE or tags.get('construction') or tags.get('proposed'):
        return False
    if tags.get('oneway') not in ('yes','1','true') or tags.get('oneway:motorcycle') not in (None,'yes','1','true'):
        return False
    if any(tags.get(k+':conditional') for k in (*RESTRICTIONS,'oneway','oneway:motorcycle')):return False
    # An explicit restricted tag anywhere is conservative; no destination-only shortcuts.
    if any(tags.get(k) is not None and tags[k] not in ACCESS for k in RESTRICTIONS):return False
    if tunnel:
        return tags.get('tunnel')=='yes'
    return tags.get('bridge') in (None,'no') and tags.get('tunnel') in (None,'no') and tags.get('layer') in (None,'0')

def radius_profile(d):
    # Symmetric eased grade with ramp endpoint slope = 0. Peak slope
    # DROP/(HALF-6) is under 10%; no claim of measured height or clearance.
    k=6; slope=DROP/(HALF-k)
    if d<=0:return 0.
    if d<k:return slope*d*d/(2*k)
    if d<HALF-k:return slope*(d-k/2)
    if d<HALF:return DROP-slope*(HALF-d)**2/(2*k)
    return DROP

def render_samples(ps,ns):
    out=[ps[0]]; ids=[ns[0]]
    for a,b,n in zip(ps,ps[1:],ns[1:]):
        k=max(1,ceil(dist(a,b)/6))
        for i in range(1,k+1):
            p=b if i==k else [round(x+(y-x)*i/k,2) for x,y in zip(a,b)]
            if p!=out[-1]:
                out.append(p);ids.append(n if i==k else 0)
    return out,ids

def split(ps,ns,cut):
    ds=distlist(ps)
    for i in range(len(ds)-1):
        if not ds[i]<=cut<=ds[i+1]:continue
        if abs(cut-ds[i])<.001:
            return (ps[:i+1],ns[:i+1]),(ps[i:],ns[i:])
        if abs(cut-ds[i+1])<.001:
            return (ps[:i+2],ns[:i+2]),(ps[i+1:],ns[i+1:])
        a,b=ps[i:i+2]
        u=(cut-ds[i])/(ds[i+1]-ds[i]);p=[round(x+(y-x)*u,2) for x,y in zip(a,b)]
        return (ps[:i+1]+[p],ns[:i+1]+[0]),([p]+ps[i+1:],[0]+ns[i+1:])
    raise ValueError('outside source line')

def model_heights(ps,exit=False):
    ds=distlist(ps)
    # Normalize the centimetre-rounded cut to its exact endpoint heights.
    return [round(-radius_profile(HALF*(1-v/ds[-1] if exit else v/ds[-1])),3) for v in ds]

def fixed(r,ps,ns,level=None,hs=None,tag=None):
    data=r[:13]+[ps,ns]
    if level is not None:data[10]=level
    if hs is not None:
        data.extend([{'tag':tag,'motor':True},hs])
    return data

def profile_parts(parts):
    outgoing={}; incoming=set()
    for t,r in parts:
        a=key(r[13][0],r[14][0]);b=key(r[13][-1],r[14][-1])
        if a in outgoing or b in incoming:return None
        outgoing[a]=(t,r,b);incoming.add(b)
    roots=set(outgoing)-incoming
    if len(roots)!=1:return None
    at=roots.pop();start=at
    ordered=[]
    while at in outgoing:
        t,r,at=outgoing.pop(at);ordered.append((t,r))
    if outgoing or not start[1] or not at[1]:return None
    return ordered,start,at

def raw_tags(path,ids):
    import osmium
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=PIN:raise ValueError('Unexpected map snapshot')
    return {w.id:dict(w.tags) for w in osmium.FileProcessor(str(path),osmium.osm.WAY).with_filter(osmium.filter.IdFilter(list(ids)))}

def stage(p,w):
    # p=(tile,row); w=entry/exit.
    t,r=p; ps,ns=r[13],r[14]
    d=distlist(ps)[-1]
    if d<HALF+8:return None
    (a,na),(b,nb)=split(ps,ns,d-HALF if w=='entry' else HALF)
    if w=='entry':
        keep=(a,na);edit=(b,nb)
    else:keep=(b,nb);edit=(a,na)
    ep,en=render_samples(*edit)
    h=model_heights(ep,w=='exit')
    ramp=fixed(r,ep,en,-1,h,'approach')
    left=fixed(r,*keep)
    return t,r,left,ramp

def check_slope(r):
    return all(abs(a-b)<=dist(p,q)*.1+.002 for p,q,a,b in zip(r[13],r[13][1:],r[16],r[16][1:]))

def at_height(r,line,point):
    if len(r)<17:return r[10]*5.6
    _,u=min((dist_to_segment(point,p,q),i) for i,(p,q) in enumerate(zip(r[13],r[13][1:])))
    ax,az=r[13][u];bx,bz=r[13][u+1]
    n=(bx-ax)**2+(bz-az)**2
    t=min(1,max(0,((point.x-ax)*(bx-ax)+(point.y-az)*(bz-az))/n))
    return r[16][u]+t*(r[16][u+1]-r[16][u])

def dist_to_segment(p,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]
    n=dx*dx+dz*dz
    if not n:return math.hypot(p.x-a[0],p.y-a[1])
    u=min(1,max(0,((p.x-a[0])*dx+(p.y-a[1])*dz)/n))
    return math.hypot(p.x-a[0]-u*dx,p.y-a[1]-u*dz)

def check_crossings(candidates,cells,exclude):
    from shapely.geometry import LineString
    from shapely import get_parts
    ps=[p for r in candidates for p in r[13]]
    xs,zs=zip(*ps)
    x,z,u,v=min(xs),min(zs),max(xs),max(zs)
    compare=[]
    for i in range(floor((x-100)/600),floor((u+100)/600)+1):
        for j in range(floor((z-100)/600),floor((v+100)/600)+1):
            c=cells.get(f"{i}_{j}")
            if not c:continue
            for r in c['roads']+c['structures']:
                if id(r) in exclude:continue
                if r[10]<0 and len(r)<17:continue # do not treat visual-only reconstructions as solid geometry
                if max(p[0] for p in r[13])<x or min(p[0] for p in r[13])>u or max(p[1] for p in r[13])<z or min(p[1] for p in r[13])>v:continue
                compare.append((r,LineString(r[13])))
    crossing=0
    for r in candidates:
        l=LineString(r[13])
        if not l.is_simple:return None
        length=l.length
        for q,g in compare:
            hit=l.intersection(g)
            if hit.is_empty:continue
            for p in get_parts(hit):
                if p.geom_type!='Point':return None
                y=at_height(r,l,p);qy=at_height(q,g,p)
                d=l.project(p)
                if abs(y-qy)<.03 and (d<.03 or length-d<.03) and any(
                    n and n in q[14] and math.hypot(p.x-v[0],p.y-v[1])<.03
                    for n,v in ((r[14][0],r[13][0]),(r[14][-1],r[13][-1]))):
                    continue
                if qy-y<4.4:return None
                crossing+=1
    return crossing

def profile_underpasses(cells,stats,pbf):
    groups=defaultdict(list);who=defaultdict(list); full=defaultdict(list)
    for tile,c in cells.items():
        for r in c['structures']:
            if r[10]>=0 or r[11] or r[1] not in DRIVE or not r[15]['motor'] or len(r)>16 or r[15]['tag']!='yes' or r[3]!=1 or not re.search(r'\bunderpass\b',r[7],re.I):continue
            groups[r[0]].append((tile,r))
    portals=set()
    for v in groups.values():
        for _,r in v:portals.update(n for n in (r[14][0],r[14][-1]) if n)
    for tile,c in cells.items():
        for r in c['roads']:
            for n in r[14]:
                if n:full[n].append((tile,r))
            if r[14][0] in portals:who[r[14][0]].append((tile,r,'out'))
            if r[14][-1] in portals:who[r[14][-1]].append((tile,r,'in'))
    plans=[];check=set(groups)
    stats['underpassNamedTunnelCandidates']=len(groups)
    for id,v in sorted(groups.items()):
        res=profile_parts(v)
        if not res:
            stats['underpassUnjoinedTunnel']+=1;continue
        v,(_,start),(_,end)=res;r=v[0][1]
        if r[10]!=-1 or any(x[10]!=-1 for _,x in v):
            stats['underpassOtherLevels']+=1;continue
        have=clean(r[7]); matches=[]
        for n,sense in ((start,'in'),(end,'out')):
            possible=[(t,s) for t,s,w in who[n] if w==sense and s[3]==1 and s[1]==r[1] and clean(s[7])==have and abs(r[2]-s[2])<=WIDTH_MATCH]
            if len(possible)!=1 or len(full[n])!=1:break
            matches.append(possible[0])
        if len(matches)!=2:
            stats['underpassAmbiguousApproach']+=1;continue
        i,j=matches
        if (i[1][13][-1]!=v[0][1][13][0] or j[1][13][0]!=v[-1][1][13][-1]
              or i[1][0]==j[1][0]):
            stats['underpassConflictingNodes']+=1;continue
        a,b=stage(i,'entry'),stage(j,'exit')
        if not a or not b:
            stats['underpassShortApproach']+=1;continue
        if any(n and len(full[n])!=1 for p in (a,b) for n in p[3][14][1:-1]):
            stats['underpassSideJunction']+=1;continue
        check|={i[1][0],j[1][0]}
        plans.append((id,v,a,b))
    tags=raw_tags(pbf,check)
    starts=[];review=[];touched=set()
    for id,v,a,b in plans:
        if not source_eligible(tags.get(id,{}),True) or any(not source_eligible(tags.get(p[1][0],{}),False) for p in (a,b)):
            stats['underpassUnsafeSourceTags']+=1;continue
        if any(p[1][0] in touched for p in (a,b)):
            stats['underpassSharedApproach']+=1;continue
        originals={builtins_id(r) for _,r in v}|{builtins_id(p[1]) for p in (a,b)}
        tunnel=[fixed(r,r[13],r[14],-1,[-DROP]*len(r[13]),'yes') for _,r in v]
        changes=[a[3],*tunnel,b[3]]
        if not all(check_slope(r) for r in changes):
            stats['underpassSlopeGuard']+=1;continue
        count=check_crossings(changes,cells,originals)
        if not count:
            stats['underpassNoVerifiedCrossing' if count==0 else 'underpassCrossingConflict']+=1;continue
        for tile,src,keep,ramp in (a,b):
            at=next(i for i,x in enumerate(cells[tile]['roads']) if x is src)
            cells[tile]['roads'][at]=keep; cells[tile]['structures'].append(ramp)
            touched.add(src[0])
        for (tile,orig),out in zip(v,tunnel):
            index=next(i for i,x in enumerate(cells[tile]['structures']) if x is orig)
            cells[tile]['structures'][index]=out
        length=round(sum(distlist(z[13])[-1] for z in changes))
        ker=a[2];pa,pb=ker[13][-2:];dy=pb[1]-pa[1];dx=pb[0]-pa[0]
        # The cut node is synthetic but lies on this exact source way, at grade.
        starts.append({'wayId':id,'nodeId':ker[14][-1],'x':pb[0],'z':pb[1],'heading':round(atan2(dx,-dy),5),
                       'span':length,'level':-1,'label':tunnel[0][7]})
        stats['underpassExpandedCorridors']+=1
        stats['rideableGradeRuns']+=len(changes)
        stats['rideableGradeMetres']+=length
        stats['rideableGradeCorridors']+=1
        review.append((id,tunnel[0][7],a[1][0],b[1][0],length,count))
    return starts,review

builtins_id=id

def pack(old,new,pbf):
    manifest=json.loads((old/'manifest.json').read_text())
    if manifest.get('sourceSha256')!=PIN:raise ValueError('Unexpected city source')
    @cache
    def shard(i):return (old/f'streets-{i:02}.bin').read_bytes()
    cells={}
    for t in manifest['tiles']:
        o=t['offset'];member=shard(t['shard'])[o:o+t['bytes']]
        assert hashlib.sha256(member).hexdigest()==t['sha256']
        city=json.loads(gzip.decompress(member));cells[t['id']]=city
    s=Counter(manifest['stats']);starts,report=profile_underpasses(cells,s,pbf)
    if not starts:raise ValueError(f'No validated underpass routes: {s}')
    s['structuresRuns']=sum(len(c['structures']) for c in cells.values())
    s['underpassApproachRuns']=sum(1 for c in cells.values() for r in c['structures'] if len(r)>15 and r[15].get('tag')=='approach')
    manifest['stats']=dict(s);manifest['gradeStarts']+=starts;manifest['tiles']=[]
    new.mkdir(parents=True,exist_ok=True)
    buf=bytearray();i=0;dump=lambda x:json.dumps(x,separators=(',',':'),ensure_ascii=False).encode()
    def flush():
        (new/f'streets-{i:02}.bin').write_bytes(buf);buf.clear()
    for t,d in sorted(cells.items()):
        raw=dump(d);z=gzip.compress(raw,compresslevel=9,mtime=0)
        assert len(raw)<=900_000 and len(z)<=300_000
        if buf and len(buf)+len(z)>5_500_000:flush();i+=1
        manifest['tiles'].append(dict(id=t,shard=i,offset=len(buf),bytes=len(z),expandedBytes=len(raw),sha256=hashlib.sha256(z).hexdigest()))
        buf.extend(z)
    if buf:flush()
    (new/'manifest.json').write_bytes(dump(manifest)+b"\n")
    print(dict(s),report,flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('old',type=Path);p.add_argument('new',type=Path);p.add_argument('pbf',type=Path)
    a=p.parse_args();pack(a.old,a.new,a.pbf)

