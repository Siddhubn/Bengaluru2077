# Ragigudda–Silk Board motor-road corridor

This update enables the directed roads and ramps already present in the pinned 1 December 2026 street atlas. Afcons' [April 2026 project bulletin, page 5](https://afcons.com/wp-content/uploads/2026/06/Afcons-Insight-April-2026.pdf#page=5) confirms the inauguration of flyovers D and E. Its [opening release](https://www.prnewswire.com/in/news-releases/most-difficult-metro-stretch-in-bengaluru-built-by-afcons-at-silk-board-inaugurated-302760160.html) describes the five ramps and the approximately 28 m high D connector. The source geometry and actual connections come from the SHA-verified Karnataka PBF, not from photo tracing. This is a game model; it is not live road-access information or a surveyed vertical profile.

## Verified source topology

The existing 15 one-way motor ways are profiled without replacing base street tiles. All six paths reach a distinct mapped surface portal. Source road nodes and direction are checked in the generator. The four source exits and three entry portals remain at street level.

| Model route | Directed source way sequence |
|---|---|
| Ragigudda → Hosur Road (A) | 1458899351 → 1458899350 → 886153772 → 1299917514 → 519734960 → 1299917512 |
| Ragigudda → HSR (A/C) | 1458899351 → 1458899350 → 886153772 → 1299917514 → 519734960 → 1299917517 → 1301808818 |
| BTM → Hosur Road (B/A) | 1299932382 → 519734960 → 1299917512 |
| BTM → HSR (B/C) | 1299932382 → 519734960 → 1299917517 → 1301808818 |
| HSR → Ragigudda (D) | 1254771465 → 1351994264 → 886153773 → 1458899348 → 1458899349 |
| HSR → BTM (D/E) | 1254771465 → 1351994264 → 1422778330 |

The name of source way 1351994264 still includes “(u/c)”, but it is `highway=primary_link` with no mapped construction or access restriction, and the constructor confirms opening of its D/E system. The stale name is not interpreted as a live restriction. Any different construction- or access-tagged infrastructure stays unchanged.

## Elevation and clearance

The lower deck is modeled at a shared 5.6 m road datum. Some road source tags transition from relative layer 1 to 2 near Jayadeva, but those transitions are exact shared road nodes, not geometric crossings. In the existing renderer the Yellow Line there sits at 11.2 m; setting the road to 11.2 m based only on its relative layer tag would intersect the rail. We retain source layer tags and interpolate one continuous ride surface, distinct from the existing Yellow/Pink Line model. Model edge joins at these explicitly audited source-node pairs require matching geometry and height. D climbs from HSR to a 28 m plateau above the legacy Hosur Road flyover and Yellow Line, then descends to the lower deck before the mapped split. All profiles have a bounded modeled grade of at most 10%; no rail is made rideable. Existing ground roads and lane topology remain unchanged. Rendered deck materials preserve the prior distinctive Silk Board fascia and stripes, with support placement checked against existing road/rail clearances.

The route intersects the pinned Jayadeva source station shell (way 1458913670, `building=train_station`, `layer=4`) and four indoor elevated pedestrian parts (ways 1458899352–55, `layer=3/4`, `indoor=yes`). Their generic at-ground extrusion previously blocked the new roadway. Only these exact items are now associated with the already-rendered elevated station envelopes in the ride; the building atlas and unrelated ground buildings are unchanged. A generic mapped structure (347584694) overlaps a small outer-lane area near the eastbound Silk Board approach; without a surveyed height we retain that obstacle rather than erase it. The sampled route centreline remains clear; this is not a complete lane-width survey.

## Try the three source entry portals

- `/play?start=grade-1458899351` – Ragigudda eastbound.
- `/play?start=grade-1299932382` – BTM entry ramp.
- `/play?start=grade-1254771465` – HSR to Ragigudda, Ramp D.

The earlier `/play?start=grade-40696221` legacy Hosur Flyover start is unchanged. Neither motorbike restrictions nor current repairs are simulated.

Reproduce the compact overlay with the pinned OSM extract:

```bash
python -m pip install osmium shapely
python scripts/pack-silk-board-corridor.py /path/to/karnataka.pbf
node --import tsx --test tests/ride/ride-silk-board-corridor.test.mjs
```

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The source alignment, not an as-built engineering survey, determines the modeled roads.
