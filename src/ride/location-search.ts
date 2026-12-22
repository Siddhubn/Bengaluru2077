export type SearchableRideLocation={id:string;name:string;nameKn?:string;road?:string;gradeLevel?:number;wayId?:number};
type Indexed={item:SearchableRideLocation;name:string;fields:string[];order:number};
const aliases:Record<string,string[]> = {
 'golf-club':['bangalore golf club','bengaluru golf club','bgc','golf club near itc windsor','golf club kumara krupa road'],
 'golf-club-sankey':['bangalore golf course','bengaluru golf course','golf course sankey road','golf club sankey road'],
 'golf-club-crescent':['golf club crescent road','crescent road golf course'],
 'windsor-bridge':['itc windsor brg','itc windsor bridge','windsor manor bridge','windsor bridge'],
 'windsor-underpass':['windsor manor underbridge','windsor manor underpass','sankey road underpass'],
 'windsor-hotel':['itc windsor','windsor manor hotel','windsor square'],
 'windsor-kumara-krupa':['windsor manor circle','make in india circle','kumara krupa road'],
 guttahalli:['guttahalli','palace guttahalli','rajamahal guttahalli','pg halli','p g halli','guttahalli main road'],
 'guttahalli-vinayaka':['vinayaka circle','guttahalli circle','palace guttahalli vinayaka circle'],
 'guttahalli-dattatreya':['dattatreya temple','dathathreya temple','raghavendra swamy mutt','swimming pool extension'],
 'guttahalli-orchards':['lower palace orchard','lower palace orchards','guttahalli sankey road'],
 'guttahalli-vyalikaval':['vyalikaval','vyalikaval main road','vayalikaval'],

 'palace-grounds':['palace grounds','palace ground','grand castle','royal senate','gate 6'],
 'palace-grounds-gate4':['gayatri vihar','sagar','gate 4','palace grounds gate 4'],
 'palace-cross':['palace cross road','vasanth nagar palace'],
 'palace-exterior':['bangalore palace','bengaluru palace','palace fort','palace exterior'],
 'palace-jayamahal':['jayamahal','fun world','palace grounds east'],
 'kodigehalli-gate':['kodigehalli junction','kodigehally gate','kodigehalli bmtc','bellary road kodigehalli','airport road kodigehalli'],
 kodigehalli:['kodige halli','kodigehally','kodigehalli main road'],
 'kodigehalli-halt':['kdgh','kodigehalli train station','kodigehalli railway station'],
 'kodigehalli-underpass':['kodigehalli railway gate','kodigehalli railway underpass','thindlu road underpass'],
 'sahakaranagar':['sahakara nagar','sahakar nagar','sahakarnagar','balamuri ganapathy','ganesha temple','siddi vinayaka'],
 'sahakaranagar-main-park':['sahakara nagar park','sahakarnagar walking park','main road park'],
 'sahakaranagar-cqal':['sahakara nagar c block','cqal layout park','sahakar nagar cqal kids park'],
 'kr-market':['kr market','city market','krishnarajendra market','krishna rajendra market','flower market','market clock'],
 'kr-market-bus':['kr market bus terminal','kr market bus terminus','kalasipalya','kalasipalyam','sjp road'],
 majestic:['majestic','kempegowda bus stand','kbs','bmtc bus stand','ksrtc'],
 'majestic-rail':['ksr','sbc','city railway station','bangalore city station','sangolli rayanna'],
 'grade-1195520007':['jakkur rail overbridge','jakkur railway bridge','jakkur rob'],
 'grade-1551218805':['jakkur rail overbridge','jakkur railway bridge','jakkur rob'],
 'grade-95187518':['kadugodi rail overbridge','kadugodi rail over bridge','kadugodi rob'],
 'grade-172886625':['kr puram','kr pura','hanging bridge','cable stayed bridge','krishnarajapuram'],
 'grade-172886626':['kr puram','kr pura','hanging bridge','cable stayed bridge','krishnarajapuram'],
 'grade-40696221':['silk board','central silk board','ragigudda','double decker'],
 'grade-40696222':['silk board','central silk board','ragigudda','double decker'],
 'grade-369868961':['esteem mall','ballari road','airport road northbound'],
 'grade-369845099':['esteem mall','ballari road','airport road southbound'],
 'vidhana':['vidhana soudha','vidhan soudha','vidhana souda',' ವಿಧಾನ ಸೌಧ'],
};
function normalized(value:string){
 // Keep Kannada vowel signs and conjunct marks. Drop punctuation, not
 // letters/marks, so the local spelling remains searchable exactly as shown.
 return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()
  .replace(/\bk s r\b/g,'ksr').replace(/\bk r\b/g,'kr');
}
export function buildRideLocationIndex(places:readonly SearchableRideLocation[]):Indexed[]{
 const byId=new Map<string,Indexed>();
 for(const item of places){
  if(byId.has(item.id))continue;
  const name=normalized(item.name);
  const useful=[item.nameKn,item.road,item.id,...(aliases[item.id]??[])];
  if(item.wayId)useful.push(String(item.wayId));
  byId.set(item.id,{item,name,fields:[name,...useful.filter(text=>text?.trim()).map(text=>normalized(text!))],order:byId.size});
 }
 return [...byId.values()];
}
export function findRideLocations(index:readonly Indexed[],raw:string,limit=30):SearchableRideLocation[]{
 const query=normalized(raw).slice(0,120);
 if(!query)return index.slice(0,limit).map(entry=>entry.item);
 const parts=query.split(' ');
 return index.flatMap(entry=>{
  const score=entry.name===query?0:entry.fields.includes(query)?1:entry.name.startsWith(query)?2:
   entry.fields.some(f=>f.startsWith(query))?3:entry.fields.some(f=>f.includes(query))?4:
   parts.every(p=>entry.fields.some(f=>f.includes(p)))?5:-1;
  return score<0?[]:[{...entry,score}];
 }).sort((a,b)=>a.score-b.score||a.order-b.order).slice(0,limit).map(entry=>entry.item);
}
