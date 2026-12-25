# Regression suites

Run all suites from the repository root with `npm test`.

- `atlas/`: map streaming, geographic geometry, controls and analysis.
- `buildings/`: building explorer, graphics recovery and API tile reuse.
- `ride/`: ride physics, geography, controls, traffic, streaming and access.
- `pwa/`: installation, notification consent, storage, reminders and focus.
- `signal/`: City Signal chapters, playback and related rendering.

`project-root.mjs` anchors fixture paths and dynamic TS imports at the
repository root, so moving the test files does not change their inputs.
To run an individual suite, use `node --import tsx --test tests/ride/ride-physics.test.mjs`.
The Python browser and Cloudflare provisioning checks remain under `scripts/`.
