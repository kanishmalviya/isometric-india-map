import { describe, expect, test } from 'vitest';
import {
  distToPolyline,
  fbm,
  LAT0,
  LON0,
  linesOf,
  polygonContains,
  polygonsOf,
  RegionIndex,
  rng,
  toLonLat,
  toWorld,
} from './geo.js';

const square = (x0, y0, size) => [
  [x0, y0],
  [x0 + size, y0],
  [x0 + size, y0 + size],
  [x0, y0 + size],
  [x0, y0],
];

describe('projection', () => {
  test('maps the projection origin to world 0,0', () => {
    const [x, z] = toWorld(LON0, LAT0);
    expect(x).toBeCloseTo(0);
    expect(z).toBeCloseTo(0);
  });

  test('puts north at negative z and east at positive x', () => {
    const [x, z] = toWorld(LON0 + 1, LAT0 + 1);
    expect(x).toBeGreaterThan(0);
    expect(z).toBeLessThan(0);
  });

  test('toLonLat inverts toWorld', () => {
    for (const [lon, lat] of [
      [68.1, 8.0],
      [97.4, 35.5],
      [77.2, 28.6],
    ]) {
      const [x, z] = toWorld(lon, lat);
      const [lon2, lat2] = toLonLat(x, z);
      expect(lon2).toBeCloseTo(lon, 9);
      expect(lat2).toBeCloseTo(lat, 9);
    }
  });
});

describe('GeoJSON helpers', () => {
  test('polygonsOf flattens Polygon, MultiPolygon and GeometryCollection', () => {
    const poly = [square(0, 0, 1)];
    expect(polygonsOf({ type: 'Polygon', coordinates: poly })).toEqual([poly]);
    expect(polygonsOf({ type: 'MultiPolygon', coordinates: [poly, poly] })).toHaveLength(2);
    expect(
      polygonsOf({
        type: 'GeometryCollection',
        geometries: [
          { type: 'Polygon', coordinates: poly },
          { type: 'Point', coordinates: [0, 0] },
        ],
      }),
    ).toEqual([poly]);
    expect(polygonsOf(null)).toEqual([]);
  });

  test('linesOf handles LineString and MultiLineString only', () => {
    const line = [
      [0, 0],
      [1, 1],
    ];
    expect(linesOf({ type: 'LineString', coordinates: line })).toEqual([line]);
    expect(linesOf({ type: 'MultiLineString', coordinates: [line, line] })).toHaveLength(2);
    expect(linesOf({ type: 'Polygon', coordinates: [] })).toEqual([]);
    expect(linesOf(undefined)).toEqual([]);
  });
});

describe('polygonContains', () => {
  const donut = [square(0, 0, 10), square(4, 4, 2)];

  test('is true inside the outer ring', () => {
    expect(polygonContains(donut, 1, 1)).toBe(true);
  });

  test('is false outside the outer ring and inside a hole', () => {
    expect(polygonContains(donut, 11, 5)).toBe(false);
    expect(polygonContains(donut, 5, 5)).toBe(false);
  });
});

describe('RegionIndex', () => {
  test('finds the region containing a point, or null', () => {
    const index = new RegionIndex();
    index.add([[square(0, 0, 10)]], 'west');
    index.add([[square(10, 0, 10)], [square(30, 0, 5)]], 'east');

    expect(index.find(5, 5)).toBe('west');
    expect(index.find(15, 5)).toBe('east');
    expect(index.find(32, 2)).toBe('east');
    expect(index.find(25, 5)).toBeNull();
  });
});

describe('rng', () => {
  test('is deterministic per seed and stays within [0, 1)', () => {
    const a = rng(42);
    const b = rng(42);
    const values = Array.from({ length: 1000 }, () => a());
    expect(values.slice(0, 5)).toEqual(Array.from({ length: 5 }, () => b()));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    expect(rng(43)()).not.toBe(values[0]);
  });
});

describe('fbm', () => {
  test('is deterministic and bounded', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37;
      const y = i * 0.91;
      const v = fbm(x, y);
      expect(v).toBe(fbm(x, y));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('distToPolyline', () => {
  const line = [
    [0, 0],
    [10, 0],
    [10, 10],
  ];

  test('measures perpendicular distance to the nearest segment', () => {
    expect(distToPolyline(line, 5, 3)).toBeCloseTo(3);
    expect(distToPolyline(line, 13, 5)).toBeCloseTo(3);
  });

  test('clamps to segment end points', () => {
    expect(distToPolyline(line, -3, -4)).toBeCloseTo(5);
  });
});
