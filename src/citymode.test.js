import { describe, expect, it } from 'vitest';
import { EXIT_DIST, EXIT_WIDTH, fitView, SPOT_KINDS, shouldExit, spotsFor } from './citymode.js';
import { CITY_SPOTS } from './cityspots.js';
import { CITIES, LANDMARKS } from './places.js';

describe('spotsFor', () => {
  it('returns the spots for a city and an empty list for others', () => {
    const data = { Jaipur: [{ name: 'Amer Fort' }] };
    expect(spotsFor(data, 'Jaipur')).toEqual([{ name: 'Amer Fort' }]);
    expect(spotsFor(data, 'Pune')).toEqual([]);
  });
});

describe('fitView', () => {
  it('returns null for no points', () => {
    expect(fitView([])).toBeNull();
  });

  it('centres on the bounding box and zooms in further for a tighter cluster', () => {
    const wide = fitView([
      [0, 0],
      [4, 2],
    ]);
    const tight = fitView([
      [0, 0],
      [1, 0.5],
    ]);
    expect(wide.x).toBe(2);
    expect(wide.z).toBe(1);
    expect(tight.zoom).toBeGreaterThan(wide.zoom);
  });

  it('frames the whole span inside the view', () => {
    const v = fitView(
      [
        [0, 0],
        [2, 0],
      ],
      { aspect: 1, frustum: 300, pad: 0 },
    );
    expect(300 / v.zoom).toBeGreaterThan(2);
  });
});

describe('shouldExit', () => {
  it('stays while close and zoomed in', () => {
    expect(shouldExit({ vw: EXIT_WIDTH - 1, dist: 1 })).toBe(false);
  });

  it('exits when zoomed out or panned away', () => {
    expect(shouldExit({ vw: EXIT_WIDTH + 1, dist: 0 })).toBe(true);
    expect(shouldExit({ vw: 5, dist: EXIT_DIST + 1 })).toBe(true);
  });
});

describe('CITY_SPOTS data', () => {
  const cityNames = new Set(CITIES.map((c) => c.name));
  const landmarkNames = new Set(LANDMARKS.map((l) => l.name));

  it('keys every city by an existing city name', () => {
    for (const name of Object.keys(CITY_SPOTS)) expect(cityNames.has(name), name).toBe(true);
  });

  it('gives each spot a known kind, valid coordinates and a valid landmark ref', () => {
    for (const [city, spots] of Object.entries(CITY_SPOTS)) {
      const c = CITIES.find((x) => x.name === city);
      const names = new Set();
      for (const s of spots) {
        expect(SPOT_KINDS[s.kind], `${s.name} kind`).toBeDefined();
        expect(names.has(s.name), `${s.name} duplicate`).toBe(false);
        names.add(s.name);
        expect(Math.abs(s.lat - c.lat) + Math.abs(s.lon - c.lon), `${s.name} near ${city}`).toBeLessThan(0.3);
        if (s.ref) expect(landmarkNames.has(s.ref), `${s.name} ref`).toBe(true);
      }
    }
  });
});
