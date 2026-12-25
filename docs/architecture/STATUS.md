# Project status

This is the current architecture and scope of namooru-RCB's motorcycle simulator, interactive Bengaluru atlas and City Signal film. The game is available at [namooru-rcb.vercel.app/play](https://namooru-rcb.vercel.app/play). The separate [GitHub Pages demo](https://siddhubn.github.io/namooru-RCB/atlas/) serves the static atlas and film, not the Next.js motorcycle game.

## Implemented

- **City Free Ride:** default citywide exploration within the mapped Bengaluru municipal boundary (OSM relation 7902476 v42). Street/context tiles, building footprints and street details stream separately from the first-party APIs. Recently visited decoded tiles remain in a bounded in-memory cache while the ride stays open.
- **Motorcycle and environment:** assisted Rapier simulation with four handling presets, a 120 km/h asphalt ceiling, braking, reverse, in-place recovery, three cameras, mountable low kerbs and reduced-grip open ground. Solid objects, water, missing data and the city boundary still limit movement. Crashes are disabled in the playable game. Live Bengaluru time and model weather are supplemented by manual Day/Wet/Night presets and optional synthesized ride audio.
- **Mapped infrastructure:** selected connected flyovers and underpasses with modeled grades, street markings and dividers, skywalks, speed humps, Metro exteriors and supports, plus simulated trains and road traffic, BMTC stops and pedestrians. A road label or visible deck is not by itself proof of a drivable connection. See [ride coverage](../experiences/CITY-RIDE.md), [grade coverage](../data/GRADE-COVERAGE.md) and [underpass sources](../data/UNDERPASS-COVERAGE.md).
- **Scenery:** mapped building outlines and parts, photo-informed exterior models for selected landmarks and neighborhoods (including Hebbal, Majestic, KR Market, Sahakaranagar, Kodigehalli, Palace Grounds, Guttahalli, Windsor and Bangalore Golf Club). Most building heights and façades are estimates. The atlas preserves geometry inspection and provenance.
- **Cockpit:** searchable mapped start locations, dynamic locality and road HUD, optional minimap, keyboard/controller and touch controls, responsive menus, landscape-only riding on phones/tablets without losing the current position on rotation. The Central and Majestic pilots retain their guided routes; City Free Ride is not citywide turn-by-turn navigation.
- **Game-only PWA and reminders:** supported browsers can install the game. Installed users may opt in to occasional private Web Push reminders, with weekly limits and opt-out. The installed game still needs a network connection and the server-side access gate. See [install and notification details](../GAME-PWA.md).

## Confirmed limitations and next work

- The source is a dated OpenStreetMap snapshot, not a complete street survey. Missing geometry, uncertain access, unverified approach topology, estimated terrain elevations and modeled deck profiles limit riding coverage; some mapped flyovers/underpasses are intentionally scenery-only. Road markings and architecture are representative where exact details are unavailable.
- Traffic and trains are simulations, not live movement or transit schedules. Live weather is based on approximate simulation cells, not device GPS or street-level measurements.
- The game is a single-player exterior riding experience. Multiplayer, collectible progression, a full garage of distinct playable motorcycles and building interiors are outside the implemented scope.
- Real-device GPU performance and OS-native install/push delivery need representative device testing. The local/automated checks and historic first-sector measurements are described in [PERFORMANCE.md](PERFORMANCE.md); they are not a hardware frame-rate guarantee.
- Ongoing verified defects and improvements are tracked in the [GitHub issue tracker](https://github.com/Siddhubn/namooru-RCB/issues).

## Build and release

Use `npm ci`, `npm test`, `npm run typecheck` and `npm run build` before release; use `npm run dev` for local development. Production requires server-side access configuration and optional notification configuration (see [README](../../README.md) and [GAME-PWA.md](../GAME-PWA.md)). The repository does not require proprietary map-provider keys. Vercel deploys merges to `main`; protected preview/production configuration is separate from source code. Check current service-plan limits before adding resources.
