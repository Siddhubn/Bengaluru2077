import {memo} from 'react';
import type {DriveAction} from '../../ride/input-device';

const glyphs={
 left:'m14 5-7 7 7 7',right:'m10 5 7 7-7 7',
 throttle:'M8 20V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v15a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1Zm3-13h2m-2 4h2m-2 4h2',
 brake:'M4 8h16v8H4zM8 8v8m4-8v8m4-8v8',
 camera:'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
 sound:'M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
 muted:'M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5',
 setup:'M4 7h16M4 17h16M8 4v6m8 4v6',
 details:'M12 10v7m0-10h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
 pin:'M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Zm0-14a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
 arrow:'M5 12h14m-6-6 6 6-6 6',
} as const;
export function HudIcon({name}:{name:keyof typeof glyphs}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={glyphs[name]}/></svg>;
}
export const driveControlArt:Record<DriveAction,{icon:keyof typeof glyphs;caption:string;hint?:string}>={
 left:{icon:'left',caption:'LEFT'},right:{icon:'right',caption:'RIGHT'},
 go:{icon:'throttle',caption:'GAS'},'brake-reverse':{icon:'brake',caption:'BRAKE',hint:'HOLD · REV'},
};
export const DriveControlFace=memo(function DriveControlFace({action}:{action:DriveAction}){
 const {icon,caption,hint}=driveControlArt[action];
 return <><span className="drive-glyph" aria-hidden="true"><HudIcon name={icon}/></span><span className="drive-caption" aria-hidden="true">{caption}</span>{hint&&<small aria-hidden="true">{hint}</small>}</>;
});
export function tachometerSegments(rpm:number){return Math.min(16,Math.max(0,Math.round((Number.isFinite(rpm)?rpm:0)/9500*16)));}
export function SpeedHud({speed,gear,rpm,reversing}:{speed:number;gear:number;rpm:number;reversing:boolean}){
 const segments=tachometerSegments(rpm);
 return <div className="speed" aria-label="Speed and gear">
  <div className="speed-label"><span className="hud-dot"/> SPEED <span className="speed-limit">/ 120</span></div>
  <div className="speed-readout"><strong data-testid="speed">{Math.abs(speed)}</strong><small>KM/H</small><b data-testid="gear" title={reversing?'Backing on foot':'Forward gear'}>{reversing?'REV':'G'+gear}</b></div>
  <div className="tach-display" aria-hidden="true">{Array.from({length:16},(_,i)=><i key={i} data-lit={i<segments} data-red={i>=13}/>)}</div>
  <meter className="ride-rpm-accessible" min="0" max="9500" value={Math.max(0,Math.min(9500,rpm||0))} aria-label="Engine RPM"/>
  <div className="speed-caption"><span>ENGINE</span><span>{reversing?'REVERSE':'RPM'}</span></div>
 </div>;
}
