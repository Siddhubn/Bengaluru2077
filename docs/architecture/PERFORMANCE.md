# Game verification and performance

## Current release baseline

The [PR #34 game PWA and reminder release](https://github.com/Siddhubn/namooru-RCB/pull/34), merged December 22, 2026, was verified with 277/277 passing full regression tests. Its final compatibility/resume fixes passed the focused 16-test suite, TypeScript check, production build, and local Chromium UI smoke test (simulated install event/permission/subscription). The production smoke check verified protected game access, street data, a temporary synthetic subscription with opt-out, and the scheduler endpoint with no reminders due. A physical device's OS-native installation or push delivery was not asserted by those checks.

For any new change, verify from that exact checkout:

```sh
npm ci
npm run check
npm test
npm run typecheck
npm run build
```

The [functional regression workflow and manual release matrix](../RELEASE-REGRESSION.md) cover pull-request checks and cross-browser smoke testing.

Use `npm run dev` for manual local checks; production-mode access must be configured privately (see [README](../../README.md)). A successful build or test suite does not establish frame-rate performance on a particular device.

## Citywide stream

The default ride is citywide within the mapped municipal boundary. It fetches indexed street/context (600 m), building (1,200 m) and street-detail (600 m) tiles near the player through first-party APIs. Nearby collision and geometry are decoded locally. Recently visited CPU data is retained in size- and count-bounded caches; distant rendering geometry is removed. The service worker does not cache the private game or maps for offline access. See [city ride coverage](../experiences/CITY-RIDE.md), [stream implementation](../../src/ride/city-stream.ts) and [game installation](../GAME-PWA.md).

The original Central and Majestic pilots use separate small world datasets. Their results must not be generalized to the streamed city mode. Live weather makes an optional first-party API request for the simulated neighborhood; it does not use device GPS.

## Representative performance measurements

A useful modern benchmark records the commit, OS/browser, CPU/GPU, RAM, viewport and rendering quality; distinguishes hardware from software WebGL; and separately measures cold start, frame-time p50/p95, network tile latency, decode/mesh costs, revisit cache hits and sustained memory behavior. Test dense routes, level crossings and repeated visits in the default city mode, with realistic desktop and mobile conditions. Mobile emulation is useful for UI/input checks but is not a physical mobile GPU measurement.

Current representative hardware and sustained-session benchmarks are tracked in [issue #39](https://github.com/Siddhubn/namooru-RCB/issues/39). Do not infer a measured regression or a 60 FPS promise from earlier screenshots or from automated tests.

## Historical first-sector browser checks

The following figures are kept as evidence of the original Central-sector prototype, not the current performance baseline.

- At that stage, 44 automated tests and the Node.js 24.24.0 build passed. This is not the current test count.
- One local run used headless Chromium 140.0.7339.0 on a Linux x86-64 cloud VM, software WebGL (ANGLE/SwiftShader), 1,280 × 800 viewport and Auto quality at a 0.58 render scale. The first visible speed HUD appeared after 2.94 s. Throttle reached 24 km/h; braking reached 0.
- In five seconds with recording enabled, median requestAnimationFrame interval was 200 ms; p95 was 367 ms (24 samples). The original compact sector map JSON was 451,230 bytes (about 117 KB gzip). These numbers describe the historical software stress case, not the current citywide loading cost or hardware performance.

Historical evidence: [chase](../../ride-evidence/central-chase.jpg), [rider](../../ride-evidence/central-rider.jpg), [touch layout](../../ride-evidence/central-mobile.jpg), [recorded ride](../../ride-evidence/central-ride.mp4). The historical `scripts/legacy/verify-ride.py` script captured that prototype; its older default route, labels and mobile layout should not be treated as the current citywide end-to-end benchmark.
