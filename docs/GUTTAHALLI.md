# Guttahalli street-level scenery

Visual improvements follow the existing mapped Palace Guttahalli Main Road (2nd Main Road), Vinayaka Circle, Nagappa Street, Vyalikaval Main Road, Dattatreya Temple Street and the adjoining Lower Palace Orchard/Sankey Road corridor. The Guttahalli quarter, Lower Palace Orchard and Vyalikaval are distinct OSM locality anchors. The previous Palace Grounds exterior remains in place.

## Evidence and limits

- Map source: the pinned 1 December 2026 Karnataka OpenStreetMap extract (SHA-256 `0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544`). The named quarter is [461755005](https://www.openstreetmap.org/node/461755005), Lower Palace Orchard [568282200](https://www.openstreetmap.org/node/568282200), Vyalikaval [3422921187](https://www.openstreetmap.org/node/3422921187). The named Vinayaka Circle [1461979689](https://www.openstreetmap.org/way/1461979689) is a junction polygon, not a surveyed raised island; no new traffic island or road geometry is invented. Dattatreya Temple [1340207896](https://www.openstreetmap.org/way/1340207896) is a religious site polygon, not an exact building survey.
- [Guttahalli Main Road, 9 October 2025](https://commons.wikimedia.org/wiki/File:Guttahalli_Main_Road,_Bangalore_(2025).jpg), Gpkp, CC BY-SA 4.0, documents the leafy character, low walls and varied street frontage near Mekhri Circle at 13.005765 N, 77.580181 E. [Street scene, 16 November 2010](https://commons.wikimedia.org/wiki/File:Street_scene_on_Guttahalli_Main_Road_-_panoramio.jpg), Eric Phelps, CC BY 3.0, provides historical context for the smaller pastel low-rise frontage. No present-day storefront identity is inferred from the historical photograph and no source image is bundled.
- [BBMP engineering ward road history](https://data-opencity.sgp1.cdn.digitaloceanspaces.com/Documents/Recent/Bengaluru-BBMP-Road-History-Ward-64.pdf#page=9) identifies 2nd Main Road and Vinayaka Circle; [Dattatreya Temple road/footpath work](https://data-opencity.sgp1.cdn.digitaloceanspaces.com/Documents/Recent/Bengaluru-BBMP-Road-History-Ward-64.pdf#page=167) identifies that road and temple. The newer [2026 ward block-map record](https://data.opencity.in/dataset/c7cbb05f-e919-4547-b4b9-3f4f36d6cf3e/resource/d17e3a85-5085-4da8-ae8f-3087e267d78d/download/a849ade9-7e44-450b-9ec5-d474e9700f7f.pdf#page=10) confirms the local numbered street network. BBMP's [park inventory](https://pms.bbmpgov.in/park) documents local parks; its [Palace Guttahalli Island Park record](https://pms.bbmpgov.in/view-park/1316) lists lawn, benches, pathway and fencing. The latter record does not identify the geometry of the five modeled park polygons, so benches and rail accents are indicative rather than a reconstruction of the documented island park furnishings.
- Park geometry: Swimming Pool Extension Park [1164638921](https://www.openstreetmap.org/way/1164638921), unnamed park ways [1176949708](https://www.openstreetmap.org/way/1176949708), [402011848](https://www.openstreetmap.org/way/402011848), [113782048](https://www.openstreetmap.org/way/113782048), [38858245](https://www.openstreetmap.org/way/38858245), playground ways [1441634659](https://www.openstreetmap.org/way/1441634659) and [221353983](https://www.openstreetmap.org/way/221353983) (Janatha Bazaar Park). Canopy is deterministic and non-surveyed; the named banyan node [9759859728](https://www.openstreetmap.org/node/9759859728) is retained as provenance but omitted from the rendered pack because local clearance could not be guaranteed. Existing Palace Grounds tree positions are excluded from new planting.
- Road-facing low-rise façade trims and small balconies use existing source footprints/height estimates. Colors, railings and signs are illustrative original meshes, not individual property surveys. Raghavendra Swamy Mutt ([221316386](https://www.openstreetmap.org/way/221316386)) was located, but its mapped geometry does not supply a safe street-facing board in this pack. Palace Guttahalli Post Office ([346266426](https://www.openstreetmap.org/way/346266426)) does receive an indicative bilingual board on its existing exterior. No business signage or interiors are invented.

All geometry remains original, visual-only and bounded to existing tiles. The roads, vehicle physics, collision footprints, controls, traffic, area/road HUD and access gate are unchanged. OSM attribution (ODbL) remains intact. The result is a photo-informed local reconstruction, not an exhaustive or live surveyed duplicate of every building.

## Ride

- `/play?start=guttahalli` — Palace Guttahalli Main Road
- `/play?start=guttahalli-vinayaka` — Vinayaka Circle approach
- `/play?start=guttahalli-dattatreya` — Dattatreya Temple approach
- `/play?start=guttahalli-orchards` — Lower Palace Orchards on Sankey Road
- `/play?start=guttahalli-vyalikaval` — Vyalikaval Main Road

Search also accepts PG Halli / Palace Guttahalli. Starts use existing mapped road points, not temple or park interiors.

## Rebuild

```sh
python -m pip install osmium shapely
python scripts/pack-guttahalli.py . /path/to/karnataka.pbf src/ride/guttahalli-data.json
node --import tsx --test tests/ride/ride-guttahalli.test.mjs
```
