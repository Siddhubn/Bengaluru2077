#!/usr/bin/env python3
"""Bounded launch-target API burst benchmark. Localhost exclusively; no
external providers, credentials, user data, distributed rate-limit bypass,
or hosted capacity claims. Requires the production build."""
import importlib.util
import json
import signal
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

PATH=Path(__file__).resolve().with_name('benchmark-api-local.py')
spec=importlib.util.spec_from_file_location('local_capacity',PATH)
base=importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

def cohort(count):
    with base.server('healthy',session_count=count) as (port,code,proc,log,sessions):
        # Exercise the real gate with one genuine local login, and check
        # that unauthenticated API access is still forbidden. The rest are
        # pre-authenticated synthetic sessions, not a login-storm test.
        cookie=base.login(port,code)
        denied=base.request(port,'/api/buildings')
        assert denied['status']==401
        base.assert_private(denied)
        valid=base.request(port,'/api/buildings',cookie=cookie)
        assert valid['status']==200
        base.assert_private(valid)
        # An invalid signature on a mock cookie must fail as well.
        token=sessions[0]
        invalid=token[:-2]+('A' if token[-2]!='A' else 'B')+token[-1]
        rejected=base.request(port,'/api/buildings',cookie=invalid)
        assert rejected['status']==401
        areas=base.areas_for(count)
        # Construct per-session work and interleave it round-robin, so all
        # simulated players can have work outstanding in each burst.
        manifest_sets=[[(kind+'_manifest',route,c) for kind,(route,_,_) in base.ROUTES.items()] for c in sessions]
        tile_sets=[]
        for c,area in zip(sessions,areas):
            tile_sets.append([(kind,route+'?tile='+tid,c) for kind,(route,_,_) in base.ROUTES.items() for tid in base.tiles(area,kind)]
                +[('weather','/api/ride-weather?cell='+base.weather_cell(area),c)])
        def interleave(sets):
            return [item for batch in zip(*sets) for item in batch]
        def launch(items):
            report,_=base.run_batch(port,proc.pid,interleave(items),workers=count,retain_body=False,measure_transport_errors=True)
            return report
        manifests=launch(manifest_sets)
        cold=launch(tile_sets)
        calls_cold=base.weather_calls(log,'healthy')
        warm=launch(tile_sets)
        calls_warm=base.weather_calls(log,'healthy')
        return {'sessions':count,'worker_cap':count,'cold_manifests':manifests,'cold_tiles_weather':cold,'warm_tiles_weather':warm,
                'synthetic_upstream_calls_after_cold':calls_cold,'additional_upstream_calls_warm':calls_warm-calls_cold,
                'auth_denied_status':denied['status'],'invalid_signature_status':rejected['status']}

def main():
    if not (base.ROOT/'.next/BUILD_ID').is_file():raise SystemExit('Run npm run build first')
    # A timeout must unwind the server context and terminate that process.
    def terminate(*_):
        raise TimeoutError('Local launch benchmark total time limit')
    signal.signal(signal.SIGTERM,terminate)
    report={'scope':'isolated local pre-authenticated API burst workload, not simultaneous full browsers, deployment or sustained load',
        'commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=base.ROOT,text=True).strip(),
        'recorded_at_utc':datetime.now(timezone.utc).isoformat(),
        'node':subprocess.check_output(['node','--version'],text=True).strip(),
        'max_in_flight':125,'cohorts':[]}
    for size in (25,50,100,125):
        report['cohorts'].append(cohort(size))
        # Progress is aggregate only and preserves any completed cohort.
        print(json.dumps({'completed_cohort':size}),file=sys.stderr,flush=True)
    print(json.dumps(report,indent=2))

if __name__=='__main__':main()
