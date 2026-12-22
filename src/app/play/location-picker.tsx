'use client';
import {memo,useEffect,useId,useMemo,useRef,useState} from 'react';
import {buildRideLocationIndex,findRideLocations,type SearchableRideLocation} from '../../ride/location-search';

export type RideIcon='search'|'menu'|'map'|'pause'|'play'|'back'|'recover'|'rotate';
const iconPaths:Record<RideIcon,string>={
 search:'M10.8 17.5a6.7 6.7 0 1 0 0-13.4 6.7 6.7 0 0 0 0 13.4Zm5-1.7 4.2 4.2',
 menu:'M4 6h16M4 12h16M4 18h16',
 map:'m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
 pause:'M9 5v14m6-14v14',
 play:'m8 5 12 7-12 7V5Z',
 back:'m10 6-6 6 6 6m-6-6h16',
 recover:'M5 10a7 7 0 1 1 0 4m0-8v4h4',
 rotate:'M11 3a8 8 0 0 1 9 7m-3-1 3 2 2-3M13 21a8 8 0 0 1-9-7m3 1-3-2-2 3m6-7 4-4 5 5-4 4-5-5Z',
};
export function RideGlyph({name}:{name:RideIcon}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]}/></svg>;
}
function kind(entry:SearchableRideLocation){
 if((entry.gradeLevel??0)<0)return 'Underpass';
 if((entry.gradeLevel??0)>0)return /bridge/i.test(entry.name)?'Bridge':'Flyover';
 return 'Street start';
}

export const RideLocationPicker=memo(function RideLocationPicker({places,current,mobile,onChoose,onClose}:{
 places:readonly SearchableRideLocation[];current:string;mobile:boolean;onChoose:(id:string)=>void;onClose:()=>void;
}){
 const [query,setQuery]=useState(''),[active,setActive]=useState(0);
 const box=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null);
 const listId=useId(),titleId=useId();
 const index=useMemo(()=>buildRideLocationIndex(places),[places]);
 const results=useMemo(()=>findRideLocations(index,query),[index,query]);
 const item=results[active];
 useEffect(()=>{
  const dialog=box.current;
  if(!dialog)return;
  dialog.showModal();
  if(!mobile)input.current?.focus();
  return ()=>{if(dialog.open)dialog.close();};
 },[mobile]);
 useEffect(()=>{if(active>0)document.getElementById(listId+'-'+active)?.scrollIntoView({block:'nearest'});},[active,listId]);
 return <dialog ref={box} id="ride-location-picker" className="ride-locations" aria-labelledby={titleId}
  onCancel={e=>{e.preventDefault();onClose();}}>
  <header className="ride-location-head">
   <div><small>FREE RIDE · BENGALURU</small><h2 id={titleId}>Find a place</h2></div>
   <button type="button" autoFocus={mobile} aria-label="Close location search" onClick={onClose}>✕</button>
  </header>
  <form className="ride-location-form" role="search" aria-label="Ride locations" onSubmit={e=>{e.preventDefault();if(item)onChoose(item.id);}}>
   <label htmlFor={listId+'-query'} className="ride-location-label">Search locations</label>
   <div className="ride-location-searchbox">
    <RideGlyph name="search"/>
    <input id={listId+'-query'} ref={input} type="search" enterKeyHint="go" role="combobox"
      autoComplete="off" aria-autocomplete="list" aria-expanded={results.length>0}
      aria-controls={listId} aria-activedescendant={item?listId+'-'+active:undefined}
      placeholder="e.g. KR Market, Hebbal, Jakkur Bridge"
      value={query} onChange={e=>{setActive(0);setQuery(e.target.value);}}
      onKeyDown={e=>{
       if(e.nativeEvent.isComposing||e.keyCode===229)return;
       if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();if(results.length)setActive(p=>(p+(e.key==='ArrowDown'?1:-1)+results.length)%results.length);
       }else if(e.key==='Enter'){e.preventDefault();if(item)onChoose(item.id);}
      }}/>
    <button className="ride-location-go" type="submit" disabled={!item}>Go</button>
   </div>
  </form>
  <p className="ride-location-help" role="status">
   {!results.length?'No matching ride start. Try a neighborhood, bridge or underpass name.':query.trim()?'Enter goes to the highlighted result.':'Pick a mapped ride start, or search by name.'}
  </p>
  <ul role="listbox" id={listId} aria-label="Matching ride locations" className="ride-location-list" hidden={!results.length}>
   {results.map((entry,i)=><li role="option" id={listId+'-'+i} key={entry.id} aria-selected={i===active}
      onMouseDown={e=>e.preventDefault()} onClick={()=>onChoose(entry.id)}>
    <span className="location-icon"><RideGlyph name="map"/></span>
    <span className="location-name"><strong>{entry.name}</strong>{entry.nameKn&&<small lang="kn">{entry.nameKn}</small>}</span>
    <span className="location-kind">{current===entry.id?'Current':kind(entry)}</span>
   </li>)}
  </ul>
 </dialog>;
});
