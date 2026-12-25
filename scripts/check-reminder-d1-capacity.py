"""Bounded, owner-authorized verification of an EMPTY, unactivated D1 registry.
No provider requests, production access, subscriber listing, or paid changes."""
import base64
import concurrent.futures
import datetime as dt
import hashlib
import importlib.util
import os
import re
import sys
import time
import threading
import uuid
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision", Path(__file__).with_name("provision-reminders-d1.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
Halt = p.Halt
DAY = 86_400_000
MAX_WORKER = 100
MAX_REST = 40
EXPECTED_URL = "https://namooru-rcb-reminders-v1.sdrh-bn.workers.dev"
# Leave at least half the known shared daily Free quotas available before
# starting; this test's bounded SQL workload is much smaller than that.
HEADROOM = {"rowsRead": 2_500_000, "rowsWritten": 50_000, "requests": 50_000}
GQL = """query CapacityHeadroom($account: string!, $day: Date, $start: string, $end: string) {
  viewer { accounts(filter: { accountTag: $account }) {
    d1AnalyticsAdaptiveGroups(limit: 1, filter: {date_geq: $day, date_leq: $day}) {
      sum { rowsRead rowsWritten }
    }
    workersInvocationsAdaptive(limit: 1, filter: {datetime_geq: $start, datetime_leq: $end}) {
      sum { requests }
    }
  } }
}"""

