"""Construct illustrative ride grades from pinned, source-node-connected roads.

A map layer is relative ordering, not a measured elevation. Accept only
fully-connected structures with legal surface portals and enough run for a
controlled profile. Incomplete infrastructure remains scenery, not a new link.
"""
from collections import defaultdict, deque
from heapq import heappop, heappush
from math import atan2, dist


def source_key(row, i):
    """Keep synthetic tile samples local to one source way, never snap roads."""
    p, n = row[13][i], row[14][i]
    return (row[10], 0, n) if n else (row[10], row[0], tuple(p))


def traversal(a, b, direction):
    if direction >= 0:
        yield a, b
    if direction <= 0:
        yield b, a


def connection_bits(starts, graph):
    """Bit per real portal, propagated along legally traversable edges."""
    reached = defaultdict(int)
    q = deque()
    for node, bit in starts:
        reached[node] |= bit
        q.append(node)
    while q:
        node = q.popleft()
        for peer in graph[node]:
            fresh = reached[node] & ~reached[peer]
            if fresh:
                reached[peer] |= fresh
                q.append(peer)
    return reached


def grade_starts_for_branch(ends, links, edges, forward, backward, span):
    for i,end in enumerate(ends):
        bit=1<<i
        for e in sorted(links[end]):
            a,b,_,r,i=edges[e]
            toward = end == a
            peer = b if toward else a
            # A portal is a start only when its surface road permits arriving
            # into this endpoint and an exit at a different real portal exists.
            if r[3] and (r[3] == 1) != toward:
                continue
            if not (forward[end] & bit and backward[peer] & ~bit):
                continue
            p,q=r[13][i:i+2]
            if not toward:
                p,q=q,p
            yield start_record(end,p,q,r,span,r[7])


def start_record(node, p, q, row, span, name):
    return dict(x=p[0], z=p[1], heading=round(atan2(q[0]-p[0],p[1]-q[1]),5),
                wayId=row[0], nodeId=node[2], span=round(span), level=node[0], label=name)


def branch_profiles(ends, nodes, members, links, edges, arrivals, departures, ramp):
    """Return distance to the nearest legal surface portal for each grade node.

    Never force-grade an intermediate at-grade road join, a dangling branch,
    a grade-link with no direction-correct through path or a short stack.
    The shared graph potential gives every coincident *source node* one height
    and stays 1-Lipschitz in edge length (so smoothing keeps slopes bounded).
    """
    if len(ends) > 30 or any(n[1] == 0 and
         (n[2] in arrivals or n[2] in departures) and n not in ends for n in nodes):
        return None, "ambiguousBranch"
    fwd,bwd=defaultdict(list),defaultdict(list)
    for e in members:
        a,b,_,row,_=edges[e]
        for p,q in traversal(a,b,row[3]):
            fwd[p].append(q); bwd[q].append(p)
    forward=connection_bits(((n,1<<i) for i,n in enumerate(ends) if n[2] in arrivals),fwd)
    backward=connection_bits(((n,1<<i) for i,n in enumerate(ends) if n[2] in departures),bwd)
    def distinct(inbound,outbound):
        return bool(inbound and outbound and (inbound | outbound).bit_count()>=2)
    for e in members:
        a,b,_,row,_=edges[e]
        if not any(distinct(forward[p],backward[q]) for p,q in traversal(a,b,row[3])):
            return None, "blockedBranchDirection"
    path={n:0.0 for n in ends}
    pending=[(0.0,n) for n in ends] # sorted ends are also a valid min-heap.
    while pending:
        travelled,n=heappop(pending)
        if path[n]<travelled:
            continue
        for e in links[n]:
            a,b,length,_,_=edges[e]
            peer=b if a==n else a
            next_d=travelled+length
            if next_d<path.get(peer,float("inf")):
                path[peer]=next_d
                heappush(pending,(next_d,peer))
    # Avoid setting an internal branched merge close enough to ground to
    # flatten out an elevated junction. A full rise somewhere is required.
    if max(path.values()) < ramp or any(
           path[n] < ramp * .53 for n in nodes if len(links[n]) > 2):
        return None, "shortBranchRamp"
    return (path,forward,backward), None


