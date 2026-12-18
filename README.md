**[Watch City Signal live](https://siddhubn.github.io/Bengaluru2077/)** · **[Open the interactive atlas](https://siddhubn.github.io/Bengaluru2077/?view=explore)**

# Bengaluru 2077 · City Signal

Watch Bengaluru assemble layer by layer in a nine-chapter, 125-second film rendered in your browser. Follow the streets of Whitefield and MG Road, look across the metro network and Ulsoor Lake, then approach a detailed exterior of Vidhana Soudha. Pause, scrub, or leave the film and explore the same map.

![Vidhana Soudha in the City Signal browser renderer](signal-vidhana-soudha.jpg)

- **Watch:** Play the film or jump to a chapter. **Frame** downloads an attributed PNG. Reduced-motion settings give you still chapters with no autoplay.
- **Explore:** Search 4,877 mapped places, inspect buildings, switch styles, measure distances or approximate areas, and share the current view. Architectural Scan adds fine footprint edges and procedural landmark detail.
- **Built on real geography:** Three.js, WebGL 2, custom GLSL and compressed OpenStreetMap data. The film does not play a video and uses no live map API.

[Scene gallery and technical notes](CITY-SIGNAL.md) · [Architecture and measurements](Atlas-report.md) · [Data provenance](Map-data.md)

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
    python3 verify-city-signal.py --url http://localhost:8000/
    python3 verify-atlas-browser.py --url http://localhost:8000/?view=explore
