// This route only describes bundled data. It cannot fetch arbitrary URLs or consume provider quota.
export function GET() {
  return Response.json({build:'central-03',region:'Central Bengaluru',world:'/ride/world.json',source:'OpenStreetMap',license:'ODbL-1.0',liveTraffic:false,externalProvider:false},{headers:{'Cache-Control':'public, max-age=300, s-maxage=3600'}});
}
