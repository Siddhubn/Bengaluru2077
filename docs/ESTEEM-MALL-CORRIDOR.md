# Esteem Mall to Yelahanka (Airport Road)

The game uses the **December 1, 2026 Greater Bengaluru map snapshot**, not live navigation. Airport Road is represented only inside Bengaluru; this change does not extend the city boundary to the airport.

The pinned OSM extract identifies two carriageways (ways [369868961](https://www.openstreetmap.org/way/369868961) and [369845099](https://www.openstreetmap.org/way/369845099)) of the elevated Esteem Mall–Yelahanka corridor. The base pack conservatively omitted conditional public-road links and left those decks unrideable. This overlay admits the specific open links for the pinned snapshot only. Their conditional restriction explicitly begins after the snapshot date. The [Bengaluru Traffic Police press note shared by the Karnataka minister](https://x.com/PriyankKharge/status/2097236143607795859) also describes phased restrictions on the Airport Road elevated corridor and retaining two-wheeler access at that time. Do not treat this as current traffic advice.

- **Northbound:** `/play?start=grade-369868961`. **Southbound:** `/play?start=grade-369845099`.
- The original street atlas is retained. Nine missing surface way records and seven profiles augment twelve existing tiles. Each grade meets a direction-correct surface road at the same OSM source node; it is not joined to the nearest crossing by coordinates.
- Existing Bellary Road lanes under and beside the decks stay on the ground. Profiles are modeled road elevations, not surveyed clearance data, and represent no unfinished Mehkri Circle connector or larger proposed works.
- Map data © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).

Regenerate with the same pinned Karnataka PBF used by the atlas, Python, pyosmium and Shapely:

```sh
python scripts/pack-esteem-corridor.py /path/to/india_karnataka_asia.pbf
node --import tsx --test ride-esteem-corridor.test.mjs
```
