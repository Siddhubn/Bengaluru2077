/** Coarse cells in the simulation's metre grid, never a device location. */
export const WEATHER_CELL_METRES = 4000;
const MAX_CELL = 8;
export const OPEN_METEO_URL = 'https://open-meteo.com/';
export type WeatherCondition = 'clear'|'partly-cloudy'|'overcast'|'fog'|'drizzle'|'rain'|'snow'|'thunderstorm'|'unknown';
export interface LiveWeather {
  cellId: string;
  /** UTC timestamp supplied by the weather model, not a local station reading. */
  observedAt: string;
  intervalSeconds: number;
  temperatureC: number;
  cloudCoverPct: number;
  precipitationMm: number;
  rainMm: number;
  weatherCode: number;
  windKph: number;
  windDirectionDeg: number;
  relativeHumidityPct: number;
  visibilityM: number|null;
  condition: WeatherCondition;
  isWet: boolean;
  isFoggy: boolean;
  source: 'Open-Meteo';
  stale: boolean;
}

export function weatherCellId(x:number,z:number):string|null {
  if(!Number.isFinite(x)||!Number.isFinite(z))return null;
  const i=Math.round(x/WEATHER_CELL_METRES), j=Math.round(z/WEATHER_CELL_METRES);
  return Math.abs(i)<=MAX_CELL&&Math.abs(j)<=MAX_CELL?`${i}_${j}`:null;
}

export function weatherCellCoords(cellId:string|null):{x:number;z:number}|null {
  if(!cellId||!/^(-?[0-8])_(-?[0-8])$/.test(cellId))return null;
  const [i,j]=cellId.split('_').map(Number);
  const x=i*WEATHER_CELL_METRES, z=j*WEATHER_CELL_METRES;
  return weatherCellId(x,z)===cellId?{x,z}:null;
}

export function weatherCondition(code:number, clouds:number):WeatherCondition {
  if(code===95||code===96||code===99)return 'thunderstorm';
  if([71,73,75,77,85,86].includes(code))return 'snow';
  if([61,63,65,66,67,80,81,82].includes(code))return 'rain';
  if([51,53,55,56,57].includes(code))return 'drizzle';
  if(code===45||code===48)return 'fog';
  if(code===3||clouds>=87)return 'overcast';
  if(code===1||code===2||clouds>=25)return 'partly-cloudy';
  return code===0?'clear':'unknown';
}

/** Validate provider schema and freshness; values use explicit provider units. */
export function parseLiveWeather(raw:unknown, cellId:string, now=Date.now()):LiveWeather {
  if(!raw||typeof raw!=='object'||!('current' in raw)||!raw.current||typeof raw.current!=='object')
    throw Error('Weather provider did not return current conditions');
  const curr=raw.current as Record<string,unknown>;
  function read(key:string,min:number,max:number) {
    const v=curr[key];
    if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)
      throw Error('Weather provider returned an invalid value');
    return v;
  }
  const timestamp=read('time',0,8.64e12)*1000;
  if(timestamp<now-45*60_000||timestamp>now+20*60_000)throw Error('Weather model timestamp out of range');
  const intervalSeconds=read('interval',1,3600);
  const temperatureC=read('temperature_2m',-80,70);
  const cloudCoverPct=read('cloud_cover',0,100), precipitationMm=read('precipitation',0,500);
  const rainMm=read('rain',0,500), weatherCode=read('weather_code',0,99);
  if(!Number.isInteger(weatherCode))throw Error('Weather provider returned an invalid code');
  const windKph=read('wind_speed_10m',0,400),windDirectionDeg=read('wind_direction_10m',0,360);
  const relativeHumidityPct=read('relative_humidity_2m',0,100);
  const visibilityM=curr.visibility==null?null:read('visibility',0,500_000);
  const condition=weatherCondition(weatherCode,cloudCoverPct);
  const isWet=precipitationMm>=.1||rainMm>=.1||['rain','drizzle','thunderstorm','snow'].includes(condition);
  const isFoggy=condition==='fog'||(visibilityM!==null&&visibilityM<=1_000&&!isWet);
  return {cellId,observedAt:new Date(timestamp).toISOString(),intervalSeconds,temperatureC,
    cloudCoverPct,precipitationMm,rainMm,weatherCode,windKph,windDirectionDeg,relativeHumidityPct,
    visibilityM,condition,isWet,isFoggy,source:'Open-Meteo',stale:timestamp<now-30*60_000};
}
