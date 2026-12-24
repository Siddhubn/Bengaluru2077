// Preload ONLY for the disposable loopback capacity harness. It never ships
// in the app runtime or forwards an external request to a real provider.
import fsp from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
const mode=process.env.NAMOORU_API_FIXTURE_MODE;
const port=process.env.NAMOORU_API_FIXTURE_PORT;
if(!['healthy','slow','503','429','storage'].includes(mode)||!/^\d{1,5}$/.test(port??''))throw Error('Local capacity fixture not configured');
const base='http://127.0.0.1:'+port;
const real=globalThis.fetch.bind(globalThis);
globalThis.fetch=async(input,init)=>{
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,base);
 if(url.origin===base||url.origin==='http://localhost:'+port)return real(input,init);
 if(url.origin!=='https://api.open-meteo.com'||url.pathname!=='/v1/forecast')throw Error('External fetch blocked by local capacity fixture');
 console.info('CAPACITY_FIXTURE_WEATHER '+mode);
 if(mode==='slow'){
  const signal=init?.signal;
  await new Promise((resolve,reject)=>{
   if(signal?.aborted){reject(signal.reason);return;}
   const abort=()=>{clearTimeout(timer);reject(signal.reason);};
   const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},7000);
   signal?.addEventListener('abort',abort,{once:true});
  });
 }
 if(mode==='503'||mode==='429')return Response.json({error:'Synthetic upstream failure'},{status:Number(mode)});
 return Response.json({current:{time:Math.floor(Date.now()/1000),interval:900,temperature_2m:24,cloud_cover:30,
  precipitation:0,rain:0,weather_code:1,wind_speed_10m:5,wind_direction_10m:120,visibility:10000,relative_humidity_2m:55}});
};
if(mode==='storage'){
 const open=fsp.open.bind(fsp);
 fsp.open=async(path,...args)=>{
  if(typeof path==='string'&&/[/\\]data[/\\]city-buildings[/\\]footprints-\d+\.bin$/.test(path))throw Error('Synthetic packed building storage outage');
  return open(path,...args);
 };
 syncBuiltinESMExports();
}
