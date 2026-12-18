# Bengaluru 2077

**[Open the live 3D demo](https://siddhubn.github.io/Bengaluru2077/)**

Explore central Bengaluru as a neon 3D city. Three.js renders buildings extruded from OpenStreetMap footprints, with WebGL 2, custom GLSL building materials, and bloom. Switch between Cyberpunk, Hologram, Metro, and Density, or start the guided fly-through.

## Run locally

```sh
python3 -m http.server 8000
```

Open [localhost:8000](http://localhost:8000/). Use a browser with WebGL 2. The app has no backend or API keys. It loads pinned Three.js modules from jsDelivr; map geometry is served from this repository.

## Controls

- Drag to orbit, scroll or pinch to zoom, and right-drag to pan.
- Use the four view buttons to change the shader and map emphasis.
- Toggle **Fly Through** to orbit the city automatically. Press **Esc** to stop.
- **Reload Map** reloads the bundled data without changing the current mode.

## Map data

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The bundled `bengaluru-osm.json` data is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It is a central Bengaluru snapshot, not a real-time feed; buildings with missing height tags are estimated, Density shows footprint concentration, and Metro shows mapped railway geometry, not train positions.

To regenerate the snapshot, download OpenStreetMap API 0.6 map XML for the four adjacent tiles whose edges are latitudes **12.960, 12.972, 12.984** and longitudes **77.582, 77.595, 77.608**, then run:

```sh
python3 prepare-map.py tile-*.osm --date YYYY-MM-DD
```

GitHub Pages publishes the repository root from `main`.
