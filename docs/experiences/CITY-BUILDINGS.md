# Bengaluru building inventory

[Open the citywide building explorer](https://namooru-rcb.vercel.app/buildings). This is separate from motorcycle navigation: the new coverage is visual/inspectable, not a citywide expansion of drivable roads.

The pinned run produced **742,491 mapped building outlines** and **404 distinct mapped building-part records**, indexed into **547** tiles. Only 689 records have usable explicit height tags; 12,610 are inferred from mapped floor counts, and the remainder use fallback heights. Forty-six equivalent records were deduplicated, and 203 boundary-crossing records required clipping. The thresholds and skipped invalid or degenerate geometry are recorded in the manifest.

## Exact coverage and provenance

- **Boundary**: OpenStreetMap [Bengaluru administrative relation 7902476, version 42](https://www.openstreetmap.org/relation/7902476/history/42), projected area **719.11 km²** in the pinned snapshot. This is the mapped city polygon, not the Bengaluru Urban district or a statement about current legal boundaries. The [GBA planning document](https://gba.karnataka.gov.in/csr/TENDER%20DOCUMENT_TOWNPLANNING.pdf#page=59) distinguishes the municipal area from the wider planning area.
- **Data**: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Uses the same [OsmAnd Karnataka source](https://builder.osmand.net/osm-extract/india_karnataka_asia/india_karnataka_asia.pbf) SHA-256 `0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544` as the original ride project (December 1, 2026). The provider URL can rotate.
- **Batch rules**: visit source building and building-part polygons, including multipolygons and holes. Keep areas whose representative point falls inside the city boundary; clip straddling polygons to the boundary. Exclude non-building values such as planned, demolished, and building=no. Identical outer outlines in the same category are deduplicated, preferring relations when a closed way and multipolygon duplicate one another. An ID can appear more than once where it represents disconnected polygons. Counts are area records, not a physical census.
- **Rendering**: stream nearby grid cells in 3D. Select a building to see its source ID, height basis and available tags. Documented roof geometry uses supported mapped shapes; ordinary façades and any untagged height are approximations. No street photos, building interiors, or external map provider are used.

Both 3D and 2D select indexed tiles intersecting the current viewport, including a conservative edge margin for footprints crossing their owner tile. Detail is bounded to 12 tiles and three concurrent requests. A larger view displays the rendered/eligible tile count and an explicit partial-coverage notice; views beyond 7,200m vertical span or with more than 48 relevant tiles use the overview until zoomed in. Resizing recalculates the selection, so a gap in a partial view is not evidence of missing source buildings.

## Reproduce and verify

```sh
python -m pip install osmium==4.4.0 shapely==2.2.0
python scripts/pack-city-buildings.py /path/to/sha-verified-karnataka.pbf
node --test tests/buildings/city-buildings.test.mjs
```

The manifest is in [data/city-buildings/manifest.json](../../data/city-buildings/manifest.json); the gzip shards alongside it contain the complete published derived set. The same data is browsable through `/api/buildings` and `/api/buildings?tile=X_Z`. Batches are bounded at runtime; the browser does not download the entire city at startup. Running the packer again against a newer snapshot requires explicitly verifying the revised source and boundary and rebuilding the whole manifest.
