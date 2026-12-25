# namooru-RCB: architecture and verification

## Design

1. **Host:** ESM, CSS and static data hosted at the existing GitHub Pages project path. All app URLs are relative. Three.js r170 and OrbitControls are self-hosted, with the MIT notice in THREE-LICENSE.txt.
2. **Map:** atlas-data.json indexes detail windows, a generalized network and named places. The request manager cancels obsolete requests and caches finalized source JSON by snapshot in IndexedDB. Tile failures leave loaded data on screen. The original Central Bengaluru snapshot is retained as the manifest-failure fallback.
3. **Worker:** geometry-worker.js converts WGS84 coordinates to a local metric plane and triangulates/extrudes real closed footprints. It packs geometry and feature IDs into transferable typed arrays, with one mesh per rendered layer per tile. Picking reads that feature ID from the intersected triangle.
4. **Shading:** shaders.js contains shared uniform-driven city shaders. surface.json is an independent digital surface grid sampled by Natural and Blueprint. It supplies shade and contours, not deformed ground coordinates.
5. **Interaction:** main.js owns camera easing, progressive loading, tours and tool state. URL parameters hold camera focus, orientation, distance, mode and time. Keyboard focus, reduced motion and non-WebGL search are supported.
6. **Measures:** Distance uses a spherical great-circle approximation. Area uses the local metric plane and straight polygon edges. Density shows loaded footprint counts per approximate 150 m cell, not population, traffic or a guaranteed complete census. Rail line pulses are an effect, not vehicle tracks or service status.

## Practical limits

The citywide network is deliberately generalized and there are gaps between detailed areas. The project does not model cadastral rights, routing, mobility predictions, terrain deformation or architectural reconstructions. Weather and rail service are not live. GPU speed, DPR, network transfer and mobile thermals vary. The atlas has no server secret, analytics service, external tile dependency or user data backend.

## Asset measurements

Gzip estimates are per-file gzip level 9 (not a browser transfer measurement). Map tiles are shipped as explicit gzip assets and unpacked with the browser’s DecompressionStream.

| Asset group | Uncompressed bytes | gzip bytes |
|---|---:|---:|
| App HTML/CSS/JS | 76,053 | 26,638 |
| Three.js and OrbitControls | 723,782 | 177,670 |
| OSM map and search index | 47,729,222 | 6,553,541 |
| Initial central tile and search index | 3,602,697 | 548,836 |
| Overview (loaded after central) | 3,082,157 | 476,568 |
| Optional surface grid | 82,410 | 20,001 |

## Browser baseline

Playwright headless Chromium with software WebGL (SwiftShader), 1,200 × 820 CSS viewport, reduced motion, localhost under the production subpath. A cold run issued the first populated city draw in about **4.3 seconds**. With central detail and the network overview loaded, the renderer reported **154,369 triangles in 10 draw calls**. The timing is not an internet latency measurement. Native GPU frame rate, phone thermals and memory have not been benchmarked; reduced-motion idle frames make steady-state FPS from this run unrepresentative.

## Verification completed

- Static syntax checks and three geography tests passed: projection, distance/area and height provenance.
- The OSM export validator passed for index links, coverage, geometry, source IDs and omission of OSM editor/account fields. The Copernicus surface grid is separately attributed.
- Chromium software WebGL passed the map startup, all ten mode controls, source-backed map picking, orbit and zoom, search, area/distance tool, cinematic tour start/stop, attributed PNG download, URL state restoration and IndexedDB reuse.
- The app kept central geometry on screen when the overview request returned HTTP 503, and Retry restored it. A 390 px viewport fit without horizontal overflow. With WebGL disabled, the application displayed its fallback and retained place search.
- Captures: [After Dark](../../atlas/atlas-after-dark.jpg), [Natural](../../atlas/atlas-natural.jpg), [390 px mobile](../../atlas/atlas-mobile.jpg).

The app is deliberately build-free. GitHub Pages serves the same relative ESM, CSS and map assets tested under the project subpath.
