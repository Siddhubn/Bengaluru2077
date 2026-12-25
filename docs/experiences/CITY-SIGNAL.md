# City Signal: design, scope and architecture

City Signal is a nine-chapter, 125-second real-time film played by the same Three.js / WebGL 2 application as the interactive atlas. No footage from the visual reference is shipped or used as a texture, background or experience output.

## Reference observations and adaptation

The 113.8-second Hyderabad reference was reviewed end-to-end, with frames sampled about every two seconds. Its key contrast was between dark, fine-edged area-wide architecture and brief bright moments at street, water and heritage level. It built rail and roads before raising buildings, used selective color to make transit legible, and kept data labels at the perimeter. The film climbed between districts, then spent time on low road positions and a sustained close architectural approach.

City Signal borrows that rhythm, not the reference's labels, cut sequence, assets or geography. Its signatures are a rail-first spatial acquisition, cool-grey real footprint edges, a narrow amber sweep, an MG Road camera bounded to a mapped centreline, restrained lake highlights, Kannada place labels and a domed Vidhana Soudha finale. A minimum-width transport pass keeps the metropolitan alignment readable at city scale.

## Delivered scenes

| Film time | Scene | Coverage and techniques |
|---|---|---|
| 0–8 s | Acquisition | Central Bengaluru, rail-first geographic reveal |
| 8–20 s | Reconstruction | Central street hierarchy, roofs, building rise and park/water polygons |
| 20–35 s | Innovation District | Whitefield, aerial approach and low built-volume shots |
| 35–46 s | Street-Level Bengaluru | MG Road, a source-constrained camera, synthetic lane markings, lights and traffic |
| 46–60 s | Metro X-Ray | MG Road corridor, world-space slice and illustrative train on a nearby mapped segment |
| 60–72 s | Connected Bengaluru | Metropolitan snapshot, named corridor colors and explicit snapshot-based line marking |
| 72–88 s | Lakes and Green Spaces | Ulsoor Lake, OSM shoreline, procedural ripple shading and map-constrained canopy |
| 88–110 s | Bengaluru Heritage | Original parametric Vidhana Soudha exterior: courtyards, stairs, columns, arches and domes |
| 110–125 s | Final City Reveal | Pullback from Vidhana Soudha to central Bengaluru |
 
The standalone atlas retains all 13 map windows from v1.0.0. Its Architectural Scan also shows an interpretive Lalbagh Glass House when the Lalbagh tile is loaded. Users can leave the film at any time and use the existing atlas search, modes, inspector, bookmark links, measurements and postcards.

## Runtime architecture

- **Timeline:** Arc-length Catmull–Rom camera paths, target-based quaternions and eased geographic transitions. A spatial building-bounds check avoids many incidental facade intersections. The street camera samples piecewise road geometry. The timeline uses the same sample function when playing or seeking, pauses for missing required tiles, and allows retry or a different chapter.
- **Geography:** The existing reproducible compressed, versioned tile pipeline serves the full film from GitHub Pages. Atlas tiles remain on demand; the film holds the adjacent chapters and the network overview while evicting unused detail. Worker-side projection and transfer buffers keep raw parsing and geometry generation off the render loop as much as possible. Data and run dates are in [Map-data.md](../data/Map-data.md).
- **Rendering:** Batched roof, wall, courtyard-edge and vertical-seam buffers. GLSL handles height reveal, survey palettes, projected floor and window patterns, atmospheric depth, local scan waves, clip planes, lake shading and optional grain. Geometry outline meshes are not drawn in legacy atlas styles. Scene-focused instancing adds street props and park canopy without individual draw calls per object.
- **Detail:** [Landmark documentation](../data/MODEL-SOURCES.md) distinguishes mapped outer rings from interpretive details. The station X-ray is not a surveyed station interior. The film's HUD reports actual camera coordinates, heading, height above the displayed plane, field of view and active geometry counts.
- **Access:** Keyboard-accessible chapter selection, pause/seek/restart, optional HUD and clean FX, and still chapter views when reduced motion is enabled. Unsupported WebGL falls back to mapped place search. No runtime geocoder, paid service, backend, API key or video playback.

## Data integrity and limits

