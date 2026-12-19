# Hebbal interchange source notes

The ride uses road centerlines, lanes where tagged, direction, bridge levels and distinct junction nodes from the pinned **December 1, 2026** OpenStreetMap Karnataka snapshot, under ODbL. Bridge elevation and its support appearance are modeled for gameplay, not measurements of foundations, deck dimensions or real-world clearance. The game does not include live closures or traffic advice.

[Karnataka’s Economic Survey 2025–26](https://data.opencity.in/dataset/699b7b8d-3813-4e44-8d70-cfdf1414ee85/resource/ee584e22-2c78-4a54-9054-74db776a9a53/download/economic_survey_2025-26_english_finalmpdf_1772796504.pdf#page=184) records public opening of the widened airport-to-city flyover, the K.R. Puram approach to Baptist Hospital, and two carriageways between Esteem Mall and Baptist Hospital at the time of reporting. The [Karnataka budget summary](https://varthe.karnataka.gov.in/newsdetails/69cb6e1b64391620c8052e7a) separately identifies the Hebbal–Mekhri tunnel/elevated road project. In our pinned map, Hebbal Twin Tunnel and Phase 2B metro construction are not treated as open infrastructure.

## Interchange features

- Northbound Bellary mainline, [way 377852248](https://www.openstreetmap.org/way/377852248), and southbound mainline, [377832186](https://www.openstreetmap.org/way/377832186), are independent one-way decks.
- The east ramp from the north, [30213110](https://www.openstreetmap.org/way/30213110), and eastern approaches toward the city, [377832176](https://www.openstreetmap.org/way/377832176) and [1420425473](https://www.openstreetmap.org/way/1420425473), have separate source start portals.
- Curated south feeder [693773359](https://www.openstreetmap.org/way/693773359) forks to mapped Tumkur west exit [263612060](https://www.openstreetmap.org/way/263612060), Bellary north exit [693773357](https://www.openstreetmap.org/way/693773357), and the east crossover [379862163](https://www.openstreetmap.org/way/379862163). The latter changes layers only at shared source nodes 1729002710 and 430127667, then reaches Outer Ring Road through existing ways. No crossing is turned into a junction simply because road geometry intersects in plan.
- The city road data retains the Outer Ring Road on the ground, service roads and existing rail alignment separately. The simulated crossover's separation was checked both over the two older mainline profiles and the ground and rail ways; this is a game-geometry check, not as-built engineering validation.

The curated change adds only nine height arrays to seven mapped one-way road ways plus the real incoming portal start. Original alignments, node IDs, road directions, signal/land data, and previous grade samples are untouched (validated by comparing every packed tile). No invented open tunnel or railway operation is introduced.

With the city's original pinned archive backed up, the reproducible replay is:

```sh
python scripts/pack-hebbal-grades.py path/to/original/ride-city /tmp/hebbal-validated
python scripts/test-hebbal-grades.py path/to/original/ride-city /tmp/hebbal-validated
```

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
