# Installable game and ride reminders

The manifest is linked by the authenticated /play page only; its existing identity remains stable so current installations can update. It launches /play in standalone mode and prefers landscape. Native installation depends on each browser and OS. Chromium exposes a native prompt; Safari/iOS and other browsers have menu guidance. Installed display mode, appinstalled, supported related-app detection, and a local marker suppress repeat prompts. Browsers do not universally reveal external/manual installations in ordinary tabs.

The service worker is deliberately network-only for navigations, with a generic offline message. It never caches a protected response, map, session or secret. Every new browser or installed-app document navigation requires a passcode, even when a prior session cookie exists. A notification opens or focuses the game; opening a new ride requires the passcode, while focusing an already-active ride does not interrupt it. No notification contains credentials or personal information.

## Background notifications

Only installed users who explicitly click Enable notifications and grant browser permission are subscribed. A private Vercel Blob stores a bounded registry of browser push endpoints, cryptographic subscription keys, consent and last-visit timestamps, and reminder counts. No names, emails, location or GPS data. The registry uses compare-and-swap writes to reserve delivery before sending (at-most-once), and opt-out removes the entry and unsubscribes. Inactive entries expire after 90 days. Explicit enrollment reclaims expired entries atomically; a background visit cannot revive expired consent. The registry accepts at most 250 active subscriptions, including under concurrent enrollment. At capacity the API returns a specific HTTP 409 response, and the game explains that reminders are full, clears the rejected local subscription (or offers opt-out retry), and remains playable without reminders. Existing active subscriptions can still refresh and opt out. Failed/expired subscriptions are not repeatedly retried. No third-party analytics.

The daily Vercel cron checks for three days of inactivity and reserves at most 25 sends per invocation, prioritizing the earliest eligible reminder before later ones. This is a per-invocation bound, not a global daily quota for multiple independently authorized invocations. A subscriber receives at most one reminder per seven days and two until returning. Suggestions are real, existing game starts. The cron runs once daily around 17:30–18:30 IST, compatible with Hobby scheduling; delivery time depends on browser/OS support. Background Web Push is only available where supported; iOS/iPadOS requires installation to Home Screen and OS/browser permission. Players can turn notifications off at any time.

**Default Blob sizing:** the 250-entry cap and 25-claim daily scheduled batch are intentionally retained until verified D1 activation. For example, 250 simultaneously eligible first reminders take ten daily runs to reserve, assuming no other competing eligible work or outages. Actual provider delivery is not guaranteed. Confirm expected opt-in subscriber count and acceptable reminder delay before expanding the capacity; this requires measured storage, contention and delivery evidence, not merely raising the constants.

## Required environment configuration

Use a dedicated private Blob store attached to this Vercel project. Configure only server-side values: GAME_PUSH_PUBLIC_KEY (VAPID public key), GAME_PUSH_PRIVATE_KEY (VAPID private key), GAME_PUSH_SUBJECT (valid https or mailto contact URI), CRON_SECRET (random secret >= 32 characters). The storage integration supplies BLOB_STORE_ID/OIDC or BLOB_READ_WRITE_TOKEN. Do not set NEXT_PUBLIC variables for secrets. Preview environments must not deliver notifications; cron checks VERCEL_ENV. Without configuration, subscription requests fail closed, while the ride remains available. A genuine opt-in on a supported installed device is needed to test delivery to that device.

## Optional D1 launch backend (1,000 subscribers)

The original Blob path is the default. D1 is opt-in, and no production
storage switch or data migration is performed by deployment. In D1 mode a
dedicated Cloudflare Worker accepts authenticated server-to-server requests;
the browser still uses the same existing protected Vercel API. It stores only
existing subscription fields, uses transactional row updates and caps active
entries at 1,000. The five daily Hobby-compatible cron slots (12:00–16:00 UTC;
17:30–21:30 IST, with scheduling variance) each reserve at most 200 unique
deliveries, in batches of 25. Duplicate/retried cron calls share the same
durable UTC-day/slot budget. The three-day inactivity, weekly reservation,
two-reminder-per-absence, expiry and consent rules are unchanged. A fully
eligible cohort of 1,000 can be reserved across five slots without failures
or competing work; provider delivery and exact timing are not guaranteed.

