# Ride cockpit and location search

- **Find a place** (magnifying-glass button in the ride toolbar) searches the starts already available in the current game world. Search by English or Kannada name, by known local aliases, by road, or by source way ID. **Enter** goes to the highlighted result; the arrow keys change the selection. Tapping a result works without entering text. An unmatched search does not move the bike. The optional map retains the original Start selector and routes.
- On phones and tablets the **ride** requires a landscape viewport. In portrait the controls are inert, simulation/input stops, and the existing bike position is preserved. The access page, homepage and standalone atlas aren't blocked by the gameplay requirement.
- The installed app requests landscape through its web manifest. In an ordinary browser the game can prompt for rotation but cannot force the OS to turn a locked screen. [Browser orientation rules](https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock) vary.
- The mobile ride uses a smaller cockpit: left-edge steering and right-edge throttle/brake, optional map, compact speed and gear, and a single menu for secondary controls and other views. Pause and location search remain available in the upper-right. Hold Brake to reverse, as before. Recover remains available in the menu and via **R** on a keyboard.
- No new routing service or speculative destination is involved. Selecting a result uses the same validated start-loading path as the former selector. Keyboard, controller and touch inputs, game physics, world data, and deployment access rules are unchanged.

### Current area and road

The HUD shows the current area first and the road below it, including in the compact landscape cockpit. Area labels come from nearby named OpenStreetMap locality anchors in the pinned 1 December 2026 Bengaluru extract, with a short-range label at Kodigehalli Gate. They are indicative, not legal neighbourhood boundaries. The road line uses the bike's active level so an elevated road doesn't inherit the name of the street below it. Roads without a mapped name and off-road surfaces are labelled as such. The lookup uses the in-game position only, with no device location or geocoding request.

The area table is derived from OpenStreetMap contributors under ODbL. To reproduce it, run `python scripts/pack-ride-areas.py /path/to/pinned-karnataka.pbf . src/ride/ride-area-data.json` (requires osmium and Shapely).
