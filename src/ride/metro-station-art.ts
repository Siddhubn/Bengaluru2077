// The IDs are OSM stop-area relations, not inferred from the display spelling.
// Each recipe abstracts one photographed frontage; no photo textures are used.
export type StationArt={
 source:string; skin:number; glass:number; edge:number; fascia:number; roof:number; sign:number;
 shape?:'barrel'|'slope'; rise?:number; entrance?:'split'|'fold'|'portal'; lowBoard?:boolean; spacing?:number;
};
const art:Readonly<Record<number,StationArt>>={
 9479561:{source:'indiranagar',skin:0xcdbb9a,glass:0x416867,edge:0xc99b38,fascia:0xa79c84,roof:0x548186,sign:0x1c5d8d,shape:'barrel',rise:1.55, entrance:'portal',lowBoard:true,spacing:3.6},
 9479559:{source:'baiyappanahalli',skin:0xb7b6a5,glass:0x466571,edge:0xa95040,fascia:0x86403b,roof:0x627278,sign:0x263e54,shape:'barrel',rise:1.2,entrance:'fold'},
 9493246:{source:'yeshwantpur',skin:0xc7c6b6,glass:0x557078,edge:0xa74638,fascia:0xa65a50,roof:0x858486,sign:0x25445d,shape:'barrel',rise:1.05,entrance:'split'},
 15643896:{source:'whitefield',skin:0xbec9c9,glass:0x496d7b,edge:0x426f8f,fascia:0x5d91ad,roof:0x758e97,sign:0x1d5480,shape:'slope',rise:.72,spacing:3.3},
 15643895:{source:'kr-pura',skin:0xbcb4a4,glass:0x486271,edge:0x785b94,fascia:0x856b9b,roof:0x7a797b,sign:0x274a73,entrance:'portal'},
 9479562:{source:'halasuru',skin:0xc8bca0,glass:0x566c6d,edge:0xbe9c39,fascia:0xb19349,roof:0x7a8581,sign:0x234a71,entrance:'portal'},
 19421941:{source:'jayadeva',skin:0xb79e8d,glass:0x567278,edge:0x9e8778,fascia:0x6f6e6a,roof:0x858381,sign:0x2b4153,entrance:'split'},
 21817253:{source:'jayadeva',skin:0xb79e8d,glass:0x567278,edge:0x9e8778,fascia:0x6f6e6a,roof:0x858381,sign:0x2b4153,entrance:'split'},
};
export function stationArt(id:number){return art[id];}
