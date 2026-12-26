import type {RideBuilding,WorldPoint as P} from './world';

// B Block, not the adjoining A/C Blocks or multilevel parking. Pinned
// city source from 1 December 2026, independently checked on 26 December.
export const shantinagarTtmcId=1455412266;
export const shantinagarTtmcRing:P[]=[[-249.9,1945.3],[-246.6,1946.5],[-235.7,1950.6],[-224.1,1954.9],[-215.5,1958.1],[-208.4,1960.7],[-204.2,1949.3],[-200.7,1950.6],[-198.8,1945.5],[-202.3,1944.2],[-181.8,1889.1],[-177.9,1890.5],[-175.9,1885.2],[-179.3,1883.9],[-175.7,1874.2],[-183.5,1871.3],[-192.6,1868],[-203.4,1863.9],[-213.9,1860],[-217.6,1858.6],[-224,1875.8],[-225.6,1875.2],[-228.4,1882.6],[-226.8,1883.2],[-241,1921.4],[-243.2,1920.6],[-246,1928.1],[-243.8,1928.9]];
// A named inspection target, not an extra physical building, bus stop or
// revision to the source name. The packed source remains authoritative.
export const shantinagarTtmcInspection:RideBuilding={id:shantinagarTtmcId,name:'Shantinagara Bus Station · TTMC B Block',sourceType:'way',height:18.6,heightBasis:'Derived',roofShape:'flat',rings:[shantinagarTtmcRing]};
export const shantinagarTtmcNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function shantinagarTtmcMatches(b:RideBuilding){
 if(b.id!==shantinagarTtmcId||(b.sourceType??'way')!=='way'||b.part||b.height!==18.6||b.heightBasis!=='Derived'||(b.minHeight??0)!==0||b.roofShape!=='flat'||b.wallMaterial!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=shantinagarTtmcRing;
 return r.length===ref.length&&r.some((p,i)=>shantinagarTtmcNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>shantinagarTtmcNear(r[(i+d*j+r.length)%r.length],q))));
}
