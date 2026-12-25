# Motorcycle physics

The motorcycle game runs [Rapier 3D](https://rapier.rs/) WASM in the browser. The physics unit is one metre, with 9.81 m/s² gravity. Position uses the atlas frame: +X east, +Z south, +Y up; heading zero faces north. The engine owns the simulation and steps it at 120 Hz; display transforms interpolate across fixed states. A 100 ms cap on catch-up prevents a suspended tab from simulating a backlog.

- The stable, 185 kg chassis body uses a collision capsule and continuous collision detection. When scene integrations supply fixed obstacle colliders, Rapier resolves contacts independently of steering.
- Front and rear contacts sample the configured driving surface 1.4 m apart. A bounded spring/damper supports the body at each axle; asymmetric front braking and rear throttle transfer are represented in the visual compression and grade changes influence acceleration.
- Throttle response, approximate torque, speed-based automatic gears, engine braking, drag, front-biased braking, a steer-angle speed limiter, lateral damping and lean are modelled by the motorcycle controller. The four handling presets change acceleration, steering, grip, lean and braking. The playable roadster shares a 120 km/h asphalt ceiling across those presets; local grip and surface limits still affect its motion.
- A coverage check blocks movement into unprepared areas; a low-speed pivot assist allows turning back. **R** or **Recover here** stops and steadies the bike at its current position, preserving the current grade. If newly loaded solid scenery overlaps the rider, recovery may move it to the nearest clear position on the same level within 5.5 m. If no safe point is found, it settles in place. Selecting a new start is a separate action that validates the destination and moves the bike there. The playable game disables crashes; collision barriers continue to block movement.

This is an assisted, game-oriented model, not a validated motorsport or crash-dynamics simulator. The chassis stays upright for stability and the rendered lean is an approximation. The wheel contacts sample a shared surface rather than independently simulating deformable tyres or articulated swingarms. An OSM centreline alone does not establish ramps, lane rules, measured pavement grade or physics readiness; the active scene's data and coverage determine those limits.

Tests: `node --import tsx --test tests/ride/ride-physics.test.mjs` (Node.js 24 was used in verification). These cover acceleration and braking, equal results at 30/120 display Hz, a Rapier obstacle collision, recovery, the coverage boundary, uphill dynamics and wet/preset differences.

## Street handling refinement

Lever pressure now ramps in and releases over time. Front and rear modelled load follows the force the tyres actually support and the road grade. Each contact has a shared cornering/braking budget: braking while leaned over gives up some available braking force. Grip on a wet, unpaved, or otherwise lower-grip surface produces more lateral drift and less supported force. The optional local grip sampler reads ahead/behind at 20 Hz; the environment coefficient multiplies these samples. Instrument and model state include estimated front load, brake pressure, tyre slip and signed pitch from grade and load. These signals are simulation estimates, not tyre or road measurements. The game-mode roadster drivetrain described below is the current playable configuration.

Historical handling comparison: a deterministic flat-world Rapier test starts from 14.56 m/s (52.4 km/h), then brakes until below 0.07 m/s. It runs at 120 physics steps per second with 60 Hz input under Node 24:

| Input | Previous stop distance | Current stop distance | Current time |
| --- | ---: | ---: | ---: |
| Straight, dry | 10.18 m | 11.44 m | 1.52 s |
| Straight, model grip factor 0.55 | 16.60 m | 14.56 m | 1.97 s |
| Dry with 90% right steer | 10.18 m | 14.43 m | 1.80 s |

Distances are accumulated along the simulated path, not straight-line displacement. The smaller wet/dry gap is a consequence of per-axle load allocation and the replacement of a direct wet braking multiplier with a grip ceiling. This is a repeatable behaviour check, not calibration against a road vehicle. Four additional regression tests check brake progression, brake/steering competition, bounded local-grip sampling with weather, and slope-aware recovery.

### Reference roadster drivetrain

The playable roadster uses the [Hero Xtreme 200R owner manual](https://www.heromotocorp.com/content/dam/hero-aem-website/in/service-owner-manual/Xtreme_200R_%28June_2018%29.pdf#page=10) for 149 kg kerb mass, 1.338 m wheelbase, 17-inch tyre dimensions, five transmission ratios, 1400 rpm nominal idle, 17.1 Nm at 6500 rpm and 13.5 kW at 8000 rpm. The rest of the curve, suspension travel, shift points, soft rev limit, drag and 74 kg rider are approximate game calibrations, not measured specifications. It models five automatically selected gears, momentary drivetrain unloading during shifts, clutch slip near walking pace, and stronger engine braking in lower gears. It is not a measured dyno simulation. The rear wheel's available grip still caps drive and preserves the existing curb, braking, in-place recovery, and no-crash rules.

Traffic uses a game calibration of the [Intelligent Driver Model](https://mtreiber.de/MicroApplet/IDM.html), with class-specific acceleration, braking and following distances, curved transitions between connected roadway segments, and lean based on speed and turn rate. The curves are limited to mapped road surfaces where they can be fitted safely.

The playable roadster has a **120 km/h** asphalt ceiling in all handling presets. Its drag uses a representative air density and an estimated rider/bike drag area (calibrated to retain the game ceiling), not an aerodynamic measurement. Off-road surfaces keep their lower speed caps; steering and wet grip still depend on available traction. At the higher speed, the fixed step also samples its midpoint for solid obstacles. The front and rear wheels independently roll with accepted travel at the nominal tyre radii, and the existing collision/recovery/surface rules are unchanged. Traffic retains its own mapped and modelled speeds.
