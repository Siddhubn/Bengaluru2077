# City free-ride benchmark

The first-sector timing report predates the tiled Bengaluru ride. This harness exercises the present game through the same controls available to players; it does not simulate movement by teleporting the motorcycle directly or alter scenery quality limits. It is an engineering diagnostic, not a claim of a target frame rate on every device.

## Run

From a normal checkout, install dependencies and build the production application. Use a **disposable local access fixture** (do not copy production access secrets into scripts or source). The benchmark accepts that fixture passcode only through the process environment. The game remains behind its normal server-side access protection.

```sh
npm ci
npm run build
```

For a new disposable fixture, generate random credentials **instead of** using the production values. In one Bash terminal after the build:

```sh
export RIDE_BENCHMARK_PASSCODE="$(node -e 'process.stdout.write(require("crypto").randomBytes(18).toString("hex"))')"
read -r RIDE_ACCESS_VERIFIER RIDE_ACCESS_SIGNING_KEY < <(node --input-type=module - <<'JS'
import {randomBytes,scryptSync} from 'node:crypto';
const salt=randomBytes(24);
const hash=scryptSync(process.env.RIDE_BENCHMARK_PASSCODE,salt,32,
  {N:32768,r:8,p:1,maxmem:96*1024*1024});
console.log(salt.toString('base64url')+'.'+hash.toString('base64url'),
  randomBytes(32).toString('base64url'));
JS
)
export RIDE_ACCESS_REQUIRED=1 RIDE_ACCESS_VERIFIER RIDE_ACCESS_SIGNING_KEY
npm start -- --hostname 127.0.0.1 --port 8195 >/tmp/namooru-bench-server.log 2>&1 &
BENCH_SERVER_PID=$!
trap 'kill "$BENCH_SERVER_PID" 2>/dev/null || true' EXIT
```

Once the test server is ready, in that same terminal (or another terminal holding the fixture passcode only):

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/benchmark-city-ride.py --base http://127.0.0.1:8195 \
  --profiles desktop mobile --qualities Low High --ride-seconds 45 \
  --cold-starts majestic grade-40696221 indiranagar-metro \
  --output /tmp/namooru-city-benchmark.json
