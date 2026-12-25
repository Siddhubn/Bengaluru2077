# namooru-RCB geometry and confidence

## Coordinate and vertical model

OSM vectors retain their WGS84 coordinates and IDs. The renderer uses one Bengaluru-centred metric frame: east is +X, north is −Z and up is +Y. It shares the same frame with the film, labels, landmarks and picked objects. Compared with spherical great-circle lengths, local projected lengths differ by less than 0.12% in tests of the current overview bounding edges and diagonal. This is a regional approximation, not cadastral or survey accuracy. Routes are not inferred from strip intersections.

Bridge, tunnel and layer tags control relative separation. The displayed deck offsets (4.5 m for the first layer above or below, 1.7 m per further ordering tier) are estimated, not measured clearances. OSM layer values describe stacking, not integer floor heights. Plan overlays in technical and film views project tunnels back to the surface as dashed lines. This is a legibility aid, not a surveyed tunnel model. Across independent ways, joins and lane merges remain approximate; untagged vertical alignments cannot be recovered from the released map.

The optional Copernicus grid is a coarse **surface model**, not a local bare-earth model. No DSM sample is silently used to raise individual road decks, buildings or lake surfaces. See [surface provenance and attribution](SURFACE-ELEVATION.md).

## What the mesh represents

- Road and rail strips join at shared metric corners, avoiding the gaps of disconnected segment quads. Width uses an OSM width tag when valid, then a lane-based estimate, then a documented class default (e.g. 14 m motorway, 10 m primary, 5 m residential, 1.6 m footway). Dashed centre lines and other shader details are illustrative, not actual mapped lane markings.
- Building footprints and already exported courtyard rings remain the geometry source. Identical copies of a footprint for the same way or relation within a tile are skipped; distinct nearby OSM objects remain distinct.
- Tagged heights are mapped source values, **not field-verified values**. Level-derived heights use typical floors (3.1 m default, 3.5 m office/commercial, 3.6 m retail, 4.4 m industrial/warehouse). Missing values use conservative per-class defaults. The visual height limit is 350 m. Implausible or unsupported formats are not silently interpreted as precise measurements.
- Supported tagged roof family enables restrained reconstruction: gabled and hipped roofs on near-rectangles; pyramidal roofs on small convex outlines. Holed/concave or explicitly oriented polygons and complex unmodelled roof families are retained as flat shells. Roof rise uses a valid OSM roof-height tag if present; otherwise it is an explicit conservative estimate capped at 2.5 m and 23% of the wall-to-ridge height. Decorative façades are generated, not surveyed. Standalone parts are not extracted without reconciling parent shells in the data pipeline.
- The confidence view is a categorical provenance aid: mint means a valid OSM height tag (sourced, not necessarily surveyed), blue means a calculation from tagged floors (derived), amber means a class and footprint estimate. It is not a numerical accuracy score.

Run `node --test tests/atlas/geo-geometry.test.mjs` to validate real shipped tiles plus synthetic edge cases for the horizontal coordinate frame, unit parsing, corridor joins and levels, projected footprints, courtyards, roofs, and feature identifiers. `python scripts/atlas/verify-signal-glsl.py` compiles and links the real shaders with EGL and OpenGL ES 3.

## Same-snapshot tag enrichment

`osm-way-tags.json.gz` is a separate compressed sidecar (285,813 bytes) from the exact checksum-verified [2026-12-01 OsmAnd Karnataka extract](https://builder.osmand.net/osm-extract/india_karnataka_asia/). Map data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The export enriches 13,987 previously retained ways with 5,893 `lanes`, 164 `width`, 1,825 `layer`, 541 `roof:shape` and other tags. These are tag counts, not coverage or validation claims. No `roof:height` tags met the join criteria, so current rendered roof rises are illustrative estimates.

The build matches by OSM way ID, six-decimal geometry endpoints and primary road/rail/building classifications. Browser joining rechecks those conditions, never replaces primary attributes, and falls back to the prior vectors and estimated styling when the sidecar is unavailable. No PBF, editor data, or new map coverage is shipped. To rebuild from the documented source with pinned `osmium==4.3.1`:

```sh
python scripts/atlas/enrich-osm-geometry.py /path/to/checksum-verified-karnataka.pbf
```
