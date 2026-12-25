# KR Puram and Ragigudda–Silk Board

These visuals are purpose-built for their locations, not photogrammetry. They use original geometry aligned to the pinned 1 December 2026 OSM data. No external photographs or aerial imagery are shipped.

## KR Puram Hanging Bridge

- [BBR engineering report, pp. 14–17](https://bbr-adria.com/download/brochure/60_years_BBR.pdf#page=17): four-lane, 23.4 m deck, a single 58 m pylon, and asymmetric stayed spans. There are two legs across the deck, not two towers along the road. The report places the long 106 m span over the railway yard without piers in the rail zone.
- [August 2026 site photograph](https://www.newindianexpress.com/cities/bengaluru/2026/Aug/22/root-of-the-problem-it-is-trees-on-kr-puram-bridge), [track-level reference](https://commons.wikimedia.org/wiki/File:K.r.puram_hanging_bridge_2.jpg), and [aerial check](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=77.67625,13.00006,77.67856,13.00157&bboxSR=4326&imageSR=4326&size=540,352&format=jpg&f=image) distinguish the paired legs, transverse beam, cable fans, tubular anchor sheaths, and open rails. The aerial places the pylon on the Chennai side of the tracks, roughly 175 m into the mapped road crossing; this placement is an image-based estimate, not a survey.
- [Footprint 1288941806](https://www.openstreetmap.org/way/1288941806) and the existing rideable [eastbound way 172886625](https://www.openstreetmap.org/way/172886625) and [westbound way 172886626](https://www.openstreetmap.org/way/172886626) anchor the original modeled outer deck and two cable planes. The stay count and detailing are modeled; nearby rail and ORR structures do not receive this design.
- Ride: `/play?start=grade-172886625` or `/play?start=grade-172886626`. Existing road widths, lane positions, and riding profiles are unchanged. No new road is invented across the tracks.

## Ragigudda–Silk Board

- [Afcons' 2026 opening photographs and project description](https://www.prnewswire.com/in/news-releases/most-difficult-metro-stretch-in-bengaluru-built-by-afcons-at-silk-board-inaugurated-302760160.html) show independent ramps, the Yellow Line above the dual road deck, striped barriers, and the tallest D connector. [December 2026 street reporting/photos](https://indianexpress.com/article/cities/bangalore/bengaluru-ragigudda-double-decker-flyover-damage-repairs-expansion-joint-bmrcl-11006996/lite/) confirm the current road structure; actual defects, repairs and temporary restrictions are not simulated.
- The lower road uses its own deep winged deck, yellow/black edge protection and visible road-level crossheads wherever an existing single Yellow Line shaft actually fits between both opposing carriageways at equal deck height. The upper tracks stay on their own alignment. The columns, crossheads and sections are not survey measurements.
- D's visible deck rises to the reported 28 m maximum across the Yellow Line and legacy Hosur Road flyover. This is confined to source ways 1254771465 and 1351994264, joined at a real node; the deck profile and fitted support positions are modeled. Other ramps do not inherit D's dimensions.
- View the stacked geometry from the existing rideable Hosur Road flyover at `/play?start=grade-40696221`. The verified integrated road-deck and interchange paths now have a separate [rideable corridor overlay](SILK-BOARD-RIDE-CORRIDOR.md), with source-connected entry/exit ramps and a continuous modeled grade. Other unverified infrastructure remains scenery.

## Elsewhere

Packed above-grade motor-road decks use a continuous ribbon through bends and different fascia depth and width for viaducts versus shorter bridges. Lane paint on scenery is limited to road records with mapped lane counts. This improves the shared rendering without assigning a landmark's design to another structure. For coverage, see [the flyover audit](data/ROAD-VIADUCT-SOURCES.md). Maps © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.
