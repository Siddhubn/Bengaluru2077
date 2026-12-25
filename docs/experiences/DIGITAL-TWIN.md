# namooru-RCB · Digital twin field notes

**[Open the explorer](https://siddhubn.github.io/namooru-RCB/atlas/?view=explore)** · **[Watch City Signal](https://siddhubn.github.io/namooru-RCB/atlas/)** · [Previous release: v1.1.0](https://github.com/Siddhubn/namooru-RCB/releases/tag/v1.1.0)

## What is implemented

| Tool | What its output means |
|---|---|
| Geographic foundation | Shared metric frame for film and explorer, OSM rings and courtyards, continuous transport strips, and relative vertical handling of tagged crossings. A valid tagged width takes precedence; the other widths are estimated. |
| Architectural confidence | The inspector and solid-mode colour overlay distinguish a sourced height tag, a derivation from tagged floors and a footprint/type estimate. Sourced does not mean surveyed. Roof and façade reconstructions are representative. |
| Navigation | Orbit, orthographic north-up map, drone and model-ground street navigation. Use WASD or arrow keys on the focused map (or on-screen arrows), and Q/E for drone altitude. North-up map and orbit arrow keys pan and +/− zoom. Street obstacle checks use approximate bounds of loaded buildings. |
| Share and export | The URL captures centre, heading, tilt, perspective distance, navigation mode, field of view, speed and visible layers. Postcards carry OSM attribution. Measurements and concepts export as separate GeoJSON files. |
| Measure and discover | Up to 48 points; approximate spherical distance, polygon area, bearing and optional coarse DSM differences. Find indexed OSM amenities within a chosen straight-line radius, not walkable coverage. |
| Compare two sectors | A worker derives clipped road lengths, mapped density, height-source categories, mapped rail and polygon sums. Windows can overlap. Polygon sums and amenity counts are not population or service-coverage metrics. |
| Scenario sketch | Hypothetical corridors, parks or stations with an existing-map toggle, reversible edits, bounded GeoJSON import and export. Factual geometry stays unchanged. |
| Conditions | Asia/Kolkata clock, optional approximate sun position, and on-demand Open-Meteo model conditions for central Bengaluru with source, timestamp, age and failure status. No mandatory live call. |
| Film | All nine City Signal chapters share the enhanced geometry and retain play, seek, pause, HUD, PNG and explorer handoff. An excerpt is available by explicit fallback link, never fetched automatically. |

## Coverage and accuracy

The explorer’s coverage panel plots **13 detailed data windows** and shows loaded ones separately. A generalized transport/water/land-use overview and **4,877 indexed places** extend beyond these windows. The archived OSM extracts are from 1 and 18 December 2026. An offline exact-geometry join adds missing tags to **13,987 already mapped ways**, not new geometry. Distances here are analysis aids, not survey or routing outputs.

Representative clipped window results:

| OSM window | Area | Mapped buildings | Road centreline | Tagged height / from floors / estimated |
|---|---:|---:|---:|---:|
| Central Bengaluru | 7.52 km² | 6,606 | 116.06 km | 43 / 421 / 6,142 |
| Whitefield | 14.94 km² | 11,465 | 196.71 km | 82 / 548 / 10,835 |

[Source and build pipeline](../data/Map-data.md) · [Geometry, tag matching and height provenance](../data/TWIN-GEOMETRY.md) · [Surface provenance](../data/SURFACE-ELEVATION.md) · [Original City Signal gallery](CITY-SIGNAL.md)

- **Static factual source:** OpenStreetMap contributors, ODbL 1.0. Layer and alignment tags are incomplete. No overlapping footprint dataset was merged.
- **Derived / estimated:** Coordinates and approximate distances use a common regional projection or spherical calculations. Estimated bridge and rail heights are not engineering clearances. The [Copernicus surface model](https://registry.opendata.aws/copernicus-dem/) includes buildings and vegetation. It remains shading, contours and inspection rather than ground deformation.
- **Model feed, not live sensors:** [Open-Meteo API](https://open-meteo.com/en/docs), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [non-commercial terms](https://open-meteo.com/en/terms). A fixed central Bengaluru grid point is requested only after a click. A local cooldown limits refetching. Daylight uses approximate [NOAA solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF).
- **Illustrative / hypothetical:** Moving film vehicles and trains, scene effects, landmark models and user concepts are not measurements.
- **Unavailable / deferred:** Citywide surveyed heights and terrain foundations, full building-part and landmark coverage, photogrammetry/satellite layers, historical change, routable walking/driving/rail, verified live vehicle or air-quality feeds, and predictive simulation. The next data priority is a licensed bare-earth model and topology-preserving expansion of the mapped windows.

## Reproduce the checks

Serve the `atlas/` directory over HTTP (no build step). Run the npm syntax and test commands, the EGL shader verifier, and both browser verifiers listed in the README. The digital twin browser test uses a deterministic forecast fixture; a production-origin CORS request tests the actual service separately. The scripts/atlas/compare-digital-twin.py script renders matched viewpoints from two served checkouts and writes raw telemetry.

## Browser evidence

![MG Road before and after, height provenance map, and hypothetical park overlay](../../atlas/digital-twin-preview.jpg)

Top: City Signal’s MG Road shot at 0:44 before (left) and after (right). Bottom: mapped height provenance (left) and a hypothetical park overlay (right). These are actual Chromium/WebGL frames, not design mockups.

- 31 automated tests cover the shipped tiles, coordinate distances and winding, courtyards, height and road tags, scenario validation, share-state, forecast caching, and the existing film timeline.
- City Signal regression includes all nine chapters, playback, pause, seeking, restart, landscape and mobile layout, attributed PNG and no-WebGL search.
- Explorer regression includes real orthographic rendering, layer/share restoration, drone and street controls, measurements and GeoJSON, sector comparison, scenario history, opt-in model conditions and lazy media fallback.
- Main map windows: 6,384,531 bytes compressed and 46,704,102 bytes decoded. Supplemental OSM tags: 285,813 compressed bytes. Map index: 1,025,120 bytes raw. The non-vendor HTML/CSS/JS footprint went from 52,807 to 78,180 bytes in a reproducible per-file gzip size estimate. All Three.js vendor and film media files remain unchanged.

[Matched before/after gallery (11 viewpoints)](../../atlas/digital-twin-comparison.jpg) · [18-second real browser recording](https://siddhubn.github.io/namooru-RCB/atlas/digital-twin-demo.mp4)

The gallery pairs the same coordinates, camera, time of day and style in each build. The surface panel is the coarse Copernicus DSM, not a reconstructed ground mesh. The low-angle road panel is not photographic Street View.

| Matched view | v1.1.0 | Digital twin |
|---|---:|---:|
| Metro overview | 374,400 triangles / 20 draws | 374,650 triangles / 20 draws |
| Central Reality | 154,369 triangles / 10 draws | 154,395 triangles / 10 draws |

Matched frames used Chromium 131 / ANGLE SwiftShader (software WebGL 2), 1140×740 CSS px, DPR 1, Auto, reduced motion, AMD EPYC 7763 cloud host. Representative first meaningful frames in the matched sequence: 6.22 s / 5.37 s for metro and 6.65 s / 5.65 s for Central (before/after). These are measured session samples under variable CPU contention, not a speed-up promise. Idle frame counters fall to zero by design; neither native RTX 3050 frame rates, browser-wide frame stability, nor GPU memory were measured.

## Navigation performance follow-up

Cross-city selections now move the camera immediately instead of playing a long flyover. Detailed data is fetched and processed in a worker. Previously visited tiles stay in a bounded memory cache, and the worker stores compressed source files rather than inflated map objects. The initial place manifest is 26,999 bytes, down from 1,025,120 bytes (97% smaller); the full text index follows separately. The map uses lighter source-derived roofs at a distance and restores full mesh detail up close. High/Ultra keep a higher raster budget and enable antialiasing after reload; Auto prioritizes interaction.

| First building mesh drawn after selecting a place | Before | After |
|---|---:|---:|
| Whitefield | 1.73 s | 1.06 s |
| Electronic City | 1.56 s | 0.57 s |
| Airport | 0.88 s | 0.07 s |
| Manyata | 3.76 s | 1.70 s |
| Return to already-loaded Whitefield | 896 ms | 11 ms |

Each is a median of three fresh browser contexts on a local HTTP mirror using Chromium 140/SwiftShader, 1080×720, DPR 1, Reality mode and Auto. The test measures the first matching building mesh submitted for drawing, not physical display latency. It does not predict native-GPU frame rates or CDN latency. Cold startup was not reliably faster (2.00 s vs 2.20 s to the first frame in these samples); the gains here are for navigation after the app opens. Reproduce with **scripts/atlas/benchmark-navigation.py** against a checkout of each version.
