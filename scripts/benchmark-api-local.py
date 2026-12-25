#!/usr/bin/env python3
"""Small, bounded backend baseline against a freshly started loopback Next build.
No URL/credentials/scale inputs. Never load-test a deployment or real provider.
Run npm run build first. Output JSON contains aggregated timings, not cookies.
"""
import base64
import concurrent.futures
import contextlib
from datetime import datetime, timezone
import hashlib
import http.client
import hmac
import json
import math
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import threading
import time
from urllib.parse import urlencode

ROOT=Path(__file__).resolve().parents[1]
FIXTURE=ROOT/'scripts/api-capacity-fixture.mjs'
ROUTES={
    'street':('/api/ride-city','ride-city',3),
    'building':('/api/buildings','city-buildings',2),
    'detail':('/api/ride-street-detail','ride-street-detail',2),
}
AREAS=[('Majestic',12.977,77.572),('Silk Board',12.9177,77.6233),('Indiranagar',12.978,77.640)]
MANIFESTS={kind:json.loads((ROOT/'data'/folder/'manifest.json').read_bytes()) for kind,(_,folder,_) in ROUTES.items()}
PAGE=os.sysconf('SC_PAGE_SIZE') if os.name=='posix' else 4096
TICKS=os.sysconf('SC_CLK_TCK') if os.name=='posix' else 100

def b64(value):
    return base64.urlsafe_b64encode(value).decode().rstrip('=')

def request(port,path,*,cookie=None,method='GET',body=None,headers=None):
    # This client cannot address arbitrary hosts, follow redirects or reuse
    # a production token; each call terminates its own loopback connection.
    assert path.startswith('/') and not path.startswith('//')
    assert 0<port<65536
    conn=http.client.HTTPConnection('127.0.0.1',port,timeout=15)
    h={'Accept-Encoding':'identity',**(headers or {})}
    if cookie:h['Cookie']=cookie
    start=time.perf_counter()
    try:
        conn.request(method,path,body=body,headers=h)
        r=conn.getresponse()
        data=r.read(5_000_001)
        assert len(data)<=5_000_000,'Response exceeds harness body bound'
        return {'status':r.status,'ms':(time.perf_counter()-start)*1000,'bytes':len(data),'headers':r.getheaders(),'body':data}
    finally:
        conn.close()

def header(result,name):
    return next((v for k,v in result['headers'] if k.lower()==name.lower()),'')

def assert_private(result):
    assert 'no-store' in header(result,'Cache-Control').lower(),f"missing no-store on {result['status']}"

@contextlib.contextmanager
def server(mode,session_count=0):
    assert 0<=session_count<=125
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    code=secrets.token_hex(18);salt=secrets.token_bytes(24)
    verifier=hashlib.scrypt(code.encode(),salt=salt,n=32768,r=8,p=1,dklen=32,maxmem=96*1024*1024)
    # Whitelist ordinary process settings; don't inherit credentials, cloud
    # integration tokens, provider proxies, or user-defined NODE_OPTIONS.
    env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','LC_CTYPE','TZ','TMPDIR') if k in os.environ}
    signing_key=secrets.token_bytes(32)
    env.update(RIDE_ACCESS_REQUIRED='1',RIDE_ACCESS_VERIFIER=f'{b64(salt)}.{b64(verifier)}',
        RIDE_ACCESS_SIGNING_KEY=b64(signing_key),NODE_ENV='production',NEXT_TELEMETRY_DISABLED='1',
        NODE_OPTIONS=f'--import={FIXTURE.as_uri()}',NAMOORU_API_FIXTURE_PORT=str(port),NAMOORU_API_FIXTURE_MODE=mode)
    with tempfile.TemporaryFile() as log:
        proc=subprocess.Popen(['node','node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',str(port)],
            cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT)
        try:
            end=time.monotonic()+30
            while time.monotonic()<end and proc.poll() is None:
                try:
                    if request(port,'/access')['status']==200:break
                except (OSError,http.client.HTTPException):time.sleep(.1)
            else:raise RuntimeError('Local fixture failed to start')
            # Disposable fixture mode only. No production keys or tokens.
            # The default baseline uses genuine passcode-issued cookies.
            if session_count:
                # Prior-authenticated fixture sessions. The server still
                # validates unique signed cookies using its ephemeral key;
                # do not alter the real passcode rate limiter or WAF.
                sessions=[]
                for _ in range(session_count):
                    payload=f'{int(time.time())+3600}.'+b64(secrets.token_bytes(18))
                    mac=hmac.digest(signing_key,b'namooru-rcb:access:v1\0'+payload.encode(),'sha256')
                    sessions.append('namooru_access_local='+payload+'.'+b64(mac))
                yield port,code,proc,log,sessions
            else:yield port,code,proc,log
        finally:
            proc.terminate()
            try:proc.wait(timeout=5)
            except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=5)

