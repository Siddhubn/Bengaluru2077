"""Offline checks for test safety and orchestration, no Cloudflare calls."""
import contextlib
import importlib.util
import io
import sqlite3
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location("verify",Path(__file__).with_name("check-reminder-d1-capacity.py"))
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
ACCOUNT="a"*32; TOKEN="fixture-token"; SECRET="b"*64
DB="12345678-1234-1234-1234-123456789abc"
NOW=1_800_000_000
class Fixture:
    def __init__(self,over=False,missing=False,fail=False,occupied=False,intrude=False):
        self.db=sqlite3.connect(":memory:")
        self.db.executescript(Path("cloudflare/reminders/schema.sql").read_text())
        self.over,self.missing,self.fail=over,missing,fail
        self.intrude=intrude
        self.calls=[];self.worker_count=0;self.seeded=False
        if occupied:
            self.db.execute("INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit) VALUES(?,?,?,?,?,?)",("0"*64,"https://fcm.googleapis.com/fcm/send/unrelated","x","x",1,1))
    def __call__(self,method,url,bearer,body=None,content_type="application/json"):
        self.calls.append((method,url,bearer,body))
        ok=lambda result:(200,{"success":True,"result":result})
        if url.endswith("/graphql"):
            assert bearer==TOKEN
            if self.missing:return (403,{"errors":[{"message":SECRET}]})
            return 200,{"data":{"viewer":{"accounts":[{"d1AnalyticsAdaptiveGroups":[{"sum":{"rowsRead":2_500_001 if self.over else 100,"rowsWritten":10}}],"workersInvocationsAdaptive":[{"sum":{"requests":10}}]}]}}}
        if url.startswith(v.p.API):
            assert bearer==TOKEN
            if "/d1/database?name=" in url:return ok([{"name":v.p.NAME,"uuid":DB}])
            if url.endswith("/settings"):return ok({"tags":[v.p.TAG],"bindings":[{"type":"d1","name":"REMINDERS_DB","id":DB}]})
            if url.endswith("/workers/subdomain"):return ok({"subdomain":"sdrh-bn"})
            if url.endswith("/scripts/"+v.p.NAME+"/subdomain"):return ok({"enabled":True})
            if url.endswith("/query"):
                out=[]
                for q in body.get("batch",[body]):
                    assert len(q["params"])<=100
                    if q["sql"].startswith("INSERT INTO reminder_subscriptions"):
                        self.seeded=True
                    cur=self.db.execute(q["sql"],q["params"])
                    if self.intrude and q["sql"].startswith("UPDATE reminder_subscriptions SET last_visit=?,consent_at=?"):
                        self.db.execute("INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit) VALUES(?,?,?,?,?,?)",("f"*64,"https://fcm.googleapis.com/fcm/send/unrelated","real","real",NOW*1000,NOW*1000))
                        self.intrude=False
                    columns=[d[0] for d in cur.description] if cur.description else []
                    rows=[dict(zip(columns,row)) for row in cur.fetchall()] if columns else []
                    out.append({"success":True,"results":rows,"meta":{"rows_read":len(rows),"rows_written":max(0,cur.rowcount)}})
                return ok(out)
        if url==v.EXPECTED_URL+"/v1/reminders":
            assert bearer==SECRET
            self.worker_count+=1
            if self.fail and self.worker_count==4: return 503,{"error":"unavailable"}
            op=body["op"]
            if op=="change":
                sub=body["subscription"];key=v.id_for(sub);action=body["action"]
                if action=="enable":
                    n=self.db.execute("SELECT count(*) FROM reminder_subscriptions").fetchone()[0]
                    if n>=1000:return 200,{"active":False,"capacity":True,"changed":False}
                    self.db.execute("INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit) VALUES(?,?,?,?,?,?)",(key,sub["endpoint"],sub["keys"]["p256dh"],sub["keys"]["auth"],NOW*1000,NOW*1000))
                    return 200,{"active":True,"changed":True}
                if action=="visit":
                    self.db.execute("UPDATE reminder_subscriptions SET last_visit=? WHERE id=?",(NOW*1000,key))
                    return 200,{"active":True,"changed":True}
                if action=="disable":
                    self.db.execute("DELETE FROM reminder_subscriptions WHERE id=?",(key,))
                    return 200,{"active":False,"changed":True}
            if op=="claim":
                day=NOW//86400;slot=body["slot"]
                self.db.execute("INSERT OR IGNORE INTO reminder_slots(day,slot,claimed) VALUES(?,?,0)",(day,slot))
                n=self.db.execute("SELECT claimed FROM reminder_slots WHERE day=? AND slot=?",(day,slot)).fetchone()[0]
                rows=self.db.execute("SELECT id,endpoint,p256dh,auth FROM reminder_subscriptions WHERE reminders=0 ORDER BY id LIMIT ?",(min(25,200-n),)).fetchall()
                for key,*_ in rows:self.db.execute("UPDATE reminder_subscriptions SET reminders=1 WHERE id=?",(key,))
                self.db.execute("UPDATE reminder_slots SET claimed=claimed+? WHERE day=? AND slot=?",(len(rows),day,slot))
                return 200,{"claims":[{"id":key,"entry":{"subscription":{"endpoint":ep,"keys":{"p256dh":pub,"auth":auth}},"reminders":1}} for key,ep,pub,auth in rows]}
        raise AssertionError("Unexpected request")
    def counts(self):
        return self.db.execute("SELECT count(*) FROM reminder_subscriptions").fetchone()[0],self.db.execute("SELECT count(*) FROM reminder_slots").fetchone()[0]

