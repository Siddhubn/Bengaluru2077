export type InstallPrompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>};
type RelatedApp={id?:string;platform?:string};
type InstallEvidence={target:EventTarget;installedMode:()=>boolean;remembered:()=>boolean;remember:(installed:boolean)=>void;setInstalled:(installed:boolean)=>void;setPrompt:(event:InstallPrompt|null)=>void;relatedApps?:()=>Promise<RelatedApp[]>};
/** Remember installs until the browser positively reports new eligibility. Empty related-app results alone are not proof of uninstall. */
export function observeInstallEvidence(port:InstallEvidence){
 let revision=0,disposed=false;
 const complete=()=>{if(disposed)return;revision++;port.setPrompt(null);port.remember(true);port.setInstalled(true)};
 const sync=()=>{if(disposed)return;if(port.installedMode())complete();else port.setInstalled(port.remembered())};
 const collect=(event:Event)=>{
  event.preventDefault();revision++;
  if(port.installedMode()){complete();return}
  // Fresh eligibility in an ordinary tab is stronger than the old marker.
  port.remember(false);port.setPrompt(event as InstallPrompt);port.setInstalled(false);
 };
 port.target.addEventListener('beforeinstallprompt',collect);
 port.target.addEventListener('appinstalled',complete);
 sync();
 const snapshot=revision;
 try{void port.relatedApps?.().then(apps=>{if(!disposed&&snapshot===revision&&apps.some(app=>app.platform==='webapp'))complete()}).catch(()=>{})}catch{}
 const dispose=()=>{disposed=true;port.target.removeEventListener('beforeinstallprompt',collect);port.target.removeEventListener('appinstalled',complete)};
 return {sync,complete,dispose};
}
