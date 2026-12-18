**[Explore Bengaluru 2077 live](https://siddhubn.github.io/Bengaluru2077/)**

# Bengaluru 2077 · City Atlas

Explore Bengaluru’s real street grid, buildings, metro corridors, lakes and parks in a real-time 3D atlas. Switch from geographic colors to a neon night view, inspect mapped features, or follow a landmark tour.

- **Compare views:** Ten styles include Reality, After Dark, Hologram, Metro, Green City and Density. City Awakens and Urban Pulse animate the map, not a video.
- **Find places:** Search mapped landmarks and stations by source labels, including Kannada where available. Inspect building tags and measure straight-line distances or approximate areas.
- **Keep the view:** Share the camera and mode in a link, or download an attributed PNG postcard. Natural and Blueprint can show surface relief from Copernicus DEM.

![The interactive atlas in After Dark mode](atlas-after-dark.jpg)

[See the Natural view with Copernicus surface shading](atlas-natural.jpg).

## Run it

    python3 -m http.server 8000

Open [localhost:8000](http://localhost:8000/) with WebGL 2. Drag to orbit, right-drag to pan, and scroll or pinch to zoom. Focus the map to use the arrow keys; **Ctrl/Cmd + K** opens search. Press **Escape** to stop a tour or skip the intro. If WebGL is unavailable, place search and source links still work.

No API keys, backend, package installation or build step are required to serve the site. GitHub Pages automatically publishes the repository root from main.

## How it works

Three.js r170 batches OpenStreetMap geometry into WebGL 2 meshes. A module worker projects coordinates and triangulates buildings. Custom GLSL handles lighting, rail and road accents, radar, elevation shading and density. The app progressively loads detail windows, caches data in IndexedDB, and releases inactive geometry. A generalized network connects the windows without downloading the entire raw map.

## Data and limits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Elevation attribution appears in elevation views and their exported postcards. See [data provenance and rebuild instructions](Map-data.md) and [architecture and measurements](Atlas-report.md).

This is a **dated snapshot**, not a navigable street-level replica or live traffic, train or satellite feed. Full 3D detail is limited to published windows. Some footprints and building heights are missing; the inspector distinguishes tagged heights from estimates. Surface elevations are coarse DSM values, not ground-survey measurements.

## Verify

    npm run check
    npm test
    python3 -m pip install playwright
    python3 -m playwright install chromium
    python3 verify-atlas-browser.py --url http://localhost:8000/
