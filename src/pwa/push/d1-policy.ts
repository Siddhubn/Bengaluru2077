import {DAY,RETENTION_DAYS,subscriptionId,type Subscription,type SubscriptionChange,type Entry} from './policy';

export const D1_MAX_SUBSCRIPTIONS=1000,D1_BATCH=25,D1_SLOT_CAP=200,D1_SLOTS=5;
export const D1_SCHEDULES=['0 12 * * *','0 13 * * *','0 14 * * *','0 15 * * *','0 16 * * *'] as const;
export type ClaimedEntry={id:string;entry:Entry};
type Row={id:string;endpoint:string;p256dh:string;auth:string;consent_at:number;last_visit:number;last_sent:number;reminders:number};
type Result<T=unknown>={success:boolean;results?:T[];meta?:{changes?:number}};
export interface Statement {bind(...values:(string|number|null)[]):Statement;}
export interface ReminderDB {prepare(sql:string):Statement;batch<T=unknown>(statements:Statement[]):Promise<Result<T>[]>;}
const rowEntry=(r:Row):ClaimedEntry=>({id:r.id,entry:{subscription:{endpoint:r.endpoint,keys:{p256dh:r.p256dh,auth:r.auth}},consentAt:r.consent_at,lastVisit:r.last_visit,lastSent:r.last_sent,reminders:r.reminders}});
const exact='id=? AND endpoint=? AND p256dh=? AND auth=?';
const activeSQL='SELECT id FROM reminder_subscriptions WHERE '+exact;
const key=(s:Subscription)=>[subscriptionId(s),s.endpoint,s.keys.p256dh,s.keys.auth] as const;
const staleSQL='DELETE FROM reminder_subscriptions WHERE last_visit<=?';
function checked<T>(results:Result<T>[],count:number):Result<T>[]{
 if(results.length!==count||results.some(r=>!r.success))throw Error('D1 mutation unavailable');
 return results;
}
const changes=(r:Result)=>r.meta?.changes??0;
/** Each mutation is an atomic D1 batch. No whole-registry roundtrip or
 * read-before-write race; the INSERT guard is evaluated in the transaction. */
export async function changeD1(db:ReminderDB,action:string,sub:Subscription,now:number):Promise<SubscriptionChange>{
 const same=key(sub),expiry=now-RETENTION_DAYS*DAY;
 if(action==='disable'){
  const [del]=checked(await db.batch([db.prepare('DELETE FROM reminder_subscriptions WHERE '+exact).bind(...same)]),1);
  return {active:false,changed:changes(del)>0};
 }
 if(action==='visit'){
  const [del,visit,state]=checked(await db.batch([
   db.prepare('DELETE FROM reminder_subscriptions WHERE '+exact+' AND last_visit<=?').bind(...same,expiry),
   db.prepare('UPDATE reminder_subscriptions SET last_visit=?,reminders=0,claim_id=NULL WHERE '+exact+' AND last_visit<=?').bind(now,...same,now-DAY),
   db.prepare(activeSQL).bind(...same)
  ]),3);
  return {active:!!state.results?.length,changed:changes(del)+changes(visit)>0};
 }
 if(action!=='enable')throw Error('Invalid action');
 const [del,upsert,state]=checked(await db.batch([
  db.prepare(staleSQL).bind(expiry),
  db.prepare(`INSERT INTO reminder_subscriptions(id,endpoint,p256dh,auth,consent_at,last_visit,last_sent,reminders)
    SELECT ?,?,?,?,?,?,0,0 WHERE
    (SELECT count(*) FROM reminder_subscriptions) < ? OR EXISTS(SELECT 1 FROM reminder_subscriptions WHERE id=?)
    ON CONFLICT(id) DO UPDATE SET endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,
    consent_at=CASE WHEN reminder_subscriptions.endpoint=excluded.endpoint AND reminder_subscriptions.p256dh=excluded.p256dh AND reminder_subscriptions.auth=excluded.auth
      THEN reminder_subscriptions.consent_at ELSE excluded.consent_at END,
    last_visit=excluded.last_visit, reminders=0, claim_id=NULL
    WHERE reminder_subscriptions.endpoint<>excluded.endpoint OR reminder_subscriptions.p256dh<>excluded.p256dh OR reminder_subscriptions.auth<>excluded.auth
      OR excluded.last_visit>reminder_subscriptions.last_visit`).bind(...same,now,now,D1_MAX_SUBSCRIPTIONS,same[0]),
  db.prepare(activeSQL).bind(...same)
 ]),3);
 const active=!!state.results?.length,changed=changes(del)+changes(upsert)>0;
 return active?{active,changed}:{active:false,changed,capacity:true};
}
/** A claim and its per-UTC-day/per-slot budget increment commit together.
 * Retried/overlapping cron calls cannot overspend or reserve an eligible
 * subscription twice. Lost responses intentionally do not replay sends. */
export async function claimD1(db:ReminderDB,slot:number,now:number,nonce:string):Promise<ClaimedEntry[]>{
 if(!Number.isInteger(slot)||slot<0||slot>=D1_SLOTS)throw Error('Invalid slot');
 const day=Math.floor(now/DAY),expiry=now-RETENTION_DAYS*DAY;
 const results=checked(await db.batch<Row>([
  db.prepare(staleSQL).bind(expiry),
  db.prepare('DELETE FROM reminder_slots WHERE day<?').bind(day-7),
  db.prepare('INSERT OR IGNORE INTO reminder_slots(day,slot,claimed) VALUES(?,?,0)').bind(day,slot),
  db.prepare(`UPDATE reminder_subscriptions SET last_sent=?,reminders=reminders+1,claim_id=?
    WHERE id IN (SELECT id FROM reminder_subscriptions
      WHERE last_visit<=? AND last_visit>? AND reminders<2 AND (last_sent=0 OR last_sent<=?)
      ORDER BY max(last_visit+?,CASE WHEN last_sent>0 THEN last_sent+? ELSE 0 END),consent_at,id
      LIMIT (SELECT min(?,? - claimed) FROM reminder_slots WHERE day=? AND slot=?))
    RETURNING id,endpoint,p256dh,auth,consent_at,last_visit,last_sent,reminders`).bind(now,nonce,now-3*DAY,expiry,now-7*DAY,3*DAY,7*DAY,D1_BATCH,D1_SLOT_CAP,day,slot),
  db.prepare('UPDATE reminder_slots SET claimed=claimed+(SELECT count(*) FROM reminder_subscriptions WHERE claim_id=?) WHERE day=? AND slot=?').bind(nonce,day,slot)
 ]),5);
 return (results[3].results??[]).map(rowEntry);
}
export async function expireD1(db:ReminderDB,claims:ClaimedEntry[]){
 if(claims.length>D1_BATCH)throw Error('Too many expired claims');
 if(!claims.length)return;
 // A later explicit enable/visit/key rotation must not be deleted by an
 // old provider response. Match the exact reserved subscription + clocks.
 const statements=claims.map(({id,entry})=>db.prepare('DELETE FROM reminder_subscriptions WHERE '+exact+' AND consent_at=? AND last_visit=? AND last_sent=?')
   .bind(id,entry.subscription.endpoint,entry.subscription.keys.p256dh,entry.subscription.keys.auth,entry.consentAt,entry.lastVisit,entry.lastSent));
 checked(await db.batch(statements),statements.length);
}
export function d1Slot(schedule:string|null){return D1_SCHEDULES.findIndex(s=>s===schedule);}