def login(port,code):
    result=request(port,'/access',method='POST',body=urlencode({'code':code,'next':'/play'}),
        headers={'Origin':f'http://127.0.0.1:{port}','Content-Type':'application/x-www-form-urlencoded'})
    assert result['status']==303,f"fixture gate status {result['status']}"
    cookies=[v.split(';',1)[0] for k,v in result['headers'] if k.lower()=='set-cookie']
    assert any(c.startswith('namooru_access_local=') for c in cookies)
    return '; '.join(cookies)

def proc_tree(pid):
    # Aggregate only the disposable server process tree. Local OS CPU/RSS,
    # not edge/function billing or platform-level measurements.
    if not Path('/proc').is_dir():return None
    rows={}
    for f in Path('/proc').glob('[0-9]*/stat'):
        try:
            rest=f.read_text().rsplit(')',1)[1].split()
            rows[int(f.parent.name)]=(int(rest[1]),(int(rest[11])+int(rest[12]))/TICKS,int(rest[21])*PAGE)
        except (OSError,ValueError,IndexError):continue
    if pid not in rows:return None
    ids={pid}
    while True:
        new={i for i,(parent,_,_) in rows.items() if parent in ids}|ids
        if new==ids:break
        ids=new
    return sum(rows[i][1] for i in ids),sum(rows[i][2] for i in ids)

def run_batch(port,pid,items,*,workers=28,retain_body=True,measure_transport_errors=False):
    assert 0<len(items)<=1000 and 1<=workers<=125
    lock=threading.Lock();active=peak=0
    samples=[];done=threading.Event()
    before=proc_tree(pid)
    def sample():
        while not done.is_set():
            current=proc_tree(pid)
            if current:samples.append(current)
            done.wait(.02)
    monitor=threading.Thread(target=sample,daemon=True);monitor.start()
    def one(item):
        nonlocal active,peak
        kind,path,cookie=item
        with lock:active+=1;peak=max(peak,active)
        try:
            started=time.perf_counter()
            try:result=request(port,path,cookie=cookie)
            except (OSError,http.client.HTTPException) as error:
                if not measure_transport_errors:raise
                return {'kind':kind,'status':0,'ms':(time.perf_counter()-started)*1000,'bytes':0,'error':type(error).__name__}
            assert_private(result)
            result['kind']=kind
            if result['status']==200:
                body=json.loads(result['body'])
                if kind=='weather':
                    assert body['source']=='Open-Meteo' and body['stale'] is False
                elif kind.endswith('_manifest'):
                    assert len(body['tiles'])==len(MANIFESTS[kind.removesuffix('_manifest')]['tiles'])
                elif kind in ROUTES:
                    # Test actual current source data, not a success-shaped
                    # fixture for the packed map endpoints.
                    tid=path.split('tile=',1)[1]
                    assert body['id']==tid
                    if kind=='building':
                        expected=next(t['count'] for t in MANIFESTS[kind]['tiles'] if t['id']==tid)
                        assert len(body['buildings'])==expected
            if not retain_body:result.pop('body',None);result.pop('headers',None)
            return result
        finally:
            with lock:active-=1
    started=time.perf_counter()
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:results=list(pool.map(one,items))
    finally:
        done.set();monitor.join()
    after=proc_tree(pid)
    group={}
    for kind in sorted({r['kind'] for r in results}):
        subset=[r for r in results if r['kind']==kind];times=sorted(r['ms'] for r in subset)
        group[kind]={'count':len(times),'p50_ms':round(times[math.ceil(.5*len(times))-1],2),
            'p95_ms':round(times[math.ceil(.95*len(times))-1],2),'body_bytes':sum(r['bytes'] for r in subset),
            'statuses':{str(s):sum(r['status']==s for r in subset) for s in sorted({r['status'] for r in subset})}}
    summary={'requests':len(results),'peak_in_flight':peak,'elapsed_ms':round((time.perf_counter()-started)*1000,2),'routes':group,
        'non_2xx':sum(not 200<=r['status']<300 for r in results),'body_bytes':sum(r['bytes'] for r in results)}
    if measure_transport_errors:summary['transport_errors']={name:sum(r.get('error')==name for r in results) for name in sorted({r['error'] for r in results if 'error' in r})}
    if before and after:
        summary['local_tree_cpu_seconds']=round(max(0,after[0]-before[0]),3)
        summary['local_tree_peak_rss_mib']=round(max([before[1],after[1]]+[s[1] for s in samples])/2**20,2)
    return summary,results

def areas_for(count):
    return [AREAS[i%len(AREAS)] for i in range(count)]

