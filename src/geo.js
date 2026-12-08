// Projection + geometry helpers. World units: x = east, z = south, y = up.
export const K = 10; // world units per degree of latitude
export const LON0 = 82.5;
export const LAT0 = 22;
const COSL = Math.cos((LAT0 * Math.PI) / 180);

export const toWorld = (lon, lat) => [(lon - LON0) * K * COSL, -(lat - LAT0) * K];
export const toLonLat = (x, z) => [x / (K * COSL) + LON0, -z / K + LAT0];

export function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  if (geometry.type === 'GeometryCollection') return geometry.geometries.flatMap(polygonsOf);
  return [];
}

export function linesOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  return [];
}

// Decodes one layer of a TopoJSON topology into a GeoJSON FeatureCollection. Handles quantized
// (delta-encoded) and plain arcs and the polygon/line geometry types the map uses. Polygon rings are
// reversed from TopoJSON's clockwise outer rings to GeoJSON's (RFC 7946) counter-clockwise ones.
export function topoFeatures(topology, layer) {
  const t = topology.transform;
  // A grid step like 0.0005 is not exact in binary, so divide by its whole-number inverse when it has one:
  // that lands on exactly the number the decimal coordinate would parse to.
  const decode = (k, i) => {
    const inv = 1 / t.scale[i];
    const v = Math.abs(inv - Math.round(inv)) < 1e-9 ? k / Math.round(inv) : k * t.scale[i];
    return v + t.translate[i];
  };
  const arcs = topology.arcs.map((arc) => {
    if (!t) return arc;
    let x = 0,
      y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [decode(x, 0), decode(y, 1)];
    });
  });
  // Joins arcs end to end; a negative index ~i is arc i reversed. Each arc starts where the last one ended.
  const line = (ids) => {
    const pts = [];
    for (const id of ids) {
      const a = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
      for (let k = pts.length ? 1 : 0; k < a.length; k++) pts.push(a[k]);
    }
    return pts;
  };
  const ring = (ids) => line(ids).reverse();
  const geometry = (g) => {
    switch (g.type) {
      case 'Polygon':
        return { type: g.type, coordinates: g.arcs.map(ring) };
      case 'MultiPolygon':
        return { type: g.type, coordinates: g.arcs.map((p) => p.map(ring)) };
      case 'LineString':
        return { type: g.type, coordinates: line(g.arcs) };
      case 'MultiLineString':
        return { type: g.type, coordinates: g.arcs.map(line) };
      default:
        return null;
    }
  };
  const obj = topology.objects[layer];
  const geoms = obj.type === 'GeometryCollection' ? obj.geometries : [obj];
  return {
    type: 'FeatureCollection',
    features: geoms.map((g) => ({ type: 'Feature', properties: g.properties ?? {}, geometry: geometry(g) })),
  };
}

function ringContains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonContains(poly, x, y) {
  if (!ringContains(poly[0], x, y)) return false;
  for (let h = 1; h < poly.length; h++) if (ringContains(poly[h], x, y)) return false;
  return true;
}

