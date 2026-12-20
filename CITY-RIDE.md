# Ride Bengaluru

Open [City free ride](https://namooru-rcb.vercel.app/play), then choose a neighborhood in **Start**. For example, [Whitefield](https://namooru-rcb.vercel.app/play?start=whitefield), [Indiranagar](https://namooru-rcb.vercel.app/play?start=indiranagar), or [Jayanagar](https://namooru-rcb.vercel.app/play?start=jayanagar). You can turn simulated traffic and pedestrians off in **Setup**. The original [Central](https://namooru-rcb.vercel.app/play?world=central) and [Majestic](https://namooru-rcb.vercel.app/play?world=west) rides retain their guided routes.

- Streets are streamed from 600 m cells. Collision uses the same mapped street data as the rendered road surface. Only roads loaded nearby are considered; the forward handling presets are retained.
- The ride streams the same 742,491 outlines and 404 building parts available in the [building explorer](https://namooru-rcb.vercel.app/buildings). Only nearby buildings are meshed while you ride. Tagged heights, roof forms and materials are preferred when available; most façades and heights are estimates. The photo-referenced central landmarks are retained.
- The source contains 107,914 eligible surface-road ways (13,456 km of clipped centrelines), 14,402 pedestrian ways, 1,366 traffic-signal nodes, and 4,203 rail or grade-separated ways in 2,099 street/context tiles. These are snapshot-derived way and node counts, not the count of named streets, connected routes, working junctions or physical structures. Some pedestrian and land features may be unmapped or omitted by filters.
- Cars, bikes, autos, buses and walkers are simulated, not a live traffic feed. Vehicles use left-hand lanes, can continue along connected road segments, yield to vehicles and the rider in front, and respond to illustrative light cycles at mapped signals. Walkers use mapped footways and tagged sidewalks; crossings, real schedules and turning restrictions are not simulated. This is not a traffic engineering model.
- The ground elevation is not surveyed; the citywide ride does not recreate every physical building or streetscape. Some mapped elevated roads and underpasses remain visual only if they don’t have sufficient data for a continuous route.

## Data and reproduction

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, same December 1, 2026 OsmAnd PBF and municipal relation [7902476 v42](https://www.openstreetmap.org/relation/7902476/history/42) as [CITY-BUILDINGS.md](CITY-BUILDINGS.md). Data files are in `data/ride-city`. No Google, proprietary panoramas, or credentials are needed.

```bash
python -m pip install osmium shapely
python scripts/pack-ride-city.py /path/to/pinned-karnataka.pbf data/ride-city
npm ci
npm test
npm run build
```

## Street-level controls and infrastructure

- Press **S** to brake; keep holding past a brief standstill to paddle backward. **B** is the stopped reverse shortcut. Space, Down, the mobile **BRAKE** and the gamepad brake only brake. Mobile **BACK** and the west gamepad face button still reverse directly. Backing is capped at about 6 km/h, and steering and wheel rotation follow backward travel.
- The city streams a separate layer for actual mapped sidewalks, standalone paths, explicitly zebra-tagged crossings, kerbs, traffic islands, guardrails, bollards, and concrete dividers. Tagged sidewalk sides and tagged widths are used when available. A point-only zebra uses the mapped point, a matching road direction and an estimated paint width; generic crossing nodes do not automatically become zebra stripes. Solid barriers block the bike at ground level; low traffic islands and dividers are mountable. Painted stripes do not affect traction or collision.
- At divided intersections such as CMH Road and 100 Feet Road, the asphalt follows the mapped connecting ways and fills the centre where four connected corners are mapped. Raised concrete kerbs mark gaps between qualifying opposite carriageways of the same named arterial. These inferred reservations leave gaps at mapped connections; their kerb style and heights are illustrative.
- Grade-separated OpenStreetMap road geometries are kept apart based on source node IDs and relative layers. The dataset includes 132 eligible connected grade corridors (not necessarily 132 separately named structures). Those have continuous estimated profiles only when an eligible motor road connects to the surface at both ends and has enough length for an approximately 10% maximum modeled grade. The wheels climb or descend the profile, and merely crossing an overlapping road in plan view doesn't transfer the rider between levels. Other mapped structures remain scenery or are shown in the minimap. See [coverage and exceptions](GRADE-COVERAGE.md). Rail is not drivable.
- Select [Richmond Circle Flyover](https://namooru-rcb.vercel.app/play?start=grade-36851615) or [Magadi Underpass](https://namooru-rcb.vercel.app/play?start=grade-172895631) directly. These are mapped locations, not surveyed grades, dimensions, or live traffic. Data missing from the OpenStreetMap snapshot is not invented, and the browser ride still requires WebGL 2.

The [OSM sidewalk](https://wiki.openstreetmap.org/wiki/Key:sidewalk), [crossing](https://wiki.openstreetmap.org/wiki/Key:crossing:markings), [barrier](https://wiki.openstreetmap.org/wiki/Key:barrier), and [layer](https://wiki.openstreetmap.org/wiki/Key:layer) tags are the source semantics. Rebuild street details from the same pinned PBF:

```bash
python scripts/pack-city-street-detail.py /path/to/pinned-karnataka.pbf data/ride-street-detail
python scripts/pack-ride-city.py /path/to/pinned-karnataka.pbf data/ride-city
```

## Metro supports, median planting and road contact

- The ride now reserves the city-limit warning for the pinned mapped municipal polygon. A divider, Metro pier, ordinary paved edge, traffic or a pending/unavailable tile has its own message. The message follows the attempted wheel movement and clears once the bike backs away.
- The [Indiranagar Metro start](https://namooru-rcb.vercel.app/play?start=indiranagar-metro) has 34 source-tagged pier locations across both adjacent tiles. The [Metro support inventory](METRO-PIERS.md) explains which positions came from OpenStreetMap, what was modeled from typical elevated construction, and which construction assets were excluded. Plinths, pier caps and bearings show the deck-to-ground connection; no hidden foundation dimensions are represented as surveyed.
- Wider, clearly separated median beds get low shrubs and occasional flowers. Narrow separators stay paved; break points are still open wherever the mapped streets connect. This is representative landscaping, not a survey of individual plants. BBMP's [city-road guidance](https://data-opencity.sgp1.cdn.digitaloceanspaces.com/Documents/Recent/Bengaluru-BBMP-Guidelines-for-construction-and-maintenance-of-city-roads-2009.pdf#page=27) informs the low-planting approach.

## Hebbal and mountable kerbs

See the [Hebbal coverage and riding notes](HEBBAL-RIDE.md) for the six flyover starts, shoreline, additional connected ramps and deck-aware traffic. Citywide low medians and mapped footpaths now support the bike. Speed and approach angle affect the impact; genuine guardrails, bollards, pillars and deck railings are still solid.

## Reaching the footpath from the road

Mapped carriageways and separately drawn paths can leave a short blank strip between their estimated widths. City Ride now gives those nearby surfaces a driveable roadside approach at ground level. The approach is modeled rather than a new OSM road: it needs both a carriageway and a nearby path or low median. Solid barriers, water and the city boundary still block movement, and an elevated deck does not connect to a footpath beneath it. When the wheels straddle a low curb, suspension still reacts but the bike is not slowed as if it were on a long hill.

Use [Indiranagar · footpath practice](https://namooru-rcb.vercel.app/play?start=curb-practice) to start on CMH Road facing a mapped footpath. Use light throttle. Crashes are disabled. **R** or **Recover here** stops and steadies the bike at the current location without returning to the start.

## Open city terrain, underpasses and local time

City Free Ride now allows dry open land anywhere within the source municipal boundary, not just mapped road strips or their kerbs. Empty grass no longer creates a road-edge stop between carriageways. The bike slows and has less grip off-road; mapped building exteriors, solid barriers, water and the outer city limit remain physical boundaries. Building footprints keep courtyard holes and raised parts; unstreamed map tiles pause off-road motion rather than letting the bike enter unresolved geometry. The city ground remains a modeled flat datum; this is not a surveyed surface map.

**Start → Drivable underpasses** includes 55 below-grade starts. See [source coverage and open issues](UNDERPASS-COVERAGE.md) for the 25 new approaches and the mapped links that remain unavailable. Ramps, retaining walls, tunnel ceilings and clearance are modeled. Surface roads above remain separate. Enter [K.R. Circle](https://namooru-rcb.vercel.app/play?start=grade-52032737), or reproduce the [Yelahanka Road Flyover](https://namooru-rcb.vercel.app/play?start=grade-237186072) terrain connection.

**Setup → Environment → Live Bengaluru time and weather** uses IST, calculated sunlight and [Open-Meteo](https://open-meteo.com/) current model conditions for the approximate 4 km simulated neighborhood. It matches cloud cover, haze or fog, rain, wind direction and wet grip where observations are available. It uses no device location. If the provider is unavailable, the solar clock still runs without inventing weather. Day, Wet and Night are still manual settings. The headlamp comes on as the scene darkens or under covered links. The calculation uses the [NOAA solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF). The open-water mask has 1,149 city-clipped OSM polygons, with mapped islands and holes retained.
