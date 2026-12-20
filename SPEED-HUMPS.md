# Bengaluru mapped speed humps
The ride adds 611 **source-mapped** traffic-calming nodes (138 rounded humps, 291 shorter bumps, and 182 raised tables). Every position is the OSM node itself, joined by ID to the same at-grade motor-road geometry used for riding. The extractor rejects angled or ambiguous joins instead of guessing which road was intended. It does not add generic rumble strips, invent missing locations, or attach a ground hump to a grade-separated road.

The source is the pinned 2026-12-01 Karnataka OpenStreetMap snapshot, licensed ODbL and clipped through the packed Greater Bengaluru motor-road graph (relation 7902476). OpenStreetMap coverage is incomplete and the extract is not a municipal street survey. No retained node supplies usable tagged length or height; the shapes use modeled dimensions, and the contrasted paint is a game visual rather than a sourced marking. The bike samples the same profile as the rendered bump. Humps are not walls and do not enable crashes.

- [OpenStreetMap traffic-calming tag reference](https://wiki.openstreetmap.org/wiki/Key:traffic_calming)
- [Karnataka PWD guidance, reproduced in the Legislative Council reply](https://kla.kar.nic.in/council/Replies/unstarred/14022024/usq168%2814022024%29.pdf#page=3) informs the rounded hump proportions, not individual coordinates.

Regenerate with `python scripts/pack-speed-humps.py PATH_TO_PINNED_KARNATAKA_PBF` (requires `osmium`).