def grade_profiles(cache, stats):
    surface=set()
    arrivals=set()
    departures=set()
    edges=[]
    links=defaultdict(list)
    for cell in cache.values():
        for r in cell["roads"]:
            ids=r[14]
            surface.update(n for n in ids if n)
            for a,b in zip(ids,ids[1:]):
                for p,q in traversal(a,b,r[3]):
                    if p:
                        departures.add(p)
                    if q:
                        arrivals.add(q)
        for r in cell["structures"]:
            if r[11] or not r[15]["motor"] or not r[10]:
                continue
            for i,(a,b) in enumerate(zip(r[13],r[13][1:])):
                ka,kb=source_key(r,i),source_key(r,i+1)
                if ka!=kb:
                    e=len(edges)
                    edges.append((ka,kb,dist(a,b),r,i))
                    links[ka].append(e);links[kb].append(e)
    done=set()
    profiles={}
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
        stats["gradeCandidateComponents"]+=1
        ends=sorted(n for n in nodes if len(links[n])==1)
        branched=any(len(links[n])>2 for n in nodes)
        if len(ends)<2 or not all(n[1]==0 and n[2] in surface for n in ends):
            stats["gradeVisualMissingPortals"]+=1
            if branched:
                stats["gradeVisualBranchMissingPortals"]+=1
            continue
        if any(edges[e][3][15]["tag"]=="building_passage" for e in members):
            stats["gradeVisualPassage"]+=1
            continue
        span=sum(edges[e][2] for e in sorted(members))
        level=ends[0][0]
        height=min(7.4,5.35*level) if level>0 else max(-6.1,4.65*level)
        ramp=abs(height)*15
        def y(distance):
            u=min(1.,max(0.,distance)/ramp)
            return round(height*u*u*(3-2*u),3)
        if branched:
            solved,reason=branch_profiles(ends,nodes,members,links,edges,arrivals,departures,ramp)
            if reason:
                stats["gradeVisual"+reason[0].upper()+reason[1:]]+=1
                continue
            path,forward,backward=solved
            for e in members:
                a,b,_,r,i=edges[e]
                hs=profiles.setdefault(id(r),[None]*len(r[13]))
                hs[i],hs[i+1]=y(path[a]),y(path[b])
            grade_starts.extend(grade_starts_for_branch(ends,links,edges,forward,backward,span))
            stats["rideableGradeBranchedCorridors"]+=1
            used+=1
            continue
        if len(ends)!=2 or span<2*ramp+2:
            stats["gradeVisualShortRamp"]+=1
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
            chain.append((length,r,i,forward))
            current=b if forward else a
        if len(chain)!=len(members):
            stats["gradeVisualUnresolvedChain"]+=1
            continue
        # Keep existing chain profiles/camera starts unchanged.
        span=sum(d for d,_,_,_ in chain)
        traveled=0.
        for length,r,i,forward in chain:
            hs=profiles.setdefault(id(r),[None]*len(r[13]))
            h0,h1=y(min(traveled,span-traveled)),y(min(traveled+length,span-traveled-length))
            hs[i],hs[i+1]=(h0,h1) if forward else (h1,h0)
            traveled+=length
        direction=all(r[3]==0 or (r[3]==1)==f for _,r,_,f in chain)
        reverse=all(r[3]==0 or (r[3]==-1)==f for _,r,_,f in chain)
        if direction or reverse:
            _,rr,i,f=chain[0] if direction else chain[-1]
            p,q=rr[13][i:i+2]
            if f!=direction:
                p,q=q,p
            name=next((r[7] for _,r,_,_ in chain if r[7]),'')
            grade_starts.append(start_record(ends[0 if direction else 1],p,q,rr,span,name))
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

