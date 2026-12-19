/** In-memory warm tiles for one live ride. Never persists to browser storage. */
export function recentTiles<T>(maxEntries:number,maxCost:number,weigh:(value:T)=>number){
 const data=new Map<string,{value:T;cost:number}>();
 let cost=0;
 function take(key:string):T|undefined{
  const entry=data.get(key);
  if(!entry)return;
  data.delete(key);cost-=entry.cost;
  return entry.value;
 }
 function put(key:string,value:T){
  take(key);
  const weight=weigh(value);
  if(!Number.isFinite(weight)||weight<1||weight>maxCost)return;
  data.set(key,{value,cost:weight});cost+=weight;
  while(data.size>maxEntries||cost>maxCost){
   take(data.keys().next().value!);
  }
 }
 function clear(){data.clear();cost=0;}
 return {put,take,clear,size:()=>data.size};
}
