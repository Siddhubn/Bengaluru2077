#!/usr/bin/env python3
"""Conservative Maharani College paired underpass model from SHA-pinned tiles.
The BBMP survey cited by the Karnataka HC gives 3.56m minimum vertical
clearance for this junction. OSM layer=-4 is preserved as a logical tag,
not converted to -22.4m physical depth. Heights are model estimates.
"""
from collections import defaultdict
from functools import cache
from pathlib import Path
from math import atan2, dist, hypot
import gzip,hashlib,json,runpy

ROOT=Path(__file__).resolve().parents[1]
H=runpy.run_path(str(ROOT/'scripts/pack-underpasses.py'))
SOURCE=ROOT/'data/ride-city'
PIN=H['PIN']; HALF=55.; DROP=3.95
# Surface datum to modeled road: 3.95m; ceiling underside -0.187m.
# Existing underpass fixtures project at most 0.17m below the panel:
# 3.95 - 0.033 road mesh offset - 0.187 - 0.17 = 3.56m.
ROOF=-.187
TARGETS={
 46704053:(363477538,1167355002),
 208827395:(1167355003,208827397),
}
TILE='-2_-2'
COURT='https://global-uploads.webflow.com/5d70c9269b8d7bd25d8b1696/6165c63794de603f7f574f39_J_2018_SCC_OnLine_Kar_39_2018_1_AIR_Kant_R_707_2018_agarwala_ankita_ymailcom_20210724_033137_1_4.pdf#page=3'

def load():
 m=json.loads((SOURCE/'manifest.json').read_text())
 if m['sourceSha256']!=PIN or m['boundaryId']!=7902476:raise ValueError('wrong source')
 @cache
 def shard(i):return (SOURCE/f'streets-{i:02}.bin').read_bytes()
 cells={}
 for t in m['tiles']:
  x,z=map(int,t['id'].split('_'))
  if abs(x+2)>1 or abs(z+2)>1:continue
  raw=shard(t['shard'])[t['offset']:t['offset']+t['bytes']]
  if hashlib.sha256(raw).hexdigest()!=t['sha256']:raise ValueError('tile checksum mismatch')
  cells[t['id']]=json.loads(gzip.decompress(raw))
 return m,cells

def eased(distance):
 # Same eased ramps as the existing underpass pack, but the measured
 # clearance justifies a shallower model. Peak slope remains <= 0.081.
 d=max(0.,min(HALF,distance));k=6.;s=DROP/(HALF-k)
 if d<k:return s*d*d/(2*k)
 if d<HALF-k:return s*(d-k/2)
 return DROP-s*(HALF-d)**2/(2*k)

def stage(r,entry,node_refs):
 d=H['distlist'](r[13])[-1]
 if d<HALF+8:raise ValueError('short approach')
 a,b=H['split'](r[13],r[14],d-HALF if entry else HALF)
 keep,part=(a,b) if entry else (b,a)
 ps,ns=H['render_samples'](*part)
 ds=H['distlist'](ps)
 h=[round(-eased(HALF*v/ds[-1] if entry else HALF*(1-v/ds[-1])),3) or 0 for v in ds]
 if any(n and len(node_refs[n])!=1 for n in ns[1:-1]):raise ValueError('interior ramp junction')
 ramp=H['fixed'](r,ps,ns,-4,h,'approach')
 if not H['check_slope'](ramp):raise ValueError('grade above max')
 return H['fixed'](r,*keep),ramp

def intersection(a,b,c,d):
 """Return segment intersection fractions, reject collinear overlaps."""
 ux,uz=b[0]-a[0],b[1]-a[1];vx,vz=d[0]-c[0],d[1]-c[1]
 wx,wz=c[0]-a[0],c[1]-a[1];den=ux*vz-uz*vx
 if abs(den)<1e-8:
  if abs(wx*uz-wz*ux)>1e-5:return None
  n=ux*ux+uz*uz
  if n<1e-8:return None
  t0=(wx*ux+wz*uz)/n;t1=((d[0]-a[0])*ux+(d[1]-a[1])*uz)/n
  lo=max(0.,min(t0,t1));hi=min(1.,max(t0,t1))
  if hi-lo>1e-6:raise ValueError('overlapping source ways')
  return None
 t=(wx*vz-wz*vx)/den;u=(wx*uz-wz*ux)/den
 if -1e-7<=t<=1+1e-7 and -1e-7<=u<=1+1e-7:return max(0.,min(1.,t)),max(0.,min(1.,u))
 return None