Free-plan limits are account-wide and must be confirmed on the actual account.
The [D1 free limits](https://developers.cloudflare.com/d1/platform/pricing/)
are 5 million rows read/day, 100,000 rows written/day and 5 GB storage.
The [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)
include 100,000 requests/day and 10 ms CPU/request. The
[Vercel Hobby plan](https://vercel.com/docs/plans/hobby) and
[cron limits](https://vercel.com/docs/schedules/cron-jobs) also apply.
At 1,000 rows, capped scans, at most 40 claim calls/day, and daily-ish visits,
the intended reminder workload is small, but repeated enrollment, malicious
traffic, retries and other account services consume shared limits. Measure
actual D1 rows read/written, Worker CPU/requests, Vercel function duration and
failure rates; quota exhaustion must fail closed, never fall back to an older
registry. No paid plan or overage is enabled by the provisioning workflow.

### Provision the isolated service

1. Confirm Cloudflare Workers Free and an existing `workers.dev` subdomain.
   Create a short-lived, single-account token with **D1 Edit**, **Workers
   Scripts Edit**, and **Account Settings Read**. Store the token as the
   GitHub Actions repository secret `CLOUDFLARE_API_TOKEN`, and the
   [Account ID](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/)
   as `CLOUDFLARE_ACCOUNT_ID`.
2. Generate a separate random value with `openssl rand -hex 32` and save
   it as the GitHub secret `REMINDER_WORKER_SECRET`. Never paste either
   secret in chat, code, issue comments, build logs or public variables.
   Keep this independent from VAPID and the scheduler secret.
3. The initial reviewed merge to main triggers the one-time authorized
   **Provision reminder D1 (Free)** Actions workflow. A reviewed one-time repair retry is also supported; otherwise runs require
   manual dispatch on main. It only creates/updates the dedicated
   `namooru-rcb-reminders-v1` database and tagged Worker, validates the
   schema and tests authenticated/unauthenticated health. It will refuse
   unrelated resources. It does not configure DNS, modify plans, read
   subscriber records, send notifications, or enable Vercel D1 mode.
   The workflow summary reports the Worker URL. Revoke the management token
   when no longer needed; the runtime uses only the independent Worker secret.
4. For the owner's approved one-time isolated capacity verification, the
   **Verify isolated D1 reminder capacity** workflow checks account-wide
   Analytics Read headroom (only aggregate metrics, no exact account-wide
   totals logged), confirms the dedicated database and claim counters are
   empty and still unactivated, and performs bounded synthetic operations.
   It prefills 999 fabricated subscriptions through parameterized D1 batches,
   makes two competing final-slot enrollments, then validates 1,000 distinct
   reservations across five slots, duplicate caps, visit, opt-out, and exact
   namespace cleanup. It never calls browser push providers, never reads
   real subscriber contents, and stops if quota, identity, empty state or
   cleanup cannot be verified. No Vercel activation is performed. Do not run
   this in an activated database or repeat without a defined budget.
   Use a scoped token with **Account Analytics Read**, not a global key.
   Local SQLite tests and remote synthetic verification are not actual
   installed-device notification or long-running production-load evidence.

### Activation and migration gate (do not skip)

Keep production on Blob until the existing registry is confirmed empty or
a separately reviewed and tested migration preserves every still-valid
consent, endpoint/key, last-visit/last-sent and reminder count, and excludes
opted-out or expired entries. Freeze both delivery and enrollment during
any migration, account for in-flight requests and pending browser opt-outs,
verify equivalence, and only then cut over. This workflow does not implement
or authorize such a migration. Never import an old snapshot after opt-outs
or reset weekly reservation history. If the registry is non-empty, stop
before activation; do not perform a direct change or dual write.

After verified readiness, add server-only Vercel configuration
`GAME_PUSH_D1_URL` (workflow output), `GAME_PUSH_D1_SECRET` (the independent
Worker secret, not the API token), `GAME_PUSH_STORAGE=d1` and
`GAME_PUSH_D1_READY=verified-v1`. Preserve the existing VAPID and cron keys.
Check the actual Hobby runtime supports the configured 180-second maximum
duration. The explicit readiness marker prevents accidental activation but
is not a substitute for migration verification. Local/preview cron never sends.
If the D1 service fails, keep subscriptions safe and fix the backend; do not
blindly switch back to Blob, because that could re-enable opted-out users or
repeat reminders. Rollback after activation requires reconciled state and a
controlled delivery pause. Real installed-device consent/opt-out and actual
production usage evidence remain separate release gates.
