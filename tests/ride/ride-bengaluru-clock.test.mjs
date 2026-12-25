import test from 'node:test';
import assert from 'node:assert/strict';
import {getBengaluruClock, getRideLighting} from '../../src/ride/bengaluru-clock.ts';

const at = iso => getBengaluruClock(new Date(iso));
test('IST ignores host time zone and rolls through day and year boundaries', () => {
  assert.equal(at('2026-12-31T18:29:59Z').timeLabel,'23:59 IST');
  assert.equal(at('2026-12-31T18:30:00Z').timeLabel,'00:00 IST');
  assert.equal(at('2028-02-29T07:00:00Z').timeLabel,'12:30 IST');
  assert.throws(() => at('invalid'), RangeError);
});
test('geometric solar elevation and headings are plausible with Bengaluru seasons', () => {
  const june = at('2026-06-21T07:00:00Z');
  const december = at('2026-12-21T07:00:00Z');
  assert.equal(june.phase, 'day');
  assert.ok(june.elevation > 78 && june.elevation < 81);
  assert.ok(december.elevation > 52 && december.elevation < 56);
  assert.ok(june.azimuth < 12 || june.azimuth > 348);
  assert.ok(december.azimuth > 170 && december.azimuth < 190);
  const morning = at('2026-12-21T02:00:00Z');
  const evening = at('2026-12-21T11:00:00Z');
  assert.ok(morning.azimuth > 90 && morning.azimuth < 130);
  assert.ok(evening.azimuth > 230 && evening.azimuth < 270);
});
test('civil twilight is continuous, with no below-horizon direct sunlight', () => {
  const dawn = at('2026-12-21T01:05:00Z');
  const night = at('2026-12-21T00:00:00Z');
  const day = at('2026-12-21T07:00:00Z');
  assert.equal(dawn.phase,'twilight');
  assert.equal(dawn.directSun,0);
  assert.equal(night.phase,'night');
  assert.equal(night.daylight,0);
  assert.equal(day.daylight,1);
  assert.equal(day.directSun,1);
  assert.ok(dawn.warmGlow > .1);
  assert.ok(dawn.daylight > night.daylight && dawn.daylight < day.daylight);
});
test('only live mode follows local sun; Wet remains an independent manual road effect', () => {
  const midnight = at('2026-12-21T18:30:00Z');
  const daylight = at('2026-12-21T02:00:00Z');
  assert.equal(getRideLighting('Live',midnight).phase,'night');
  const sun = getRideLighting('Live',daylight).direction;
  assert.ok(sun[0] > 0 && sun[1] > 0 && sun[2] > 0,
    'winter morning sunlight comes from the southeast, above horizon');
  assert.ok(Math.abs(Math.hypot(...sun) - 1) < 1e-12);
  assert.equal(getRideLighting('Day',midnight).phase,'day');
  assert.equal(getRideLighting('Night',daylight).phase,'night');
  assert.equal(getRideLighting('Wet',midnight).wet,true);
  assert.equal(getRideLighting('Live',midnight).wet,false);
});
