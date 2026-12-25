"""Recover ONLY a proven leftover from authorized test run 51763186700.
No production activation, push sends, or real subscriber record access."""
import datetime as dt
import importlib.util
import os
import re
import sys
from pathlib import Path

spec=importlib.util.spec_from_file_location("capacity",Path(__file__).with_name("check-reminder-d1-capacity.py"))
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
p=v.p
Halt=p.Halt
DB_ID="4091575b-bea1-4301-a04d-14b565743151"
BASE_ENDPOINT="https://fcm.googleapis.com/fcm/send/rcb-test-"
# Run 51763186700 began 2026-12-25 09:29:45 UTC and ended at 09:29:50.
# Existing code seeds timestamps four days back; permit a small margin.
TEST_AT=int(dt.datetime(2026,12,25,9,29,45,tzinfo=dt.timezone.utc).timestamp()*1000)
TEST_DAY=TEST_AT//v.DAY
WINDOW=300_000

def number(value):
    if type(value) is int and value>=0:return value
    if isinstance(value,str) and re.fullmatch(r"[0-9]{1,16}",value):return int(value)
    raise Halt("Unrecognized aggregate/count response; no recovery attempted.")

def recover(account,token,call=p.request):
    if not re.fullmatch(r"[a-fA-F0-9]{32}",account) or not token:
        raise Halt("Missing scoped account credentials.")
    v.check_usage(account,token,call)
    root=p.API+"/accounts/"+account
    requests=0
    def api(method,path,body=None,label="resource"):
        nonlocal requests
        requests+=1
        if requests>30:raise Halt("Recovery request budget exceeded.")
        status,res=call(method,root+path,token,body)
        if status!=200 or res.get("success") is not True:
            errors=res.get("errors",[])
            codes=[str(e["code"]) for e in errors if isinstance(e,dict) and type(e.get("code")) is int] if isinstance(errors,list) else []
            messages=" ".join(str(e.get("message","")).lower() for e in errors if isinstance(e,dict)) if isinstance(errors,list) else ""
            categories=[word for word in ("syntax error","not authorized","no such table","invalid query","invalid parameter","bind","too many","constraint","overloaded","quota","timeout","permission","unsupported") if word in messages]
            detail=", ".join(codes+categories) or "unclassified"
            raise Halt(f"Dedicated {label} failed (HTTP {status}; {detail}).")
        return res["result"]
    databases=api("GET","/d1/database?name="+p.NAME,label="database inventory")
    if [d.get("uuid") for d in databases if d.get("name")==p.NAME]!=[DB_ID]:
        raise Halt("Original dedicated database identity could not be verified.")
    settings=api("GET","/workers/scripts/"+p.NAME+"/settings",label="Worker ownership")
    if p.TAG not in settings.get("tags",[]) or not any(b.get("type")=="d1" and b.get("name")=="REMINDERS_DB" and b.get("id")==DB_ID for b in settings.get("bindings",[])):
        raise Halt("Original dedicated Worker ownership/binding unverified.")
    def query(sql,params,label):
        result=api("POST","/d1/database/"+DB_ID+"/query",{"sql":sql,"params":params},label)
        if len(result)!=1 or result[0].get("success") is not True:
            raise Halt(f"Dedicated {label} failed.")
        return result[0].get("results",[])
    def counts():
        # Independent, simple aggregate queries; never read actual endpoints.
        a=query("SELECT count(*) AS n FROM reminder_subscriptions",[],"subscription count")
        b=query("SELECT count(*) AS n FROM reminder_slots",[],"slot count")
        return number(a[0]["n"]),number(b[0]["n"])
    total,slots=counts()
    if (total,slots)==(0,0):
        print("Verified empty registry and counters; no recovery writes needed.")
        return 0,0
    if total>1000 or slots>5:
        raise Halt("Unexpected registry/counter size; no recovery writes attempted.")
    # Only select rows that match the previous run's fabricated endpoint
    # namespace AND fixed dummy keys. Anything else is not retrieved.
    fake=v.fixture(BASE_ENDPOINT,0)["keys"]
    rows=query("SELECT id,endpoint,consent_at,last_visit,last_sent,reminders FROM reminder_subscriptions WHERE endpoint LIKE ? AND p256dh=? AND auth=? LIMIT 1001",[BASE_ENDPOINT+"%",fake["p256dh"],fake["auth"]],"synthetic namespace identification")
    if total==0 or len(rows)!=total:
        # Counters without known rows or unrelated subscriptions cannot be
        # confidently attributed to this test; do not delete anything.
        raise Halt("Cannot prove every existing row belongs to the prior synthetic test; no deletion attempted.")
    markers=set(); ids=set()
    for row in rows:
        endpoint=row["endpoint"]
        match=re.fullmatch(re.escape(BASE_ENDPOINT)+r"([a-f0-9]{32})-([0-9]{4})",endpoint)
        if not match or int(match[2])>1000 or row.get("id")!=v.id_for({"endpoint":endpoint}) or row["id"] in ids:
            raise Halt("Synthetic fixture provenance failed; no deletion attempted.")
        markers.add(match[1]);ids.add(row["id"])
        recent=lambda t: abs(t-TEST_AT)<=WINDOW
        initial=lambda t: abs(t-(TEST_AT-4*v.DAY))<=WINDOW
        for field in ("consent_at","last_visit"):
            stamp=number(row[field])
            if not (recent(stamp) or initial(stamp)):
                raise Halt("Fixture timestamps do not match authorized run; no deletion attempted.")
        sent=number(row["last_sent"])
        if (sent!=0 and not recent(sent)) or number(row["reminders"])>1:
            raise Halt("Fixture reservation provenance failed; no deletion attempted.")
    if len(markers)!=1:
        raise Halt("Multiple fixture namespaces detected; no deletion attempted.")
    counters=query("SELECT day,slot,claimed FROM reminder_slots",[],"isolated counter provenance")
    if len(counters)!=slots or any(number(r["day"])!=TEST_DAY or number(r["slot"])>4 or number(r["claimed"])>200 for r in counters):
        raise Halt("Counter provenance failed; no deletion attempted.")
    print(f"Identified {total} exact synthetic rows and {slots} test-day counters from prior authorized run; no unrelated rows.")
    # IDs were individually hashed and checked above. Use bounded primary
    # key deletes instead of a prefix mutation rejected by the D1 API.
    # The two additional dummy-key predicates keep every write scoped.
    ordered=sorted(ids)
    for offset in range(0,len(ordered),90):
        group=ordered[offset:offset+90]
        query("DELETE FROM reminder_subscriptions WHERE id IN ("+",".join("?" for _ in group)+") AND p256dh=? AND auth=?",group+[fake["p256dh"],fake["auth"]],"exact synthetic ID cleanup")
    print("Bounded exact-ID cleanup statements completed.")
    if counts()[0]!=0:
        raise Halt("Registry changed unexpectedly during cleanup; counters preserved. Do not activate.")
    if counters:
        query("DELETE FROM reminder_slots WHERE day=? AND slot IN (0,1,2,3,4)",[str(TEST_DAY)],"exact test-day counter cleanup")
    if counts()!=(0,0):
        raise Halt("Recovery cleanup incomplete; do not activate.")
    print("Verified clean dedicated registry: zero subscriptions and zero counters.")
    return total,slots

if __name__=="__main__":
    try:
        recover(os.environ.get("CLOUDFLARE_ACCOUNT_ID",""),os.environ.get("CLOUDFLARE_API_TOKEN",""))
    except (Halt,ValueError,KeyError,TypeError,IndexError,OSError) as exc:
        print(str(exc) if isinstance(exc,Halt) else "Recovery stopped: unexpected provider response. Do not activate.",file=sys.stderr)
        sys.exit(1)
