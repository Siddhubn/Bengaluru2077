# Western ride pilot

Use **Ride to Majestic** in the ride controls, or open [the western ride](https://namooru-rcb.vercel.app/play?world=west). The original central quick-load remains available. The pilot connects the original civic centre to the Majestic area, Freedom Park and Chickpet on one continuous, source-backed surface graph. The rectangular map window is a gameplay boundary, not a Bengaluru administrative boundary.

## Provenance and reproduction

Roads and western footprint ways are from the same December 1, 2026 Karnataka OpenStreetMap snapshot pinned by the ride project. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [bundled derived world](../../public/ride/world-west.json) includes its provenance and covers only a pilot. No data providers are called in the browser.

```sh
python -m pip install osmium
python scripts/prepare-west-ride.py /path/to/pinned-karnataka.osm.pbf /tmp/west-raw.json
node scripts/build-west-ride.mjs /tmp/west-raw.json
node --test tests/ride/ride-west-world.test.mjs
```

The extractor requires SHA-256 `0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544` of the [OsmAnd Karnataka extract](https://builder.osmand.net/osm-extract/india_karnataka_asia/india_karnataka_asia.pbf). The publisher URL may rotate; a later download must not silently be accepted as the pinned snapshot. Source IDs, directed road segments and necessary tags are retained. Where distinct roads overlap on screen they are not joined by coordinate proximity. Unsupported and conditionally restricted surfaces are excluded from the navigation and ride meshes; game physics do not enforce real-world traffic law or signed turns.

## Limits

- Surface-only driving on the existing flat datum; flyovers, tunnels and rail offsets remain illustrative scenery. This does not reproduce local gradients or handle real turn restrictions, temporary closures or live traffic.
- New western scenery represents mapped **closed-way** footprints, not all building multipolygons. The central world retains its existing detailed building parts and landmark meshes. Tagged heights and materials are used when available; other heights and generic façades are reconstructed, not photogrammetry. See the [State Central Library exterior notes](../data/STATE-CENTRAL-LIBRARY.md).
- The pilot remains a bounded world: nearby building tiles stream, but the roads still load as one graph. Expand the same source-backed graph with streamed districts, check real junctions and grade-separated connectors, and distinguish mapped, modelled and missing exterior details per district before claiming wider coverage.

## Nearby exterior loading

The West ride starts from [a smaller base package](../../public/ride/world-west-stream.json) containing the complete road graph, original civic exteriors, signals and terrain polygons. It then requests the nearest versioned building tiles as the rider moves. Up to three tiles are fetched concurrently; distant requests are cancelled, and distant meshes are disposed. Geometry is assembled across frames. The same pre-generated canopy coordinates are retained throughout the ride; they were checked against the full footprint set before packing.

```sh
# After regenerating world-west.json, pack the publication artifacts:
node --import tsx scripts/pack-west-scenery.mjs
node --test tests/ride/ride-scenery-stream.test.mjs
```

The original complete West data is still available as a [fallback](https://namooru-rcb.vercel.app/play?world=west&scenery=full). Missing or delayed building tiles do not interrupt the bike, signs, or routes. Tiles stream **exteriors**, not the road network; this changes loading behavior, not the district boundary or the fidelity of the source buildings.
