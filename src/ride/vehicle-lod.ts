export type TrafficQuality='Low'|'Auto'|'High';
const plans={
 Low:{range:26,maximum:3},
 Auto:{range:48,maximum:6},
 High:{range:76,maximum:10},
} as const;

/** Pay for fine geometry only near the rider; stable ties and a small buffer
 * prevent rapid mesh switches when a vehicle hovers at the threshold. */
export function detailedTraffic<T>(vehicles:readonly T[],distanceSq:(v:T)=>number,
 quality:TrafficQuality,prior:ReadonlySet<T>=new Set()):Set<T>{
 const plan=plans[quality];
 const close=vehicles.flatMap((v,index)=>{
  const d=distanceSq(v),was=prior.has(v);
  return Number.isFinite(d)&&d>=0&&d<=(plan.range+(was?5:0))**2
   ?[{v,index,score:was?d*.9:d}]:[];
 });
 close.sort((a,b)=>a.score-b.score||a.index-b.index);
 return new Set(close.slice(0,plan.maximum).map(p=>p.v));
}
