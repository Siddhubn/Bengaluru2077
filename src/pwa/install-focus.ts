/** A native prompt result may remount the install trigger after focus was
 * restored. Keep a bounded window to recover a lost focus without taking
 * it away from another visible control or a new modal owner. */
type PopupFocusPort={
 source:HTMLElement|null;
 trigger:()=>HTMLElement|null;
 available:()=>boolean;
 active:()=>Element|null;
 body:HTMLElement;
 focus:(...elements:(HTMLElement|null)[])=>boolean;
 schedule:(callback:()=>void)=>number;
 cancel:(frame:number)=>void;
 done:()=>void;
};
export function schedulePopupFocus(port:PopupFocusPort){
 let frame=0,attempt=0,focused:Element|null=null,stopped=false;
 const finish=()=>{stopped=true;port.done();};
 const restore=()=>{
  if(stopped)return;
  if(!port.available()){finish();return;}
  const active=port.active(),trigger=port.trigger();
  if(attempt>0&&active&&active!==port.body&&active!==focused&&active!==port.source&&active!==trigger){
   finish();return;
  }
  port.focus(port.source,trigger);
  focused=port.active();
  if(++attempt<3)frame=port.schedule(restore);else finish();
 };
 frame=port.schedule(restore);
 return()=>{stopped=true;port.cancel(frame);};
}
