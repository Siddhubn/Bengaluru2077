# Esteem Mall to Yelahanka (Airport Road)

The game uses the **December 1, 2026 Greater Bengaluru map snapshot**, not live navigation. Airport Road is represented only inside Bengaluru; this change does not extend the city boundary to the airport.

The pinned OSM extract identifies two carriageways (ways [369868961](https://www.openstreetmap.org/way/369868961) and [369845099](https://www.openstreetmap.org/way/369845099)) of the elevated Esteem Mall–Yelahanka corridor. The base pack conservatively omitted conditional public-road links and left those decks unrideable. This overlay admits the specific open links for the pinned snapshot only. Their conditional restriction explicitly begins after the snapshot date. The [Bengaluru Traffic Police press note shared by the Karnataka minister](https://x.com/PriyankKharge/status/2097236143607795859) also describes phased restrictions on the Airport Road elevated corridor and retaining two-wheeler access at that time. Do not treat this as current traffic advice.

- **Northbound:** `/play?start=grade-369868961`. **Southbound:** `/play?start=grade-369845099`. **Street below:** `/play?start=esteem-ground`.
- The original street atlas is retained. Nine missing surface way records and seven profiles augment twelve existing tiles. Each grade meets a direction-correct surface road at the same OSM source node; it is not joined to the nearest crossing by coordinates.
- Existing Bellary Road lanes under and beside the decks stay on the ground. Profiles are modeled road elevations, not surveyed clearance data, and represent no unfinished Mehkri Circle connector or larger proposed works.
- Map data © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).

Regenerate with the same pinned Karnataka PBF used by the atlas, Python, pyosmium and Shapely:

```sh
python scripts/pack-esteem-corridor.py /path/to/india_karnataka_asia.pbf
node --import tsx --test tests/ride/ride-esteem-corridor.test.mjs
```

Street-level reconstruction uses linked deck edges and lane markings at real shared nodes, without widening the playable roads. The [road operator’s 2026 technical report](https://www.cubehighwaystrust.com/uploads/Technical_Report.pdf#page=159) describes the structural viaduct separately from its longer approaches. Its span scale informs the modeled ~29 m support interval; supports are placed only where the sampled shafts and crossheads clear ground lanes, water, and neighboring decks. Neither the published report nor the map supplies individual pier positions or measured game clearances. Real-looking supports have local solid collision; raised curb-dividers remain rideable where the game already permits it.
