"""Manual, main-only provisioning for the dedicated reminder backend.
No migration, subscriber reads, scheduled sends or plan changes."""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

NAME = "namooru-rcb-reminders-v1"
TAG = "namooru-rcb-reminders-managed-v1"
API = "https://api.cloudflare.com/client/v4"

class Halt(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(NoRedirect())

def request(method, url, bearer=None, body=None, content_type="application/json"):
    headers = {"Accept": "application/json", "User-Agent": "namooru-rcb-reminder-provisioner/1.0"}
    if bearer:
        headers["Authorization"] = "Bearer " + bearer
    if body is not None:
        headers["Content-Type"] = content_type
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
    try:
        with opener.open(urllib.request.Request(url, data=body, headers=headers, method=method), timeout=30) as response:
            return response.status, json.loads(response.read(2_000_000))
    except urllib.error.HTTPError as error:
        # Parse only for allowlisted diagnostic codes; callers never print
        # provider response bodies, arbitrary messages or secret values.
        try:
            raw = error.read(32_768)
            try:
                payload = json.loads(raw)
                return error.code, payload if isinstance(payload, dict) else {}
            except ValueError:
                # Cloudflare sometimes returns an HTML error page. Preserve
                # only these fixed runtime categories, never page content.
                found = re.search(rb"(?:error(?: code)?[: ]+|\b)(1000|1001|1016|1020|1101|1102|1105)\b", raw, re.I)
                return error.code, {"runtime_code": int(found.group(1))} if found else {}
        except OSError:
            return error.code, {}
    except (OSError, ValueError):
        raise Halt("Network or invalid response; inspect the dedicated resources and rerun safely.") from None

def provision(account, token, secret, module, schema, call=request):
    if not re.fullmatch(r"[a-fA-F0-9]{32}", account) or not token or not re.fullmatch(r"[a-fA-F0-9]{64}", secret):
        raise Halt("Missing/invalid account ID, API token or independent 64-hex-character Worker secret.")
    base = API + "/accounts/" + account
    def api(method, path, body=None, content_type="application/json", missing=False, label=None):
        status, result = call(method, base + path, token, body, content_type)
        if missing and status == 404:
            return None
        if not (200 <= status < 300) or result.get("success") is not True:
            errors = result.get("errors", [])
            codes = [str(e["code"]) for e in errors if isinstance(e, dict) and type(e.get("code")) is int] if isinstance(errors, list) else []
            # Categorize provider errors without displaying arbitrary content.
            messages = " ".join(str(e.get("message", "")).lower() for e in errors if isinstance(e, dict)) if isinstance(errors, list) else ""
            categories = [word for word in ("no statement", "syntax error", "not authorized", "no such table", "database not found", "invalid binding", "rate limit", "quota", "permission") if word in messages]
            detail = ", ".join(codes + categories) or "no classified detail"
            raise Halt(f"Cloudflare {label or method + ' ' + path.split('?')[0]} failed (HTTP {status}; {detail}); no plan changes attempted.")
        return result["result"]

    sub = api("GET", "/workers/subdomain")
    subdomain = sub.get("subdomain", "")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", subdomain):
        raise Halt("No existing workers.dev account subdomain. Enable the free subdomain in Cloudflare first.")
    script = "/workers/scripts/" + NAME
    settings = api("GET", script + "/settings", missing=True)
    if settings is not None and TAG not in settings.get("tags", []):
        raise Halt("Worker name already belongs to an unrecognized resource; refusing to overwrite it.")

    databases = api("GET", "/d1/database?name=" + NAME)
    matching = [db for db in databases if db.get("name") == NAME]
    if len(matching) > 1:
        raise Halt("Ambiguous dedicated database name.")
    db = matching[0] if matching else api("POST", "/d1/database", {"name": NAME})
    db_id = db.get("uuid")
    if not isinstance(db_id, str) or not re.fullmatch(r"[a-fA-F0-9-]{36}", db_id):
        raise Halt("Invalid D1 database identifier.")
    if settings is not None:
        bindings = settings.get("bindings", [])
        if not any(b.get("type") == "d1" and b.get("name") == "REMINDERS_DB" and b.get("id") == db_id for b in bindings):
            raise Halt("Existing managed Worker does not bind to the dedicated database.")
    query_path = "/d1/database/" + db_id + "/query"
    def query(sql, label):
        results = api("POST", query_path, {"sql": sql, "params": []}, label=label)
        if not isinstance(results, list) or len(results) != 1 or not all(r.get("success") is True for r in results):
            raise Halt(f"D1 {label} failed.")
        return results[0].get("results", [])

    # Never inspect subscription contents. An existing database must have
    # our marker, or be empty apart from Cloudflare's system tables.
    tables = {r["name"] for r in query("SELECT name FROM sqlite_schema WHERE type='table'", "schema inventory") if not r["name"].startswith(("sqlite_", "_cf_"))}
    if tables:
        if "reminder_meta" not in tables or query("SELECT version FROM reminder_meta WHERE id=1", "schema marker") != [{"version": 1}]:
            raise Halt("Existing database has no recognized schema marker; refusing to alter it.")
        if not tables <= {"reminder_meta", "reminder_subscriptions", "reminder_slots"}:
            raise Halt("Unexpected tables in dedicated database; refusing to alter it.")
    # Schema is repository-owned fixed SQL (no interpolated input). Remove
    # whole-line comments BEFORE statement splitting: the introductory
    # comment contains a semicolon, which otherwise becomes comment-only SQL
    # and D1 rejects it. Use the documented REST batch to avoid partial setup.
    sql = "\n".join(line for line in schema.splitlines() if not line.lstrip().startswith("--"))
    statements = [statement.strip() for statement in sql.split(";") if statement.strip()]
    if not statements or not all(s.startswith(("CREATE TABLE IF NOT EXISTS ", "INSERT OR IGNORE ")) for s in statements):
        raise Halt("Unexpected schema operation; refusing to provision.")
    results = api("POST", query_path, {"batch": [{"sql": statement, "params": []} for statement in statements]}, label="schema initialization")
    if not isinstance(results, list) or len(results) != len(statements) or not all(r.get("success") is True for r in results):
        raise Halt("D1 schema initialization incomplete.")
    if query("SELECT version FROM reminder_meta WHERE id=1", "schema marker verification") != [{"version": 1}]:
        raise Halt("D1 schema marker verification failed.")
    query("SELECT id,endpoint,p256dh,auth,consent_at,last_visit,last_sent,reminders,claim_id FROM reminder_subscriptions LIMIT 0", "subscription schema verification")
    query("SELECT day,slot,claimed FROM reminder_slots LIMIT 0", "slot schema verification")
    print("Dedicated D1 schema verified; no subscription rows read.")
    meta = {
        "main_module": "worker.mjs",
        "compatibility_date": "2026-12-25",
        "compatibility_flags": ["nodejs_compat"],
        "tags": [TAG],
        "bindings": [
            {"type": "d1", "name": "REMINDERS_DB", "id": db_id},
            {"type": "secret_text", "name": "REMINDERS_SECRET", "text": secret},
        ],
    }
    boundary = "rcb-" + uuid.uuid4().hex
    def part(name, filename, mime, contents):
        return (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\nContent-Type: {mime}\r\n\r\n".encode() + contents + b"\r\n")
    data = part("metadata", "metadata.json", "application/json", json.dumps(meta).encode())
    data += part("worker.mjs", "worker.mjs", "application/javascript+module", module)
    data += f"--{boundary}--\r\n".encode()
    api("PUT", script, data, "multipart/form-data; boundary=" + boundary)
    api("POST", script + "/subdomain", {"enabled": True, "previews_enabled": False})
    deployed = api("GET", script + "/subdomain")
    if deployed.get("enabled") is not True or deployed.get("previews_enabled") is True:
        raise Halt("Dedicated Worker route is not enabled as expected.")
    url = f"https://{NAME}.{subdomain}.workers.dev"
    print("Dedicated Worker route: " + url)
    def diagnostic(status, body):
        code = body.get("runtime_code") if isinstance(body, dict) else None
        error = body.get("error") if isinstance(body, dict) else None
        allowed = {"Unauthorized", "Reminder storage unavailable", "Schema unavailable", "Invalid request", "Invalid content", "Not found"}
        detail = error if isinstance(error, str) and error in allowed else "unclassified response"
        return f"HTTP {status}; Cloudflare runtime code {code}" if code in (1000,1001,1016,1020,1101,1102,1105) else f"HTTP {status}; {detail}"
    # Allow propagation, but separate route/authentication from D1 health.
    # Never send/claim push messages or enroll users.
    for attempt in range(6):
        anonymous_status, anonymous_body = call("POST", url + "/v1/reminders", None, {"op":"ping"})
        ping_status, ping_body = call("POST", url + "/v1/reminders", secret, {"op":"ping"})
        health_status, health_body = call("POST", url + "/v1/reminders", secret, {"op":"health"})
        if anonymous_status == 401 and anonymous_body == {"error": "Unauthorized"} and ping_status == 200 and ping_body == {"ok": True} and health_status == 200 and health_body == {"ok": True, "version": 1}:
            return url
        print(f"Worker verification attempt {attempt + 1}: anonymous {diagnostic(anonymous_status, anonymous_body)}; authenticated ping {diagnostic(ping_status, ping_body)}; schema health {diagnostic(health_status, health_body)}.")
        if attempt < 5:
            time.sleep(10)
    raise Halt("Worker health check incomplete; do not activate Vercel D1 configuration.")

def main():
    try:
        url = provision(os.environ.get("CLOUDFLARE_ACCOUNT_ID", ""), os.environ.get("CLOUDFLARE_API_TOKEN", ""),
                        os.environ.get("REMINDER_WORKER_SECRET", ""), Path(sys.argv[1]).read_bytes(),
                        Path("cloudflare/reminders/schema.sql").read_text())
        print("Dedicated D1 and Worker health verified. No production switch or push sends.")
        print("GAME_PUSH_D1_URL=" + url)
        if os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
                summary.write(f"Dedicated Worker health verified: `{url}`\n\n**Not activated in Vercel.** Follow the migration gate in docs/GAME-PWA.md.\n")
    except (Halt, OSError, ValueError, KeyError, TypeError, IndexError) as error:
        print(str(error) if isinstance(error, Halt) else "Provisioning stopped safely: invalid input or response.", file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
