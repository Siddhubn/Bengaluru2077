// Optional environmental data; never part of map startup. Model estimates, not station observations.
export const WEATHER_ATTRIBUTION = Object.freeze({
  source:'Open-Meteo', sourceUrl:'https://open-meteo.com/',
  license:'CC BY 4.0', licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  termsUrl:'https://open-meteo.com/en/terms', type:'Periodically updated model estimate',
  place:'Central Bengaluru', timeZone:'Asia/Kolkata'
});
const centre={lat:12.9716,lon:77.5946};
const weatherFields=['temperature_2m','precipitation','weather_code','cloud_cover','wind_speed_10m','wind_direction_10m'];
const timeout=10000, refreshMs=15*60_000, failDelayMs=60_000;
export function formatLocalTime(date = new Date(), showDate = false) {
  return new Intl.DateTimeFormat('en-IN',{
    timeZone:WEATHER_ATTRIBUTION.timeZone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',
    ...(showDate?{day:'numeric',month:'short'}:{})
  }).format(date)+' IST';
}
export function weatherLabel(code) {
  if (![0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(code)) return 'Condition unavailable';
  if (code===0) return 'Clear';
  if (code===1) return 'Mostly clear';
  if (code===2) return 'Partly cloudy';
  if (code===3) return 'Overcast';
  if (code<=48) return 'Fog';
  if (code<=57) return 'Drizzle';
  if (code<=67) return 'Rain';
  if (code<=77) return 'Snow';
  if (code<=82) return 'Rain showers';
  if (code<=86) return 'Snow showers';
  return 'Thunderstorm';
}
function readWeather(response) {
  const c=response?.current, offset=response?.utc_offset_seconds;
  if (!c || offset!==19800 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.time)
      || !weatherFields.every(key=>Number.isFinite(c[key]))) throw new Error('Invalid weather payload');
  const modelTime=new Date(c.time+':00+05:30');
  if (Number.isNaN(+modelTime)) throw new Error('Invalid model timestamp');
  return {modelTime,modelIntervalSeconds:c.interval,temperature:c.temperature_2m,condition:weatherLabel(c.weather_code),
    weatherCode:c.weather_code,precipitation:c.precipitation,cloudCover:c.cloud_cover,
    windSpeed:c.wind_speed_10m,windDirection:c.wind_direction_10m};
}
export function createWeatherFeed({fetcher=globalThis.fetch,now=Date.now}={}) {
  let data=null,retryAt=0,error=false,pending=null;
  const describe=()=>{
    const ageMinutes=data ? Math.max(0,Math.floor((now()-data.modelTime.getTime())/60_000)):null;
    return {status:pending?'loading': error?(data?'cached after refresh failure':'unavailable'):data?'available':'not requested',
      ageMinutes, fresh:!error&&ageMinutes!==null&&ageMinutes<60, data, nextRefreshAt:retryAt};
  };
  function refresh() {
    if (pending) return pending;
    if (now()<retryAt) return Promise.resolve(describe());
    const url=new URL('https://api.open-meteo.com/v1/forecast');
    url.search=new URLSearchParams({latitude:String(centre.lat),longitude:String(centre.lon),current:weatherFields.join(','),timezone:WEATHER_ATTRIBUTION.timeZone});
    pending=(async()=>{
      try {
        const response=await fetcher(url,{signal:AbortSignal.timeout(timeout),credentials:'omit',referrerPolicy:'no-referrer'});
        if (!response.ok) throw new Error('Weather endpoint unavailable');
        data={...readWeather(await response.json()),fetchedAt:new Date(now())};
        retryAt=now()+refreshMs; error=false;
      } catch {retryAt=now()+failDelayMs;error=true;}
    })().finally(()=>{pending=null;}).then(describe);
    return pending;
  }
  return {refresh,describe};
}

// Approximate apparent solar coordinates following NOAA's fractional-year equations.
// Azimuth is clockwise from true north; elevation is above the geometric horizon.
export function solarPosition(date, lat=centre.lat, lon=centre.lon) {
  const day=1+Math.floor((Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-Date.UTC(date.getUTCFullYear(),0,1))/86_400_000);
  const days=(date.getUTCFullYear()%4===0&&(date.getUTCFullYear()%100!==0||date.getUTCFullYear()%400===0))?366:365;
  const minutes=date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60;
  const g=2*Math.PI/days*(day-1+(minutes/60-12)/24);
  const equation=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const rad=Math.PI/180, H=(((minutes+equation+4*lon)%1440+1440)%1440/4-180)*rad, phi=lat*rad;
  const up=Math.sin(phi)*Math.sin(decl)+Math.cos(phi)*Math.cos(decl)*Math.cos(H);
  const east=-Math.cos(decl)*Math.sin(H), north=Math.cos(phi)*Math.sin(decl)-Math.sin(phi)*Math.cos(decl)*Math.cos(H);
  return {elevation:Math.asin(Math.max(-1,Math.min(1,up)))/rad,
    azimuth:(Math.atan2(east,north)/rad+360)%360,direction:[east,up,-north]};
}
export function localSunHour(date) {
  return ((date.getUTCHours()*60+date.getUTCMinutes()+330)%1440)/60;
}
