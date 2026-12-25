# Bengaluru pedestrian skywalk exteriors

The [BBMP inventory returned to the Karnataka Legislative Council](https://kla.kar.nic.in/council/Replies/starred/07122023/sq422_371_432%2807122023%29.pdf) is the city inventory baseline. It lists completed sites, but does not supply centerlines or guarantee current operating hours, and its administrative totals are not the same thing as the number of OSM ways. **The game renders mapped spans, not a census of unique or currently operational skywalks.**

Way centerlines and connected stair geometry come from [OpenStreetMap](https://www.openstreetmap.org/copyright), December 1, 2026 Karnataka snapshot, clipped to mapped Bengaluru relation 7902476 (version 42). The extractor keeps explicitly tagged pedestrian bridges that cross a road or railway, excludes mapped private/no pedestrian access and negative levels, and excludes unverified unnamed service-lane connectors without mapped stairs. A conservatively screened footing is modeled only where the pinned ride road/rail widths and mapped water leave space. Stairs are anchored by source node identity, not an approximate nearby feature. Deck heights and uncatalogued widths/finishes are modeled; bridge floor, canopy or steps are not added to the ride graph. Some bridges are separate OSM spans; entrances, lifts, local condition and access can be missing from the map. Inaccessible gates and construction should not be inferred from a street view alone.

| Location | Layout evidence | Exterior reference and modeled features |
| --- | --- | --- |
| Marathahalli Skywalk | [OSM way 323729567](https://www.openstreetmap.org/way/323729567) | [mayaPRAXIS Marathahalli/Varthur Road](https://www.mayapraxis.com/project/footbridge-varthur-road): triangular truss openings, upper skirt, open railings, roof and turning covered stair runs. |
| Forum / Nexus Koramangala skywalk | [OSM way 609460156](https://www.openstreetmap.org/way/609460156) | [mayaPRAXIS Hosur Road](https://www.mayapraxis.com/project/footbridge-near-forum-mall) and [photographs by Shine Parsana](https://architecture.live/foot-over-bridge-forum-mall-bangalore-mayapraxis/): yellow compound steel lattice, narrow overhead spine and open sides. The game preserves the mapped walk centerline rather than stretching it to match the architect's overall span measurement. |
| Orion Mall skywalk | [OSM way 548797724](https://www.openstreetmap.org/way/548797724) | [Brigade Group project record and inauguration photos](https://cdn.brigadegroup.com/articlevolumes/pdf/15011621125979ea807932e.pdf#page=8): recorded Dr. Rajkumar Road crossing with parallel mapped stairs and escalators. |
| Nagavara / Manyata Tech Park | [OSM way 737089213](https://www.openstreetmap.org/way/737089213) | [Embassy project record](https://embassygroup.com/press-release/escalator-skywalk-inaugurated-at-embassy-manyata-business-park/) and [opening-day exterior photo](https://www.deccanherald.com/content/593118/skywalk-escalator-manyata-tech-park.html): supported canopy over the mapped deck and turns. Independent campus footbridges are not substituted for the public ORR crossing. |
| Indiranagar, Ecospace, Tin Factory, the Kasturba Road museums, and other identified spans | Source IDs in `src/ride/skywalks.json` | BBMP inventory for location and mapped cover/width/access when tagged; no unsupported bespoke facade claims. |

Photos are references for original geometry, not distributed assets or textures. OSM data remains under ODbL 1.0. To regenerate with the pinned regional PBF and ride data:

```sh
set -o pipefail
python scripts/pack-city-skywalks.py karnataka.pbf | python scripts/finalize-city-skywalks.py
```
