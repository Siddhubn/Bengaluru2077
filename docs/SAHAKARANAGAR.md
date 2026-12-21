# Sahakaranagar streetscape

This is a street-level exterior pass for the central Sahakaranagar and CQAL park blocks. It does not remodel every property, assert that every fixture is in its surveyed spot, or embed third-party imagery. Adjacent roads and their connections, security, traffic, physics, available surfaces and building collision use the same data and logic as before.

## What is modeled

- **Balamuri Siddhi Vinayaka temple:** the [mapped compound](https://www.openstreetmap.org/way/781846361) and [prayer-hall shell](https://www.openstreetmap.org/way/1278156592) anchor the red roofline, blue fascia, gold-toned columns, recessed front bays and low ornamental crown. The first-hand [dated temple photos](https://randomscribblingpad.blogspot.com/2020/06/balamuri-ganapathy-temple-sahakarnagar.html) show this contemporary exterior (photographed November 2019), and the [2026 local listing](https://magicpin.in/Bangalore/Sahakara-Nagar/Other/Balamuri-Sri-Siddi-Vinayaka-Temple/store/1b13ac3) corroborates the address. This is not a current as-built survey or a model of the shrines' interiors. It is not the similarly named Shantivana temple.
- **Main Road walking park:** follows [the mapped green outline](https://www.openstreetmap.org/way/249189384), [concrete walking loop](https://www.openstreetmap.org/way/689305698) and separate [playground](https://www.openstreetmap.org/way/1288366074). The [December 2026 Bengaluru Jatre listing](https://www.bengalurujatre.in/events?date=2026-12-05%2C2026-12-06%2C2026-12-10%2C2026-12-13&genre=Dance%2CMixed) corroborates the park's presence, not a permanent festival setup.
- **Neighbourhood green spaces:** distinct [C Block Park](https://www.openstreetmap.org/way/310909648), [CQAL Kids Park](https://www.openstreetmap.org/way/552430276), [BBMP children's playground](https://www.openstreetmap.org/way/200864657), and [separate mapped park off 20th Cross](https://www.openstreetmap.org/way/594570786). Planting character informed by [local park photographs](https://www.magicbricks.com/Sahakar-Nagar-in-Bangalore-Overview) and [BBMP’s park register](https://pms.bbmpgov.in/park). Tree heights, individual tree positions, and small playground equipment are visual reconstructions, not an inventory. No trees or play equipment are planted on active streets, mapped footways, water or building shells.
- **Ride starts:** Balamuri temple and the Main Road walking park on 13th Main Road, and C Block Park on 9th Main Road. None creates a new road connection or spawns a bike in the parks or temple.

Road, park and footprint geometry comes from the pinned **December 1, 2026 Karnataka snapshot** and its already committed ride shards. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

Replay the artwork data with Python, osmium and Shapely 2:

```bash
python scripts/pack-sahakaranagar.py . path/to/pinned-karnataka.pbf src/ride/sahakaranagar-data.json
```
