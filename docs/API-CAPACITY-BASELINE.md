# API capacity: bounded local baseline (issue #68)

Measured on the application runtime at `bab390dda9fd9f004eb519c04d70962962b03943` on 24 December 2026 UTC using Node.js v24.24.0 on Linux cloud software. Two independent executions of the same final harness completed successfully; raw aggregate evidence is in [API-CAPACITY-BASELINE.json](API-CAPACITY-BASELINE.json). **These are preliminary loopback measurements, not a production concurrency limit, SLA, function billing estimate, sustained-user simulation, real-device benchmark, or evidence that a particular deployment plan is adequate.**

## Reproduce safely

```sh
npm ci
npm run build
python -m py_compile scripts/benchmark-api-local.py
node --check scripts/api-capacity-fixture.mjs
timeout 120s python scripts/benchmark-api-local.py > api-capacity-local.json
```

The [harness](../scripts/benchmark-api-local.py) starts a new production-mode Next server on an ephemeral **127.0.0.1** port per scenario. It whitelists ordinary process environment variables, generates disposable passcode/signing keys, authenticates through the actual gate, and checks denied API access and no-store. It cannot accept a deployment URL, real credentials or unbounded concurrency. The [preload](../scripts/api-capacity-fixture.mjs) is used only by this script, blocks external fetches, supplies synthetic model responses and injects a packed-file-open failure. No production, Vercel, Open-Meteo, Blob, push-provider, subscriber or actual user data was contacted. Telemetry is disabled for these fixture processes.

Cold means the first map requests after a fresh process and authentication (server startup/auth not included; OS filesystem cache may already be warm). Warm repeats the same API requests, not a browser decoded-tile cache hit. Each simulated session receives three manifests and a nearby sample of three street/context, two building, two detail and one model-weather requests; 1 user uses Majestic, 2 add Silk Board, 4 add Indiranagar and another Majestic. These are small request bursts, not real moving players. A client thread limit of 28 bounds simultaneous HTTP requests; a 32-request batch can queue. Every response body is consumed and successful map IDs/counts validated. No retry is silently counted as success.

## Healthy baseline

All 266 measured healthy requests across the two runs returned 200 (0% non-2xx); denied unauthenticated access returned 401. The table shows ranges across the two separate samples, not a confidence interval. Bytes are actual identity-encoded response bodies, excluding headers/TLS. RSS is sampled **sum of local server-process-tree resident memory** (can double-count shared pages), not JS/GPU heap, Vercel function memory or billed resources. CPU is local process-tree CPU-time delta; the elapsed time includes queued requests. The workload changes with the cohort, so do not extrapolate a scale curve.

| Sessions | Phase | Requests/run | Max in flight | Batch wall ms | Body bytes/run | CPU seconds | Peak RSS MiB | Non-2xx/run |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Cold manifests | 3 | 3 | 87.75–152.25 | 163,182 | 0.090–0.160 | 109.72–110.20 | 0 |
| 1 | Cold tile + model | 8 | 8 | 161.72–256.22 | 634,217 | 0.220–0.360 | 123.10–124.85 | 0 |
| 1 | Warm tile + model | 8 | 8 | 81.43–84.46 | 634,217 | 0.080 | 124.45–124.97 | 0 |
| 2 | Cold manifests | 6 | 6 | 118.60–148.01 | 326,364 | 0.140–0.180 | 113.11–113.38 | 0 |
| 2 | Cold tile + model | 16 | 16 | 162.48–307.83 | 1,151,374 | 0.210–0.310 | 124.62–124.91 | 0 |
| 2 | Warm tile + model | 16 | 16 | 171.53–206.79 | 1,151,374 | 0.190–0.250 | 132.67–134.28 | 0 |
| 4 | Cold manifests | 12 | 12 | 150.52–247.94 | 652,728 | 0.180–0.300 | 120.44–120.50 | 0 |
| 4 | Cold tile + model | 32 | 28 | 355.70–360.05 | 2,825,600 | 0.440–0.480 | 139.26–142.43 | 0 |
| 4 | Warm tile + model | 32 | 28 | 217.61–325.79 | 2,825,600 | 0.250–0.340 | 144.26–146.01 | 0 |

