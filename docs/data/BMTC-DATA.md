# Bengaluru bus geography

The bus asset is based on the same pinned Karnataka extract and city boundary as the in-game streets. It is **not** an official, real-time BMTC positions feed or schedule. Bus movements and passenger activity rendered in the game are simulations. A mapped stop without known BMTC ownership is still presented as a public bus stop; do not imply every mapped stop is operated exclusively by BMTC.

The extractor keeps OSM bus-stop and bus-platform records at their mapped coordinates. It retains route directions only when their OpenStreetMap route relation explicitly identifies BMTC with network/operator tags, has at least two in-city mapped relation stops, and contains renderable mapped ways. It joins ways only on shared OSM nodes and preserves gaps; areas outside the ride boundary are clipped. Separate mapped directions and nearby shelters may be distinct records; mapped geometry or membership can be incomplete or stale. Relation-based way platform stops use a representative point.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The source is the [OsmAnd Karnataka extract](https://builder.osmand.net/osm-extract/india_karnataka_asia/) dated December 1, 2026. The script requires the exact SHA-256 pinned in the asset and validates the matching ride boundary. Only public map names, IDs, coordinates and route geometry are retained.

Rebuild with Python, osmium and Shapely:

    python scripts/pack-bmtc.py /path/to/karnataka.pbf --boundary src/ride/city-boundary.json --out public/ride/bmtc.json
    node --test tests/ride/ride-bmtc-data.test.mjs

## Stop architecture

Shelter evidence uses the same pinned [OpenStreetMap](https://www.openstreetmap.org/copyright) snapshot as the bus-stop positions. The extraction script records explicit shelter/cover tags, and matches standalone mapped public-transport shelter points only when they have one clearly closest platform. There are 1,003 positive shelter records and 218 explicit negatives in the current snapshot. A negative or unknown record shows only a stop marker; that does not assert what is physically present today.

The [B.PAC Inner Ring Road field survey, p. 108](https://bpac.in/wp-content/uploads/2025/07/IRR-Detailed-Report.pdf#page=56) photographs three shelter bays toward Koramangala at Embassy Golf Links/Dell. The mapped group uses the pictured flat fascia, rear columns, cross-braced canopy and benches at its three platform positions. The same survey photographs the two southbound Koramangala BDA Complex bays (p. 110); those use an approximation of the blue fascia and framed panels. Elsewhere, positive evidence without a verified design uses a representative open-steel Bengaluru shelter, not a claim that its exact proportions were measured. Geometry is original; photographs were used only as references. Static bilingual labels appear where the map has name data. The shelters do not display live timings.

The shelter footprint is checked against nearby road, building and water geometry. Where the canopy cannot fit, the stop shows a pole rather than obstructing the lane. Rendering is local and bounded; turning off simulated street life leaves the fixed stop structures visible. No changes to BMTC boarding or bus routing are implied.

The area-name HUD uses a separate compact, reproducible subset of named boarding records from this same pinned asset (`node scripts/build-ride-bus-stop-labels.mjs`). It excludes generic placeholders, numbered platform-only names and nonboarding stop positions, and never changes the original stop names or signage. The labels denote nearby mapped stops, not live schedules or administrative boundaries.
