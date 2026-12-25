# Bengaluru atlas data

**Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).** The derived map JSON and place index are redistributed under the same license and downloadable from the repository. The app does not call Overpass, a geocoder, the editing API, or a commercial map service.

## Provenance and scope

- [OsmAnd Karnataka OSM PBF extract](https://builder.osmand.net/osm-extract/india_karnataka_asia/), provider file date 2026-12-01. The PBF does not include a replication timestamp. Supplies network and detail geometry as well as names and positions. SHA-256: 0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544. The provider rotates this download; pin the extract and its hash for an exact rebuild.
- Original central extract (2026-12-18 UTC) preserves additional elements absent from the provider extract. See the original release dataset for source attribution.

Detail coverage is a collection of bounded district windows, **not** complete building-by-building coverage. The metropolitan overview spans 12.811°N to 13.233°N and 77.449°E to 77.791°E and prioritizes major streets, mapped rail and selected green/water areas. It is not a building survey, routing service, live traffic feed, or live metro feed. OSM construction and proposal tags describe the source snapshot, not current schedules, announcements or service. For current service see the [BMRCL route map](https://english.bmrc.co.in/schematic-route-map/).

Names and optional Kannada labels come from the source. A search camera target is a representative point, not a surveyed centroid or entrance. Buildings render from actual closed OSM footprints; only explicitly tagged height and level values are source values. Renderer-selected heights, brightness, and effects are estimates or stylization. WGS84 coordinates are rounded at export to six decimal places. Coverage edges can bisect features, network lines are simplified, and complex geometry and missing source tags can leave gaps. No satellite imagery is included. If the optional Copernicus surface relief layer is included, its separate licensing, data provenance and limitations are documented in SURFACE-ELEVATION.md.

## Rebuild

1. Install the parser into a Python virtual environment: `python -m pip install osmium==4.3.1`.
2. Download the dated Karnataka PBF from the provider above. Retain its SHA-256 for release provenance. Do not commit the raw statewide PBF.
3. Run `python scripts/atlas/prepare-atlas.py karnataka.pbf --central atlas/bengaluru-osm.json --date YYYY-MM-DD --output data`. Use the provider's actual dated listing in place of YYYY-MM-DD.
4. Reassemble the four vetted landmark multipolygons (requires GDAL 3 and its Python bindings; uses the same downloaded PBF):

       ogr2ogr --config OGR_GEOMETRY_ACCEPT_UNCLOSED_RING NO -q -f GPKG -spat 77.449 12.811 77.791 13.233 -oo INTERLEAVED_READING=YES -overwrite -nlt GEOMETRY -lco SPATIAL_INDEX=NO city.gpkg karnataka.pbf points lines multipolygons
       /usr/bin/python3 scripts/atlas/supplement-landmarks.py city.gpkg data final-data
       python scripts/atlas/verify-atlas.py final-data

   Do not commit the intermediate GeoPackage. Only vetted relation IDs are exported. For this Pages layout, run python scripts/atlas/pack-atlas.py final-data --output atlas to update atlas/atlas-data.json and the compressed atlas/tile-*.json.gz files.
5. Review bounding boxes, populated geometry, source tags, search index, and map appearance before publishing.

This release contains 13 detailed windows, one metropolitan overview, 171,864 unique exported geometric elements, 4,877 indexed places, and 22 featured sites. Exactly 84 entries in the place index are OSM-tagged metro station names; they are not a service roster. Before transport encoding, the map and search assets total 47,729,151 bytes; compressing the files individually with gzip level 9 totals 6,553,517 bytes. Actual HTTP transfer size depends on server encoding, cache, and what the user explores.

The atlas index lists tile bounds in [south, west, north, east] order, relative URLs, feature counts, and search entries with an OSM feature link. The overview flag marks the low-detail network layer. Each tile exposes an elements array of OSM ways and relations with geometry coordinates or selected nodes with lat/lon. Exported JSON includes geometry, public display and classification fields, and OSM element IDs, not edit history or contributor account information.

