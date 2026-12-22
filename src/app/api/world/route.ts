import {protectedMapHeaders} from '../../../auth/protected-map-cache';
export const dynamic='force-dynamic';
// These URLs refer only to bundled artifacts. No upstream requests are made.
export function GET(request:Request) {
  const params=new URL(request.url).searchParams,west=params.get('world')==='west',stream=west&&params.get('scenery')!=='full';
  return Response.json({
    build:stream?'west-stream-01':west?'west-01':'central-04',
    region:west?'Central Bengaluru to Majestic':'Central Bengaluru',
    world:stream?'/ride/world-west-stream.json':west?'/ride/world-west.json':'/ride/world.json',
    source:'OpenStreetMap',license:'ODbL-1.0',liveTraffic:false,externalProvider:false,
    ...(west?{surfaceOnly:true,topology:'OSM raw node IDs',citywide:false,buildingScenery:stream?'nearby tiles':'bundled'}:{}),
  },{headers:protectedMapHeaders});
}
