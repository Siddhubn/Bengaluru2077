export type RideOS='Android'|'iOS'|'iPadOS'|'macOS'|'Windows'|'ChromeOS'|'Linux'|'Unknown';
export type RideControlMode='Auto'|'Touch'|'Keyboard';
export type DriveAction='left'|'right'|'go'|'brake-reverse';
export type RideDevice={os:RideOS;touch:boolean;primaryCoarse:boolean;compact:boolean;constrained:boolean};

export function detectRideDevice({platform='',userAgent='',touchPoints=0,primaryCoarse=false,anyCoarse=false,width=1200,height=800,cores,memory}:{
 platform?:string;userAgent?:string;touchPoints?:number;primaryCoarse?:boolean;anyCoarse?:boolean;
 width?:number;height?:number;cores?:number;memory?:number;
}):RideDevice{
 const ua=userAgent.toLowerCase(),p=platform.toLowerCase(),touch=touchPoints>0||primaryCoarse||anyCoarse;
 const os:RideOS=/ipad/.test(ua)||(/mac/.test(p)&&touchPoints>1)?'iPadOS':/iphone|ipod/.test(ua)?'iOS'
   :/android/.test(ua+' '+p)?'Android':/cros|chrome os/.test(ua+' '+p)?'ChromeOS'
   :/windows|^win/.test(ua+' '+p)||/^win/.test(p)?'Windows':/mac|darwin/.test(ua+' '+p)?'macOS'
   :/linux/.test(ua+' '+p)?'Linux':'Unknown';
 const pocket=os==='Android'||os==='iOS'||os==='iPadOS';
 return {os,touch,primaryCoarse,compact:width<1050||(height<520&&touch),
  constrained:touch&&(pocket||primaryCoarse)&&((Number.isFinite(cores)&&cores!<=4)||(Number.isFinite(memory)&&memory!<=4))};
}

export function usesTouchControls(mode:RideControlMode,device:RideDevice,lastTouch:boolean){
 return mode==='Touch'||(mode==='Auto'&&device.touch&&(device.primaryCoarse||lastTouch||['Android','iOS','iPadOS'].includes(device.os)));
}

export function touchDriveInputs(){
 const active=new Map<number|string,DriveAction>();
 let bits=0;
 const flags:Record<DriveAction,number>={left:1,right:2,go:4,'brake-reverse':8};
 function update(){
  let next=0;for(const action of active.values())next|=flags[action];
  const changed=next!==bits;bits=next;return changed;
 }
 return {
  start(id:number|string,action:DriveAction){active.set(id,action);return update();},
  end(id:number|string){return active.delete(id)&&update();},
  clear(){if(!bits)return false;active.clear();return update();},
  has(action:DriveAction){return Boolean(bits&flags[action]);},
  mask(){return bits;},
 };
}

export function usesLandscapeRide(device:RideDevice){
 return ['Android','iOS','iPadOS'].includes(device.os)||(device.os==='Unknown'&&device.primaryCoarse&&device.touch);
}

export function rideNeedsRotation(device:RideDevice,width:number,height:number,orientationType?:string){
 if(!usesLandscapeRide(device))return false;
 // ScreenOrientation is preferred, because the virtual keyboard can make
 // a physically portrait phone report a short landscape-shaped viewport.
 if(orientationType?.startsWith('portrait'))return true;
 if(orientationType?.startsWith('landscape'))return width<=height;
 return width<=height;
}

// Clearing a drive session must also release controller ownership. Unlike
// keyup/pointerup, gamepad state is sampled, so require a neutral sample before
// accepting new controls after a pause, modal, blur or rotation.
export function rideGamepadGate(){
 let waitForRelease=false;
 return {
  suspend(){waitForRelease=true;},
  read(pad:Gamepad|null|undefined){
   if(!pad?.connected)return null;
   if(!waitForRelease)return pad;
   if(Math.abs(pad.axes[0]??0)<=.14&&(pad.buttons[7]?.value??0)<=.05
    &&(pad.buttons[6]?.value??0)<=.05&&!pad.buttons[2]?.pressed)waitForRelease=false;
   return null;
  }
 };
}
