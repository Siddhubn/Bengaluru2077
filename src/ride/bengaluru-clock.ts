export const BENGALURU_LATITUDE = 12.9716;
export const BENGALURU_LONGITUDE = 77.5946;
// Modern India Standard Time, with no daylight saving. Read UTC fields from
// the shifted instant so the ride clock is independent of the host time zone.
const IST_MINUTES = 330;
const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;

export type SolarPhase = 'day' | 'twilight' | 'night';
export type RideEnvironment = 'Live' | 'Day' | 'Wet' | 'Night';
export interface BengaluruClock {
  hour: number;
  minute: number;
  second: number;
  /** Fixed-width local clock, e.g. 06:18 IST. */
  timeLabel: string;
  phase: SolarPhase;
  /** Geometric solar centre, degrees up from the horizon. */
  elevation: number;
  /** Degrees clockwise from true north. */
  azimuth: number;
  /** Ambient daylight blend [0, 1], continuous through civil twilight. */
  daylight: number;
  /** Direct-sun blend [0, 1]; zero when the sun is below the apparent horizon. */
  directSun: number;
  /** Amber horizon blend [0, 1], both before sunrise and after sunset. */
  warmGlow: number;
}
export interface RideLighting {
  wet: boolean;
  phase: SolarPhase;
  daylight: number;
  directSun: number;
  warmGlow: number;
  /** Unit vector pointing towards the sun: east +X, up +Y, north -Z. */
  direction: readonly [number, number, number];
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const mod = (n: number, m: number) => ((n % m) + m) % m;
function smoothstep(low: number, high: number, v: number) {
  const t = clamp((v - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}

export function getBengaluruClock(date = new Date()): BengaluruClock {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid clock instant');
  const local = new Date(date.getTime() + IST_MINUTES * 60_000);
  const year = local.getUTCFullYear(), hour = local.getUTCHours();
  const minute = local.getUTCMinutes(), second = local.getUTCSeconds();
  const minutes = hour * 60 + minute + second / 60 + local.getUTCMilliseconds() / 60_000;
  const startOfYear = new Date(local);
  startOfYear.setUTCMonth(0, 1);
  startOfYear.setUTCHours(0, 0, 0, 0);
  const dayIndex = Math.floor((local.getTime() - startOfYear.getTime()) / DAY_MS);
  const daysInYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365;

  // NOAA GML General Solar Position Calculations, fractional-year approximation:
  // https://gml.noaa.gov/grad/solcalc/solareqns.PDF
  const g = 2 * Math.PI / daysInYear * (dayIndex + minutes / 1440 - .5);
  const eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g)
    - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const decl = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g)
    - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g)
    - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g);
  const solarMinutes = mod(minutes + eq + 4 * BENGALURU_LONGITUDE - IST_MINUTES, 1440);
  const hourAngle = (solarMinutes / 4 - 180) * RAD;
  const lat = BENGALURU_LATITUDE * RAD;
  const east = -Math.cos(decl) * Math.sin(hourAngle);
  const north = Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const up = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const elevation = Math.asin(clamp(up, -1, 1)) / RAD;
  const azimuth = mod(Math.atan2(east, north) / RAD, 360);
  // -0.833° approximates first/last appearance of the solar disk, and
  // civil twilight ends when the centre is 6° below the horizon.
  const phase = elevation >= -.833 ? 'day' : elevation >= -6 ? 'twilight' : 'night';
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST`;
  return {
    hour, minute, second, timeLabel, phase, elevation, azimuth,
    daylight: smoothstep(-6, 11, elevation),
    directSun: smoothstep(-.833, 18, elevation),
    warmGlow: smoothstep(-8, -1, elevation) * (1 - smoothstep(1, 14, elevation)),
  };
}

export function getRideLighting(environment: string, clock?: BengaluruClock): RideLighting {
  let phase: SolarPhase, daylight: number, directSun: number, warmGlow: number, elevation: number, azimuth: number;
  if (environment === 'Live') {
    ({phase, daylight, directSun, warmGlow, elevation, azimuth} = clock ?? getBengaluruClock());
  } else {
    // Manual presets keep their explicit lighting and do not follow the clock.
    const night = environment === 'Night';
    phase = night ? 'night' : 'day';
    daylight = night ? 0 : 1;
    directSun = night ? 0 : 1;
    warmGlow = 0;
    elevation = night ? 17 : 37;
    azimuth = night ? 108 : 300;
  }
  // Preserve readable outdoor fill below the horizon; the intensity blend
  // still eliminates direct sunlight. A tunnel should attenuate both fills.
  const elevRad = Math.max(0, elevation) * RAD;
  const azRad = azimuth * RAD;
  const flat = Math.cos(elevRad);
  return {
    wet: environment === 'Wet', phase, daylight, directSun, warmGlow,
    direction: [flat * Math.sin(azRad), Math.sin(elevRad), -flat * Math.cos(azRad)],
  };
}
