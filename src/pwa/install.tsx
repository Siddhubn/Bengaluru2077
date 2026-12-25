'use client';
import {memo,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';

import {observeInstallEvidence,type InstallPrompt} from './install-evidence';
import {focusAvailable} from '../ride/cockpit-panel-focus';
import {schedulePopupFocus} from './install-focus';
import {isReminderCapacity,REMINDER_CAPACITY_MESSAGE} from './reminder-capacity';
import {postPush,readPendingReminders,turnOffReminders,discardCapacitySubscription,type PendingReminder} from './reminder-opt-out';
type Platform='ios'|'android'|'mac'|'desktop';
const INSTALLED='namooru-game-installed-v1', DISMISS='namooru-install-dismissed-v1', NOTIFY_DISMISS='namooru-notify-dismissed-v1', HEARTBEAT='namooru-push-heartbeat-v1', OPT_OUT='namooru-push-opt-out-v1', CLEANUP='namooru-push-cleanup-v1', LOCAL_PENDING='namooru-push-local-pending-v1';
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
function keyBytes(key:string){const base=key.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(base+'='.repeat((4-base.length%4)%4)),c=>c.charCodeAt(0))}
function InstallApp({onDialogChange,blocked=false}:{onDialogChange?:(open:boolean)=>void;blocked?:boolean}){
 const game=usePathname()==='/play';
 const [installed,setInstalled]=useState(false),[ready,setReady]=useState(false);
 const [platform,setPlatform]=useState<Platform>('desktop');
 const [offer,setOffer]=useState(false),[notifyOffer,setNotifyOffer]=useState(false);
 const [pushSupported,setPushSupported]=useState(false),[active,setActive]=useState(false);
 const [permission,setPermission]=useState<NotificationPermission>('default');
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[cleanupRequired,setCleanupRequired]=useState(false);
 const operation=useRef(0),working=useRef(false),optedOut=useRef(false),pendingCleanup=useRef<PendingReminder[]>([]);
 function saveCleanup(value:PendingReminder[]){
  pendingCleanup.current=value;
  // Retain only the exact credentials needed by the existing disable API,
  // until it confirms cleanup. The payload is never logged or sent elsewhere.
  if(value.length)write(CLEANUP,JSON.stringify(value));else forget(CLEANUP);
 }
 function begin(){if(working.current)return false;working.current=true;operation.current++;setBusy(true);return true;}
 function finish(){working.current=false;setBusy(false);}
 const deferred=useRef<InstallPrompt|null>(null),help=useRef<HTMLDialogElement>(null),notify=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null),opener=useRef<HTMLElement|null>(null);
 const popup=useRef<'help'|'notify'|'native'|null>(null),blockedRef=useRef(blocked);
 const permissionPrompt=useRef(false),owned=useRef(false);
 const restoreFocus=useRef<{source:HTMLElement|null;epoch:number}|null>(null),focusEpoch=useRef(0);
 const [focusRevision,requestFocus]=useState(0);
 blockedRef.current=blocked;
 function syncOwnership(){
  const open=popup.current!==null||permissionPrompt.current;
  if(open!==owned.current){owned.current=open;onDialogChange?.(open);}
 }
 function finishPopup(kind:'help'|'notify'|'native',restore=true){
  if(popup.current!==kind)return;
  popup.current=null;syncOwnership();
  const previous=opener.current;opener.current=null;
  if(restore){const epoch=++focusEpoch.current;restoreFocus.current={source:previous,epoch};requestFocus(epoch);}
  else{focusEpoch.current++;restoreFocus.current=null;}
 }
 function beginPopup(kind:'help'|'notify'|'native',source:HTMLElement){
  if(blockedRef.current||owned.current)return false;
  focusEpoch.current++;restoreFocus.current=null;
  popup.current=kind;opener.current=source;syncOwnership();return true;
 }
 // Restore after React commits the changed trigger, not while a native
 // install result can temporarily remove the old button. Allow two more
 // frames only for a lost/disconnected focus; never steal focus from a
 // new modal, rotation/access overlay, or another user-focused control.
 useLayoutEffect(()=>{
  const pending=restoreFocus.current;if(!pending)return;
  return schedulePopupFocus({
   source:pending.source,trigger:()=>trigger.current,body:document.body,
   available:()=>restoreFocus.current===pending&&pending.epoch===focusEpoch.current&&!blockedRef.current&&!owned.current,
   active:()=>document.activeElement,focus:focusAvailable,
   schedule:callback=>requestAnimationFrame(callback),cancel:frame=>cancelAnimationFrame(frame),
   done:()=>{if(restoreFocus.current===pending)restoreFocus.current=null;},
  });
 },[focusRevision,installed,pushSupported]);
 function showPopup(kind:'help'|'notify'){
  const dialog=kind==='help'?help.current:notify.current;
  try{if(blockedRef.current||!dialog)throw Error('Dialog unavailable');if(!dialog.open)dialog.showModal();}
  catch{finishPopup(kind);}
 }
 function openNotifications(source:HTMLElement){
  if(beginPopup('notify',source))showPopup('notify');
 }
 // Rotation and expired access own the screen. A native install prompt
 // cannot be closed programmatically; hold its pause until it settles.
 useEffect(()=>{
  if(!blocked)return;
  const kind=popup.current;
  if(kind==='help'||kind==='notify'){
   (kind==='help'?help.current:notify.current)?.close();
   finishPopup(kind,false);
  }
 },[blocked]);
 // Installation evidence can replace a rendered help dialog with the
 // installed controls; don't leave the rider paused for a removed modal.
 useEffect(()=>{
  const kind=popup.current;
  if((kind==='help'&&installed)||(kind==='notify'&&!installed))finishPopup(kind);
 },[installed]);
 const installEvidence=useRef<ReturnType<typeof observeInstallEvidence>|null>(null);
 useEffect(()=>{
  const modes=['standalone','minimal-ui','window-controls-overlay'].map(mode=>matchMedia(`(display-mode: ${mode})`));
  const nav=navigator as Navigator&{getInstalledRelatedApps?:()=>Promise<{id?:string;platform?:string}[]>};
  // Track beforeinstallprompt and appinstalled in one observer, so a fresh
  // browser eligibility event can recover a stale persisted install marker.
  const evidence=observeInstallEvidence({
   target:window,installedMode,remembered:()=>read(INSTALLED)==='1',
   remember:value=>value?write(INSTALLED,'1'):forget(INSTALLED),
   setInstalled:value=>{if(value){setPushSupported(supportsPush());setOffer(false)}setInstalled(value)},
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
  pendingCleanup.current=readPendingReminders(read(CLEANUP));
  optedOut.current=read(OPT_OUT)==='1'||pendingCleanup.current.length>0;
  setCleanupRequired(pendingCleanup.current.length>0||read(LOCAL_PENDING)==='1');
  // A resumed installed window counts as a return, not just a fresh page load.
  // Refresh the existing subscription only, never create one in the background.
  async function refresh(){
   if(checking||cancelled||working.current||document.visibilityState==='hidden')return;
   checking=true;const revision=operation.current;
   const stale=()=>cancelled||working.current||operation.current!==revision;
   try{
    const reg=await waitForWorker(),sub=await reg.pushManager.getSubscription();
    if(stale())return;
    setPermission(Notification.permission);
    if(optedOut.current||read(OPT_OUT)==='1'){
     setActive(false);setNotifyOffer(false);
     if(!sub)forget(LOCAL_PENDING);else write(LOCAL_PENDING,'1');
     const pending=!!sub||pendingCleanup.current.length>0;
     setCleanupRequired(pending);
     if(pending)setMessage(sub?'Reminder opt-out needs another attempt.':'Reminders are off on this device. Server cleanup is pending.');
     return;
    }
    if(Notification.permission==='granted'&&sub){
     if(!later(HEARTBEAT,1)){
      const status=await postPush('visit',sub.toJSON());if(stale()||optedOut.current||read(OPT_OUT)==='1')return;
      setActive(status.active);if(status.active)write(HEARTBEAT,String(Date.now()));
     }else setActive(true);
    }else {
     setActive(false);
     if(Notification.permission==='default'&&!later(NOTIFY_DISMISS,30))setNotifyOffer(true);
    }
   }catch{if(!stale())setMessage('Could not check reminders. You can try again in Notifications.')}
   finally{checking=false}
  }
  void refresh();
  const resumed=()=>{if(document.visibilityState==='visible')void refresh()};
  document.addEventListener('visibilitychange',resumed);
  return()=>{cancelled=true;document.removeEventListener('visibilitychange',resumed);setNotifyOffer(false)};

 },[game,ready,installed]);
 function dismissInstall(){write(DISMISS,String(Date.now()));setOffer(false)}
 async function install(source:HTMLElement){
  const event=deferred.current;
  if(!beginPopup(event?'native':'help',source))return;
  dismissInstall();
  if(event){deferred.current=null;
   try{
    await event.prompt();if((await event.userChoice).outcome==='accepted')installEvidence.current?.complete();
    finishPopup('native');return;
   }catch{
    if(blockedRef.current||!help.current){finishPopup('native');return;}
    // The same input owner spans failure → manual install instructions.
    popup.current='help';
   }
  }
  showPopup('help');
 }
 async function enable(){
  if(cleanupRequired||!supportsPush()||!begin())return;
  setMessage('');setNotifyOffer(false);write(NOTIFY_DISMISS,String(Date.now()));
  let capacityCleanupPending=false;
  try{
   // Invocation stays inside the user's click, as iOS and other browsers require.
   permissionPrompt.current=true;syncOwnership();
   let decision:NotificationPermission;
   try{decision=await Notification.requestPermission();}
   finally{permissionPrompt.current=false;syncOwnership();}
   setPermission(decision);
   if(decision!=='granted'){setMessage('Notifications are off. You can change this in your browser or device settings.');return}
   const config=await fetch('/api/game-notifications',{cache:'no-store'});
   if(!config.ok)throw Error('unavailable');
   const {publicKey}=await config.json() as {publicKey:string};
   const reg=await waitForWorker();
   let sub=await reg.pushManager.getSubscription();
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
   try{if(!(await postPush('enable',sub.toJSON())).active)throw Error('Enable not confirmed')}
   catch(error){
    if(isReminderCapacity(error)){
     // Server explicitly declined this enrollment. Do not let a retained
     // browser subscription or stale heartbeat appear as an active reminder.
     optedOut.current=true;write(OPT_OUT,'1');write(HEARTBEAT,'0');write(LOCAL_PENDING,'1');
     const localOff=await discardCapacitySubscription(reg.pushManager,sub);
     if(localOff)forget(LOCAL_PENDING);
     capacityCleanupPending=!localOff;setCleanupRequired(!localOff);
    }else await sub.unsubscribe().catch(()=>{});
    throw error;
   }
   optedOut.current=false;forget(OPT_OUT);setActive(true);write(HEARTBEAT,String(Date.now()));setMessage('Ride reminders enabled. At most one a week, only when you have been away.');
   // A single confirmation, explicitly triggered by enabling notifications.
   await reg.showNotification('namooru-RCB · You’re set',{body:'Your next ride awaits. Reminders are on, and you can turn them off anytime.',icon:'/pwa/icon-192.png',tag:'namooru-notification-confirm',data:{url:'/play'}}).catch(()=>{});
  }catch(error){setActive(false);setMessage(isReminderCapacity(error)?REMINDER_CAPACITY_MESSAGE+(capacityCleanupPending?' Local cleanup needs another attempt.':''):'Reminders could not be enabled. Try again later.')}
  finally{finish()}
 }
 async function disable(){
  if(!begin())return;
  optedOut.current=true;write(OPT_OUT,'1');write(LOCAL_PENDING,'1');write(HEARTBEAT,'0');write(NOTIFY_DISMISS,String(Date.now()));
  setNotifyOffer(false);setMessage('');setCleanupRequired(true);
  try{
   const reg=await waitForWorker();
   const result=await turnOffReminders(reg.pushManager,pendingCleanup.current,saveCleanup);
   if(result.localOff)forget(LOCAL_PENDING);
   setActive(!result.localOff);setCleanupRequired(!result.localOff||result.cleanup.length>0);
   if(!result.localOff)setMessage('Could not confirm reminders are off on this device. Retry opt-out or revoke notification permission in device settings.');
   else if(result.cleanup.length)setMessage('Reminders are off on this device. Server cleanup is pending. Retry cleanup when connected.');
   else setMessage('Ride reminders are off.');
  }catch{setMessage('Could not confirm reminders are off. Retry opt-out or revoke notification permission in device settings.')}
  finally{finish()}
 }
 if(!game||!ready)return null;
 if(installed){
  if(!pushSupported)return null;
  return <div className="app-install">
   <button className="app-install-trigger" type="button" ref={trigger} onClick={e=>openNotifications(e.currentTarget)} aria-label="Notifications" title="Notifications"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg><span>Notifications</span></button>
   {notifyOffer&&!active&&<aside className="game-app-offer" aria-label="Ride reminders"><strong>Never miss your next ride</strong><p>Optional reminders, at most once a week when you’re away.</p><div><button type="button" className="primary" onClick={e=>{setNotifyOffer(false);openNotifications(e.currentTarget)}}>Enable reminders</button><button type="button" onClick={()=>{write(NOTIFY_DISMISS,String(Date.now()));setNotifyOffer(false)}}>Not now</button></div></aside>}
   <dialog ref={notify} onClose={e=>{if(!e.currentTarget.open)finishPopup('notify');}} className="app-install-help" aria-labelledby="game-notify-heading">
    <h2 id="game-notify-heading">Ride reminders</h2><p>Get occasional suggestions for places to explore, even when the game is closed. No more than one reminder a week, and no more than two until you return.</p>
    <p className="quiet">Reminders are optional; the ride works without them. Only your browser’s notification subscription and last game visit are stored. No GPS or personal details.</p>
    {cleanupRequired?<button type="button" className="primary" disabled={busy} onClick={()=>void disable()}>{busy?'Please wait…':'Retry opt-out'}</button>:permission==='denied'?<p>Notifications are blocked. To enable them, open your browser or device notification settings.</p>:<button type="button" className="primary" disabled={busy} onClick={()=>void(active?disable():enable())}>{busy?'Please wait…':active?'Turn off reminders':'Enable notifications'}</button>}
    {message&&<p role="status">{message}</p>}<form method="dialog"><button type="submit">Done</button></form>
   </dialog>
  </div>
 }
 return <div className="app-install">
  <button className="app-install-trigger" type="button" ref={trigger} onClick={e=>void install(e.currentTarget)} aria-label="Install game" title="Install game"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 3v11m-4-4 4 4 4-4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>Install game</span></button>
  {offer&&<aside className="game-app-offer" aria-label="Install game suggestion"><strong>Take Bengaluru with you</strong><p>Install the game for a full-screen ride and one-tap access.</p><div><button className="primary" type="button" onClick={e=>void install(e.currentTarget)}>Install game</button><button type="button" onClick={dismissInstall}>Not now</button></div></aside>}
  <dialog ref={help} onClose={e=>{if(!e.currentTarget.open)finishPopup('help');}} className="app-install-help" aria-labelledby="app-install-heading"><h2 id="app-install-heading">Install namooru-RCB</h2>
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
