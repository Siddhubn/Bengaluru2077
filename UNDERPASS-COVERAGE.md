# Bengaluru underpass source coverage

The City Ride uses the December 1, 2026 Karnataka OpenStreetMap extract (ODbL) inside mapped municipal relation 7902476. This is a dated simulation, not all physical underpasses or current road access. The prior map archive contains 412 below-grade, nonrail motor-road-class OSM ways. Of these, 331 passed that archive's eligibility rules and 66 already carried modeled profiles. These counts include components of the same physical crossing, not unique underpasses; neither generic negative layers nor culverts are counted as newly drivable roads.

The conservative replay adds 25 one-way approaches across 15 literal underpass labels, including K.R. Circle, Dairy Circle, Mekhri Circle, Malleshwaram, one direction at Millers Road, both directions at KHB Junction and at Kundalahalli. The grade start list grows from 30 to 55 below-grade entries. Companion approach roads and tunnel directions are exact OSM-node-linked paths. A 55 m modeling window is moved from the flat mesh on each unique same-name, same-class eligible approach. Its roof-tagged tube retains the existing centerline and receives representative game depth. The overlap comparison avoids an unrelated crossing rendered at the same level; service restrictions, culverts and construction do not become routable.

Of 58 named, motor-tagged tunnel ways tested for new profiles, 17 lacked a sufficiently long adjacent packed source run, 14 had non-unique or mismatched source approaches, and two used a different below-grade layer. These are not inferred to be closed in the real world; they stay unavailable in the ride until source geometry is sufficient. Actual deck heights, clearance, foundations and traffic access can differ. No measured clearance is asserted. Cross-check with original IDs such as [K.R. Circle OSM way 52032737](https://www.openstreetmap.org/way/52032737).

Rebuild from the immutable pre-update pinned city road archive and its SHA-verified raw PBF:
```sh
python scripts/pack-underpasses.py path/to/old/ride-city /tmp/underpasses path/to/karnataka.pbf
python scripts/test-underpass-pack.py path/to/old/ride-city /tmp/underpasses
```

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.

## Supplemental approach review

[Issue #38's source-verified audit](docs/UNDERPASS-GAP-REVIEW.md) adds ten more directed starts (both directions at Jayadeva Hospital, Star Circle, Rajajinagar Entrance, Kogilu Main Road and Tagore Circle) through a compact tile overlay. The original 55 base-manifest entries and source shards remain unchanged. The served index adds these ten entries and two separately verified Maharani College directions for a total of 67 below-grade starts. Exact historical source IDs and the remaining 21 unresolved candidate reasons are documented in the audit and its follow-up.
