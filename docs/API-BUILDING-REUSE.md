# Issue #118: bounded building tile work reuse

The [launch baseline](API-LAUNCH-BASELINE.md) found 125-session building tile p95 approaching the client request deadline. Every building tile call separately opened and expanded the same immutable source bytes. The scoped implementation deduplicates queued/in-flight work by source tile ID and digest and keeps frequently used decoded text **only in the Node server process**. It does not cache HTTP responses, persist map data to the browser/CDN, bypass authorization, alter source geometry, or change ETags. String payload budget 16 MiB (conservative two bytes per UTF-16 code unit), at most 64 ready items, 256 distinct active/queued keys, and 8 active shard loads per process. An overload is a private no-store 503 with a short Retry-After; errors are never retained. Bounds do not assert actual total process memory or distributed capacity.

## Focused comparison

Run from repository root:

```sh
node --import tsx scripts/benchmark-building-reuse.mjs > focused.jsonl
```

The [focused harness](../scripts/benchmark-building-reuse.mjs) executes the actual old building route from pinned main `8e69feb19dc6edf469a8728b29eebf76dafd508e` and the revised route in alternating order (three samples each). Each phase uses 125 concurrent route-function calls over six actual packed tiles for Majestic, Silk Board, and Indiranagar. It consumes each response body, checks private no-store and verifies the SHA256 digest for every tile is identical before and after. Temporary comparison source is cleaned up. There is no network/server/auth load in this focused test: authorization remains independently exercised by the real gated loopback and protected route tests. All phases returned identical 36,169,450 body bytes. Reported ranges are local samples, not confidence intervals.

| Route variant | Phase | Shard opens / 125 calls | Wall ms range | Process CPU ms range | p95 ms range |
| --- | --- | ---: | ---: | ---: | ---: |
| baseline | first | 125 | 498.3–1305.3 | 607.2–1572.9 | 478.6–1256.3 |
| baseline | repeat | 125 | 510.0–557.3 | 643.5–744.8 | 457.8–535.0 |
| optimized | first | 6 | 269.3–418.8 | 296.3–631.6 | 265.2–411.9 |
| optimized | repeat | 0 | 198.2–336.7 | 225.5–405.2 | 195.4–333.3 |

The scoped repeated work is eliminated: 125 → 6 first loads (one per distinct tile), 125 → 0 warm loads. Focused wall/CPU/p95 samples demonstrate reduced actual local route work; no change to map bytes or response policy.

## Full bounded loopback bursts

Two repeat runs of the same launch harness (25/50/100/125 mock sessions) passed all 11,400 measured HTTP requests, invalid/no session checks, tile counts and private no-store. No actual provider or production requests. The overall end-to-end latency is variable and **not consistently faster** across shared-host runs; the body transfer and other routes are unchanged. At 125 sessions the after first-pass p95 range is actually higher than part of the earlier range. Warm 125-session peak process-tree RSS was lower in these samples; local CPU and RSS are not hosted billing. Do not claim that this change guarantees the application's target latency or capacity. Focused reduction is verified, actual deployment/resource budgets still require #68 validation.

| Sessions | Phase | Before building p95 s | After building p95 s | Before peak RSS MiB | After peak RSS MiB | After errors |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | First | 4.65–5.25 | 3.98–7.65 | 249.5–268.6 | 257.7–294.5 | 0 |
| 100 | Repeat | 4.65–6.34 | 4.92–8.76 | 288.2–311.1 | 266.3–312.6 | 0 |
| 125 | First | 4.51–8.60 | 7.78–9.85 | 293.6–317.7 | 265.3–270.6 | 0 |
| 125 | Repeat | 5.45–9.75 | 5.72–6.02 | 317.1–326.1 | 287.7–302.1 | 0 |

[Sanitized focused and repeat-run raw evidence](API-BUILDING-REUSE-EVIDENCE.json) records all phases. The existing unit/HTTP/browser regression gates retain the actual protected source response, 304, renewal, real 3D/2D rendering, shard outage and recovery, cancellation and connection failure behavior. No production load test, hardware performance claim or Vercel plan upgrade.
