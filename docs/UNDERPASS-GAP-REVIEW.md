# Remaining named underpass approach audit (issue #38)

The 1 December 2026 pinned Karnataka OSM archive is unchanged. Both original
street shards are unchanged; a reproducible 32 KB overlay adds only the
verified public, one-way, below-grade motor-road profiles. Heights are
simulation estimates, not surveyed elevations, and the map is not current
navigation or access advice.

## Finding and implemented scope

The earlier 25-approach pass left 33 candidate named, motor-tagged tunnel way
IDs without a continuous modeled profile. The local audit finds two causes
that can be repaired without inferring roads: class-estimated width differences
at an exact source node, and a continuous OSM way clipped across a 600 m tile
edge. Widths, one-way direction and OSM centerlines are retained, not averaged.
The supplemental model still demands 55 m of ramp with additional approach
space, no branch inside the ramp, a maximum modeled grade of 10%, a verified
projected crossing separated by at least 4.4 m, a continuous exit and no
restricted, conditional, construction or non-motor source ways.

Ten additional one-way routes (five named locations, approximately 1,783 m
modeled and 30 checked projected crossing events) passed:

| Place | Source tunnel way IDs / direct game starts |
| --- | --- |
| Jayadeva Hospital (Bannerghatta Road) | [40692574](https://namooru-rcb.vercel.app/play?start=grade-40692574), [40692577](https://namooru-rcb.vercel.app/play?start=grade-40692577) |
| Star Circle (Chord Road) | [95661829](https://namooru-rcb.vercel.app/play?start=grade-95661829), [95664214](https://namooru-rcb.vercel.app/play?start=grade-95664214) |
| Rajajinagar Entrance (Link Road) | [95933749](https://namooru-rcb.vercel.app/play?start=grade-95933749), [95935341](https://namooru-rcb.vercel.app/play?start=grade-95935341) |
| Kogilu Main Road | [177971562](https://namooru-rcb.vercel.app/play?start=grade-177971562), [237188321](https://namooru-rcb.vercel.app/play?start=grade-237188321) |
| Tagore Circle | [328774396](https://namooru-rcb.vercel.app/play?start=grade-328774396), [328774400](https://namooru-rcb.vercel.app/play?start=grade-328774400) |

The raw PBF confirms the exact directional portal nodes, road classes, and
source names for all three ways of each accepted route. The [signal-free
corridor engineering DPR (Jayadeva, p. 19)](https://praja.in/files/Signal%20Free%20DPR%20-%20Mys%20Road%20to%20CSB.pdf#page=19)
records a divided Bannerghatta Road underpass and the [BBMP project summary
(Tagore Circle)](https://dl.bbmp.gov.in/download/jnnurm/uigprojectdetails24022012.pdf#page=2)
records the public underpass construction. These are corroboration, not new
geometry, as-built grades, or claims about temporary restrictions. No
commercial map imagery is included.

## Explicit remaining limitations

The full 33-way audit, including each exact source ID and reason, is in
`data/ride-city/underpass-gap.json`. The 23 further candidates are not unlocked.
In particular:

- Millers Road: 143364234 and 158623465 connect to differently named Jayamahal
  Road on one end; on the other, respectively 27.3 m and 39.1 m of mapped
  approach precede a multi-road junction. The tertiary 158623456 has only
  40.1 m before a shared branch. Extending the ramp through those junctions
  would require validating the whole branched grade component, not selecting
  a convenient parallel way. Existing Millers route remains intact.
- Maharani College: both candidates are tagged layer -4; treating them as
  a normal single-level tunnel would invent a height relationship.
- Lazar Road, Thanisandra railway, GKVK Road, and several Old Mysuru Road
  segments have short approaches before multi-road junctions, or unresolved
  source joins. Mill Corner Road and Dr. Rajkumar have differently named
  approaches or a non-unique portal. A Sankey candidate joins another
  below-grade structure instead of a complete verified ramp; Windsor is
  reviewed separately in issue #37.
- Ullal Junction: the tags include a planned-opening note. Reports on
  [15 December 2026](https://www.cityhilights.news/news/vrishabhavathi-valley-revival-plan-gets-a-push)
  still describe authorities directing remaining work/opening. No new route
  is unlocked without confirmation.

The pinned snapshot contains mapped infrastructure, not a census of all
physical underpasses or real-time road closures. No unsupported route or
exact real-world dimensions are fabricated.

## Reproduction and validation

```bash
python -m pip install osmium shapely
python scripts/pack-underpass-gaps.py /path/to/pinned-karnataka.pbf
node --import tsx --test ride-underpass-gap.test.mjs
```

The overlay retains original records as an integrity guard, only replaces
specific profiled approach/tunnel rows, preserves other geometry, and adds
cache-validator revisions solely to changed tiles. The runtime tests check
all directional paths, shared source endpoints and seams, grade limits and
separate road levels, plus actual streamed motorcycle entry and recovery.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.
