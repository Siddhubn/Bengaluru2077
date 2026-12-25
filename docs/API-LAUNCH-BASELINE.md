# Launch-target local API benchmark (#68)

Owner confirmed 100+ peak concurrent riders and a Vercel Hobby deployment on 25 December 2026. Tested runtime `70720c7d447c6ce36a570029a8df0f2daded8266`, Node.js v24.24.0, two independent local runs with 25/50/100/125 previously authenticated simulated sessions. **All 11,400 measured requests returned 200.** No hosted service, real weather provider, subscribers or production credentials were used. This is a bounded synthetic API burst, not 125 real browsers moving continuously or deployed capacity certification.

## Method

```sh
npm ci
npm run build
timeout 240s python scripts/benchmark-api-launch.py > api-launch-local.json
```

The [launch harness](../scripts/benchmark-api-launch.py) uses a fresh loopback Next server and a new synthetic signing key per cohort, with one genuine local passcode login and a building-manifest warm-up to verify the gate; no production gate behavior changes. The other sessions use unique test-only signatures validated by the actual server. Unauthenticated and tampered cookies return 401; all measured responses require private no-store. No login storm is modeled. Each session's three manifests and nearby 3 street, 2 building, 2 detail and 1 weather requests run in round-robin batches across Majestic, Silk Board, Indiranagar. The tile/weather batch is then repeated. There are at most 125 active client requests, one client worker per modeled rider; browsers might have more per rider, so this is a lower-envelope startup burst, not worst-case full client concurrency. Responses use identity encoding; bodies are validated then released. The existing synthetic slow/503/429/shard failure evidence remains in [the small baseline](API-CAPACITY-BASELINE.md).

## Results

Ranges across two independent runs, not confidence intervals. All 100/125 cohorts reached the stated peak in-flight request count. Local aggregate CPU-time/RSS proxies are not serverless billing metrics; elapsed includes queueing and client validation. The host load can vary; same source distribution is not citywide representative.

| Riders | Phase | Requests/run | Peak in flight | Batch seconds | Identity body bytes/run | CPU seconds | Peak tree RSS MiB | Errors |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | Initial manifests | 75 | 25 | 1.30–1.41 | 4,079,550 | 1.52–1.66 | 131.83–132.25 | 0 |
| 25 | First tile/weather | 200 | 25 | 2.55–2.80 | 18,165,281 | 2.59–3.32 | 175.48–205.89 | 0 |
| 25 | Repeat tile/weather | 200 | 25 | 2.85–2.94 | 18,165,281 | 2.89–3.04 | 207.04–240.14 | 0 |
| 50 | Initial manifests | 150 | 50 | 1.33–2.28 | 8,159,100 | 1.57–2.79 | 138.72–139.33 | 0 |
| 50 | First tile/weather | 400 | 50 | 4.16–9.40 | 36,213,502 | 4.76–12.87 | 205.13–208.14 | 0 |
| 50 | Repeat tile/weather | 400 | 50 | 3.44–4.14 | 36,213,502 | 3.62–4.05 | 263.61–302.94 | 0 |
| 100 | Initial manifests | 300 | 100 | 3.10–4.40 | 16,318,200 | 3.86–5.88 | 164.85–167.31 | 0 |
| 100 | First tile/weather | 800 | 100 | 9.58–12.12 | 72,949,856 | 10.35–12.41 | 249.54–268.60 | 0 |
| 100 | Repeat tile/weather | 800 | 100 | 9.16–13.38 | 72,949,856 | 7.59–12.81 | 288.19–311.05 | 0 |
| 125 | Initial manifests | 375 | 125 | 2.91–10.58 | 20,397,750 | 3.60–13.51 | 170.91–171.50 | 0 |
| 125 | First tile/weather | 1000 | 125 | 10.40–26.09 | 90,998,077 | 10.35–26.99 | 293.57–317.73 | 0 |
| 125 | Repeat tile/weather | 1000 | 125 | 11.05–18.95 | 90,998,077 | 10.62–17.49 | 317.05–326.09 | 0 |

Per-route latency at launch target (milliseconds, nearest-rank p50/p95):

| Riders | Phase | Route | N/run | p50 ms | p95 ms |
| ---: | --- | --- | ---: | ---: | ---: |
| 100 | First | street | 300 | 874–1079 | 1134–1618 |
| 100 | First | building | 200 | 1742–2034 | 4653–5254 |
| 100 | First | detail | 200 | 331–648 | 1370–2464 |
| 100 | First | weather | 100 | 241–375 | 284–581 |
| 100 | Repeat | street | 300 | 436–1115 | 574–1367 |
| 100 | Repeat | building | 200 | 1739–2493 | 4652–6339 |
| 100 | Repeat | detail | 200 | 458–535 | 1503–1988 |
| 100 | Repeat | weather | 100 | 146–195 | 278–390 |
| 125 | First | street | 375 | 725–2674 | 1147–3291 |
| 125 | First | building | 250 | 1942–3944 | 4506–8600 |
| 125 | First | detail | 250 | 576–1534 | 1894–4991 |
| 125 | First | weather | 125 | 445–1133 | 670–1408 |
| 125 | Repeat | street | 375 | 406–459 | 628–899 |
| 125 | Repeat | building | 250 | 1893–2877 | 5448–9754 |
| 125 | Repeat | detail | 250 | 878–1284 | 2946–4414 |
| 125 | Repeat | weather | 125 | 402–559 | 732–893 |

Full aggregate results, including each manifest percentile, are in [API-LAUNCH-BASELINE.json](API-LAUNCH-BASELINE.json). Each cohort used 3 synthetic weather upstream calls on the first tile/weather pass and zero additional on repeat.

### Measured bottleneck

All requests succeeded, but 125-rider building tile p95 reached 4.51–8.60 s initially and 5.45–9.75 s on repeat, close to the application's ~12 s tile request deadline. The route independently reads and inflates the same immutable packed tile for every request. [Issue #118](https://github.com/Siddhubn/namooru-RCB/issues/118) tracks an isolated improvement and controlled before/after comparison; do not relax deadlines or HTTP no-store, change map geometry, or remove features to improve numbers. Local transport and client validation also consume resources, so the exact cause and benefit must be measured.

## Hobby launch budget

The [official Hobby plan](https://vercel.com/docs/plans/hobby) currently includes 100 GB fast data transfer, 10 GB fast origin transfer, 4 CPU-hours, 360 GB-hours function memory, and 1 million function invocations per month; quotas apply across the account's usage and can change. A 100-rider initial sample returns about 89 MB of identity bodies, ~0.89 MB/rider before full client movement, JS/assets and additional requests. Compression, actual CDN/origin accounting, region, active duration, churn, repeat cache behavior and other projects may change billed traffic greatly. Do not convert these local body sizes or CPU proxies into a production concurrency promise. Confirm actual dashboard usage and an authorized resource-bounded staging window; define p95/error and budget limits before any phased external test. #68 remains open pending representative deployment validation, even if local bottlenecks are corrected. No paid upgrade or production load is authorized.
