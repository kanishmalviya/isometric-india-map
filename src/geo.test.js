import { describe, expect, test } from 'vitest';
import {
  distToPolyline,
  fbm,
  LAT0,
  LON0,
  linesOf,
  noise2,
  polygonContains,
  polygonsOf,
  RegionIndex,
  rng,
  toLonLat,
  topoFeatures,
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

describe('topoFeatures', () => {
  // Two arcs on a 0.0005° grid, delta-encoded: arc 0 runs (0,0)->(1,0)->(1,1), arc 1 runs (1,1)->(0,1)->(0,0).
  const topology = {
    type: 'Topology',
    transform: { scale: [0.0005, 0.0005], translate: [70, 10] },
    arcs: [
      [
        [0, 0],
        [2000, 0],
        [0, 2000],
      ],
      [
        [2000, 2000],
        [-2000, 0],
        [0, -2000],
      ],
    ],
    objects: {
      land: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'Polygon', arcs: [[0, 1]], properties: { name: 'A' } },
          { type: 'MultiPolygon', arcs: [[[~1, ~0]]] },
          { type: null },
        ],
      },
      rivers: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'LineString', arcs: [0], properties: { name: 'R' } },
          { type: 'MultiLineString', arcs: [[~0], [1]] },
        ],
      },
    },
  };

  test('decodes quantized arcs into exact decimal coordinates', () => {
    const [river] = topoFeatures(topology, 'rivers').features;
    expect(river.properties).toEqual({ name: 'R' });
    expect(river.geometry).toEqual({
      type: 'LineString',
      coordinates: [
        [70, 10],
        [71, 10],
        [71, 11],
      ],
    });
    const t = { ...topology, transform: { scale: [0.0005, 0.0005], translate: [0, 0] }, arcs: [[[1, 3]]] };
    t.objects = { p: { type: 'LineString', arcs: [0] } };
    expect(topoFeatures(t, 'p').features[0].geometry.coordinates).toEqual([[0.0005, 0.0015]]);
  });

  test('joins arcs, reverses negative ones and winds rings counter-clockwise', () => {
    const [a, b, empty] = topoFeatures(topology, 'land').features;
    const ccw = [
      [70, 10],
      [70, 11],
      [71, 11],
      [71, 10],
      [70, 10],
    ];
    expect(a).toEqual({
      type: 'Feature',
      properties: { name: 'A' },
      geometry: { type: 'Polygon', coordinates: [ccw] },
    });
    expect(b.properties).toEqual({});
    expect(b.geometry.type).toBe('MultiPolygon');
    expect(b.geometry.coordinates[0][0]).toEqual([
      [70, 10],
      [71, 10],
      [71, 11],
      [70, 11],
      [70, 10],
    ]);
    expect(empty.geometry).toBeNull();
    const [, multi] = topoFeatures(topology, 'rivers').features;
    expect(multi.geometry.coordinates[0]).toEqual([
      [71, 11],
      [71, 10],
      [70, 10],
    ]);
  });

  test('passes through arcs of a topology without a transform', () => {
    const plain = {
      arcs: [
        [
          [0.5, 1.5],
          [2.5, 3.5],
        ],
      ],
      objects: { l: { type: 'LineString', arcs: [0] } },
    };
    expect(topoFeatures(plain, 'l').features[0].geometry.coordinates).toEqual([
      [0.5, 1.5],
      [2.5, 3.5],
    ]);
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

  test('gives the same answer as testing every polygon in order', () => {
    const wobbly = (cx, cy, r, n, seed) => {
      const rand = rng(seed);
      const ring = Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        const d = r * (0.6 + rand() * 0.5);
        return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
      });
      return [...ring, ring[0]];
    };
    const regions = [
      ['donut', [[wobbly(0, 0, 3, 40, 1), wobbly(0, 0, 1, 12, 2).reverse()]]],
      ['overlap', [[wobbly(2, 1, 2, 30, 3)]]],
      ['islands', [[square(5, 5, 0.5)], [wobbly(-4, 4, 1.2, 25, 4)]]],
    ];
    const index = new RegionIndex({ cell: 0.25 });
    for (const [name, polys] of regions) index.add(polys, name);
    const brute = (x, y) => regions.find(([, polys]) => polys.some((p) => polygonContains(p, x, y)))?.[0] ?? null;

    const rand = rng(99);
    let inside = 0;
    for (let i = 0; i < 20000; i++) {
      const x = -7 + rand() * 14,
        y = -7 + rand() * 14;
      const want = brute(x, y);
      if (want) inside++;
      expect(index.find(x, y)).toBe(want);
    }
    expect(inside).toBeGreaterThan(2000);
  });

  test('rebuilds after more regions are added', () => {
    const index = new RegionIndex();
    index.add([[square(0, 0, 1)]], 'a');
    expect(index.find(5, 5)).toBeNull();
    index.add([[square(4, 4, 2)]], 'b');
    expect(index.find(5, 5)).toBe('b');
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

describe('noise2', () => {
  test('matches the uncached formula whatever was sampled before', () => {
    const hash = (x, y) => {
      const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return h - Math.floor(h);
    };
    const reference = (x, y) => {
      const xi = Math.floor(x),
        yi = Math.floor(y);
      const u = (x - xi) ** 2 * (3 - 2 * (x - xi)),
        v = (y - yi) ** 2 * (3 - 2 * (y - yi));
      const a = hash(xi, yi),
        b = hash(xi + 1, yi),
        c = hash(xi, yi + 1),
        d = hash(xi + 1, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const rand = rng(11);
    // Wide range so many lattice points share cache slots.
    for (let i = 0; i < 50000; i++) {
      const x = (rand() - 0.5) * 4000,
        y = (rand() - 0.5) * 4000;
      expect(noise2(x, y)).toBe(reference(x, y));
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

  test('with a limit, is exact below it and never under it beyond it', () => {
    const rand = rng(5);
    for (let i = 0; i < 2000; i++) {
      const x = -10 + rand() * 30,
        y = -10 + rand() * 30;
      const exact = distToPolyline(line, x, y);
      const limited = distToPolyline(line, x, y, 2.5);
      if (exact < 2.5) expect(limited).toBe(exact);
      else expect(limited).toBeGreaterThanOrEqual(2.5);
    }
  });
});
