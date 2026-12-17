import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { polygonsOf, RegionIndex, toLonLat, topoFeatures, toWorld } from '../geo.js';
import { AIRPORTS, BACKWATERS, CARAVANS, flightPoint, HERDS, TOY_TRAIN } from './regional.js';

const topo = JSON.parse(readFileSync(new URL('../../public/data/map.topo.json', import.meta.url), 'utf8'));
const states = new RegionIndex();
for (const f of topoFeatures(topo, 'states').features) states.add(polygonsOf(f.geometry), f.properties.name);

describe('regional life stays where it belongs', () => {
  test('each elephant herd’s whole walk stays inside its state', () => {
    for (const [park, state, lon, lat, rad] of HERDS) {
      const [x, z] = toWorld(lon, lat);
      // The herd's formation trails up to ~1 world unit beyond its loop when zoomed out.
      for (let a = 0; a < 6.28; a += 0.2) {
        const [lo, la] = toLonLat(x + Math.cos(a) * (rad + 1), z + Math.sin(a) * (rad * 0.7 + 1));
        expect(states.find(lo, la), `${park} at ${lo.toFixed(2)},${la.toFixed(2)}`).toBe(state);
      }
    }
  });

  test('caravans, backwaters and the toy train run through their states', () => {
    for (const [stops, state] of [
      ...CARAVANS.map((c) => [c, 'Rajasthan']),
      [BACKWATERS, 'Kerala'],
      [TOY_TRAIN, 'West Bengal'],
    ]) {
      for (const [lon, lat] of stops) expect(states.find(lon, lat)).toBe(state);
    }
  });
});

describe('flightPoint', () => {
  const [ax, az] = toWorld(...AIRPORTS.Delhi);
  const [bx, bz] = toWorld(...AIRPORTS.Mumbai);
  const a = [ax, az, 1.2],
    b = [bx, bz, 0.8];

  test('takes off and lands on the ground at each airport, level', () => {
    const start = flightPoint(a, b, 0, 5, 10, {});
    const end = flightPoint(a, b, 1, 5, 10, {});
    expect([start.x, start.z, start.y, start.pitch]).toEqual([ax, az, 1.2, 0]);
    expect(end.x).toBeCloseTo(bx);
    expect(end.z).toBeCloseTo(bz);
    expect(end.y).toBeCloseTo(0.8);
    expect(end.pitch).toBeCloseTo(0);
  });

  test('cruises at altitude mid-route, nose up climbing and down descending', () => {
    expect(flightPoint(a, b, 0.5, 5, 10, {}).y).toBeCloseTo(11);
    expect(flightPoint(a, b, 0.05, 5, 10, {}).pitch).toBeGreaterThan(0);
    expect(flightPoint(a, b, 0.95, 5, 10, {}).pitch).toBeLessThan(0);
  });
});
