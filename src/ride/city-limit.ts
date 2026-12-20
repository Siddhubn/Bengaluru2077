import source from './city-boundary.json';

type Edge=[number,number,number,number];
const GRID=100;
const rows=source.polygons.map(polygon=>{
 const rows=new Map<number,Edge[]>();
 for(const ring of polygon)for(let i=0;i<ring.length;i++){
  const [x,z]=ring[i],[u,v]=ring[(i+1)%ring.length],a=Math.floor(Math.min(z,v)/GRID),b=Math.floor(Math.max(z,v)/GRID);
  for(let j=a;j<=b;j++){const row=rows.get(j);const edge:Edge=[x,z,u,v];if(row)row.push(edge);else rows.set(j,[edge]);}
 }
 return rows;
});

export function insideCityLimit(x:number,z:number) {
 if(!Number.isFinite(x)||!Number.isFinite(z))return false;
 return rows.some(rows=>{
  let inside=false;
  for(const [a,b,c,d] of rows.get(Math.floor(z/GRID))??[]){
   if(x>=Math.min(a,c)-.015&&x<=Math.max(a,c)+.015&&z>=Math.min(b,d)-.015&&z<=Math.max(b,d)+.015){
    const dx=c-a,dz=d-b;
    if(Math.abs(dx*(z-b)-dz*(x-a))<=Math.hypot(dx,dz)*.015)return true;
   }
   // Even/odd within each polygon handles its interior holes.
   if((b>z)!==(d>z)&&x<a+(c-a)*(z-b)/(d-b))inside=!inside;
  }
  return inside;
 });
}
