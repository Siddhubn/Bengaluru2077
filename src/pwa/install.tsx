'use client';
import {memo,useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';

import {observeInstallEvidence,type InstallPrompt} from './install-evidence';
type Platform='ios'|'android'|'mac'|'desktop';
const INSTALLED='namooru-game-installed-v1', DISMISS='namooru-install-dismissed-v1', NOTIFY_DISMISS='namooru-notify-dismissed-v1', HEARTBEAT='namooru-push-heartbeat-v1';
const DAY=86400000;
const read=(key:string)=>{try{return localStorage.getItem(key)}catch{return null}};
const write=(key:string,value:string)=>{try{localStorage.setItem(key,value)}catch{}};
const forget=(key:string)=>{try{localStorage.removeItem(key)}catch{}};
const later=(key:string,days:number)=>Date.now()-Number(read(key)||0)<days*DAY;
function installationPlatform():Platform{
 const ua=navigator.userAgent;
 if(/iP(?:hone|ad|od)/i.test(ua)||(/Mac/i.test(navigator.platform)&&navigator.maxTouchPoints>1))return 'ios';
 if(/Android/i.test(ua))return 'android';
 if(/Mac/i.test(navigator.platform))return 'mac';
 return 'desktop';
}
function installedMode(){
 return ['standalone','minimal-ui','window-controls-overlay'].some(mode=>matchMedia(`(display-mode: ${mode})`).matches)
 ||(navigator as Navigator&{standalone?:boolean}).standalone===true;
}
function supportsPush(){return window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window}
async function waitForWorker(){return Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Worker unavailable')),15000))])}
async function postPush(action:string,subscription:PushSubscription){
 const response=await fetch('/api/game-notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,subscription:subscription.toJSON()})});
 if(!response.ok)throw Error('Notification service unavailable');
 return response.json() as Promise<{active:boolean}>;
}
function keyBytes(key:string){const base=key.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(base+'='.repeat((4-base.length%4)%4)),c=>c.charCodeAt(0))}
function InstallApp({onDialogOpen}:{onDialogOpen?:()=>void}){
 const game=usePathname()==='/play';
 const [installed,setInstalled]=useState(false),[ready,setReady]=useState(false);
 const [platform,setPlatform]=useState<Platform>('desktop');
 const [offer,setOffer]=useState(false),[notifyOffer,setNotifyOffer]=useState(false);
 const [pushSupported,setPushSupported]=useState(false),[active,setActive]=useState(false);
 const [permission,setPermission]=useState<NotificationPermission>('default');
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const deferred=useRef<InstallPrompt|null>(null),help=useRef<HTMLDialogElement>(null),notify=useRef<HTMLDialogElement>(null);
 const installEvidence=useRef<ReturnType<typeof observeInstallEvidence>|null>(null);
 useEffect(()=>{
  const modes=['standalone','minimal-ui','window-controls-overlay'].map(mode=>matchMedia(`(display-mode: ${mode})`));
  const nav=navigator as Navigator&{getInstalledRelatedApps?:()=>Promise<{id?:string;platform?:string}[]>};
  // Track beforeinstallprompt and appinstalled in one observer, so a fresh
  // browser eligibility event can recover a stale persisted install marker.
  const evidence=observeInstallEvidence({
   target:window,installedMode,remembered:()=>read(INSTALLED)==='1',
   remember:value=>value?write(INSTALLED,'1'):forget(INSTALLED),
   setInstalled:value=>{setInstalled(value);if(value)setOffer(false)},
   setPrompt:event=>{deferred.current=event},
   relatedApps:nav.getInstalledRelatedApps?()=>nav.getInstalledRelatedApps!():undefined,
  });
  installEvidence.current=evidence;
  setPlatform(installationPlatform());setReady(true);
  modes.forEach(mode=>mode.addEventListener('change',evidence.sync));
  return()=>{modes.forEach(mode=>mode.removeEventListener('change',evidence.sync));evidence.dispose();installEvidence.current=null};

 },[]);
 useEffect(()=>{
  if(!ready||!game||installed)return;
  if(later(DISMISS,30))return;
  const timer=setTimeout(()=>setOffer(true),4000),hide=setTimeout(()=>setOffer(false),18000);
  return()=>{clearTimeout(timer);clearTimeout(hide);setOffer(false)};
 },[ready,game,installed]);
 useEffect(()=>{
  if(!game||!ready)return;
  if('serviceWorker' in navigator&&window.isSecureContext)
   void navigator.serviceWorker.register('/pwa-sw.js').catch(()=>{});
  if(!installed||!supportsPush())return;
  setPushSupported(true);setPermission(Notification.permission);
  let cancelled=false,checking=false;
  // A resumed installed window counts as a return, not just a fresh page load.
  // Refresh the existing subscription only, never create one in the background.
  async function refresh(){
   if(checking||cancelled||document.visibilityState==='hidden')return;
   checking=true;
   try{
    const reg=await waitForWorker(),sub=await reg.pushManager.getSubscription();
    if(cancelled)return;
    setPermission(Notification.permission);
    if(Notification.permission==='granted'&&sub){
     if(!later(HEARTBEAT,1)){
      const status=await postPush('visit',sub);if(cancelled)return;
      setActive(status.active);if(status.active)write(HEARTBEAT,String(Date.now()));
     }else setActive(true);
    }else {
     setActive(false);
     if(Notification.permission==='default'&&!later(NOTIFY_DISMISS,30))setNotifyOffer(true);
    }
   }catch{if(!cancelled)setMessage('Could not check reminders. You can try again in Notifications.')}
   finally{checking=false}
  }
  void refresh();
  const resumed=()=>{if(document.visibilityState==='visible')void refresh()};
  document.addEventListener('visibilitychange',resumed);
  return()=>{cancelled=true;document.removeEventListener('visibilitychange',resumed);setNotifyOffer(false)};

 },[game,ready,installed]);
 function dismissInstall(){write(DISMISS,String(Date.now()));setOffer(false)}
 async function install(){
  dismissInstall();onDialogOpen?.();
  const event=deferred.current;
  if(event){deferred.current=null;
   try{await event.prompt();if((await event.userChoice).outcome==='accepted')installEvidence.current?.complete();return}catch{}
  }
  if(!help.current?.open)help.current?.showModal();
 }
 async function enable(){
  if(busy||!supportsPush())return;
  setBusy(true);setMessage('');setNotifyOffer(false);write(NOTIFY_DISMISS,String(Date.now()));
  try{
   // Invocation stays inside the user's click, as iOS and other browsers require.
   const decision=await Notification.requestPermission();setPermission(decision);
   if(decision!=='granted'){setMessage('Notifications are off. You can change this in your browser or device settings.');return}
   const config=await fetch('/api/game-notifications',{cache:'no-store'});
   if(!config.ok)throw Error('unavailable');
   const {publicKey}=await config.json() as {publicKey:string};
   const reg=await waitForWorker();
   let sub=await reg.pushManager.getSubscription();
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
   try{await postPush('enable',sub)}catch(error){await sub.unsubscribe().catch(()=>{});throw error}
   setActive(true);write(HEARTBEAT,String(Date.now()));setMessage('Ride reminders enabled. At most one a week, only when you have been away.');
   // A single confirmation, explicitly triggered by enabling notifications.
   await reg.showNotification('namooru-RCB · You’re set',{body:'Your next ride awaits. Reminders are on, and you can turn them off anytime.',icon:'/pwa/icon-192.png',tag:'namooru-notification-confirm',data:{url:'/play'}}).catch(()=>{});
  }catch{setActive(false);setMessage('Reminders could not be enabled. Try again later.')}
  finally{setBusy(false)}
 }
 async function disable(){
  if(busy)return;setBusy(true);setMessage('');
  try{
   const reg=await waitForWorker(),sub=await reg.pushManager.getSubscription();
   if(sub){await postPush('disable',sub).catch(()=>{});await sub.unsubscribe()}
   setActive(false);write(HEARTBEAT,'0');write(NOTIFY_DISMISS,String(Date.now()));setMessage('Ride reminders are off.');
  }catch{setMessage('Could not turn reminders off. Revoke notification permission in device settings.')}
  finally{setBusy(false)}
 }
 if(!game||!ready)return null;
 if(installed){
  if(!pushSupported)return null;
  return <div className="app-install">
   <button className="app-install-trigger" type="button" onClick={()=>{onDialogOpen?.();notify.current?.showModal();}} aria-label="Notifications" title="Notifications"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg><span>Notifications</span></button>
   {notifyOffer&&!active&&<aside className="game-app-offer" aria-label="Ride reminders"><strong>Never miss your next ride</strong><p>Optional reminders, at most once a week when you’re away.</p><div><button type="button" className="primary" onClick={()=>{setNotifyOffer(false);onDialogOpen?.();notify.current?.showModal()}}>Enable reminders</button><button type="button" onClick={()=>{write(NOTIFY_DISMISS,String(Date.now()));setNotifyOffer(false)}}>Not now</button></div></aside>}
   <dialog ref={notify} className="app-install-help" aria-labelledby="game-notify-heading">
    <h2 id="game-notify-heading">Ride reminders</h2><p>Get occasional suggestions for places to explore, even when the game is closed. No more than one reminder a week, and no more than two until you return.</p>
    <p className="quiet">Only your browser’s notification subscription and last game visit are stored. No GPS or personal details.</p>
    {permission==='denied'?<p>Notifications are blocked. To enable them, open your browser or device notification settings.</p>:<button type="button" className="primary" disabled={busy} onClick={()=>void(active?disable():enable())}>{busy?'Please wait…':active?'Turn off reminders':'Enable notifications'}</button>}
    {message&&<p role="status">{message}</p>}<form method="dialog"><button type="submit">Done</button></form>
   </dialog>
  </div>
 }
 return <div className="app-install">
  <button className="app-install-trigger" type="button" onClick={()=>void install()} aria-label="Install game" title="Install game"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 3v11m-4-4 4 4 4-4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>Install game</span></button>
  {offer&&<aside className="game-app-offer" aria-label="Install game suggestion"><strong>Take Bengaluru with you</strong><p>Install the game for a full-screen ride and one-tap access.</p><div><button className="primary" type="button" onClick={()=>void install()}>Install game</button><button type="button" onClick={dismissInstall}>Not now</button></div></aside>}
  <dialog ref={help} className="app-install-help" aria-labelledby="app-install-heading"><h2 id="app-install-heading">Install namooru-RCB</h2>
   {platform==='ios'?<p>On iPhone or iPad, open the browser’s <strong>Share</strong> menu and select <strong>Add to Home Screen</strong>. Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>. If your browser lacks this option, use Safari.</p>:
    platform==='android'?<p>Open your browser menu (usually <strong>⋮</strong>), then choose <strong>Install app</strong> or <strong>Add to home screen</strong>. If unavailable, open the game in Chrome or another supported browser.</p>:
    platform==='mac'?<p>In Safari, choose <strong>File → Add to Dock</strong>. In Chrome or Edge, use the install icon in the address bar or the browser’s <strong>Install</strong> menu.</p>:
    <p>On Windows or Linux, use the install icon in Chrome, Edge or another browser that supports web app installation, or choose <strong>Install</strong> from its menu. If unsupported, you can keep playing in the browser.</p>}
   <p className="quiet">The installed game uses landscape on mobile, needs internet, and keeps the same secure passcode gate.</p>
   <form method="dialog"><button type="submit" className="primary" autoFocus>Done</button></form>
  </dialog>
 </div>;
}

export default memo(InstallApp);