// Same test as ringContains, on a flat [x0, y0, x1, y1, ...] array.
function flatRingContains(r, x, y) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i],
      yi = r[i + 1],
      xj = r[j],
      yj = r[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Spatial lookup of which region (state/neighbour) contains a lon/lat. Returns the first added polygon that
// contains the point, exactly like testing every polygon in order, but a grid built on first use answers most
// points without any polygon test: cells no border passes through are known to be inside one region or none.
export class RegionIndex {
  constructor({ cell = 0.1, maxCells = 1 << 18 } = {}) {
    this.items = [];
    this.minCell = cell;
    this.maxCells = maxCells;
    this.grid = null;
  }
  add(polys, value) {
    for (const poly of polys) {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const [x, y] of poly[0]) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      const rings = poly.map((ring) => Float64Array.from(ring.flat()));
      this.items.push({ poly, rings, value, minX, minY, maxX, maxY });
    }
    this.grid = null;
  }
  contains(it, lon, lat) {
    if (lon < it.minX || lon > it.maxX || lat < it.minY || lat > it.maxY) return false;
    if (!flatRingContains(it.rings[0], lon, lat)) return false;
    for (let h = 1; h < it.rings.length; h++) if (flatRingContains(it.rings[h], lon, lat)) return false;
    return true;
  }
  find(lon, lat) {
    const g = this.grid ?? this.build();
    const cx = Math.floor((lon - g.minX) / g.cell),
      cy = Math.floor((lat - g.minY) / g.cell);
    if (cx < 0 || cy < 0 || cx >= g.nx || cy >= g.ny) return null;
    const c = cy * g.nx + cx;
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const code = g.codes[k];
      const it = this.items[code >> 1];
      // Odd codes: the cell lies wholly inside the polygon. Even: a border crosses it, so test exactly.
      if (code & 1 || this.contains(it, lon, lat)) return it.value;
    }
    return null;
  }
  build() {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const it of this.items) {
      minX = Math.min(minX, it.minX);
      minY = Math.min(minY, it.minY);
      maxX = Math.max(maxX, it.maxX);
      maxY = Math.max(maxY, it.maxY);
    }
    if (!this.items.length) minX = minY = maxX = maxY = 0;
    const cell = Math.max(this.minCell, Math.sqrt(((maxX - minX) * (maxY - minY)) / this.maxCells));
    const nx = Math.floor((maxX - minX) / cell) + 1,
      ny = Math.floor((maxY - minY) / cell) + 1;
    const col = (x) => Math.min(nx - 1, Math.max(0, Math.floor((x - minX) / cell)));
    const row = (y) => Math.min(ny - 1, Math.max(0, Math.floor((y - minY) / cell)));
    // (cell, code) pairs, pushed item by item so each cell's list stays in insertion order.
    const pairs = [];
    const stamp = new Int32Array(nx * ny);
    this.items.forEach((it, i) => {
      const tag = i + 1;
      // Border cells: every cell touched by the bounding box of an edge, padded by one cell to stay conservative.
      for (const r of it.rings) {
        for (let k = 0; k + 3 < r.length; k += 2) {
          const c0 = col(Math.min(r[k], r[k + 2]) - cell),
            c1 = col(Math.max(r[k], r[k + 2]) + cell);
          const r0 = row(Math.min(r[k + 1], r[k + 3]) - cell),
            r1 = row(Math.max(r[k + 1], r[k + 3]) + cell);
          for (let y = r0; y <= r1; y++) {
            for (let x = c0; x <= c1; x++) {
              const c = y * nx + x;
              if (stamp[c] === tag) continue;
              stamp[c] = tag;
              pairs.push(c, i * 2);
            }
          }
        }
      }
      // Other cells have no border in them, so the whole cell shares its centre's answer: fill rows by scanline.
      const inside = new Uint8Array(nx);
      for (let y = row(it.minY); y <= row(it.maxY); y++) {
        const cy = minY + (y + 0.5) * cell;
        let any = false;
        it.rings.forEach((r, h) => {
          const xs = [];
          for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) {
            const ya = r[a + 1],
              yb = r[b + 1];
            if (ya > cy !== yb > cy) xs.push(((r[b] - r[a]) * (cy - ya)) / (yb - ya) + r[a]);
          }
          xs.sort((p, q) => p - q);
          for (let k = 0; k + 1 < xs.length; k += 2) {
            for (let x = col(xs[k]); x <= col(xs[k + 1]); x++) {
              const cx = minX + (x + 0.5) * cell;
              if (cx > xs[k] && cx < xs[k + 1]) {
                inside[x] = h === 0 ? 1 : 0;
                any = true;
              }
            }
          }
        });
        if (!any) continue;
        for (let x = 0; x < nx; x++) {
          if (!inside[x]) continue;
          inside[x] = 0;
          const c = y * nx + x;
          if (stamp[c] !== tag) pairs.push(c, i * 2 + 1);
        }
      }
    });
    // Counting sort by cell; stable, so earlier items still come first.
    const start = new Int32Array(nx * ny + 1);
    for (let p = 0; p < pairs.length; p += 2) start[pairs[p] + 1]++;
    for (let c = 0; c < nx * ny; c++) start[c + 1] += start[c];
    const fill = start.slice(0, -1);
    const codes = new Int32Array(pairs.length / 2);
    for (let p = 0; p < pairs.length; p += 2) codes[fill[pairs[p]]++] = pairs[p + 1];
    this.grid = { minX, minY, cell, nx, ny, start, codes };
    return this.grid;
  }
}

// Deterministic PRNG so the world looks the same on every load.
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lattice hashes are needed again and again by neighbouring samples, so keep recent ones in a small
// direct-mapped cache. It stores the exact computed values, so results never change.
const HASH_SLOTS = 1 << 14;
const hashX = new Int32Array(HASH_SLOTS).fill(-0x80000000);
const hashY = new Int32Array(HASH_SLOTS);
const hashV = new Float64Array(HASH_SLOTS);
function hash2(x, y) {
  if ((x | 0) !== x || (y | 0) !== y || x === -0x80000000) {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }
  const slot = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b)) >>> 18;
  if (hashX[slot] === x && hashY[slot] === y) return hashV[slot];
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  const v = h - Math.floor(h);
  hashX[slot] = x;
  hashY[slot] = y;
  hashV[slot] = v;
  return v;
}
export function noise2(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi),
    b = hash2(xi + 1, yi),
    c = hash2(xi, yi + 1),
    d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) {
  let s = 0,
    amp = 0.5,
    f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, y * f);
    f *= 2;
    amp *= 0.5;
  }
  return s;
}

const lineBoxes = new WeakMap();
function lineBox(line) {
  let b = lineBoxes.get(line);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [px, py] of line) {
      b[0] = Math.min(b[0], px);
      b[1] = Math.min(b[1], py);
      b[2] = Math.max(b[2], px);
      b[3] = Math.max(b[3], py);
    }
    lineBoxes.set(line, b);
  }
  return b;
}

// Distance from (x, y) to a polyline. With `max`, a point clearly farther than `max` returns early with some
// distance >= max instead of the exact one, which is all a caller fading out at `max` needs.
export function distToPolyline(line, x, y, max = Infinity) {
  if (max < Infinity) {
    const b = lineBox(line);
    const far = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
    if (far >= max) return far;
  }
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const dx = bx - ax,
      dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const ex = ax + t * dx - x,
      ey = ay + t * dy - y;
    const d = Math.sqrt(ex * ex + ey * ey);
    if (d < best) best = d;
  }
  return best;
}
