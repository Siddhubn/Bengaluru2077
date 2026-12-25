"""Offline provisioning safety checks. No cloud API calls."""
import importlib.util
import json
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
            sql = body["sql"]
            if "sqlite_schema" in sql:
                rows = [{"name":"reminder_meta"},{"name":"reminder_subscriptions"},{"name":"reminder_slots"}] if self.existing else []
            elif sql == "SELECT version FROM reminder_meta WHERE id=1":
                rows = [{"version":1}]
            else:
                assert "SELECT" not in sql or "CREATE" in sql
                rows = []
            return ok([{"success":True,"results":rows}])
        if url.endswith("/scripts/" + p.NAME):
            assert method == "PUT" and b"worker.mjs" in body and SECRET.encode() in body
            assert b"secret_text" in body and TOKEN.encode() not in body
            return ok({})
        if url.endswith("/scripts/" + p.NAME + "/subdomain"):
            assert body == {"enabled":True,"previews_enabled":False}
            return ok({})
        if url.endswith(".workers.dev/v1/reminders"):
            assert body == {"op":"health"}
            assert bearer in (SECRET,None)
            return (200,{"ok":True,"version":1}) if bearer == SECRET else (401,{})
        raise AssertionError("Unexpected request")

class ProvisionTests(unittest.TestCase):
    def test_creation_and_repeat_safe_health_only(self):
        for existing in (False,True):
            f=Fixture(existing=existing)
            self.assertEqual(p.provision(ACCOUNT,TOKEN,SECRET,MODULE,SCHEMA,f),
                             "https://namooru-rcb-reminders-v1.fixture.workers.dev")
            self.assertTrue(all(c[0] != "DELETE" for c in f.calls))
            self.assertEqual(sum(c[1].endswith("/d1/database") for c in f.calls),0 if existing else 1)
            self.assertTrue(all(c[2] == TOKEN for c in f.calls if c[1].startswith(p.API)))
    def test_foreign_worker_and_missing_subdomain_never_write(self):
        for f in (Fixture(foreign=True),Fixture(no_subdomain=True)):
            with self.assertRaises(p.Halt):
                p.provision(ACCOUNT,TOKEN,SECRET,MODULE,SCHEMA,f)
            self.assertTrue(all(c[0] == "GET" for c in f.calls))
    def test_missing_credentials_no_requests(self):
        f=Fixture()
        with self.assertRaises(p.Halt):
            p.provision(ACCOUNT,TOKEN,"",MODULE,SCHEMA,f)
        self.assertEqual(f.calls,[])

if __name__ == "__main__":
    unittest.main()
