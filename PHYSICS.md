# Motorcycle physics

The riding beta runs [Rapier 3D](https://rapier.rs/) WASM in the browser. The physics unit is one metre, with 9.81 m/s² gravity. Position uses the atlas frame: +X east, +Z south, +Y up; heading zero faces north. The engine owns the simulation and steps it at 120 Hz; display transforms interpolate across fixed states. A 100 ms cap on catch-up prevents a suspended tab from simulating a backlog.

- The stable, 185 kg chassis body uses a collision capsule and continuous collision detection. When scene integrations supply fixed obstacle colliders, Rapier resolves contacts independently of steering.
- Front and rear contacts sample the configured driving surface 1.4 m apart. A bounded spring/damper supports the body at each axle; asymmetric front braking and rear throttle transfer are represented in the visual compression and grade changes influence acceleration.
- Throttle response, approximate torque, speed-based automatic gears, engine braking, drag, front-biased braking, a steer-angle speed limiter, lateral damping and lean are modelled by the motorcycle controller. The four presets change acceleration, top speed, steering, grip, lean and braking. Optional surface coefficients change simulated grip.
- A coverage check blocks movement into unprepared areas; a low-speed pivot assist allows turning back. Recovery moves the bike to the last selected valid spawn, clears velocity and resets the instruments.

This is an assisted, game-oriented model, not a validated motorsport or crash-dynamics simulator. The chassis stays upright for stability and the rendered lean is an approximation. The wheel contacts sample a shared surface rather than independently simulating deformable tyres or articulated swingarms. An OSM centreline alone does not establish ramps, lane rules, measured pavement grade or physics readiness; the active scene's data and coverage determine those limits.

Tests: `node --test ride-physics.test.mjs` under Node 24. These cover acceleration and braking, equal results at 30/120 display Hz, a Rapier obstacle collision, recovery, the coverage boundary, uphill dynamics and wet/preset differences.
