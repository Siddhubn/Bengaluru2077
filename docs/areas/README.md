# Bengaluru area appearance inventory

**Scope:** Phase 1 for [#141](https://github.com/Siddhubn/namooru-RCB/issues/141), based on [v1.2.0 — Second Stable Game](https://github.com/Siddhubn/namooru-RCB/releases/tag/v1.2.0), commit `5b167829c0b79288f541dcea0fea37406ff0b05f`. Inventory verified 26 December 2026 (IST). This is a coverage crosswalk, not a 3D reconstruction, current photographic survey, or claim of exact as-built appearance.

## Complete mapped inventory

- 1,099 pinned place records: 1,098 locality nodes and Kodigehalli Gate (way 1273000956). Distinct source IDs are preserved even for repeated names.
- 369 final municipal wards: Central 63, East 50, North 72, South 72, West 112. 132 have a normalized matching in-ward anchor; 237 have independent residual ward scopes (including 51 with no named anchor).
- All 2,099 indexed 600 m road-tile bounding boxes intersect at least one ward. 793 contain a pinned anchor, 1,306 do not. A bounding-box intersection does not establish that an actual road or building is present, and a missing anchor does not mean scenery is missing.
- Three additional place nodes in the latest audited map extract, and 95 named place polygons: 51 match exactly one normalized-name node within 500 m of the polygon; 44 unmatched source objects have 43 separate scopes. BEML Layout 6th Stage relation 19971627 has way 38233405 as its sole outer member, so both are tracked in [#1487](https://github.com/Siddhubn/namooru-RCB/issues/1487).
- **1,382 individual issues** use `areas` and `enhancement`; one master tracker #141 is separate. Every individual issue is referenced by the crosswalk. Some scopes overlap spatially; they are not 1,382 mutually exclusive neighborhoods.

## Crosswalk files

| Corporation | Ward crosswalk |
| --- | --- |
| Central | [wards-central.json](wards-central.json) |
| East | [wards-east.json](wards-east.json) |
| North | [wards-north.json](wards-north.json) |
| South | [wards-south.json](wards-south.json) |
| West | [wards-west.json](wards-west.json) |

[Latest place map audit](places-latest.json) records the three newer nodes and all 95 polygon IDs, including node matches and the verified BEML outer-member alias. `scopeIssues` and `anchors[].issue` are actual GitHub issue numbers; open them via the repository's `/issues/<number>` route. Each ward row includes relevant indexed road-tile IDs, not road geometry. Coordinate fields use the existing ride projection in meters with origin 12.9716° N, 77.5946° E.

For name matching, the audit uses NFKD lowercasing, nonword removal, trailing "ward" removal, and normalization of "nagara" to "nagar" and "palya" to "palaya". This is only a comparison heuristic; official names are preserved. Name-matched wards are assigned to their matching in-ward anchor issue(s) for **residual road/block coverage**, not assumed complete. All existing anchor issues remain part of their ward's coverage. Overlapping wards, polygons and locality scopes must coordinate work to avoid duplicating changes.

## Source provenance

- [Pinned locality catalogue](../../src/ride/ride-area-data.json) and [road manifest](../../data/ride-city/manifest.json), 1 December 2026, relation 7902476 (boundary version 42), © OpenStreetMap contributors, ODbL 1.0. Road tiles are 600 m; the audited city relation area was approximately 719.112779 km².
- [OpenCity GBA ward delimitation](https://data.opencity.in/dataset/gba-wards-delimitation-2025), final November 2025 boundaries and December names, via [Bharatlas 369-ward CC0 snapshot](https://bharatlas.com/view/wards_bengaluru_gba) (26 May 2026). [GeoJSON](https://data.bharatlas.com/admin/wards-bengaluru-gba/wards_bengaluru_gba.a181f1d8.geojson), SHA-256 `53733db2674e9e1283dcc57172945b3b1963d2c25d84e57f571e49d3880af11e`. Ward union approximately 719.113089 km². Projected intersection was evaluated against the pinned city boundary and road tile bounding boxes. See [ward cross-check](https://github.com/Siddhubn/namooru-RCB/issues/141#issuecomment-8074532070).
- [Geofabrik Southern Zone OSM PBF](https://download.geofabrik.de/asia/india/southern-zone.html), replication **2026-12-24T21:21:14Z**, SHA-256 `cb9eaa55122b9dcb9cfcb9e16b932356125f2e26f7794b36ed6354e3e87ee765`, ODbL 1.0. All 1,098 previous locality nodes persisted without name/kind changes or >10 m moves. Polygon area values are audited overlap within the pinned boundary (not surveyed exact dimensions). [Latest map cross-check](https://github.com/Siddhubn/namooru-RCB/issues/141#issuecomment-8074654329). BEML membership additionally verified from [OSM relation API](https://api.openstreetmap.org/api/0.6/relation/19971627.json) on 26 Dec 2026.

## Area implementation acceptance

1. One retained `area/<scope-slug>-<source-ID>` branch at a time from the latest main, linked to its issue. Check neighboring and overlapping scopes before modeling; map the actual roads, footprints, and building/block coverage. For wards and polygons, prioritize unverified blocks rather than rebuilding the same area.
2. Collect legally usable, newest available, location- and capture-date-verified references for public-facing buildings, facades, roof profiles, street character, vegetation, and infrastructure. Record the URL, author, original capture date, license, coordinates/view orientation, feature evidence, and coverage gaps. Historical or missing imagery cannot justify claims about today's exact appearance; do not scrape restricted imagery or fabricate current details.
3. Use original efficient geometries/materials; preserve the application's control, physics, collision, road/grade/water, traffic, HUD and BMTC signage/data, sound, bike, streaming, and other experiences. Do not change unrelated runtime features.
4. Compare actual player-view screenshots and representative routes against references, including seams, road clearance and frame-time/streaming. Document missing evidence or inaccessible coverage explicitly. Verify focused regressions, full tests/typecheck/build, relevant browser testing, all hosted gates and Vercel. Merge only verified changes and record PR/commit links. Keep any incomplete issue open; exact visual fidelity requires actual evidence, not simply generic recognizable scenery.

This inventory covers the game's pinned Bengaluru geography plus the additional names found in the stated sources. It is not a claim that every colloquial name, building, or future extension of the city is represented. Any later source-verified omissions become tracked scopes.

## Reference-led increments

Source-backed partial scopes and their remaining evidence gaps: [Sadashivanagar](SADASHIVANAGAR.md), [Ashok Nagar](ASHOK_NAGAR.md), [Shanthala Nagar](SHANTHALA_NAGAR.md), [Sampangirama Nagar](SAMPANGIRAMA_NAGAR.md), [Vasanth Nagar](VASANTH_NAGAR.md), [Shanti Nagar](SHANTI_NAGAR.md), [Rajarajeshwari Nagar](RAJARAJESHWARI_NAGAR.md), [Hulimavu](HULIMAVU.md), and [Jayanagar 7th Block](JAYANAGAR_7TH_BLOCK.md).

## Verify the crosswalk

From the repository root run `node docs/areas/verify-inventory.mjs`. This offline verification confirms the pinned manifest and catalogue IDs, ward/tile crosswalk, and mapping-issue reconciliation. It is intentionally separate from runtime application code.
