"""Curated representative grades for the source-connected Hebbal ramp tree.

Uses only fixed OSM IDs/topology from the game's dated map. Numbers are
simulation envelopes, never claims about surveyed road heights or clearances.
"""
from collections import defaultdict
from math import atan2, dist

# OSM one-way way ID : (start/end source node, grade tag).
# The two level changes are source joins, not coordinate snaps.
WAYS={
    693773359:(6513551615,6513551614,1),
    263612060:(6513551614,430127766,1),
    693773358:(6513551614,6513551611,1),
    693773357:(6513551611,6513551608,1),
    377852249:(6513551611,1729002710,1),
    379862163:(1729002710,430127667,2),
    380720120:(430127667,11984823220,1),
}
IN=6513551615
OUT={430127766,6513551608,11984823220}
DECK=6.1
CROSS=8.4

def smooth(u):
    u=min(1.,max(0.,u))
    return u*u*(3-2*u)

def inlet_height(d):
    # Gradual vertical curve into an approximately constant climb. This
    # reaches the modeled deck envelope before the mapped rail crossing
    # without sacrificing the near-inlet tertiary road's separation.
    slope=.099
    easing=6
    total=DECK/slope+easing
    if d<=easing:
        return slope*(max(d,0)**2)/(2*easing)
    if d<total-easing:
        return slope*(d-easing/2)
    if d<total:
        return DECK-slope*((total-d)**2)/(2*easing)
    return DECK

def yards(row):
    xs=[0.]
    for a,b in zip(row[13],row[13][1:]):
        xs.append(xs[-1]+dist(a,b))
    return xs

def wire(byway):
    ordered={}
    point_for={}
    for way,(start,end,level) in WAYS.items():
        rows=byway.get(way,[])
        if not rows:
            raise ValueError(f"Missing pinned Hebbal connector {way}")
        next_rows={}
        head=None
        for r in rows:
            if r[1]!="trunk_link" or r[3]!=1 or r[10]!=level or r[11] or r[15]!={"tag":"yes","motor":True} or len(r)!=16:
                raise ValueError(f"Hebbal connector eligibility/profile no longer matches {way}")
            rp,rn=r[13],r[14]
            k=(tuple(rp[0]),rn[0])
            if k in next_rows or len(rp)!=len(rn) or len(rp)<2:
                raise ValueError(f"Ambiguous Hebbal connector run {way}")
            next_rows[k]=r
            if rn[0]==start:
                if head is not None:
                    raise ValueError(f"Ambiguous start for Hebbal connector {way}")
                head=k
        walk=[]
        n=0.
        while head in next_rows:
            r=next_rows.pop(head)
            d=yards(r)
            walk.append((r,d,n))
            n+=d[-1]
            head=(tuple(r[13][-1]),r[14][-1])
        if not walk or next_rows or head[1]!=end:
            raise ValueError(f"Unclosed Hebbal connector from {start} to {end}: {way}")
        a,b=tuple(walk[0][0][13][0]),head[0]
        for node,pt in ((start,a),(end,b)):
            if point_for.setdefault(node,pt)!=pt:
                raise ValueError(f"Inconsistent coordinates at real Hebbal join {node}")
        ordered[way]=(walk,n)
    return ordered,point_for

def hebbal_profiles(cache,stats):
    rows=defaultdict(list)
    arrived={}
    departed={}
    for cell in cache.values():
        for r in cell["structures"]:
            if r[0] in WAYS:
                rows[r[0]].append(r)
        for r in cell["roads"]:
            for a,b,i,j in zip(r[14],r[14][1:],r[13],r[13][1:]):
                if r[3]>=0:
                    departed[a]=tuple(i);arrived[b]=tuple(j)
                if r[3]<=0:
                    departed[b]=tuple(j);arrived[a]=tuple(i)
    routes,pt=wire(rows)
    if arrived.get(IN)!=pt[IN] or any(departed.get(i)!=pt[i] for i in OUT):
        raise ValueError("Hebbal requires one legal ground inlet and all three legal ground exits")
    length={way:d for way,(_,d) in routes.items()}
    if length[693773359]<118 or min(length[693773357],length[263612060])<170 or length[377852249]<170 or length[379862163]+length[380720120]<300:
        raise ValueError("Survey-independent game ramp envelope no longer fits this source")
    def y(w,d):
        rem=length[w]-d
        if w==693773359:
            return inlet_height(d)
        if w in (263612060,693773357):
            return DECK*smooth(rem/92)
        if w==693773358:
            return DECK
        if w==377852249:
            return DECK+(CROSS-DECK)*smooth(1-rem/60)
        if w==379862163:
            return CROSS*smooth((rem+length[380720120])/128)
        return CROSS*smooth(rem/128)

    updates=[]
    height_for={}
    for w,(walk,_) in routes.items():
        for r,steps,start in walk:
            h=[round(y(w,start+d),3) for d in steps]
            for i in range(1,len(h)):
                if abs(h[i]-h[i-1])>(steps[i]-steps[i-1])*.1+.0011:
                    raise ValueError(f"Steep Hebbal grade sample {w}")
            for xy,node,hi in zip(r[13],r[14],h):
                if not node:
                    continue
                key=(node,tuple(xy))
                if height_for.setdefault(key,hi)!=hi:
                    raise ValueError(f"Height mismatch at Hebbal connector join {node}")
            updates.append((r,h,steps[-1]))
    if any(height_for[(node,pt[node])]!=0 for node in OUT|{IN}):
        raise ValueError("Hebbal ground transitions must stay planar")
    for r,h,d in updates:
        r.append(h)
        stats["rideableGradeRuns"]+=1
        stats["rideableGradeMetres"]+=round(d)
    stats["rideableGradeCorridors"]+=1
    stats["hebbalConnectorWays"]=len(WAYS)
    stats["hebbalConnectorExits"]=len(OUT)
    r=routes[693773359][0][0][0]
    a,b=r[13][:2]
    return [{"x":a[0],"z":a[1],"heading":round(atan2(b[0]-a[0],a[1]-b[1]),5),
        "wayId":r[0],"nodeId":IN,"span":round(sum(length[w] for w in (693773359,693773358,377852249,379862163,380720120))),
        "level":1,"label":"Hebbal · South approach to west/east split"}]

