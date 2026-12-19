"""Build safe, illustrative slope profiles only on source-node-connected public roads."""
from collections import defaultdict
from math import dist

def grade_profiles(cache,stats):
    surface=set()
    edges=[]
    for cell in cache.values():
        for r in cell["roads"]:
            surface.update(n for n in r[14] if n)
        for r in cell["structures"]:
            if r[11] or not r[15]["motor"] or not r[10]:
                continue
            # A synthesized segment split can meet only another segment on this
            # OSM way; real shared node IDs can connect adjacent eligible ways.
            def key(p,n):
                return (r[10],0,n) if n else (r[10],r[0],tuple(p))
            for i,(a,b) in enumerate(zip(r[13],r[13][1:])):
                ka,kb=key(a,r[14][i]),key(b,r[14][i+1])
                if ka!=kb:
                    edges.append((ka,kb,dist(a,b),r,i))
    links=defaultdict(list)
    for index,(a,b,*_) in enumerate(edges):
        links[a].append(index)
        links[b].append(index)
    done=set()
    profiles={}
    names=set()
    grade_starts=[]
    used=0
    for first in range(len(edges)):
        if first in done:
            continue
        stack=[first]
        members={first}
        nodes=set()
        while stack:
            edge=stack.pop()
            for n in edges[edge][:2]:
                nodes.add(n)
                for e in links[n]:
                    if e not in members:
                        members.add(e)
                        stack.append(e)
        done.update(members)
        if any(len(links[n])>2 for n in nodes):
            continue
        ends=sorted(n for n in nodes if len(links[n])==1)
        if len(ends)!=2 or not all(n[1]==0 and n[2] in surface for n in ends):
            continue
        chain=[]
        current=ends[0]
        seen=set()
        while current!=ends[1]:
            e=next((e for e in links[current] if e not in seen),None)
            if e is None:
                break
            seen.add(e)
            a,b,length,r,i=edges[e]
            forward=current==a
            chain.append((current,b if forward else a,length,r,i,forward))
            current=b if forward else a
        if len(chain)!=len(members) or any(row[3][15]["tag"]=="building_passage" for row in chain):
            continue
        span=sum(row[2] for row in chain)
        level=ends[0][0]
        height=min(7.4,5.35*level) if level>0 else max(-6.1,4.65*level)
        # OSM says above/below, not surveyed elevation. Ramps use a
        # smoothstep blend with max slope ~10%; short spans remain visual only.
        ramp=abs(height)*15
        if span<2*ramp+2:
            continue
        def y(s):
            u=min(1.,min(s,span-s)/ramp)
            return round(height*u*u*(3-2*u),3)
        travelled=0.
        for _,_,length,r,i,forward in chain:
            hs=profiles.setdefault(id(r),[None]*len(r[13]))
            h0,h1=y(travelled),y(travelled+length)
            hs[i],hs[i+1]=(h0,h1) if forward else (h1,h0)
            travelled+=length
            if r[7]:
                names.add(r[7])
        direction=all(r[3]==0 or (r[3]==1)==f for _,_,_,r,_,f in chain)
        reverse=all(r[3]==0 or (r[3]==-1)==f for _,_,_,r,_,f in chain)
        if direction or reverse:
            _,_,_,rr,i,f=chain[0] if direction else chain[-1]
            p,q=rr[13][i:i+2]
            if f!=direction:
                p,q=q,p
            import math
            heading=round(math.atan2(q[0]-p[0],p[1]-q[1]),5)
            name=next((r[7] for _,_,_,r,_,_ in chain if r[7]),'')
            grade_starts.append(dict(x=p[0],z=p[1],heading=heading,wayId=rr[0],nodeId=ends[0 if direction else 1][2],span=round(span),level=level,label=name))
        used+=1
    for cell in cache.values():
        for r in cell["structures"]:
            hs=profiles.get(id(r))
            if hs is not None and all(h is not None for h in hs):
                r.append(hs)
                stats["rideableGradeRuns"]+=1
                stats["rideableGradeMetres"]+=round(sum(dist(a,b) for a,b in zip(r[13],r[13][1:])))
    stats["rideableGradeCorridors"]=used
    return grade_starts