def verify(corridor,comparisons):
 crosses=set()
 for r in corridor:
  for i,(a,b) in enumerate(zip(r[13],r[13][1:])):
   for q in comparisons:
    # Unprofiled visual-only underpasses are not actual drive surfaces.
    if q[10]<0 and len(q)<17:continue
    for j,(c,d) in enumerate(zip(q[13],q[13][1:])):
     if max(a[0],b[0])<min(c[0],d[0])-.001 or min(a[0],b[0])>max(c[0],d[0])+.001 or max(a[1],b[1])<min(c[1],d[1])-.001 or min(a[1],b[1])>max(c[1],d[1])+.001:continue
     hit=intersection(a,b,c,d)
     if hit is None:continue
     t,u=hit; y=r[16][i]+t*(r[16][i+1]-r[16][i])
     qy=q[16][j]+u*(q[16][j+1]-q[16][j]) if len(q)>16 else q[10]*5.6
     rn=r[14][i] if t<1e-6 else r[14][i+1] if t>1-1e-6 else 0
     qn=q[14][j] if u<1e-6 else q[14][j+1] if u>1-1e-6 else 0
     if rn and rn==qn and abs(y-qy)<.03:continue
     if qy-y<3.9:raise ValueError(f'inadequate documented crossing {r[0]} {q[0]} {y:.3f} {qy:.3f}')
     crosses.add(q[0])
 return sorted(crosses)

def pack():
 m,cells=load();c=cells[TILE];refs=defaultdict(list);sources=defaultdict(list)
 for tile,v in cells.items():
  for kind in ('roads','structures'):
   for i,r in enumerate(v[kind]):
    for n in r[14]:
     if n:refs[n].append(r)
    sources[r[0]].append((tile,kind,i,r))
 plans=[];originals=set()
 for way,(entry,exit) in TARGETS.items():
  if any(len(sources[w])!=1 for w in (way,entry,exit)):raise ValueError('source inventory changed')
  t,k,i,r=sources[way][0];ta,ka,ia,a=sources[entry][0];tb,kb,ib,b=sources[exit][0]
  if (t,ta,tb)!=(TILE,TILE,TILE) or (k,ka,kb)!=('structures','roads','roads'):raise ValueError('unexpected source ownership')
  if r[10]!=-4 or len(r)!=16 or r[15]!={'tag':'yes','motor':True}:raise ValueError('unexpected existing tunnel')
  if any(x[1]!='secondary' or x[2]!=6.1 or x[3]!=1 or x[7]!='Maharani College Underpass' or x[11] for x in (a,r,b)):raise ValueError('source eligibility changed')
  if a[10]!=0 or b[10]!=0 or a[13][-1]!=r[13][0] or b[13][0]!=r[13][-1] or a[14][-1]!=r[14][0] or b[14][0]!=r[14][-1] or not r[14][0] or not r[14][-1] or any(len(refs[n])!=2 for n in (r[14][0],r[14][-1])):raise ValueError('not unique directional joins')
  left,ar=stage(a,True,refs);right,br=stage(b,False,refs)
  lowered=H['fixed'](r,r[13],r[14],-4,[-DROP]*len(r[13]),'yes')
  plans.append((way,(ia,a,left,ar),(i,r,lowered),(ib,b,right,br)))
  originals.update(id(x) for x in (a,r,b))
 comparisons=[r for c in cells.values() for kind in ('roads','structures') for r in c[kind] if id(r) not in originals]
 edits=[];grades=[];starts=[];coverage=[]
 for way,a,tunnel,b in plans:
  ia,ao,left,ar=a;it,to,tr=tunnel;ib,bo,right,br=b
  # Test the other direction, too, as modeled grade rather than trusting the
  # old logical layer value. No crossings are joined by proximity.
  other=[r for w,ea,et,eb in plans if w!=way for r in (ea[-1],et[-1],eb[-1])]
  crosses=verify([ar,tr,br],comparisons+other)
  if not crosses:raise ValueError('no mapped road above tunnel')
  for idx,original,keep,ramp in (a,b):edits.append({'index':idx,'original':original,'keep':keep,'ramp':ramp})
  grades.append({'index':it,'original':to,'profile':tr[16]})
  span=round(sum(H['distlist'](r[13])[-1] for r in (ar,tr,br)))
  pa,pb=left[13][-2:];starts.append({'wayId':way,'nodeId':left[14][-1],'x':pb[0],'z':pb[1],
   'heading':round(atan2(pb[0]-pa[0],pa[1]-pb[1]),5),'span':span,'level':-4,'label':'Maharani College Underpass'})
  coverage.append({'wayId':way,'entryWay':ao[0],'exitWay':bo[0],'modelledMetres':span,'crossingWayIds':crosses})
 out={'version':1,'atlasVersion':m['version'],'sourceDate':m['sourceDate'],'sourceSha256':PIN,'boundaryId':m['boundaryId'],
  'license':m['license'],'surveyReference':COURT,'clearanceMetres':3.56,'roofY':ROOF,'modeledDepthMetres':DROP,
  'starts':starts,'coverage':coverage,'tiles':{TILE:{'roads':edits,'grades':grades}}}
 path=SOURCE/'maharani-underpass.json'
 path.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
 print(json.dumps(coverage,indent=2))
if __name__=='__main__':pack()
