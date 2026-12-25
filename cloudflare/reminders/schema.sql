-- Dedicated notification database only. Idempotent setup; no destructive reset.
CREATE TABLE IF NOT EXISTS reminder_meta (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=1));
INSERT OR IGNORE INTO reminder_meta(id,version) VALUES(1,1);
CREATE TABLE IF NOT EXISTS reminder_subscriptions (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 endpoint TEXT NOT NULL CHECK(length(endpoint)<=2048),
 p256dh TEXT NOT NULL,
 auth TEXT NOT NULL,
 consent_at INTEGER NOT NULL,
 last_visit INTEGER NOT NULL,
 last_sent INTEGER NOT NULL DEFAULT 0,
 reminders INTEGER NOT NULL DEFAULT 0 CHECK(reminders BETWEEN 0 AND 2),
 claim_id TEXT
);
CREATE TABLE IF NOT EXISTS reminder_slots (
 day INTEGER NOT NULL,
 slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 4),
 claimed INTEGER NOT NULL CHECK(claimed BETWEEN 0 AND 200),
 PRIMARY KEY(day,slot)
);
