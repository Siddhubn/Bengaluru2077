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
`data/ride-city/underpass-gap.json`. At that first supplemental pass, 23 further candidates remained locked; the follow-up below now profiles the two Maharani College directions.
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
node --import tsx --test tests/ride/ride-underpass-gap.test.mjs
```

The overlay retains original records as an integrity guard, only replaces
specific profiled approach/tunnel rows, preserves other geometry, and adds
cache-validator revisions solely to changed tiles. The runtime tests check
all directional paths, shared source endpoints and seams, grade limits and
separate road levels, plus actual streamed motorcycle entry and recovery.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

## Follow-up: Maharani College paired road underpass

The source-pinned Maharani College tunnel records [46704053](https://www.openstreetmap.org/way/46704053) and [208827395](https://www.openstreetmap.org/way/208827395) have the logical OSM layer `-4`. This expresses relative ordering and is not an engineering measurement of depth. The Karnataka High Court's judgment *B.P. Mahesh and Others v. State of Karnataka* (2018 SCC OnLine Kar 39, paragraph 15, [judgment text](https://global-uploads.webflow.com/5d70c9269b8d7bd25d8b1696/6165c63794de603f7f574f39_J_2018_SCC_OnLine_Kar_39_2018_1_AIR_Kant_R_707_2018_agarwala_ankita_ymailcom_20210724_033137_1_4.pdf#page=3)) cites the BBMP's December 2017 survey reporting 3.56 m minimum vertical clearance at the Sheshadri Road junction near Maharani Ladies Science College. [BBMP officials confirmed the public road underpass opening in June 2009](https://bangaloremirror.indiatimes.com/bangalore/others/maharanis-college-underpass-opens-today/articleshow/22127489.cms); [January 2025 reporting](https://bangaloremirror.indiatimes.com/bangalore/civic/tall-task-without-height-gauge-this-underpass-is-taking-too-many-knocks/amp_articleshow/117002499.cms) corroborates the low-clearance Palace Road structure. The official [vehicular underpass inventory](https://staging.opencity.in/am/dataset/aff53efe-da51-49c1-9f44-c31c6bee4280/resource/c5460342-4669-40b8-b00e-45542a316a7e/download/2ed0f7ed-269e-47ac-ae7a-09bd024f9848.pdf#page=30) identifies the junction.

Re-auditing the original SHA-checked packed tile found exact one-way, permitted motor road portals in both directions; all four approach runs are at least 90 m and have matching name/class/width. The [primary OSM way endpoints](https://www.openstreetmap.org/way/46704053) could not be refreshed on the research date (network/API unavailable), so the geometry remains the dated pinned snapshot rather than claiming newly surveyed or live road availability. Public road operation and reduced clearance are independently corroborated by the judgment and municipality evidence. The logical layer stays -4 at both approaches and tunnels; only a site-specific model profile is added, with a 3.95 m road depth, 3.56 m modeled minimum clearance beneath the existing lighting fixtures (3.73 m ceiling panel clearance) and 55 m ramp windows. The exact source centerlines and all four original OSM portal nodes are preserved. The generator independently rejects conflicting or under-clearance crossings and verified upper road source ways 150785556 and 764500256 in both directions.

- [Maharani College direction 46704053](https://namooru-rcb.vercel.app/play?start=grade-46704053)
- [Maharani College direction 208827395](https://namooru-rcb.vercel.app/play?start=grade-208827395)

Both modeled routes are 136 m and use only the named source geometry. The original ten-direction supplement remains unchanged. This leaves 21 of the historical 33 residual candidate IDs unsupported, not 23. The remaining Millers Road multi-way branches still need verified vertical profiles: the [Bengaluru Smart City project inventory](https://opendata.benscl.com/sites/default/files/Data%20for%20ODP.pdf#page=9) identifies the public connection, but not as-built approach depths or continuous layer relationships. The proposed Chalukya/Millers elevated project drawings were tender designs, not as-built evidence for the separate Cantonment railway junction. Ullal is still awaiting independently confirmed public opening; available [16 December reports](https://nammaward.in/bytes/88) repeat a GBA instruction to open, rather than confirming the opening happened.

Reproduce with `python scripts/pack-maharani-underpass.py` (standard library, SHA-pinned included map archive); verify with `node --import tsx --test tests/ride/ride-maharani-underpass.test.mjs tests/ride/ride-underpass-runs.test.mjs`. Exact source row checks fail closed; no other underpass's roof clearance changes. No claim is made that the model is a complete engineering survey.
