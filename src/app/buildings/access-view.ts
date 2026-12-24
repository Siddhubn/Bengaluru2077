/** Preserve only bounded, public map-view parameters through passcode entry. */
type MapView={lat:number;lon:number;span?:number;flat?:boolean};
export function parseBuildingsView(search:string):MapView|undefined{
 const p=new URLSearchParams(search),lat=p.get('lat'),lon=p.get('lon');
 if(!lat?.trim()||!lon?.trim())return;
 const a=Number(lat),b=Number(lon);
 if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>90||Math.abs(b)>180)return;
 const size=p.get('span'),span=size&&Number(size);
 return {lat:a,lon:b,...(typeof span==='number'&&Number.isFinite(span)&&span>=320&&span<=150000?{span}:{}),...(p.get('flat')==='1'?{flat:true}:{})};
}
export function buildingsAccessHref(search:string,view?:MapView){
 const v=view??parseBuildingsView(search),p=new URLSearchParams();
 if(v&&Number.isFinite(v.lat)&&Number.isFinite(v.lon)&&Math.abs(v.lat)<=90&&Math.abs(v.lon)<=180){
  p.set('lat',v.lat.toFixed(6));p.set('lon',v.lon.toFixed(6));
  if(v.span!==undefined&&Number.isFinite(v.span)&&v.span>=320&&v.span<=150000)p.set('span',Math.round(v.span).toString());
  if(v.flat)p.set('flat','1');
 }
 const query=p.toString();
 return '/access?next='+encodeURIComponent('/buildings'+(query?'?'+query:''));
}
