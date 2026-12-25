export type CockpitPanel='setup'|'details'|'tools'|'locations';
export const cockpitEntry:Record<Exclude<CockpitPanel,'locations'>,string>={
 setup:'ride-setup-close',details:'ride-details-close',tools:'ride-tools-first',
};
export type FocusAnchor={element:HTMLElement;id:string};
export const focusAnchor=(element:HTMLElement):FocusAnchor=>({element,id:element.id});
/** A compact menu item may become hidden or its parent trigger remounted.
 * Focus only a currently available control; never focus hidden/inert UI. */
function availableFocus(el:HTMLElement|null|undefined):el is HTMLElement{
 return !!el?.isConnected&&!el.closest('[hidden],[inert]')&&!el.matches(':disabled,[aria-disabled="true"]')&&
  !!el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
}
/** A native dialog can return focus before the delayed cockpit restore.
 * Preserve another visible control chosen in that interval. Never keep
 * body or a removed/hidden element as the destination. */
export function preserveChangedCockpitFocus(previous:Element|null,active:Element|null,body:HTMLElement){
 return active instanceof HTMLElement&&active!==body&&active!==previous&&availableFocus(active);
}
export function focusAvailable(...elements:(HTMLElement|null|undefined)[]){
 for(const el of elements){
  if(!availableFocus(el))continue;
  el.focus({preventScroll:true});
  if(document.activeElement===el)return true;
 }
 return false;
}
export function returnCockpitFocus(anchors:readonly FocusAnchor[],canvas:HTMLElement|null){
 const candidates=anchors.flatMap(a=>[a.element,a.id?document.getElementById(a.id):null]);
 return focusAvailable(...candidates,canvas);
}
export function nativeCockpitControl(target:EventTarget|null){
 return target instanceof HTMLElement&&(['INPUT','SELECT','TEXTAREA'].includes(target.tagName)||target.isContentEditable);
}
// Escape in a native editor first belongs to the browser. When delivered to
// the page, move to the panel entry only after its default action; a second
// Escape from a panel control closes it. Native popups can consume Escape.
export function cockpitEscapeAction(native:boolean,consumed:boolean,composing:boolean,repeated:boolean){
 if(consumed||composing||repeated)return 'ignore';
 return native?'leave-native':'close';
}