def tiles(area,kind):
    _,lat,lon=area;m=MANIFESTS[kind];n=m['tileSize']
    x=(lon-m['origin'][1])*111195*math.cos(math.radians(m['origin'][0]))
    z=(m['origin'][0]-lat)*111195
    def distance(t):
        i,j=map(int,t['id'].split('_'))
        return ((i+.5)*n-x)**2+((j+.5)*n-z)**2
    return [t['id'] for t in sorted(m['tiles'],key=distance)[:ROUTES[kind][2]]]

def weather_cell(area):
    _,lat,lon=area;origin=MANIFESTS['street']['origin']
    x=(lon-origin[1])*111195*math.cos(math.radians(origin[0]));z=(origin[0]-lat)*111195
    return f'{math.floor(x/4000+.5)}_{math.floor(z/4000+.5)}'

def weather_calls(log,mode):
    log.seek(0);return log.read().count(('CAPACITY_FIXTURE_WEATHER '+mode).encode())

def healthy(count):
    with server('healthy') as (port,code,proc,log):
        rejected=request(port,'/api/buildings');assert rejected['status']==401;assert_private(rejected)
        sessions=[login(port,code) for _ in range(count)]
        areas=areas_for(count)
        manifests=[(kind+'_manifest',route,cookie) for cookie in sessions for kind,(route,_,_) in ROUTES.items()]
        requests=[(kind,route+'?tile='+tid,cookie) for area,cookie in zip(areas,sessions)
            for kind,(route,_,_) in ROUTES.items() for tid in tiles(area,kind)]
        requests += [('weather','/api/ride-weather?cell='+weather_cell(area),cookie) for area,cookie in zip(areas,sessions)]
        cold_index,rows=run_batch(port,proc.pid,manifests);assert cold_index['non_2xx']==0
        cold,rows=run_batch(port,proc.pid,requests);assert cold['non_2xx']==0
        calls_cold=weather_calls(log,'healthy')
        warm,rows=run_batch(port,proc.pid,requests);assert warm['non_2xx']==0
        calls_warm=weather_calls(log,'healthy')
        assert calls_warm==calls_cold==len({weather_cell(a) for a in areas}),(calls_cold,calls_warm)
        return {'sessions':count,'areas':[a[0] for a in areas],'cold_manifests':cold_index,'cold_tiles_weather':cold,'warm_tiles_weather':warm,
            'synthetic_weather_upstream_calls_cold':calls_cold,'additional_warm_calls':calls_warm-calls_cold,'unauthenticated_status':401}

def faults(mode):
    with server(mode) as (port,code,proc,log):
        cookie=login(port,code)
        weather=[('weather','/api/ride-weather?cell=0_0',cookie) for _ in range(4)]
        if mode=='storage':
            requests=[('building','/api/buildings?tile=0_0',cookie),('street','/api/ride-city?tile=-1_-1',cookie),('detail','/api/ride-street-detail?tile=-1_-1',cookie)]
            stats,result=run_batch(port,proc.pid,requests)
            assert [r['status'] for r in result]==[503,200,200]
            unavailable=request(port,'/api/game-notifications',cookie=cookie)
            assert unavailable['status']==503;assert_private(unavailable)
            return {'mode':mode,'packed_storage':stats,'unconfigured_optional_notification_status':503}
        stats,result=run_batch(port,proc.pid,weather)
        assert all(r['status']==503 and header(r,'Retry-After')=='60' for r in result)
        assert weather_calls(log,mode)==1
        stats_retry,retry=run_batch(port,proc.pid,weather)
        assert all(r['status']==503 for r in retry)
        assert weather_calls(log,mode)==1
        maps,maps_result=run_batch(port,proc.pid,[('building','/api/buildings?tile=0_0',cookie),('street','/api/ride-city?tile=-1_-1',cookie)])
        assert all(r['status']==200 for r in maps_result)
        return {'mode':mode,'initial':stats,'repeat_during_cooldown':stats_retry,'maps_remain_available':maps,'synthetic_upstream_calls':1}

def main():
    if not (ROOT/'.next/BUILD_ID').is_file():raise SystemExit('Run npm run build first')
    report={'scope':'loopback production-mode Next build; synthetic upstream; not Vercel capacity or browser performance',
        'commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
        'node':subprocess.check_output(['node','--version'],text=True).strip(),
        'os':os.uname().sysname if hasattr(os,'uname') else os.name,
        'recorded_at_utc':datetime.now(timezone.utc).isoformat(),
        'peak_client_requests_bound':28,'healthy':[],'faults':[]}
    for n in [1,2,4]:
        report['healthy'].append(healthy(n))
    for mode in ['slow','503','429','storage']:
        report['faults'].append(faults(mode))
    print(json.dumps(report,indent=2))

if __name__=='__main__':main()