The mapped geography is licensed under ODbL; attribution stays visible in the film and in postcard exports. Named rail alignments derive from the existing OSM snapshot. The color key identifies known corridors and does not assert that every segment is open. [BMRCL's current network overview](https://english.bmrc.co.in/about-us/) and [route map](https://english.bmrc.co.in/schematic-route-map/) document passenger services, including the portion of Pink Line in service at the time of review. Dashes combine construction/proposal source tags, named Phase 2A/2B ways and the Pink alignment north of the published Suddaguntepalya passenger terminus as of 18 Dec 2026. This is a documented snapshot, not a live service feed. All vehicle movement, foliage, road paint, scene lighting and elevation-dependent modeling are illustrative.

Scope is the nine authored scenes and existing Atlas coverage, not uniform high-detail metro coverage. The browser does not simulate pedestrians, traffic behavior, station interiors or all landmark architecture. There is no point-cloud survey, exploded landmark view, routing, or live transportation feed. English and source Kannada names are used where available; the whole UI is not translated. Comparison with the reference is aesthetic, not a claim of photorealism. Playback is intentionally silent.

## Browser capture gallery

These are frames from the running browser renderer, not mockups or reference-video stills. [Watch a short Vidhana Soudha excerpt](../../atlas/signal-clip.mp4), assembled from 42 successive browser captures. Its encode rate is not a measured real-time frame rate.

- [Landing](../../atlas/signal-title.jpg), [Acquisition](../../atlas/signal-acquisition.jpg), [Reconstruction](../../atlas/signal-reconstruction.jpg)
- [Whitefield](../../atlas/signal-whitefield.jpg), [MG Road](../../atlas/signal-mg-road.jpg), [Metro X-Ray](../../atlas/signal-metro-xray.jpg), [Metropolitan network](../../atlas/signal-network.jpg)
- [Ulsoor](../../atlas/signal-ulsoor.jpg), [Vidhana Soudha](../../atlas/signal-vidhana-soudha.jpg), [Final pullback](../../atlas/signal-final-reveal.jpg)
- [Lalbagh Glass House in the atlas](../../atlas/signal-glasshouse.jpg), [mobile chapter view](../../atlas/signal-mobile.jpg)

## Geometry and performance

Source records from the published tiles. Building records are candidates; the worker rejects invalid or degenerate polygons. Adjacent tiles can repeat an OSM way, so these are not unique citywide totals. The network column includes rail of more than one type, not only passenger metro.

| Detail tile | Tagged building records | Road ways | Rail ways |
|---|---:|---:|---:|
| Central | 6,723 | 1,065 | 20 |
| Whitefield | 11,538 | 1,478 | 108 |
| Ulsoor / MG Road | 6,385 | 848 | 10 |
| Lalbagh | 8,850 | 1,210 | 14 |
| Metropolitan overview | 0 | 9,052 | 1,780 |

The worker rendered 6,720 central building meshes as combined geometry. The dedicated city-scale view used 1,678 eligible metro path segments after excluding yard/siding/service track geometries. Vidhana Soudha has approximately 16,245 procedural model triangles; Lalbagh Glass House has approximately 542, excluding the base city mesh.

A headless Chromium SwiftShader run at a 1,140 × 740 CSS viewport reached its first populated central draw in roughly 2–3 seconds on the cloud test runner. A separate software-rendered 960 × 540 heritage playback sampled 1–7 FPS with three loaded tiles and reported 198,214 triangles and 19 draw calls. These are software fallback figures and are not hardware-accelerated performance claims. A hardware GPU, mobile battery use, and sustained native 30/60 FPS were not benchmarked.

The film and explorer application code is approximately 53 KB gzip; pinned Three.js and OrbitControls are approximately 178 KB gzip. The unchanged OSM windows occupy about 6.38 MB in individually compressed static files, plus a search/coverage index estimated at 169 KB gzip and optional elevation data. Images and the gallery are documentation assets, not runtime prerequisites.

## Verification

Run JavaScript checks and geography, timeline, metro, landmark and canopy unit tests with:

    npm run check
    npm test

With Python Playwright and Chromium installed, serve the `atlas/` directory with `python3 -m http.server 8000 --directory atlas` and run:

    python scripts/atlas/verify-city-signal.py --url http://localhost:8000/

On Linux with Mesa EGL available, `python scripts/atlas/verify-signal-glsl.py` also compiles and links both rendering paths against OpenGL ES 3. See [Atlas-report.md](../architecture/Atlas-report.md) for the baseline explorer architecture and previous-release benchmark.

The release-candidate Chromium run verified all nine chapters, seek and pause, restart, Escape to the explorer, PNG export, both landmarks through the explorer, a 390 px layout, reduced motion and the non-WebGL search fallback. The tested build and asset paths are identical to the static Pages root layout.
