"""Offline fixture recovery proof; no network."""
import contextlib,importlib.util,io,sqlite3,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("recover",Path(__file__).with_name("recover-reminder-d1-fixtures.py"))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
ACCOUNT="a"*32;TOKEN="fixture"
class Fixture:
    def __init__(self,n=0,unknown=False,counters=False,bad_time=False,as_strings=False):
        self.db=sqlite3.connect(":memory:")
        self.db.executescript(Path("cloudflare/reminders/schema.sql").read_text())
        self.writes=0;self.as_strings=as_strings
        for i in range(n):
            sub=r.v.fixture(r.BASE_ENDPOINT+"a"*32+"-",i)
            stamp=0 if bad_time else r.TEST_AT-4*r.v.DAY
            self.db.execute("INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit) VALUES(?,?,?,?,?,?)",(r.v.id_for(sub),sub["endpoint"],sub["keys"]["p256dh"],sub["keys"]["auth"],stamp,stamp))
        if unknown:
            self.db.execute("INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit) VALUES(?,?,?,?,?,?)",("0"*64,"https://fcm.googleapis.com/fcm/send/real-unrelated","other-key","other-key",r.TEST_AT,r.TEST_AT))
        if counters:self.db.execute("INSERT INTO reminder_slots(day,slot,claimed) VALUES(?,?,?)",(r.TEST_DAY,0,1))
    def __call__(self,method,url,bearer,body=None,content_type="application/json"):
        self.assert_token(bearer)
        ok=lambda data:(200,{"success":True,"result":data})
        if url.endswith("/graphql"):
            return 200,{"data":{"viewer":{"accounts":[{"d1AnalyticsAdaptiveGroups":[{"sum":{"rowsRead":100,"rowsWritten":10}}],"workersInvocationsAdaptive":[{"sum":{"requests":10}}]}]}}}
        if "/d1/database?name=" in url:return ok([{"name":r.p.NAME,"uuid":r.DB_ID}])
        if url.endswith("/settings"):return ok({"tags":[r.p.TAG],"bindings":[{"type":"d1","name":"REMINDERS_DB","id":r.DB_ID}]})
        if url.endswith("/query"):
            statement=body["sql"]
            if statement.startswith("DELETE"):
                self.writes+=1
                if "reminder_subscriptions" in statement:
                    assert "id IN (" in statement and "p256dh=?" in statement and "auth=?" in statement and "LIKE" not in statement
                    assert len(body["params"])<=100
            # Only candidate fixture query asks individual subscription rows.
            assert "FROM reminder_subscriptions" not in statement or "count(*)" in statement or "endpoint LIKE" in statement or statement.startswith("DELETE")
            cur=self.db.execute(statement,body["params"])
            columns=[d[0] for d in cur.description] if cur.description else []
            rows=[dict(zip(columns,row)) for row in cur.fetchall()] if columns else []
            if self.as_strings:
                rows=[{k:str(v) if type(v) is int else v for k,v in row.items()} for row in rows]
            return ok([{"success":True,"results":rows}])
        raise AssertionError("Unexpected request")
    def assert_token(self,bearer):assert bearer==TOKEN
    def counts(self):
        return self.db.execute("SELECT count(*) FROM reminder_subscriptions").fetchone()[0],self.db.execute("SELECT count(*) FROM reminder_slots").fetchone()[0]
class Tests(unittest.TestCase):
    def run_it(self,f):
        with contextlib.redirect_stdout(io.StringIO()):return r.recover(ACCOUNT,TOKEN,f)
    def test_already_empty_including_string_counts(self):
        for f in (Fixture(),Fixture(as_strings=True)):
            self.assertEqual(self.run_it(f),(0,0));self.assertEqual(f.writes,0)
    def test_exact_legacy_fixture_recovery(self):
        f=Fixture(n=999,counters=True)
        self.assertEqual(self.run_it(f),(999,1));self.assertEqual(f.counts(),(0,0));self.assertEqual(f.writes,13)
    def test_unrelated_or_uncertain_never_deleted(self):
        for f in (Fixture(n=1,unknown=True),Fixture(n=1,bad_time=True),Fixture(counters=True)):
            with self.assertRaises(r.Halt):self.run_it(f)
            self.assertEqual(f.writes,0)
if __name__=="__main__":unittest.main()
