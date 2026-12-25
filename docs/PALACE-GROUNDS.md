# Palace Grounds exterior scenery

This is a localized, visual-only enhancement to the motorcycle ride, from the Palace Cross Road approach through Bangalore Palace and Palace Grounds to the Bellary Road event venue frontage and Jayamahal Road. The existing drivable roads, ramps, terrain, water, collision footprints, controls, traffic, access gate, and city boundaries remain unchanged.

## Map evidence and photographic references

- Source geometry: pinned Karnataka OpenStreetMap extract dated 1 December 2026, SHA-256 `0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544`. Bangalore Palace way [143384387](https://www.openstreetmap.org/way/143384387) provides the irregular polygon and rounded bays. Karnataka Tourism's [14 December 2026 palace guide](https://karnatakatourism.org/en/attractions/bangalore-palace/) describes the Tudor-inspired fortified walls, turrets, battlements, Gothic windows and foliage; the [government tourism brochure photograph](https://karnatakatourism.org/wp-content/uploads/2017/08/Karnataka.pdf#page=38) shows the exterior character and open gardens. The model retains the source 10 m estimated shell and adds cream stonework, pointed windows, irregular ivy, a raised round bay and crenellations as original low-poly meshes. Heights are illustrative, not a survey.
- [Gate 6 photograph](https://commons.wikimedia.org/wiki/File:The_Grand_Castle,_Palace_grounds,_Bangalore_(2025)_02.jpg) by Gpkp, 18 December 2025, CC BY-SA 4.0, shows The Royal Senate / Grand Castle's brown double arches, gold-edged columns, ornamental horizontal roof bands, stepped crest, and trees. The gate is reconstructed with actual open arch spans, not an opaque mesh.
- [Gate 4 photograph](https://commons.wikimedia.org/wiki/File:Gayatri_Vihar_Sagar,_Palace_grounds,_Bangalore_(2025)_29.jpg) by Gpkp, 28 December 2025, CC BY-SA 4.0, shows Gayatri Vihar Sagar's dark rectangular beam, gold accents and bilingual fascia. Feature geometry omits temporary event banners/decoration. Gate positions are approximate (photo geotags locate the camera; venue boundaries are OSM ways [1338260831](https://www.openstreetmap.org/way/1338260831) and [1338260833](https://www.openstreetmap.org/way/1338260833)). No photographs/textures are bundled.
- The Palace Greens ([143384384](https://www.openstreetmap.org/way/143384384)), lake ([175293916](https://www.openstreetmap.org/way/175293916)), named event-ground footprint ([400449960](https://www.openstreetmap.org/way/400449960)), and six actual boundary wall ways guide placement. Canopy is deterministic from mapped green polygons only; it excludes roads, rail/other structures, footpaths, buildings, water, walls and the central formal lawn. Exact individual tree positions are not observed. Compound walls use clipped mapped lines rather than enclosing invented land or obstructing routes. No venue interior or special-event occupancy is modelled.
- [September 2026 Palace Grounds photographs](https://commons.wikimedia.org/wiki/Category:Royal_Tripuravasini,_Palace_grounds,_Bengaluru) document the continued event use. No exact building identity or facade is inferred if source geometry does not identify it reliably.

All original map data attribution remains © OpenStreetMap contributors, ODbL. The photo references inform original geometry; they are not included as assets. This is not an exact survey or replication of every building and road feature; external photos are periodic, not real-time street views.

## Ride viewpoints

- `/play?start=palace-grounds`: Bellary Road toward Gate 6.
- `/play?start=palace-grounds-gate4`: Bellary Road by Gate 4.
- `/play?start=palace-cross`: Palace Cross Road approach.
- `/play?start=palace-exterior`: existing mapped palace approach service way, outside the building. Access in the simulation is not permission to enter private grounds in reality.
- `/play?start=palace-jayamahal`: Jayamahal Road on the east side.

The regular area/road HUD and location search keep working. No new real-world routes, access rights, closures or road surfaces are asserted.

## Rebuild data

```sh
python -m pip install osmium shapely
python scripts/pack-palace-grounds.py . /path/to/karnataka.pbf src/ride/palace-grounds-data.json
node --import tsx --test tests/ride/ride-palace-grounds.test.mjs
```

The packer rejects any unpinned source revision and bounds geometry around Palace Grounds; each street tile receives at most 85 tree instances. Visual decoration is batched into the normal streamed street district, not added to the collision index.
