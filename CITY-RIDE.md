# Ride Bengaluru

Open [City free ride](https://bengaluru2077.vercel.app/play), then choose a neighborhood in **Start**. For example, [Whitefield](https://bengaluru2077.vercel.app/play?start=whitefield), [Indiranagar](https://bengaluru2077.vercel.app/play?start=indiranagar), or [Jayanagar](https://bengaluru2077.vercel.app/play?start=jayanagar). You can turn simulated traffic and pedestrians off in **Setup**. The original [Central](https://bengaluru2077.vercel.app/play?world=central) and [Majestic](https://bengaluru2077.vercel.app/play?world=west) rides retain their guided routes.

- Streets are streamed from 600 m cells. Collision uses the same mapped street data as the rendered road surface. Only roads loaded nearby are considered; rider physics and controller inputs are unchanged.
- The ride streams the same 742,491 outlines and 404 building parts available in the [building explorer](https://bengaluru2077.vercel.app/buildings). Only nearby buildings are meshed while you ride. Tagged heights, roof forms and materials are preferred when available; most façades and heights are estimates. The photo-referenced central landmarks are retained.
- The source contains 107,914 eligible surface-road ways (13,456 km of clipped centrelines), 14,402 pedestrian ways, 1,366 traffic-signal nodes, and 4,203 rail or grade-separated ways in 2,099 street/context tiles. These are snapshot-derived way and node counts, not the count of named streets, connected routes, working junctions or physical structures. Some pedestrian and land features may be unmapped or omitted by filters.
- Cars, bikes, autos, buses and walkers are simulated, not a live traffic feed. Vehicles use left-hand lanes, can continue along connected road segments, yield to vehicles and the rider in front, and respond to illustrative light cycles at mapped signals. Walkers use mapped footways and tagged sidewalks; crossings, real schedules and turning restrictions are not simulated. This is not a traffic engineering model.
- Only eligible at-grade road surfaces are drivable. Municipal coverage is not the same as drive connectivity. There may be disconnected pockets and breaks where a restricted road, flyover, or tunnel is the only real connection. Elevated ways are drawn at illustrative heights; below-grade ways are shown on the minimap. The ground is not surveyed and the ride does not recreate every physical building or streetscape.

## Data and reproduction

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, same December 1, 2026 OsmAnd PBF and municipal relation [7902476 v42](https://www.openstreetmap.org/relation/7902476/history/42) as [CITY-BUILDINGS.md](CITY-BUILDINGS.md). Data files are in `data/ride-city`. No Google, proprietary panoramas, or credentials are needed.

```bash
python -m pip install osmium shapely
python scripts/pack-ride-city.py /path/to/pinned-karnataka.pbf data/ride-city
npm ci
npm test
npm run build
```
