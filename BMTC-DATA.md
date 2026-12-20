# Bengaluru bus geography

The bus asset is based on the same pinned Karnataka extract and city boundary as the in-game streets. It is **not** an official, real-time BMTC positions feed or schedule. Bus movements and passenger activity rendered in the game are simulations. A mapped stop without known BMTC ownership is still presented as a public bus stop; do not imply every mapped stop is operated exclusively by BMTC.

The extractor keeps OSM bus-stop and bus-platform records at their mapped coordinates. It retains route directions only when their OpenStreetMap route relation explicitly identifies BMTC with network/operator tags, has at least two in-city mapped relation stops, and contains renderable mapped ways. It joins ways only on shared OSM nodes and preserves gaps; areas outside the ride boundary are clipped. Separate mapped directions and nearby shelters may be distinct records; mapped geometry or membership can be incomplete or stale. Relation-based way platform stops use a representative point.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The source is the [OsmAnd Karnataka extract](https://builder.osmand.net/osm-extract/india_karnataka_asia/) dated December 1, 2026. The script requires the exact SHA-256 pinned in the asset and validates the matching ride boundary. Only public map names, IDs, coordinates and route geometry are retained.

Rebuild with Python, osmium and Shapely:

    python scripts/pack-bmtc.py /path/to/karnataka.pbf --boundary src/ride/city-boundary.json --out public/ride/bmtc.json
    node --test ride-bmtc-data.test.mjs
