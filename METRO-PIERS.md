# Mapped Metro support positions

The project's December 1, 2026 ODbL Karnataka snapshot contains 1,930 explicit `bridge:support=pier` nodes inside Bengaluru municipal relation 7902476 (v42). Their coordinates are from OpenStreetMap, not generated or snapped to roads. `scripts/pack-metro-piers.py` checks the source SHA-256, projects each point into the existing ride coordinates, filters by the municipal polygon, and associates nearby positively graded Metro ways.

- **1,075** source points are within 13 m of a non-construction `railway=subway`, `light_rail` or `monorail` way. The render extract `src/ride/metro-piers.json` uses these points. **Mapped** describes the dated geometry, not present-day operation.
- **756** source points are associated with ways tagged for construction. The packer emits them separately for source audit and they are not loaded as active viaduct scenery.
- **99** points cannot be assigned conservatively to Metro by these rules. Generic marine `man_made=pier` tags are not accepted as bridge piers. A substantially nearer elevated road excludes ambiguous proximity matches.
- All **34** mapped Indiranagar support points are retained, including parallel rows. Their distances to associated tracks are 0.03–7.42 m. Near Indiranagar the source tracks have `layer=2`, which is a relative level, **not** a surveyed rail elevation.

The association in this extract is based on spatial proximity. It is not a surveyed pier-to-span link, foundation record, or instruction to build one continuous portal wherever piers are present. Concrete shafts, caps, bearing seats and girder shapes in the game are modeled decoration. See the original [Bengaluru Metro DPR's box-girder general arrangement](https://data-opencity.sgp1.cdn.digitaloceanspaces.com/Documents/Recent/BMRCL-DPR-2003.pdf#page=222), the [BMRCL route map](https://english.bmrc.co.in/schematic-route-map/), and the [Phase 2A EIA](https://data.opencity.in/dataset/e2bb661f-0593-4045-bd90-e0b905c4a96d/resource/d830abc8-dbfd-4300-a557-5549c5b7a673/download/phase-2a-eia-volume-1.pdf#page=25) for typical construction terminology. Phase 2A material choices are not claimed as Phase 1 details or exact measurements for Indiranagar.

Reproducible with Python `osmium` and `shapely`:
```sh
python scripts/pack-metro-piers.py /path/to/karnataka.pbf /tmp/metro-piers
python scripts/test-metro-piers.py /path/to/karnataka.pbf /tmp/metro-piers
cp /tmp/metro-piers/metro-piers.json src/ride/
```

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
