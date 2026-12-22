# Installable game and ride reminders

The manifest is linked by the authenticated /play page only; its existing identity remains stable so current installations can update. It launches /play in standalone mode and prefers landscape. Native installation depends on each browser and OS. Chromium exposes a native prompt; Safari/iOS and other browsers have menu guidance. Installed display mode, appinstalled, supported related-app detection, and a local marker suppress repeat prompts. Browsers do not universally reveal external/manual installations in ordinary tabs.

The service worker is deliberately network-only for navigations, with a generic offline message. It never caches a protected response, map, session or secret. Every new browser or installed-app document navigation requires a passcode, even when a prior session cookie exists. A notification opens or focuses the game; opening a new ride requires the passcode, while focusing an already-active ride does not interrupt it. No notification contains credentials or personal information.

## Background notifications

Only installed users who explicitly click Enable notifications and grant browser permission are subscribed. A private Vercel Blob stores a bounded registry of browser push endpoints, cryptographic subscription keys, consent and last-visit timestamps, and reminder counts. No names, emails, location or GPS data. The registry uses compare-and-swap writes to reserve delivery before sending (at-most-once), and opt-out removes the entry and unsubscribes. Inactive entries expire after 90 days. Failed/expired subscriptions are not repeatedly retried. No third-party analytics.

The daily Vercel cron checks for three days of inactivity and reserves at most 25 sends per invocation. A subscriber receives at most one reminder per seven days and two until returning. Suggestions are real, existing game starts. The cron runs once daily around 17:30–18:30 IST, compatible with Hobby scheduling; delivery time depends on browser/OS support. Background Web Push is only available where supported; iOS/iPadOS requires installation to Home Screen and OS/browser permission. Players can turn notifications off at any time.

## Required environment configuration

Use a dedicated private Blob store attached to this Vercel project. Configure only server-side values: GAME_PUSH_PUBLIC_KEY (VAPID public key), GAME_PUSH_PRIVATE_KEY (VAPID private key), GAME_PUSH_SUBJECT (valid https or mailto contact URI), CRON_SECRET (random secret >= 32 characters). The storage integration supplies BLOB_STORE_ID/OIDC or BLOB_READ_WRITE_TOKEN. Do not set NEXT_PUBLIC variables for secrets. Preview environments must not deliver notifications; cron checks VERCEL_ENV. Without configuration, subscription requests fail closed, while the ride remains available. A genuine opt-in on a supported installed device is needed to test delivery to that device.
