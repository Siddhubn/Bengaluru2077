// These URLs refer only to bundled artifacts. No upstream requests are made.
export function GET(request:Request) {
  const west=new URL(request.url).searchParams.get('world')==='west';
  return Response.json({
    build:west?'west-01':'central-04',
    region:west?'Central Bengaluru to Majestic':'Central Bengaluru',
    world:west?'/ride/world-west.json':'/ride/world.json',
    source:'OpenStreetMap',license:'ODbL-1.0',liveTraffic:false,externalProvider:false,
    ...(west?{surfaceOnly:true,topology:'OSM raw node IDs',citywide:false}:{}),
  },{headers:{'Cache-Control':'public, max-age=300, s-maxage=3600'}});
}