def check_usage(account, token, call=p.request, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    iso = lambda t: t.strftime("%Y-%m-%dT%H:%M:%SZ")
    status, body = call("POST", p.API + "/graphql", token, {
        "query": GQL, "variables": {"account":account, "day":now.strftime("%Y-%m-%d"), "start":iso(start), "end":iso(now)}
    })
    # Usage is account-wide and sensitive. Never print exact account totals
    # or raw analytics errors in the public repository's Actions output.
    if status != 200 or body.get("errors"):
        raise Halt("Account analytics unavailable. Add Account Analytics Read to the scoped token; no test writes attempted.")
    try:
        accounts = body["data"]["viewer"]["accounts"]
        if len(accounts) != 1:
            raise ValueError()
        d1,worker = accounts[0]["d1AnalyticsAdaptiveGroups"],accounts[0]["workersInvocationsAdaptive"]
        # This account already had D1 and Worker activity today. Empty or
        # truncated/no aggregate is unknown, not proof of zero usage.
        if len(d1) != 1 or len(worker) != 1:
            raise ValueError()
        sums = {**d1[0]["sum"], **worker[0]["sum"]}
        if any(type(sums[k]) not in (int,float) or not 0 <= sums[k] <= cap for k,cap in HEADROOM.items()):
            raise ValueError()
    except (KeyError,TypeError,ValueError,IndexError):
        raise Halt("Shared quota headroom unverified or below safety margin; no test writes attempted.") from None
    print("Account-wide analytics verified below 50% of daily Free request/read/write limits (exact totals withheld).")

def fixture(prefix, index):
    endpoint = f"{prefix}{index:04d}"
    b64 = lambda raw: base64.urlsafe_b64encode(raw).decode().rstrip("=")
    # Intentionally fabricated, not active push endpoints or credentials.
    return {"endpoint":endpoint, "keys":{"p256dh":b64(bytes([4])+bytes(64)), "auth":b64(bytes(16))}}

def id_for(sub):
    return hashlib.sha256(sub["endpoint"].encode()).hexdigest()

def verify(account, token, secret, call=p.request, clock=time.time, parallel=None):
    if not re.fullmatch(r"[a-fA-F0-9]{32}",account) or not token or not re.fullmatch(r"[a-fA-F0-9]{64}",secret):
        raise Halt("Missing scoped API credentials or independent Worker secret.")
    check_usage(account,token,call)
    base=p.API+"/accounts/"+account
    calls=0
    worker_calls=0
    worker_lock=threading.Lock()
    direct_read=direct_write=0
    cleaning=False
    def api(method,path,body=None,label=None):
        nonlocal calls
        calls+=1
        # Reserve 15 calls for exact-ID cleanup and verification.
        if calls > MAX_REST or (not cleaning and calls > MAX_REST-15):
            raise Halt("REST request budget exhausted. Do not activate backend.")
        status,response=call(method,base+path,token,body)
        if status != 200 or response.get("success") is not True:
            errors=response.get("errors",[])
            codes=[str(e["code"]) for e in errors if isinstance(e,dict) and type(e.get("code")) is int] if isinstance(errors,list) else []
            message=" ".join(str(e.get("message","")).lower() for e in errors if isinstance(e,dict)) if isinstance(errors,list) else ""
            categories=[word for word in ("no statement","syntax error","not authorized","no such table","database not found","invalid binding","rate limit","quota","permission","too many","invalid query","invalid parameter","not found") if word in message]
            detail=", ".join(codes+categories) or "no classified detail"
            raise Halt(f"Dedicated Cloudflare {label or method + ' ' + path.split('?')[0]} failed (HTTP {status}; {detail}).")
        return response["result"]
    databases=api("GET","/d1/database?name="+p.NAME)
    match=[d for d in databases if d.get("name")==p.NAME]
    if len(match)!=1 or not re.fullmatch(r"[a-fA-F0-9-]{36}", match[0].get("uuid","")):
        raise Halt("Dedicated D1 resource not uniquely identified.")
    db_id=match[0]["uuid"]
    settings=api("GET","/workers/scripts/"+p.NAME+"/settings")
    if p.TAG not in settings.get("tags",[]) or not any(b.get("type")=="d1" and b.get("name")=="REMINDERS_DB" and b.get("id")==db_id for b in settings.get("bindings",[])):
        raise Halt("Dedicated Worker ownership/binding unverified.")
    subdomain=api("GET","/workers/subdomain").get("subdomain")
    if f"https://{p.NAME}.{subdomain}.workers.dev" != EXPECTED_URL:
        raise Halt("Worker URL differs from verified provisioned route.")
    route=api("GET","/workers/scripts/"+p.NAME+"/subdomain")
    if route.get("enabled") is not True:
        raise Halt("Worker route unavailable.")
    print("Dedicated database ownership and Worker route verified.")
    def sql(batch,label):
        nonlocal direct_read,direct_write
        statements=[{"sql":statement,"params":params} for statement,params in batch]
        # Use the documented singleton query shape for individual read or
        # cleanup statements; batch shape only for multi-statement seeding.
        body=statements[0] if len(statements)==1 else {"batch":statements}
        response=api("POST","/d1/database/"+db_id+"/query",body,label=label)
        if len(response)!=len(batch) or not all(r.get("success") is True for r in response):
            raise Halt(f"Dedicated D1 {label} failed.")
        for r in response:
            metrics=r.get("meta",{})
            # Actual direct REST row usage, Worker reads separately bounded
            # by fixture size and number of calls.
            for key in ("rows_read","rows_written"):
                if type(metrics.get(key)) is not int or metrics[key]<0:
                    raise Halt("D1 statement usage metadata unavailable.")
            direct_read+=metrics["rows_read"]
            direct_write+=metrics["rows_written"]
        if not cleaning and (direct_read>100_000 or direct_write>5000):
            raise Halt("Direct D1 test-row budget reached; cleanup will run.")
        return [r.get("results",[]) for r in response]
    def count(value):
        if type(value) is int and value>=0:return value
        if isinstance(value,str) and re.fullmatch(r"[0-9]{1,16}",value):return int(value)
        raise Halt("Unrecognized count response; do not activate.")
    def counts():
        rows=sql([("SELECT (SELECT count(*) FROM reminder_subscriptions) AS subscriptions,(SELECT count(*) FROM reminder_slots) AS slots",[])], "aggregate empty-state/count check")[0]
        return count(rows[0]["subscriptions"]),count(rows[0]["slots"])
    if counts() != (0,0):
        raise Halt("Dedicated registry or claim counters are not empty; no synthetic writes attempted.")
    print("Dedicated registry and counters verified empty; no prior fixtures remain.")
    begun=clock()
    utc_day=int(begun//86400)
    if begun%86400> 86400-600:
        raise Halt("Too close to UTC quota rollover; no test writes attempted.")
    run_id,attempt=os.environ.get("GITHUB_RUN_ID",""),os.environ.get("GITHUB_RUN_ATTEMPT","")
    marker=(run_id+"-"+attempt) if re.fullmatch(r"[0-9]{1,20}",run_id) and re.fullmatch(r"[0-9]{1,8}",attempt) else uuid.uuid4().hex
    prefix="https://fcm.googleapis.com/fcm/send/rcb-test-"+marker+"-"
    print("Starting synthetic-only validation with fixture marker "+marker+".")
    synthetic={id_for(fixture(prefix,i)):fixture(prefix,i) for i in range(1001)}
    accepted=set(synthetic.keys())  # including the two competing final entries
    def worker(body):
        nonlocal worker_calls
        with worker_lock:
            if worker_calls>=MAX_WORKER or clock()-begun>420:
                raise Halt("Worker request/time budget exhausted; cleanup will run.")
            worker_calls+=1
        status,result=call("POST",EXPECTED_URL+"/v1/reminders",secret,body)
        if status != 200 or not isinstance(result,dict):
            raise Halt(f"Isolated Worker operation failed (HTTP {status}); cleanup will run.")
        return result
    def change(action,sub):
        return worker({"op":"change","action":action,"subscription":sub})
    def count_nonfixture():
        # The provider rejected NOT LIKE at the live safety gate. Count all
        # rows and separately count only known synthetic primary keys and
        # fixed dummy keys by bounded, disjoint groups. Never read any
        # subscriber record contents. Failure/unknown counts fail closed.
        total,_=counts()
        if total==0:return 0
        dummy=fixture(prefix,0)["keys"]
        ordered=sorted(synthetic)
        queries=[]
        for offset in range(0,len(ordered),95):
            keys=ordered[offset:offset+95]
            queries.append(("SELECT count(*) AS n FROM reminder_subscriptions WHERE id IN ("+",".join("?" for _ in keys)+") AND p256dh=? AND auth=?",keys+[dummy["p256dh"],dummy["auth"]]))
        result=sql(queries,"exact synthetic aggregate checks")
        matched=sum(count(rows[0]["n"]) for rows in result)
        if matched>total:raise Halt("Inconsistent aggregate counts; aborting test.")
        return total-matched
    seeded=False
    result=None
    try:
        seeded=True # cleanup exact prefix even if a first batch partially fails
        old=str(int(begun*1000)-4*DAY)
        values=[]
        for i in range(0,999,10):
            group=[fixture(prefix,j) for j in range(i,min(i+10,999))]
            params=[]
            for sub in group:
                params.extend([id_for(sub),sub["endpoint"],sub["keys"]["p256dh"],sub["keys"]["auth"],old,old])
            values.append(("INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit) VALUES "+",".join(["(?,?,?,?,?,?)"]*len(group)),params))
        for i in range(0,len(values),20):
            sql(values[i:i+20], "synthetic seed batch")
        print("Synthetic prefill completed; verifying exactly 999 rows.")
        if counts() != (999,0):
            raise Halt("Synthetic prefill did not produce exactly 999 entries.")
        # Only two concurrent requests, not a production traffic load.
        candidates=[fixture(prefix,999),fixture(prefix,1000)]
        if parallel is None:
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                changes=list(pool.map(lambda s:change("enable",s),candidates))
        else:
            changes=parallel(lambda s:change("enable",s),candidates)
        if sum(r.get("active") is True for r in changes)!=1 or sum(r.get("capacity") is True and r.get("active") is False for r in changes)!=1 or counts()!=(1000,0):
            raise Halt("Final-slot contention did not enforce 1,000 capacity.")
        print("Capacity verified: 1,000 accepted, extra competing registration rejected.")
        # 999 prefilled fixtures were already backdated; only the verified
        # winning final-slot fixture needs its synthetic clock adjusted.
        winner=candidates[next(i for i,r in enumerate(changes) if r.get("active") is True)]
        sql([("UPDATE reminder_subscriptions SET last_visit=?,consent_at=? WHERE id=? AND endpoint=? AND p256dh=? AND auth=?",[old,old,id_for(winner),winner["endpoint"],winner["keys"]["p256dh"],winner["keys"]["auth"]])],"exact synthetic winner clock setup")
        seen=set()
        for slot in range(5):
            if count_nonfixture()!=0:
                raise Halt("Non-fixture subscription appeared; aborting before additional claim calls.")
            n=0
            for _ in range(8):
                claims=worker({"op":"claim","slot":slot}).get("claims")
                if not isinstance(claims,list) or len(claims)!=25:
                    raise Halt("Expected a complete bounded batch of 25 reservations.")
                for item in claims:
                    key=item.get("id")
                    sub=item.get("entry",{}).get("subscription")
                    if key not in accepted or key in seen or sub!=synthetic[key] or item["entry"].get("reminders")!=1:
                        raise Halt("Invalid, duplicate, or non-fixture claim; no notifications sent.")
                    seen.add(key)
                n+=len(claims)
            if n!=200 or worker({"op":"claim","slot":slot}).get("claims")!=[]:
                raise Halt("Daily-slot cap or repeat reservation invariant violated.")
            print(f"Slot {slot + 1}: 200 distinct synthetic reservations; repeat cap verified.")
        if len(seen)!=1000:
            raise Halt("Five slots did not reserve 1,000 distinct fixtures.")
        sub=synthetic[next(iter(seen))]
        if change("visit",sub).get("active") is not True:
            raise Halt("Existing synthetic subscription visit failed.")
        if change("disable",sub).get("active") is not False or counts()!=(999,5):
            raise Halt("Synthetic opt-out failed.")
        result={"subscriptions":1000,"unique_claims":len(seen),"worker_requests":worker_calls,"direct_rows_read":direct_read,"direct_rows_written":direct_write}
    finally:
        if seeded:
            cleaning=True
            # Remove only our known synthetic namespace. Never delete an
            # unexpected subscription or an unrelated real daily budget.
            # Every ID is derived from this run's fabricated endpoint and
            # verified keys. Batches remain below D1's 100-bind limit.
            ordered=sorted(synthetic)
            dummy=fixture(prefix,0)["keys"]
            for offset in range(0,len(ordered),95):
                group=ordered[offset:offset+95]
                sql([("DELETE FROM reminder_subscriptions WHERE id IN ("+",".join("?" for _ in group)+") AND p256dh=? AND auth=?",group+[dummy["p256dh"],dummy["auth"]])],"exact fixture ID cleanup")
            if count_nonfixture()!=0:
                raise Halt("Non-fixture subscription appeared. Test fixtures removed; counters preserved. Do not activate.")
            if int(clock()//86400)!=utc_day:
                raise Halt("UTC day changed during test. Fixture subscriptions removed; slot cleanup requires review.")
            sql([("DELETE FROM reminder_slots WHERE day=? AND slot IN (0,1,2,3,4)",[str(utc_day)])],"isolated slot cleanup")
            if counts()!=(0,0):
                raise Halt("Isolated cleanup not verified. Do not activate backend.")
            print("Synthetic cleanup verified: 0 subscriptions, 0 slot counters.")
    if not result:
        raise Halt("Isolated verification incomplete.")
    print("1,000 synthetic subscriptions, final-slot contention, 1,000 distinct reservations across five slots, duplicate cap and opt-out verified.")
    print(f"Bounded test: {worker_calls} Worker calls, {calls} dedicated REST calls, {direct_read} direct rows read, {direct_write} direct rows written. Worker query usage separate; no real push sends.")
    return result

def main():
    try:
        verify(os.environ.get("CLOUDFLARE_ACCOUNT_ID",""),os.environ.get("CLOUDFLARE_API_TOKEN",""),os.environ.get("REMINDER_WORKER_SECRET",""))
    except (Halt,KeyError,ValueError,TypeError,IndexError,OSError) as e:
        print(str(e) if isinstance(e,Halt) else "Isolated validation stopped safely; inspect fixture cleanup status before any activation.",file=sys.stderr)
        sys.exit(1)

if __name__=="__main__":
    main()
