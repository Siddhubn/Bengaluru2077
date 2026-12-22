# Rideable flyovers and underpasses

City Ride uses the dated ODbL road geometry from OpenStreetMap. Real OSM source nodes define connections; matching map coordinates alone never join elevated roads. A tag such as `layer=1` gives relative ordering, not a measured height. Deck slopes, ramp widths where missing, and below-street clearances remain simulation approximations. This is not navigation, an infrastructure survey, or current access guidance.

An eligible simple corridor needs two mapped surface portals and room for its modeled ramps. Branches need a mapped surface road at every leaf, distinct legal entry and exit portals, and enough ramp length to stay separated at merged grade junctions. Branches are profiled consistently from the nearest mapped portal through the source graph. Paths that are unavailable, ambiguous, restricted, not connected or too short remain scenery. No topology is inferred from crossing lines, and rail and non-motor structures are excluded from the ride upgrade. Changes apply only inside the project's mapped municipal boundary.

The updated extract has **145** modeled rideable grade components, **13** of them branched. These cover **71.69 km** of structural centerlines versus 57.63 km previously. Decks running in opposite directions may count separately, and bridge segments can be included; the count is not a count of unique flyovers/underpasses. Existing 341 profile runs have unchanged sample values. Added branching examples include sections of BGS, Chord Road, Hebbal, Richmond Circle, Domlur, and CNR Rao Underpass. Ananda Rao's branched component, KR Circle Underpass and Millers Road Underpass are still mapped scenery where the source tags do not establish an adequate playable profile.

Of 1,719 candidates, 1,362 simple components are too short for modeled ramps; 202 lack complete portals (nine of those branched); seven have insufficient branch ramp room, two have ambiguous branch/surface joins, and one fails direction continuity. Above-grade spans under 25 m account for 994 short components. Many are short tagged bridges, not named flyovers. Source roads tagged under construction, non-motor or restricted are not made rideable by the grade pass.

Later compact, source-verified overlays add the [Windsor U-turn](docs/WINDSOR-BRIDGE.md), [Ragigudda–Silk Board road deck and ramps](docs/SILK-BOARD-RIDE-CORRIDOR.md), and [ten additional underpass directions with an explicit residual-gap audit](docs/UNDERPASS-GAP-REVIEW.md). The older coverage totals above describe the earlier packing pass; the overlays retain the pinned base archive.

Rebuild from the project-pinned Karnataka extract (requires Python `osmium` and `shapely`):
```sh
python scripts/test-ride-grade-profiles.py
python scripts/pack-ride-city.py /path/to/karnataka.pbf data/ride-city
```

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
