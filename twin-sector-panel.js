import {isAtlasAccessExpired} from './atlas-access.js';
import {getTile} from './tile-store.js';
import {discoverNearby, summarizeTile} from './twin-analysis.js';

const make=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
const nf=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2});
const fmt=n=>nf.format(n);

function workerSummary(payload,bbox,signal) {
  if(typeof Worker==='undefined')return Promise.resolve(summarizeTile(payload,{bbox}));
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(signal.reason);return;}
    const worker=new Worker(new URL('./twin-sector-worker.js',import.meta.url),{type:'module'});
    const finish=(fn,val)=>{worker.terminate();signal.removeEventListener('abort',abort);fn(val);};
    const abort=()=>finish(reject,signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>data.error?finish(reject,new Error(data.error)):finish(resolve,data.result);
    worker.onerror=()=>finish(reject,new Error('Sector analysis worker failed to start'));
    try {worker.postMessage({payload,bbox});} catch(e){finish(reject,e);}
  });
}
/** Bind the existing disclosure. No map requests occur until Compare is clicked. */
export function createSectorPanel(atlas,{onAccessExpired=()=>false,accessSignal}={}) {
  const a=document.getElementById('sector-a'), b=document.getElementById('sector-b');
  const action=document.getElementById('sector-compare'), region=document.getElementById('sector-result');
  if(!a||!b||!action||!region||region.dataset.sectorBound)return;
  const tiles=atlas.tiles?.filter(t=>!t.overview&&t.bbox&&t.url)??[];
  if(tiles.length<2){
    action.disabled=true;
    region.textContent='Sector comparison requires at least two detailed data windows.';
    return;
  }
  region.dataset.sectorBound='true';
  action.disabled=false;
  for(const [select,index] of [[a,0],[b,Math.max(1,tiles.findIndex(t=>t.id==='whitefield'))]]) {
    select.replaceChildren();
    for(const tile of tiles){const option=make('option',tile.label);option.value=tile.id;select.append(option);}
    select.selectedIndex=index;
  }
  const output=make('div'), status=make('p','Uses static geography. No live data calls.','twin-help');
  region.replaceChildren(status,output);
  const panel=action.closest('details');
  let request;
  const memo=new Map(), find=value=>tiles.find(t=>t.id===value);
  const stop=()=>{request?.abort();request=null;output.removeAttribute('aria-busy');};
  function detailRows(m,tile) {
    const [s,w,n,e]=tile.bbox;
    const centre={lat:(s+n)/2,lon:(w+e)/2};
    const [station]=discoverNearby(atlas.places,centre,{radiusM:30000,category:'metro',limit:1});
    return [
      ['Source snapshot',m.snapshot??'Unavailable'],
      ['Window area',fmt(m.areaKm2)+' km²'],
      ['Mapped buildings',fmt(m.buildingCount)],
      ['Buildings / km²',fmt(m.buildingCount/m.areaKm2)],
      ['Footprint sum',fmt(m.footprintM2/1e4)+' ha'],
      ['Tagged heights',fmt(m.heights.tagged)],
      ['From tagged floors',fmt(m.heights.fromFloors)],
      ['Estimated defaults',fmt(m.heights.estimated)],
      ['Road centerlines',fmt(m.roadKm)+' km'],
      ['Road km / km²',fmt(m.roadKmPerKm2)],
      ['Mapped metro tracks¹',fmt(m.metroKm)+' km'],
      ['Green polygon sum',fmt(m.greenM2/1e4)+' ha'],
      ['Residential polygon sum',fmt(m.landUseM2.residential/1e4)+' ha'],
      ['Commercial polygon sum',fmt(m.landUseM2.commercial/1e4)+' ha'],
      ['Industrial polygon sum',fmt(m.landUseM2.industrial/1e4)+' ha'],
      ['Nearest indexed station²',station?`${station.name} · ${fmt(station.distanceM/1000)} km`:'Unavailable']
    ];
  }
  function render(pair,totals) {
    const table=make('table',null,'twin-compare'), cap=make('caption','Derived from OpenStreetMap'), head=make('thead'), row=make('tr');
    for(const title of ['Metric',...pair.map(t=>t.label)]){const cell=make('th',title);cell.scope='col';row.append(cell);}
    head.append(row);table.append(cap,head);
    const body=make('tbody'), metrics=totals.map((m,i)=>detailRows(m,pair[i]));
    for(const [i,[label,val]] of metrics[0].entries()) {
      const tr=make('tr'),th=make('th',label);th.scope='row';
      tr.append(th,make('td',val),make('td',metrics[1][i][1]));body.append(tr);
    }
    table.append(body);
    const note=make('p','Polygon sums may overlap and are not unique coverage. Counts and density describe mapped buildings, not people. ¹ Track geometry can include construction or proposals, and is not route distance. ² Straight-line distance from the window centre, not walking access.','twin-help');
    output.replaceChildren(table,note);
  }
  async function load(tile,signal) {
    if(memo.has(tile.id))return memo.get(tile.id);
    const {payload}=await getTile(tile,atlas.version??atlas.snapshot,signal);
    const totals=await workerSummary(payload,tile.bbox,signal);
    if(!signal.aborted)memo.set(tile.id,totals);
    return totals;
  }
  accessSignal?.addEventListener('abort',stop,{once:true});
  action.addEventListener('click',async()=>{
    if(accessSignal?.aborted)return;
    stop();output.replaceChildren();
    if(a.value===b.value){status.textContent='Choose two different sectors.';return;}
    status.textContent='Reading both map windows…';
    output.setAttribute('aria-busy','true');
    request=new AbortController();
    const current=request,pair=[find(a.value),find(b.value)];
    try {
      const data=await Promise.all(pair.map(t=>load(t,current.signal)));
      if(current.signal.aborted)return;
      render(pair,data);status.textContent='Comparison ready.';
    }catch(error) {
      if(isAtlasAccessExpired(error)&&onAccessExpired(error))return;
      if(!current.signal.aborted){current.abort();status.textContent='A sector could not be read. Try again when the map data is available.';}
    }finally {
      if(request===current){request=null;output.removeAttribute('aria-busy');}
    }
  });
  for(const select of [a,b])select.addEventListener('change',()=>{
    stop();output.replaceChildren();status.textContent='Calculate to compare the selected windows.';
  });
  panel?.addEventListener('toggle',()=>{
    if(!panel.open&&request){stop();status.textContent='Calculate to compare the selected windows.';}
  });
}