class Test(unittest.TestCase):
    def run_fixture(self,f):
        with contextlib.redirect_stdout(io.StringIO()):
            return v.verify(ACCOUNT,TOKEN,SECRET,call=f,clock=lambda:NOW,parallel=lambda fn,items:[fn(s) for s in items])
    def test_full_synthetic_path_and_cleanup(self):
        f=Fixture()
        result=self.run_fixture(f)
        self.assertEqual(result["unique_claims"],1000)
        self.assertEqual(f.counts(),(0,0))
        self.assertLessEqual(f.worker_count,v.MAX_WORKER)
        self.assertLessEqual(sum(c[1].startswith(v.p.API) and not c[1].endswith("/graphql") for c in f.calls),v.MAX_REST)
        writes=[q for _,url,_,body in f.calls if url.endswith("/query") for q in body.get("batch",[body]) if q["sql"].startswith(("DELETE FROM reminder_subscriptions","UPDATE reminder_subscriptions"))]
        self.assertTrue(all("LIKE" not in q["sql"] and len(q["params"])<=100 for q in writes))
        guards=[q for _,url,_,body in f.calls if url.endswith("/query") for q in body.get("batch",[body]) if q["sql"].startswith("SELECT count(*) AS n FROM reminder_subscriptions WHERE")]
        self.assertTrue(guards and all("id IN (" in q["sql"] and "p256dh=?" in q["sql"] and "auth=?" in q["sql"] and len(q["params"])<=100 for q in guards))
        self.assertTrue(all(c[1].startswith(v.p.API) or c[1]==v.EXPECTED_URL+"/v1/reminders" for c in f.calls))
        self.assertTrue(all(c[0]!="DELETE" for c in f.calls))
    def test_quota_unknown_or_exceeded_starts_no_database_operations(self):
        for f in (Fixture(over=True),Fixture(missing=True)):
            with self.assertRaises(v.Halt):self.run_fixture(f)
            self.assertEqual(len(f.calls),1)
            self.assertFalse(f.seeded)
    def test_preflight_error_is_classified_without_leaking_credentials(self):
        f=Fixture()
        def bad(method,url,bearer,body=None,content_type="application/json"):
            if url.endswith("/query"):
                self.assertIn("sql",body)
                return 400,{"errors":[{"code":7500,"message":"syntax error "+SECRET+" "+TOKEN}]}
            return f(method,url,bearer,body,content_type)
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(v.Halt) as raised:
            v.verify(ACCOUNT,TOKEN,SECRET,call=bad,clock=lambda:NOW)
        self.assertIn("aggregate empty-state/count check",str(raised.exception))
        self.assertIn("7500",str(raised.exception))
        self.assertNotIn(SECRET,str(raised.exception))
        self.assertNotIn(TOKEN,str(raised.exception))
        self.assertFalse(f.seeded)
    def test_nonempty_never_seed_or_delete(self):
        f=Fixture(occupied=True)
        with self.assertRaises(v.Halt):self.run_fixture(f)
        self.assertEqual(f.counts(),(1,0))
        self.assertFalse(f.seeded)
        self.assertEqual(f.worker_count,0)
    def test_nonfixture_appearing_mid_test_aborts_before_claim_and_preserves_it(self):
        f=Fixture(intrude=True)
        with self.assertRaises(v.Halt):self.run_fixture(f)
        self.assertEqual(f.counts(),(1,0))
        self.assertEqual(f.worker_count,2)
        self.assertTrue(all(c[3].get("op")!="claim" for c in f.calls if c[1]==v.EXPECTED_URL+"/v1/reminders"))
    def test_cleanup_on_mid_test_failure(self):
        f=Fixture(fail=True)
        with self.assertRaises(v.Halt):self.run_fixture(f)
        self.assertTrue(f.seeded)
        self.assertEqual(f.counts(),(0,0))
if __name__=="__main__":unittest.main()
