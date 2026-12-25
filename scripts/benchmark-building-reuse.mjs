/** Focused, local route-function comparison. Run from repository root with
 * node --import tsx scripts/benchmark-building-reuse.mjs. No server, external
 * provider, account data or real credentials. Needs the pinned base commit.
 * The baseline module is a newly created temporary sibling, never committed. */
import {performance} from 'node:perf_hooks';
import fsp from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
if(resolve(process.cwd())!==resolve(root))throw Error('Run from repository root');
const base='8e69feb19dc6edf469a8728b29eebf76dafd508e';
const routeDir=join(root,'src/app/api/buildings');
const baseline=join(routeDir,'route-local-benchmark-'+randomUUID()+'.ts');
const source=execFileSync('git',['show',base+':src/app/api/buildings/route.ts'],{cwd:root,encoding:'utf8'});
await fsp.writeFile(baseline,source,{flag:'wx'});
let opens=0;
const original=fsp.open;
fsp.open=async(path,...args)=>{
 if(typeof path==='string'&&path.includes('/data/city-buildings/footprints-'))opens++;
 return original(path,...args);
};
syncBuiltinESMExports();
const targets=['-3_-1','-2_-1','2_4','2_5','4_-1','3_-1'];
const variants=['baseline','optimized','optimized','baseline','baseline','optimized'];
const digests=new Map();
let seq=0;
try{
 for(const kind of variants){
  const route=kind==='baseline'?baseline:join(routeDir,'route.ts');
  const {GET}=await import(pathToFileURL(route).href+'?sample='+seq++);
  const manifest=await GET(new Request('http://local/api/buildings'));
  if(manifest.status!==200)throw Error('manifest');await manifest.text();
  for(const phase of ['first','repeat']){
   const start=performance.now(),cpu=process.cpuUsage(),previous=opens;
   const results=await Promise.all(Array.from({length:125},async(_,i)=>{
    const t=targets[i%targets.length],begin=performance.now();
    const res=await GET(new Request('http://local/api/buildings?tile='+t));
    if(res.status!==200||res.headers.get('Cache-Control')!=='private, no-store, max-age=0')throw Error('map response mismatch');
    const body=await res.arrayBuffer(),digest=createHash('sha256').update(new Uint8Array(body)).digest('hex');
    if(digests.has(t)&&digests.get(t)!==digest)throw Error('Map bytes changed');
    digests.set(t,digest);
    return {t,digest,ms:performance.now()-begin,bytes:body.byteLength};
   }));
   const timings=results.map(x=>x.ms).sort((a,b)=>a-b),elapsed=performance.now()-start,usage=process.cpuUsage(cpu);
   console.log(JSON.stringify({kind,phase,requests:results.length,opens:opens-previous,elapsed_ms:elapsed,cpu_ms:(usage.user+usage.system)/1000,p95_ms:timings[Math.ceil(timings.length*.95)-1],bytes:results.reduce((n,x)=>n+x.bytes,0),digests:Object.fromEntries(results.map(x=>[x.t,x.digest]))}));
  }
 }
}finally{fsp.open=original;syncBuiltinESMExports();await fsp.unlink(baseline);}
