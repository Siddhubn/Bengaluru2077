'use client';

import {useEffect} from 'react';

// A browser may restore a whole document from its back/forward cache without
// making an HTTP request, even with no-store. Revalidate that document through
// the normal server entry gate; ordinary client routing and tab focus are not
// document restores and do not interrupt an active ride.
export default function VisitRestore({enabled}:{enabled:boolean}){
 useEffect(()=>{
  if(!enabled)return;
  const restore=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload();};
  window.addEventListener('pageshow',restore);
  return()=>window.removeEventListener('pageshow',restore);
 },[enabled]);
 return null;
}
