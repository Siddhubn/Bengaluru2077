'use client';
import {useEffect,useRef,useState} from 'react';

type InstallPrompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>};
type Platform='ios'|'android'|'mac'|'desktop';

function installationPlatform():Platform{
 const ua=navigator.userAgent;
 if(/iP(?:hone|ad|od)/i.test(ua)||(/Mac/i.test(navigator.platform)&&navigator.maxTouchPoints>1))return 'ios';
 if(/Android/i.test(ua))return 'android';
 if(/Mac/i.test(navigator.platform))return 'mac';
 return 'desktop';
}

export default function InstallApp(){
 const [installed,setInstalled]=useState(false);
 const [platform,setPlatform]=useState<Platform>('desktop');
 const deferred=useRef<InstallPrompt|null>(null);
 const help=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const modes=['standalone','minimal-ui','window-controls-overlay'].map(mode=>matchMedia(`(display-mode: ${mode})`));
  const sync=()=>setInstalled(modes.some(mode=>mode.matches)||(navigator as Navigator&{standalone?:boolean}).standalone===true);
  const collect=(event:Event)=>{event.preventDefault();deferred.current=event as InstallPrompt;};
  const complete=()=>{deferred.current=null;setInstalled(true);};
  setPlatform(installationPlatform());
  sync();
  modes.forEach(mode=>mode.addEventListener('change',sync));
  window.addEventListener('beforeinstallprompt',collect);
  window.addEventListener('appinstalled',complete);
  if('serviceWorker' in navigator&&window.isSecureContext)
   void navigator.serviceWorker.register('/pwa-sw.js').catch(()=>{ /* Installation help still works without a worker. */ });
  return ()=>{
   modes.forEach(mode=>mode.removeEventListener('change',sync));
   window.removeEventListener('beforeinstallprompt',collect);
   window.removeEventListener('appinstalled',complete);
  };
 },[]);
 async function install(){
  const event=deferred.current;
  if(event){
   deferred.current=null;
   try{await event.prompt();if((await event.userChoice).outcome==='accepted')setInstalled(true);return;}catch{ /* Offer platform help below. */ }
  }
  if(!help.current?.open)help.current?.showModal();
 }
 if(installed)return null;
 return <div className="app-install">
  <button className="app-install-trigger" type="button" onClick={()=>void install()} aria-label="Install app" title="Install app">
   <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 3v11m-4-4 4 4 4-4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>Install app</span>
  </button>
  <dialog ref={help} className="app-install-help" aria-labelledby="app-install-heading">
    <h2 id="app-install-heading">Install namooru-RCB</h2>
    {platform==='ios'?<p>Open this page in Safari. Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. If shown, turn on <strong>Open as Web App</strong> and tap <strong>Add</strong>.</p>:
    platform==='android'?<p>Open this page in Chrome. Tap <strong>⋮</strong>, then <strong>Install app</strong> or <strong>Add to home screen</strong>. If you’re in another app’s browser, choose <strong>Open in Chrome</strong> first.</p>:
    platform==='mac'?<p>In Safari, choose <strong>File → Add to Dock</strong>. In Chrome or Edge, use the install icon in the address bar or the browser’s <strong>Install</strong> menu item.</p>:
    <p>In Chrome or Edge, look for the install icon in the address bar or <strong>Install</strong> in the browser menu. If neither appears, use the website in your browser as usual.</p>}
    <p className="quiet">The installed app still needs internet and your passcode when your session expires.</p>
    <form method="dialog"><button type="submit" className="primary" autoFocus>Done</button></form>
  </dialog>
 </div>;
}
