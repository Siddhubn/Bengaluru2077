# ITC Windsor and Windsor Manor Bridge

This is original, visual-only local art around Sankey Road / T. Chowdiah Road, the hotel bridge, and Kumara Krupa Road. It does not add a new ride grade or change how the established street graph works.

## Evidence

- OpenStreetMap's pinned Karnataka extract (2026-12-01, SHA-256 `0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544`) identifies the road-overbridge [188340332](https://www.openstreetmap.org/way/188340332), its separate bridge polygon [1306479995](https://www.openstreetmap.org/way/1306479995), hotel building [192032070](https://www.openstreetmap.org/way/192032070), and two mapped surface representations of Sankey Road Underpass [1285088630](https://www.openstreetmap.org/way/1285088630) and [1285088631](https://www.openstreetmap.org/way/1285088631). The bridge is a beam/viaduct in the source, not a generic arched flyover.
- The current [ITC hotel gallery](https://www.itchotels.com/in/en/itcwindsor-bengaluru/gallery) and [the hotel’s own architectural overview](https://www.itchotels.com/in/en/itcwindsor-bengaluru) describe English manor/Regency character. Its daytime entrance photographs show ivory cornices, pedimented upper windows, pilasters, dark balconies and tropical canopy. A recent public [photograph from November 2, 2026](https://commons.wikimedia.org/wiki/File:Windsor_Manor_Hotel_(54266).jpg) by ThejeshGN (CC BY-SA 3.0) confirms the white classical facade, balconies, columns and window treatment. No photograph is shipped or used as a texture.
- The [December 2025 Windsor feature](https://www.indulgexpress.com/travel/2025/Dec/19/pastforward-this-bengaluru-heritage-hotel-is-the-perfect-example-of-vintage-charm-with-modern-inclusivity) confirms the named bridge and bell landmark; [February 2025 junction work](https://www.hindustantimes.com/cities/bengaluru-news/bengaluru-is-not-just-cbd-residents-react-as-bbmp-shares-windsor-manor-beautification-101739518050141.html) supports a greener streetscape. The bridge face is identifiable in the [2016 road photograph](https://bangaloremirror.indiatimes.com/bangalore/civic/project-announced-but-steel-flyover-yet-to-get-railways-nod/articleshow/55100639.cms); the concrete and nameplate treatment is informed by that image, not an assertion that paint is identical today. The bell is not placed without a verified anchor. The Make in India installation is individually mapped at [11391167242](https://www.openstreetmap.org/node/11391167242); the [inauguration account and photograph](https://www.newindianexpress.com/cities/bengaluru/2021/Feb/28/make-in-india-lion-now-looks-over-bengaluru-2270040.html) document its 22-foot length, 10-foot height, four-foot width, metallic gear-like detailing and elliptical base. The original public-facing mesh is static, with estimated orientation and a 3m inward shift to keep its full footprint within the actual mapped green island. It is omitted if the loaded road clearance does not permit it.

## Reconstruction

The bridge's independent mapped footprint is used for a continuous beam underside, fascia, edge caps and limited rails; the existing 5.6 m display datum is unchanged. The road below stays open; end abutments are drawn only where existing lane/junction clearance permits. The bridge itself has no packed ride-grade profile, so its deck is still scenery-only, not newly accessible. The hotel keeps its mapped footprint and existing estimated 10 m shell, with original architectural relief, glazing, balcony trim and roof cornices. Individual architectural dimensions and exact tree positions are illustrative. New trees are confined to mapped green space while excluding road, path, water, building and earlier Palace Grounds/Guttahalli placements. No physics, collisions, route geometry, traffic, controls, location processing or passcode logic is altered. OSM attribution (ODbL) remains intact.

## Ride

- `/play?start=windsor-bridge` — north approach toward Windsor Bridge.
- `/play?start=windsor-underpass` — south approach through Sankey Road.
- `/play?start=windsor-hotel` — Sankey Road beside the hotel.
- `/play?start=windsor-kumara-krupa` — existing Kumara Krupa Road approach.

```sh
python -m pip install osmium shapely
python scripts/pack-windsor.py . /path/to/karnataka.pbf src/ride/windsor-data.json
node --import tsx --test ride-windsor.test.mjs
```
