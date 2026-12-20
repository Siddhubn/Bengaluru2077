# Bengaluru Metro and elevated infrastructure

Try `/play?start=indiranagar-metro` for the Purple Line tracks and trains, and the Hebbal flyover starts for the road decks. Trains move on a game clock, not a live timetable or GPS feed.

## Data and boundaries

- Purple, Green, and Yellow use six full directional OpenStreetMap route relations from the pinned Karnataka extract (2026-12-01). Route ways join at shared OSM node IDs, not nearest-neighbor snaps; stop placements attach to actual rail nodes. There are 170 directional stop marks, not 170 distinct stations. The Yellow endpoint missing from one relation was added only because an exact route-end rail node has the matched station name and a Namma Metro stop-position tag.
- Directional paths can extend beyond the playable boundary to preserve terminal behavior, but only the loaded tracks within the Bengaluru game appear. The simulated six-car trains slow down at stations and pause there. No other line or construction alignment is implied to have passenger service in the game.
- The train and deck use the same continuous vertical profile. The underlying OSM layer values describe relative stacking, not surveyed elevation. Ground transitions are modeled around actual shared nodes. Buried tracks stay hidden at street level and trains wait for their deck tile before drawing.
- Mapped Metro pier coordinates are retained. Where unmarked, columns or portals are modeled only where there is space. Caps and bearing pads meet the modeled soffit. New road supports are not fitted across a mapped water area or an underlying driveable deck. Road parapets taper into mapped grade portals; no center divider is guessed from lane count alone.

## Visual and engineering references

- [BMRCL Central Silk Board–KR Puram environmental assessment, viaduct and track structure](https://data.opencity.in/dataset/e2bb661f-0593-4045-bd90-e0b905c4a96d/resource/d830abc8-dbfd-4300-a557-5549c5b7a673/download/phase-2a-eia-volume-1.pdf#page=25) and [Phase 3 design material](https://phase3laq.bmrc.co.in/DPR%20for%20Phase-3%20-%20Executive%20Summary%20-%20Phase%203.pdf#page=6) informed the standard-gauge running rails and conductor rail, concrete deck, flared pier cap, bearings and maintenance edges. They are not equivalent to an as-built drawing for every road or Metro structure.
- [BEML's Namma Metro rolling stock](https://www.bemlindia.in/writereaddata/Downloads/Rail%26Metro_Product_Brochure.pdf#page=3) provides the original fleet dimensions and nose cues. [Titagarh's Yellow Line announcement](https://www.titagarh.in/storage/report/actual/intimation_to_se_press_release_06.01.2025.pdf#page=2) documents the separate driverless fleet. Modeled car bodies, lighting and graphics are original game meshes.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, provide alignments, node IDs, tags and mapped piers. Road structure sources and limits are in [ROAD-VIADUCT-SOURCES.md](ROAD-VIADUCT-SOURCES.md).

The result is a reference-based reconstruction, not an exact scan. Unverified terminal works, construction status, clearances, bearing dimensions and barrier coordinates are not invented as survey facts.

## Street-level finish and supports

Metro columns now meet fitted cap and bearing geometry. Where the same-level, nearly parallel route alignment and pier position support it, a crosshead reaches both tracks; a nearby pier no longer counts as supporting a rail it cannot reach. Modeled columns and split portals only fill defensible gaps. Water, mapped lanes and intersecting decks are screened before adding synthetic shafts. Real source-mapped shafts are not shifted to fit road widths estimated by the game. Some spans deliberately remain without modeled supports where no clear footprint can be justified.

The [BMRCL field presentation](https://www.orrca.org.in/wp-content/uploads/2022/10/ORRCA-CEOs-Presentation-by-MD-BMRCL-171012.pdf#page=40), [BMRCL/JICA section drawings](https://openjicareport.jica.go.jp/pdf/1000056912.pdf#page=144), and [Indiranagar street-level footage](https://www.youtube.com/watch?v=8jgEj2JsGDs) informed the shafts, pedestal, cap seat and pads. The concrete finish is a three-dimensional procedural material, separate from the horizontal road shader. The game does not model surveyed pier clearances, foundation depths or construction status.
