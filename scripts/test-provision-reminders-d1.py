"""Offline provisioning safety checks. No cloud API calls."""
import importlib.util
import contextlib
import io
from unittest.mock import patch
import json
import sqlite3
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision", Path(__file__).with_name("provision-reminders-d1.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
ACCOUNT = "a" * 32
TOKEN = "synthetic-token"
SECRET = "b" * 64
DB = "12345678-1234-1234-1234-123456789abc"
MODULE = b"export default {}"
SCHEMA = Path("cloudflare/reminders/schema.sql").read_text()

class Fixture:
    def __init__(self, existing=False, foreign=False, no_subdomain=False):
        self.existing = existing
        self.foreign = foreign
        self.no_subdomain = no_subdomain
        self.calls = []
    def __call__(self, method, url, bearer, body, content_type="application/json"):
        self.calls.append((method,url,bearer,body,content_type))
        ok = lambda result: (200, {"success": True, "result": result})
        if url.endswith("/workers/subdomain"):
            return ok({"subdomain": "" if self.no_subdomain else "fixture"})
        if url.endswith("/settings"):
            if self.foreign:
                return ok({"tags":["other-project"]})
            return ok({"tags":[p.TAG], "bindings":[{"type":"d1","name":"REMINDERS_DB","id":DB}]}) if self.existing else (404,{})
        if "/d1/database?name=" in url:
            return ok([{"name":p.NAME,"uuid":DB}] if self.existing else [])
        if url.endswith("/d1/database"):
            assert method == "POST" and body == {"name":p.NAME}
            return ok({"name":p.NAME,"uuid":DB})
        if url.endswith("/query"):
            if "batch" in body:
                # Actually execute every transmitted SQL statement; fail on
                # a comment-only statement, missing params, or non-idempotence.
                with sqlite3.connect(":memory:") as db:
                    for _ in range(2):
                        for item in body["batch"]:
                            assert item["params"] == []
                            assert item["sql"].startswith(("CREATE TABLE IF NOT EXISTS ", "INSERT OR IGNORE "))
                            db.execute(item["sql"])
                        assert db.execute("SELECT version FROM reminder_meta WHERE id=1").fetchone() == (1,)
                        assert db.execute("SELECT count(*) FROM reminder_subscriptions").fetchone() == (0,)
                return ok([{"success":True,"results":[]} for item in body["batch"]])
            assert body["params"] == []
            sql = body["sql"]
            if "sqlite_schema" in sql:
                rows = [{"name":"reminder_meta"},{"name":"reminder_subscriptions"},{"name":"reminder_slots"}] if self.existing else []
            elif sql == "SELECT version FROM reminder_meta WHERE id=1":
                rows = [{"version":1}]
            elif sql.endswith("LIMIT 0"):
                rows = []
            else:
                raise AssertionError("Unexpected single SQL operation")
            return ok([{"success":True,"results":rows}])
        if url.endswith("/scripts/" + p.NAME):
            assert method == "PUT" and b"worker.mjs" in body and SECRET.encode() in body
            assert b"secret_text" in body and TOKEN.encode() not in body
            return ok({})
        if url.endswith("/scripts/" + p.NAME + "/subdomain"):
            if method == "GET":
                return ok({"enabled":True,"previews_enabled":False})
            assert body == {"enabled":True,"previews_enabled":False}
            return ok({})
        if url.endswith(".workers.dev/v1/reminders"):
            assert body in ({"op":"health"},{"op":"ping"})
            assert bearer in (SECRET,None)
            if bearer is None:
                return (401,{"error":"Unauthorized"})
            return (200,{"ok":True,"version":1}) if body["op"] == "health" else (200,{"ok":True})
        raise AssertionError("Unexpected request")

class ProvisionTests(unittest.TestCase):
    def test_creation_and_repeat_safe_health_only(self):
        for existing in (False,True):
            f=Fixture(existing=existing)
            self.assertEqual(p.provision(ACCOUNT,TOKEN,SECRET,MODULE,SCHEMA,f),
                             "https://namooru-rcb-reminders-v1.fixture.workers.dev")
            self.assertTrue(all(c[0] != "DELETE" for c in f.calls))
            self.assertEqual(sum(c[1].endswith("/d1/database") for c in f.calls),0 if existing else 1)
            batches = [c[3]["batch"] for c in f.calls if c[1].endswith("/query") and "batch" in c[3]]
            self.assertEqual(len(batches), 1)
            self.assertEqual(len(batches[0]), 4)
            self.assertTrue(all(c[2] == TOKEN for c in f.calls if c[1].startswith(p.API)))
    def test_foreign_worker_and_missing_subdomain_never_write(self):
        for f in (Fixture(foreign=True),Fixture(no_subdomain=True)):
            with self.assertRaises(p.Halt):
                p.provision(ACCOUNT,TOKEN,SECRET,MODULE,SCHEMA,f)
            self.assertTrue(all(c[0] == "GET" for c in f.calls))
    def test_schema_error_diagnostics_never_return_provider_message(self):
        f=Fixture()
        def failing(method,url,bearer,body,content_type="application/json"):
            if url.endswith("/query"):
                return 400, {"errors":[{"code":7500,"message":"syntax error " + SECRET + " " + TOKEN}]}
            return f(method,url,bearer,body,content_type)
        with self.assertRaises(p.Halt) as raised:
            p.provision(ACCOUNT,TOKEN,SECRET,MODULE,SCHEMA,failing)
        self.assertIn("schema inventory",str(raised.exception))
        self.assertIn("7500",str(raised.exception))
        self.assertNotIn(SECRET,str(raised.exception))
        self.assertNotIn(TOKEN,str(raised.exception))
    def test_health_failure_diagnostics_protect_provider_content(self):
        f=Fixture()
        def failing(method,url,bearer,body,content_type="application/json"):
            if url.endswith(".workers.dev/v1/reminders"):
                if bearer is None:
                    return (401,{"error":"Unauthorized"})
                return (503,{"error":SECRET+" "+TOKEN}) if body["op"] == "health" else (200,{"ok":True})
            return f(method,url,bearer,body,content_type)
        output=io.StringIO()
        with patch.object(p.time,"sleep"), contextlib.redirect_stdout(output), self.assertRaises(p.Halt):
            p.provision(ACCOUNT,TOKEN,SECRET,MODULE,SCHEMA,failing)
        self.assertIn("schema health HTTP 503",output.getvalue())
        self.assertNotIn(SECRET,output.getvalue())
        self.assertNotIn(TOKEN,output.getvalue())
    def test_missing_credentials_no_requests(self):
        f=Fixture()
        with self.assertRaises(p.Halt):
            p.provision(ACCOUNT,TOKEN,"",MODULE,SCHEMA,f)
        self.assertEqual(f.calls,[])

if __name__ == "__main__":
    unittest.main()