For the four-session cohort the per-route local latency ranges (nearest-rank percentiles, small sample N) were:

| Phase | Route | N/run | p50 ms | p95 ms | Body bytes/run |
| --- | --- | ---: | ---: | ---: | ---: |
| Cold | street | 12 | 67.91–146.00 | 234.10–280.99 | 610,922 |
| Cold | building | 8 | 76.38–121.51 | 253.39–268.16 | 2,132,676 |
| Cold | detail | 8 | 93.34–148.97 | 294.46–323.15 | 80,656 |
| Cold | weather | 4 | 263.44–310.54 | 268.30–318.65 | 1,346 |
| Warm | street | 12 | 66.34–96.83 | 166.85–210.84 | 610,922 |
| Warm | building | 8 | 82.97–118.87 | 182.30–220.10 | 2,132,676 |
| Warm | detail | 8 | 94.15–145.60 | 178.90–212.27 | 80,656 |
| Warm | weather | 4 | 166.26–196.31 | 175.15–209.48 | 1,346 |

Raw evidence contains all cohorts' per-route p50/p95, statuses, bytes, elapsed time, peaks and CPU proxies. Healthy weather used one, two and three synthetic upstream calls for 1, 2 and 4 sessions respectively; the repeated Majestic cell reused work/cache. Repeating the warm requests made zero additional upstream calls. This confirms warm-worker behavior only, not a distributed provider budget.

## Fault injection and degraded behavior

Four parallel same-cell weather requests against each fresh server were followed by four immediate repeat requests inside the cooldown. The slow fixture waits 7 seconds unless the real 6-second route deadline aborts it; HTTP 503 and 429 are injected at the provider boundary. All fail closed with a 503 and `Retry-After: 60`, without invented weather. One synthetic upstream call serves all eight client requests in each fault case; actual client retry behavior remains covered separately in the existing weather-client tests. Packed map calls continue returning 200.

| Synthetic upstream | Initial responses | Initial weather p95 ms | Cooldown-repeat p95 ms | Upstream calls per 8 requests | Subsequent maps |
| --- | --- | ---: | ---: | ---: | --- |
| slow | 503 ×4 | 6039.47–6047.37 | 47.57–52.43 | 1 | 200 ×2 |
| 503 | 503 ×4 | 68.49–99.07 | 58.04–73.12 | 1 | 200 ×2 |
| 429 | 503 ×4 | 88.09–89.78 | 72.69–144.59 | 1 | 200 ×2 |

In the separate packed-storage outage, only the local building shard opens were forced to fail; building tile returned 503 while street and detail returned 200 in both runs. The unconfigured optional reminder API returned 503 and never accessed Blob or sent a notification. This does not test the actual Blob provider under contention. The browser's weather fallback/expiry, protected 401 renewal and map retry regressions remain separate functional evidence; [release regression matrix](RELEASE-REGRESSION.md).

## Remaining launch decision

This preliminary test shows that the modest measured loopback bursts and synthetic failure paths behaved as expected. It cannot establish safe production capacity, latency budgets or service-plan limits. Before closing [#68](https://github.com/Siddhubn/namooru-RCB/issues/68), agree the expected peak concurrent riders, session arrival and movement mix, acceptable p95 latency/error budgets, actual Vercel plan/runtime/region, authorized disposable staging environment, provider request/bandwidth/function resource budget and test window. Verify the plan's current limits at that point. Conduct gradually stepped, bounded cold/warm and sustained staging measurements including latency, non-2xx, function CPU/memory, transfer, concurrent requests and retry amplification; separate weather provider failure and storage fault from normal load. Monitor these metrics, not merely successful page loads; open scoped issues for measured bottlenecks. Keep private no-store and auth checks intact. Never load-test production without separate authorization, window and budget.
