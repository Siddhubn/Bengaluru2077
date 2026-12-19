# Hebbal interchange ride

The junction uses the project's pinned [OpenStreetMap](https://www.openstreetmap.org/copyright) snapshot (1 December 2026) and the same Bengaluru municipal boundary as the rest of City Ride. The lake uses [relation 8754543 v3](https://www.openstreetmap.org/relation/8754543/history/3), including its three mapped islands. Baptist Hospital and Esteem Mall labels are anchored to their mapped site and building. Girder shapes, parapets, visible supports and vertical clearances are modeled. They are not a measured road survey.

Start at [Hebbal junction](https://bengaluru2077.vercel.app/play?start=hebbal), [northbound Bellary Road](https://bengaluru2077.vercel.app/play?start=grade-377852248), [southbound Bellary Road](https://bengaluru2077.vercel.app/play?start=grade-377832186) or the [south approach to the ORR splits](https://bengaluru2077.vercel.app/play?start=grade-693773359). The **Start** menu also has the east approach, K.R. Puram ramp, and at-grade ORR approaches from both ends. These are game entry points, not real-world road access advice.

The south branch uses seven fixed one-way OSM ways with real shared node IDs. It connects one south inlet to three mapped ground exits: Tumakuru west, Bellary north and Outer Ring Road east. The east crossover preserves the two source layer changes; intersecting lines at different heights do not create junctions. The [Karnataka Economic Survey 2025–26, p. 184](https://data.opencity.in/dataset/699b7b8d-3813-4e44-8d70-cfdf1414ee85/resource/ee584e22-2c78-4a54-9054-74db776a9a53/download/economic_survey_2025-26_english_finalmpdf_1772796504.pdf#page=184) documents open works in that reporting period. It is not live traffic information. Construction-tagged tunnel and Metro links are not promoted into operating in-game roads or rail services.

Simulated cars, buses, autos and bikes follow modeled levels and one-way directions. Vehicles on different decks do not block each other just because their map positions overlap. Signals, gaps, yields and vehicle density are representative, not live traffic. No lane closures or road permissions are certified.

## Riding over kerbs

Low dividers and mapped footpaths are now mountable across City Ride. Approach with light throttle. The bike rises onto the surface, has less grip and slows down. A direct hit at speed can topple the bike; a shallow approach is less severe. Solid guardrails, Metro pillars and bridge railings still stop the bike. Press **R** or use **Recover** after a crash. Holding **S** still brakes, then reverses from a stop.

Validation covers the source-connected portals, preserved island holes, separate traffic decks, low-speed mounts, impact angle, solid collisions and manual recovery. These responses are a game model, not rider or traffic training. See the [source geometry audit](HEBBAL-MAP.md) for the checked way IDs and reproducible archive replay.
