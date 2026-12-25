# Functional release regression gates

The repository workflow `Regression gates` runs for pull requests, pushes to main, and manual dispatch. It installs the locked dependency tree with `npm ci` on Node 24.24.0, then checks syntax, types, the full Node regression suite, and a production build. Separate browser jobs test Chromium, Firefox and WebKit against fresh local production-mode servers, using Playwright 1.62.0 on Python 3.12.16. Each job has a time limit; browser cases use bounded waits and isolated contexts. The workflow uses read-only repository permissions, does not use repository secrets, and runs the PR checkout (never `pull_request_target`).

Treat failed checks as blocking review. Repository administrators should make the four stable check names mandatory in the main-branch ruleset after the first successful run. The checked-in workflow itself does not change branch protection:

- Syntax, types, tests and production build
- Browser smoke (chromium)
- Browser smoke (firefox)
- Browser smoke (webkit)

## Reproduce locally

```sh
npm ci
npm run check
npm run typecheck
npm test
npm run build
python -m pip install playwright==1.62.0
python -m playwright install chromium firefox webkit
python scripts/smoke-browser.py --browser chromium
python scripts/smoke-browser.py --browser firefox
python scripts/smoke-browser.py --browser webkit
```

On Linux, install the Playwright browser system dependencies first if necessary (`python -m playwright install --with-deps <browser>`). For a separately installed matching browser, the script accepts `--executable /path/to/browser`. The test starts its own loopback server with ephemeral passcode and signing keys, never prints them, and shuts it down afterward. It blocks external browser traffic, notification requests and weather requests; no production endpoint, credential, push provider or real notification is needed.

Smoke cases: gated landing, Android/iOS mobile-profile numeric and mixed passcode entry (Chromium touch emulation; other desktop engines may not expose touch hardware), invalid rejection, typed entry, browser clipboard paste in Chromium (multi-character insertion in other engines), and programmatic fill, City/Central/West ride startup, camera control and scope-accurate Street details data/coverage/inspection links, Central failed world request/retry, stale/invalid/unavailable ride deep-link fallback notices, Find a place and canonical access renewal, alternate grade and building deep links, Whitefield-to-Vidhana Soudha inspection return with actual warm and bounded-cache cold recovery, local tile failure/retry, frozen rider pose and input, and explicit new start, time-controlled live weather freshness/grip and expiry, BMTC optional data 503 recovery and 401 renewal, cockpit keyboard focus entry/return, native select Escape, paused overlay return and compact/rotation, ride modal input/physics suspension with simulated controller, pointer, native install and permission prompts and landscape rotation, atlas and City Signal first render/controls, street/drone WASD and arrow constraint equivalence, corrupted IndexedDB tile recovery and healthy reload, partial Atlas Discover results on full-index 503/timeout, explicit retry and complete category/radius searches including genuine zero, and held/failed film chapter boundary, direct and backward seeks, protected Atlas/film 401 renewal, fatal geometry worker recovery (including a blocked replacement), and standalone manifest fallback, Buildings normal and forced 2D rendering, repeated real WebGL loss/restoration and preserved 2D fallback, with rapid view cancellation/re-request, responsive tile coverage/overview, 503 retry and 401 re-entry preserving the selected view, plus an isolated stalled HTTP 200 tile body that recovers after one deadline retry and a late pre-click 503 that cannot undo explicit Retry. Chromium must render the real 3D scenes using software WebGL. Firefox/WebKit may lack WebGL in the runner; a clearly identified WebGL fallback is accepted and logged as **not a 3D pass**. Other initialization errors fail. This is not hardware performance certification or proof of native install or notification delivery.

The reminder policy regression uses synthetic subscriptions only. It checks re-enabling an existing subscription as a return, idempotent repeated enables, heartbeat/cron claim ordering, original consent and weekly-send retention, and the two-reminder cap. Synthetic 249/250/251 enrollment, expiry and same-endpoint key rotation, fair 25-claim batches, and in-memory CAS conflicts verify bounded capacity and safe opt-out. The isolated browser fixture exercises distinct capacity/503 messaging, local subscription cleanup, successful retry and opt-out without showing a real notification. The tests do not exercise real storage capacity or push delivery.

The street-life graph regression executes the actual bounded simulation and collision contact on local fixtures: no spawn in proven nearby terminal chains, delayed tile reconnection, blocked/revalidated turns, visible stationary collision, off-camera retirement, separate grade layers, normal red-signal waits and full BMTC dwell. A visible stranded vehicle remains collidable; the ride offers a turn-back or Street life option rather than making it disappear in front of the rider. This is functional simulation evidence, not citywide hardware performance certification.

## Manual verification matrix

For a candidate release, record commit, OS/browser/device, hardware or software renderer, result (pass/fail/not available), and reproducible evidence. A physical-device row stays unverified until tested on that device. Create focused issues for verified defects, not guesses.

| Environment | Functional checks |
| --- | --- |
| Desktop Chrome and Edge | Gate/renewal, all three rides, keyboard acceleration/braking/steering/recovery, camera and location controls, resize, all map and film views. |
| Desktop Firefox | Same flows, browser-specific WebGL and download behavior, gamepad if supported; record genuine unsupported capabilities. |
| Safari on macOS | Same flows, gesture and WebGL behavior, download controls, Add to Dock if offered. |
| Android Chrome, physical phone | General password keyboard, numeric/mixed passcode entry, native paste/password-manager fill; portrait/landscape rotation guidance, touch controls and multi-touch, suspend/resume, install/uninstall evidence, safe opt-out in a disposable installed instance. |
| iOS Safari, physical iPhone/iPad | General password keyboard, numeric/mixed passcode entry, native paste/password-manager fill; landscape layout, touch controls, Add to Home Screen/Open as Web App, suspend/resume, permission behavior and safe opt-out in installed app. |
| Any supported controller | Connect/disconnect, steering, throttle/brake, pause/recovery; no stuck inputs. |
| WebGL disabled / context loss | Explicit ride/atlas/film fallback, Buildings 2D mode, context restoration or accurate failure and retry, no misleading ready state. |
| Reduced motion / accessibility | Keyboard focus, Escape/dialog behavior, readable status notices, reduced-motion film chapter navigation, zoom and touch accessibility. |
| Sound and notifications | Silent by default, sound only after opt-in; permission granted/denied, reminder enable/opt-out, offline and server failure in an authorized disposable environment. Never send real notifications during smoke tests. |

Performance measurements remain separate in [issue #39](https://github.com/Siddhubn/namooru-RCB/issues/39), and backend concurrency capacity in [issue #68](https://github.com/Siddhubn/namooru-RCB/issues/68). Do not infer those results from a functional test, mobile emulation or software WebGL. The [bounded local API baseline](API-CAPACITY-BASELINE.md) is preliminary evidence only; it does not establish deployment capacity.

### Public GitHub Pages layout

The Chromium regression job also runs `python scripts/smoke-static-pages.py` against a disposable static HTTP server using the real `/namooru-RCB/` repository prefix. It verifies the three showcase links, all five section anchors, copy controls, mobile layout, ordinary tracking links, old shared-view query/fragment preservation, actual public Atlas rendering and City Signal. No external provider traffic or credentials are used.
