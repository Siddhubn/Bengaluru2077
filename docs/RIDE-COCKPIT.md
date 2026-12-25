# Game cockpit

The `/play` experience uses an edge-mounted cockpit rather than website-style overlays. The current locality and road stay in the upper left, search and ride actions in the upper right, speed/gear/segmented RPM in the lower left, and the optional radar in the lower right. The desktop experience still offers keyboard shortcuts and all existing ride settings.

## Phone and tablet

Landscape is required. Steering is on the left thumb, gas and brake/reverse on the right thumb. Press and hold gas while steering; release either finger independently. Hold brake after stopping to reverse. The phone-sized buttons have distinct shapes, glyphs and captions, and show a pressed state. The central view remains free of controls. Search, radar, installation/reminders, options and pause use separate toolbar icons. The options menu contains camera, sound, recovery, setup and other experiences; the radar stays hidden by default on compact screens.

Pause freezes the existing ride simulation and opens a resume/setup/location menu. Settings and location search clear held inputs. Changing to portrait suspends riding; rotate back to resume. A narrow non-touch desktop uses a compact toolbar without forcing landscape or touch controls. Installation and reminders remain opt-in and game-only, now reachable even when the site navigation is hidden. Their transient offers are suppressed visually when a panel or pause menu is open; the explicit action remains available.

## Implementation limits

No map, traffic, collision, physics, lighting, access/session, notification delivery or service-worker behavior is changed. The presentation uses existing local fonts, CSS and inline SVG (no external assets or additional WebGL passes). Gauge values are derived from the existing HUD sample; reduced-motion preferences disable the loading animation and button transitions. PWA native install behavior remains browser-dependent.

Regression coverage: `tests/ride/ride-game-hud.test.mjs` exercises gauge values, reverse display, four explicit control faces, independent input holds and compact desktop mode. Browser validation should cover a landscape touch device and keyboard desktop, opening and dismissing pause/setup/search/radar, rotation, and game-only installation. Emulated mobile testing is not equivalent to physical device validation.

## Existing search and location behavior


- **Find a place** (magnifying-glass button in the ride toolbar) searches the starts already available in the current game world. Search by English or Kannada name, by known local aliases, by road, or by source way ID. **Enter** goes to the highlighted result; the arrow keys change the selection. Tapping a result works without entering text. An unmatched search does not move the bike. The optional map retains the original Start selector and routes.
- On phones and tablets the **ride** requires a landscape viewport. In portrait the controls are inert, simulation/input stops, and the existing bike position is preserved. The access page, homepage and standalone atlas aren't blocked by the gameplay requirement.
- The installed app requests landscape through its web manifest. In an ordinary browser the game can prompt for rotation but cannot force the OS to turn a locked screen. [Browser orientation rules](https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock) vary.
- The mobile ride uses a smaller cockpit: left-edge steering and right-edge throttle/brake, optional map, compact speed and gear, and a single menu for secondary controls and other views. Pause and location search remain available in the upper-right. Hold Brake to reverse, as before. Recover remains available in the menu and via **R** on a keyboard.
- No new routing service or speculative destination is involved. Selecting a result uses the same validated start-loading path as the former selector. Keyboard, controller and touch inputs, game physics, world data, and deployment access rules are unchanged.

### Current area and road

The HUD shows the existing nearest named mapped boarding stop when within 300 m, labelled Near bus stop, and the road below it, including in the compact landscape cockpit. A bounded switch margin keeps labels stable across nearby stops and opposing platforms. When no qualifying stop is nearby or the rider is on a separated deck, existing pinned 1 December 2026 OpenStreetMap locality anchors remain the fallback (including Kodigehalli Gate). These map labels are indicative, not legal neighbourhood boundaries or guaranteed bus access. The road line uses the bike's active level so an elevated road doesn't inherit the name of the street below it. Roads without a mapped name and off-road surfaces are labelled as such. The lookup uses the in-game position only, with no device location or geocoding request.

The compact stop-name HUD table is reproduced from the unchanged existing map asset with `node scripts/build-ride-bus-stop-labels.mjs`. Physical stop labels, signage and street-life loading are unchanged. The locality fallback table is derived from OpenStreetMap contributors under ODbL. To reproduce it, run `python scripts/pack-ride-areas.py /path/to/pinned-karnataka.pbf . src/ride/ride-area-data.json` (requires osmium and Shapely).
