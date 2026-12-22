# Bangalore Golf Club (High Grounds / Windsor vicinity)

This local exterior update covers the actual mapped Bangalore Golf Course
(way [36982901](https://www.openstreetmap.org/way/36982901)), adjoining
Sankey Road, Kumara Krupa Road and Crescent Road. It uses the existing
Bengaluru projection, December 1, 2026 Karnataka extract and city shards.
The 230,426 m² OSM polygon is the rendering extent, not a legal acreage survey.

## Source and visual references

- [Bangalore Golf Club official course page](https://bgc1876.com/course/)
  describes 18 holes, two water bodies, Buffalo fairways, Bermuda greens,
  bunkers and mature tree lines. The club's course photographs uploaded
  in October/November 2025 inform grass contrast, planting and netting.
- [Karnataka Tourism](https://karnatakatourism.org/en/experiences/bangalore-golf-club/)
  identifies the central course near Kumara Krupa Road.
- [Deccan Herald, August 2024](https://www.deccanherald.com/india/karnataka/bengaluru/bangalore-golf-club-calls-special-meeting-over-entrance-fee-row-3136708)
  shows a stone gatehouse, pale metal gate and red-lettered club sign.
- [Indian Express, August 2023](https://indianexpress.com/article/cities/bangalore/know-your-city-with-146-years-and-18-holes-bangalore-golf-club-has-a-place-in-sporting-history-8912668/)
  shows a terracotta-toned veranda and protective mesh with mature trees.
- [BGC local rules](https://bgc1876.com/stage-new/wp-content/uploads/2021/11/Local-Rules-Formated.pdf)
  confirm fenced/walled limits and protective netting.
- [Karnataka Council reply, December 2024](https://kla.kar.nic.in/council/Replies/starred/10122024/sq189%2810122024%29.pdf#page=35)
  identifies the road boundaries of the ground.

These photos are visual references only; no third-party photo textures
are embedded. No newer geolocated photo establishing an exact guardhouse
or building elevation was found. The club's images and map data are not a
complete current architectural or landscaping survey.

## Rendering coverage and safety

- The pinned PBF has all 18 mapped hole centerlines, 18 tee nodes, 18
  pin nodes, 18 green polygons and 21 bunker polygons within this course.
  Both mapped water bodies (ways 437657911, 1305616374) are already drawn
  and collision-tested by the existing water layer; this update does not
  duplicate or relocate them.
- The fairway outlines are **estimated**, using gently buffered mapped
  hole centerlines. The clipped short-mown grass and alternate mowing
  stripes are a visual reconstruction, not surveyed grass boundaries.
  Tee pads are approximate shapes around actual tee nodes. Flagsticks sit
  at actual mapped pin nodes. Green and bunker shapes are from OSM.
- A clipped, open mesh fence follows the mapped fence-tagged course perimeter.
  Taller protective nets along street-facing stretches are photo-informed
  approximations; individual heights, spans, gate hardware and net positions
  are not surveyed. Artwork is omitted at existing road/walkway clearances
  and mapped gate openings. A red-and-white indicative identification sign
  stands on the course side of mapped western gate node 10994350143; this
  is not a claim that the photo's exact guardhouse was geolocated.
- Existing unnamed building shells 346788089, 437538193, 346788210 and
  346788172 retain their original footprint and height. Cream/terracotta
  detailing is informed by club exterior photographs. Their specific uses
  are not asserted. No interior construction.
- Trees are deterministic, bounded to each streamed tile, placed away from
  mapped playing areas, water, paths, buildings, road surfaces and earlier
  Windsor/Palace/Guttahalli landscaping. Individual tree species/positions
  are illustrative, not surveyed.
- Three search starts remain on public perimeter road lanes:
  `golf-club`, `golf-club-sankey`, `golf-club-crescent`.
  No new private course entrance or gameplay route is enabled.
- The source data, physics, street graph, collision mask, authentication,
  controls and existing Windsor scenery remain unchanged. Local meshes
  are streamed through the existing district lifecycle and removed on eviction.

## Reproduction

With Python osmium and Shapely, run:

```sh
python scripts/pack-golf-club.py . /path/to/karnataka.pbf src/ride/golf-club-data.json
```

The script checks the source SHA-256 against the pinned extract. Geographic
data © OpenStreetMap contributors, ODbL. The game's existing attribution
remains visible.
