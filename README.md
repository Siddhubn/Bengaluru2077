# namooru-RCB

**[Project showcase](https://siddhubn.github.io/namooru-RCB/)** · [Public Atlas and City Signal preview](https://siddhubn.github.io/namooru-RCB/atlas/)

**[Play the motorcycle simulator](https://namooru-rcb.vercel.app/play)** · [namooru-RCB home](https://namooru-rcb.vercel.app/)

**[Watch City Signal live](https://namooru-rcb.vercel.app/cinematic)** · **[Open the interactive atlas](https://namooru-rcb.vercel.app/explore)**

**Bengaluru city free ride:** [Play](https://namooru-rcb.vercel.app/play) with streamed mapped buildings, rideable open ground, local-time lighting, simulated traffic, flyovers and 67 underpass starting points. See [coverage and limitations](docs/experiences/CITY-RIDE.md).

**BMTC street scene:** [Start near the mapped Hudson Circle stop](https://namooru-rcb.vercel.app/play?start=hudson-bmtc) with **Street life** enabled. Bus stops use OpenStreetMap coordinates. Near compatible curbs, simulated buses open their left doors and people get on and off. This is not a live BMTC schedule. See the [data coverage](docs/data/BMTC-DATA.md) and [vehicle references](docs/data/VEHICLE-ART.md).

**Street infrastructure:** Ride past the [Orion Mall skywalk](https://namooru-rcb.vercel.app/play?start=orion-skywalk), over [mapped humps on Convent Road](https://namooru-rcb.vercel.app/play?start=convent-humps), or beside [Indiranagar Metro](https://namooru-rcb.vercel.app/play?start=indiranagar-metro). See the evidence and limits for [skywalks](docs/data/SKYWALK-SOURCES.md), [speed humps](docs/data/SPEED-HUMPS.md), and [station exteriors](docs/data/METRO-STATION-EXTERIORS.md).

**New grade connections:** [Silk Board ramp D](https://namooru-rcb.vercel.app/play?start=grade-1254771465), [Windsor Manor Bridge ramp](https://namooru-rcb.vercel.app/play?start=grade-148319052) and [Jayadeva underpass](https://namooru-rcb.vercel.app/play?start=grade-40692574). See the [Silk Board corridor](docs/SILK-BOARD-RIDE-CORRIDOR.md), [Windsor reconstruction](docs/WINDSOR-BRIDGE.md) and [underpass gap review](docs/UNDERPASS-GAP-REVIEW.md) for source evidence, tested routes and remaining limits.

**Western ride pilot:** [Ride toward Majestic](https://namooru-rcb.vercel.app/play?world=west) or choose **Majestic routes** in the controls. See the [coverage, routing rules and limits](docs/experiences/WEST-RIDE.md).

**Citywide building index:** [Explore mapped buildings across Bengaluru](https://namooru-rcb.vercel.app/buildings). Bound to the mapped municipal area; this does not expand the driveable roads. See the [inventory and reproducibility notes](docs/experiences/CITY-BUILDINGS.md).

For source, architecture, verification and reproduction notes, see the [documentation index](docs/README.md).

## Motorcycle free ride

The Next.js application adds a guest motorcycle ride while preserving the original Digital Twin Explorer and nine-chapter City Signal film. The [GitHub Pages demo](https://siddhubn.github.io/namooru-RCB/atlas/) still serves the atlas and film. It does not serve the Next.js rider.

```sh
npm ci
npm run dev
```

Open `http://localhost:3000/play` for the city ride, or add `?world=central` for the original central pilot. Use **W** to accelerate and **S** to brake (hold after stopping to reverse), **A / D** to steer, **C** to change camera, **R** to recover in place, **M** to toggle the map, **H** for the horn when ride sound is enabled, and **Esc** to pause. Phones and tablets switch to two-thumb touch controls automatically. Hold **Brake / Reverse** after stopping to back up. On hybrid devices, switch inputs yourself in **Ride menu → Setup → Controls** on compact screens, or **Setup → Controls** on desktop. The compact ride starts with the map and secondary controls tucked into **Ride menu**. On phones and tablets, play in landscape. Rotating to portrait pauses the ride; turn back to resume at the same spot. Use **Find a place**, then press Enter or tap a result to move to an available start. Setup offers four handling presets, three rendering scales, Live Bengaluru time and weather, manual lighting or wet presets, and optional ride sound.

### Install the web app

Open the [private Vercel game](https://namooru-rcb.vercel.app/play) and use **Install game** (the download icon on a phone). A brief install suggestion appears on supported game visits, disappears when installed, and can be dismissed. The atlas and film do not advertise installation. On Android, Chrome also offers **Install app** or **Add to home screen**. On iPhone or iPad, open it in Safari and use **Share → Add to Home Screen → Open as Web App**, where available. Chrome and Edge can also install it on desktop; Safari on supported Macs offers File → Add to Dock. Browser support determines whether a native install or home-screen shortcut is available. Launching the app opens the ride directly. Installation does not bypass the passcode or make it playable offline; the game and maps are not cached by the install worker. Installed players can opt in to occasional **Notifications** for suggested places to ride, even when the game is closed. Reminders begin after three inactive days, are limited to one weekly and two until the next visit, and can be turned off from the game. The service never collects GPS and expires inactive subscriptions after 90 days. During an open ride, recently visited areas reuse decoded tiles from memory instead of fetching them again. A reload, closing the app, or going beyond the memory limit can require loading an area again.

The default ride streams mapped roads, buildings and selected grade-separated links within Bengaluru. See [city coverage and limitations](docs/experiences/CITY-RIDE.md). The original central pilot uses a flat datum; traffic in all modes is simulated, not live. No map-provider keys or guest account are required. See [data and coverage](docs/data/DATA_SOURCES.md), [physics](docs/experiences/PHYSICS.md), [architecture](docs/architecture/ARCHITECTURE.md), [testing and performance](docs/architecture/PERFORMANCE.md), and [remaining work](docs/architecture/STATUS.md).

Run `npm test`, `npm run typecheck` and `npm run build` before deployment. Node.js 24 was used for verification. Vercel tracks `main`: feature branches generate previews and merges to `main` generate production builds. The static demo remains on GitHub Pages at `/atlas/`.


## City Signal

Watch Bengaluru assemble layer by layer in a nine-chapter, 125-second film rendered in your browser. Follow the streets of Whitefield and MG Road, look across the metro network and Ulsoor Lake, then approach a detailed exterior of Vidhana Soudha. Pause, scrub, or leave the film and explore the same map.

![Vidhana Soudha in the City Signal browser renderer](atlas/signal-vidhana-soudha.jpg)

- **Watch:** Play the film or jump to a chapter. **Frame** downloads an attributed PNG. Reduced-motion settings give you still chapters with no autoplay.
- **Explore:** Orbit, fly a drone camera, walk a rendered street reconstruction, or switch to a north-up orthographic map. Search 4,877 indexed places and coordinates. Share the camera, view and visible layers.
- **Inspect and measure:** Check OSM IDs and height provenance, measure a path or polygon and export GeoJSON. Compare two mapped sectors or find indexed amenities within a straight-line radius.
- **Try a concept:** Draw hypothetical corridors, stations and parks over an unchanged source map. Toggle, undo, redo, and import or export the overlay.
- **Bengaluru now:** Match local daylight or request an attributed Open-Meteo forecast-model sample. Neither is a live traffic or train feed.
- **Built on real geography:** Three.js, WebGL 2, custom GLSL and compressed OpenStreetMap data. The film does not play a video and uses no live map API.

[Scene gallery and technical notes](docs/experiences/CITY-SIGNAL.md) · [Digital twin coverage and validation](docs/experiences/DIGITAL-TWIN.md) · [Architecture](docs/architecture/Atlas-report.md) · [Data provenance](docs/data/Map-data.md)

## Run it

    python3 -m http.server 8000 --directory atlas

Open [localhost:8000](http://localhost:8000/) with WebGL 2. Drag to orbit, right-drag to pan, and scroll or pinch to zoom. Focus the map to use the arrow keys; **Ctrl/Cmd + K** opens search. Press **Escape** to stop a tour or skip the intro. If WebGL is unavailable, place search, sector comparison, source links and a film excerpt are still available.

No API keys, backend, package installation or build step are required to serve the site. GitHub Pages publishes the repository root from main: the project showcase is at `/`, and the public atlas and film are at `/atlas/`. Existing root shared-view links are redirected to the new path; showcase anchors and ordinary tracking links stay on the showcase.

## How it works

Three.js r170 batches OpenStreetMap geometry into WebGL 2 meshes with continuous road and rail strips and relative bridge/tunnel separation. A module worker projects coordinates and triangulates buildings. Custom GLSL handles lighting, rail and road accents, radar, elevation shading and density. The app progressively loads detail windows, caches data in IndexedDB, and releases inactive geometry. A generalized network connects the windows without downloading the entire raw map.

## Data and limits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Elevation attribution appears in elevation views and their exported postcards. See [data provenance and rebuild instructions](docs/data/Map-data.md) and [architecture and measurements](docs/architecture/Atlas-report.md).

This is a **dated snapshot**, not a navigable street-level replica or live traffic, train or satellite feed. Full 3D detail is limited to published windows. Some footprints and building heights are missing; the inspector distinguishes tagged heights from estimates. Surface elevations are coarse DSM values, not ground-survey measurements.

## Verify

    npm run check
    npm test
    python3 -m pip install playwright
    python3 -m playwright install chromium
    python3 scripts/atlas/verify-city-signal.py --url http://localhost:8000/
    python3 scripts/atlas/verify-digital-twin.py --url http://localhost:8000/
    python3 scripts/atlas/verify-atlas-browser.py --url http://localhost:8000/?view=explore

## Hosted access

The Vercel deployment can be entered only through the server-side passcode page. Every fresh browser navigation (including a direct ride link or reload) requires the passcode. Normal in-app navigation and map requests in an active visit do not. The passcode is not restricted to digits; the sign-in field supports ordinary password entry, including letters and symbols. The code itself is not stored in this repository. Production uses a salted verifier and independent cookie signing key from sensitive environment variables; missing production configuration fails closed. The Vercel Firewall rate-limits sign-in submissions. Local development using \`npm run dev\` remains open unless access is explicitly configured. Static GitHub Pages, if enabled separately, is not protected by Vercel.