```

Use `--browser /path/to/chromium` for a local browser; use `--software` only when deliberately benchmarking SwiftShader/software WebGL. `--headed` makes a native desktop GPU run possible. Do not compare different renderers, device pixel ratios or quality presets as if they were the same hardware. The default mobile profile is Chromium emulation (landscape, touch, DPR 2); it is **not** a real Android/iOS device.

Each fresh case measures the cold ride startup at one of Majestic, Silk Board's existing Hosur Flyover viewpoint, or Indiranagar Metro. It then holds the actual throttle (desktop W or mobile pointer/touch accelerator) for the requested wall-clock interval, changes location using **Find a place**, returns to the original location, visits the remaining place, and revisits the original location. The report separates cold, drive and in-session jump phases. The displacement and peak speed distinguish an actual sampled ride from a stationary/stalled sample. A completed phase is successful measurement, not a proof of a traversable route.

## Metrics and scope

The authenticated `/play?benchmark=1` URL enables a bounded, in-memory recorder. Ordinary game sessions do not allocate the recorder or query browser performance metrics. No performance results are transmitted or persisted by the game. The harness writes its local JSON report deliberately; it records renderer/device capabilities and simulated position, not browser access credentials, actual user location, or notification data.

- `launch.spawnReady` and `launch.firstRender`: milliseconds since browser navigation origin. The latter marks the first completed renderer submission, not display/GPU completion. The separate wall-clock observation includes driver polling overhead.
- `frame.interval` and `frame.cpuWork`: actual foreground animation-frame interval (not the physics catch-up step) and synchronous game-loop work. p50/p95 use nearest-rank percentiles of up to the latest 4,096 samples; count, total and maximum cover the entire phase.
- `*.fetchBody`: response request through body-read completion, including scheduling/network/server/transfer wait. `*.jsonParse` and `*.decodeIndex` measure JavaScript parsing and the street/building/detail data preparation separately. Benchmark mode reads response text before parsing so this diagnostic itself is not a precise measure of the normal browser's internal JSON pipeline.
- `street.mesh`, `detail.mesh`, `buildings.prepareMesh`, `buildings.meshBatch`: synchronous geometry work, including the existing incremental building mesh budget. `render.submit` is CPU-side renderer submission, **not GPU execution time**.
- Warm-hit, eviction, request, cancellation and failure counters distinguish recent decoded-cache reuse from additional fetches. A return beyond the bounded warm cache may legitimately reload data. Gauges include active/warm tile counts, requests in flight, draw calls, triangle count, geometry and texture counts.
- Heap values are optional, Chromium-specific JavaScript heap samples, not process RSS, VRAM, or a complete memory/leak measurement. Use real device diagnostics for sustained-session resource growth.

## Run on your own device (no script or debugging tools required)

Open [Majestic](https://namooru-rcb.vercel.app/play?benchmark=1&start=majestic), unlock the game normally, and use **Setup** (on phones/tablets, rotate into landscape, then open **Ride menu → Setup**). The benchmark controls appear only in this explicit diagnostic mode.

1. Select Low quality and close Setup. Reload the location link after changing quality to get a fresh navigation under the chosen preset. Protected map HTTP responses are not stored; a fresh browser session is still useful for a cold launch with browser and renderer initialization. Note the conditions in the report.
2. Wait for the scene to render, open Setup, and choose **Download benchmark** to preserve the cold launch JSON. Save or rename each downloaded report on your device.
3. Choose **Reset measurements**, close Setup, and ride via normal controls for at least 45 seconds. Reopen Setup and download a second report. Reset clears previous samples, including the cold launch; download before resetting. The ride.activeMs, ride.distanceM and ride.frameInterval metrics distinguish actual riding from waiting in menus. They exclude pauses, location jumps and recovery.
4. Use Find a place to travel to Silk Board's existing Hosur flyover or Indiranagar Metro, then return to Majestic **without reloading**. Save snapshots before and after the return, checking warm-hit and request counter differences. Do not reset between the before/after snapshots.
5. Repeat steps 1–4 for [Silk Board](https://namooru-rcb.vercel.app/play?benchmark=1&start=grade-40696221) and [Indiranagar Metro](https://namooru-rcb.vercel.app/play?benchmark=1&start=indiranagar-metro); repeat for High quality on both a desktop/laptop GPU and a physical landscape phone/tablet. Keep quality, weather, street life and controls constant within each measurement phase.

The JSON includes current settings and OS class, viewport/canvas size and sampled metrics, but not URLs, credentials, GPS or browser history. No uploads occur automatically. Record the device model/GPU, browser/version, thermal conditions and battery/power mode separately; distinguish browser emulation from native hardware. Share reports only if desired. The download is requested through the browser; on a device that doesn't support file downloads, the existing optional debugging snapshot API remains available. The report metadata reflects the settings at download time, so avoid mixed-quality phases.

## Acceptance

Collect paired Low/High desktop and physical-mobile readings on representative GPU/CPU hardware, run at least a sustained 45-second drive in all three locations, and compare cold/revisit behavior. Use the report to set device-appropriate budgets before making performance claims or changing geometry. A cloud/software pass cannot close the real-hardware benchmark requirement of [issue #39](https://github.com/Siddhubn/namooru-RCB/issues/39).

## Cloud smoke baseline (2026-12-22)

This is a **headless software stress observation while the shared cloud CPU was busy with other development/test jobs**. Chromium 158.0.8127.0 reported ANGLE Vulkan SwiftShader (Subzero); Linux x86-64, browser-reported 9 logical cores and 8 GB device memory. This is neither a desktop GPU benchmark nor a physical phone result. The requested throttle interval was 8 seconds, with 3 seconds of scene settling after each start. Browser scheduling delays sometimes extended the observed interval.

The desktop Low case completed all three location phases and four Find-a-place jumps with no HTTP or page errors. Cold navigation at Majestic observed the first renderer submission at 43.506 s (Playwright observed 44.616 s; 742 × 380 render canvas, 1280 × 720 viewport). Only five road tiles and no completed building mesh were visible at the first cold snapshot, so it was not a fully loaded scenery time.

| Location (desktop Low/software) | Frame samples | Frame p50 (ms) | Frame p95 (ms) | Wall time (s) | Displacement (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Majestic | 18 | 366.6 | 5,366.5 | 19.71 | 0.04 |
| Silk Board / existing Hosur flyover | 3 | 783.3 | 1,316.6 | 8.39 | 0.00 |
| Indiranagar Metro | 8 | 183.3 | 3,016.5 | 8.30 | 0.32 |

These are **stationary or nearly stationary stress samples**, not verified sustained riding. In particular, software frame intervals and the existing fixed-step catch-up cap limit simulation advancement under the observed extreme CPU stalls. Do not extrapolate these percentiles (especially the three-frame sample) into an FPS or gameplay claim.

Both distant returns to Majestic did restore **9 street / 5 building / 6 detail decoded tiles**, without new requests for those tile kinds during either revisit phase. The two UI-driven returns took approximately 34.243 s and 7.813 s respectively; cache reuse is demonstrated, but a speedup cannot be inferred from these noisy times. Street district mesh CPU p95 varied from about 143 ms to 1,494 ms across jump phases. The largest measured transfer/body-read p95 was about 4,066 ms (includes browser scheduling wait). The reported JavaScript heap rounded to 123 MB during these short drive samples; it does not establish a memory bound.

**Next step:** use a controlled desktop GPU and physical landscape-phone run to determine whether the synchronous street mesh work and frame spikes reproduce, then profile and incrementally schedule any verified bottleneck. No renderer detail, map coverage, or physics was removed to improve a software-only measurement.
