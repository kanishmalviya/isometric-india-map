import * as THREE from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { RegionIndex, rng, toWorld } from '../geo.js';
import { paintBiome } from './biome.js';
import { biomeBounds, createRayPicker, mergeExtruded, paintBiomeAsync } from './terrain.js';

const square = (x, size) =>
  new THREE.Shape([
    new THREE.Vector2(x, 0),
    new THREE.Vector2(x + size, 0),
    new THREE.Vector2(x + size, size),
    new THREE.Vector2(x, size),
  ]);
const extruded = (shapes) => new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, curveSegments: 1 });

describe('mergeExtruded', () => {
  test('puts every cap before every wall and keeps all vertices', () => {
    // Two shapes in one geometry interleave cap/wall groups; the merge must still give two groups.
    const a = extruded([square(0, 1), square(3, 1)]);
    const b = extruded(square(6, 2));
    const caps = (g) => g.groups.filter((x) => x.materialIndex === 0).reduce((n, x) => n + x.count, 0);
    const [capsA, capsB] = [caps(a), caps(b)];
    const total = a.attributes.position.count + b.attributes.position.count;

    const out = mergeExtruded([{ geo: a }, { geo: b }]);
    expect(out.groups).toEqual([
      { start: 0, count: capsA + capsB, materialIndex: 0 },
      { start: capsA + capsB, count: total - capsA - capsB, materialIndex: 1 },
    ]);
    expect(out.attributes.position.count).toBe(total);
    expect(Object.keys(out.attributes).sort()).toEqual(['normal', 'position', 'uv']);
  });

  test('writes each shape’s extra values to all of its vertices', () => {
    const out = mergeExtruded([
      { geo: extruded(square(0, 1)), extra: { aTint: [1, 0.5, 0.25], aState: 0 } },
      { geo: extruded(square(5, 1)), extra: { aTint: [0, 0, 1], aState: 1 } },
    ]);
    const pos = out.attributes.position;
    const state = out.attributes.aState;
    const tint = out.attributes.aTint;
    expect(tint.itemSize).toBe(3);
    for (let i = 0; i < pos.count; i++) {
      const id = pos.getX(i) < 3 ? 0 : 1;
      expect(state.getX(i)).toBe(id);
      expect(tint.getZ(i)).toBe(id ? 1 : 0.25);
    }
  });
});

describe('createRayPicker', () => {
  // Three neighbouring columns of different heights, the middle one narrow, in lon/lat.
  const regions = [
    { name: 'tall', height: 2.6, lon: [80, 81] },
    { name: 'thin', height: 1.4, lon: [81, 81.05] },
    { name: 'low', height: 1.1, lon: [81.05, 82] },
  ];
  const index = new RegionIndex();
  const columns = new THREE.Group();
  for (const r of regions) {
    const [w, e] = r.lon;
    const ring = [
      [w, 20],
      [e, 20],
      [e, 21],
      [w, 21],
      [w, 20],
    ];
    index.add([[ring]], r);
    const [x0, z0] = toWorld(r.lon[0], 21);
    const [x1, z1] = toWorld(r.lon[1], 20);
    const box = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, r.height, z1 - z0));
    box.position.set((x0 + x1) / 2, r.height / 2, (z0 + z1) / 2);
    box.userData.region = r;
    columns.add(box);
  }
  columns.updateMatrixWorld(true);
  const pick = createRayPicker(index, regions);

  test('agrees with an exact raycast on tops and walls', () => {
    const r = rng(7);
    const raycaster = new THREE.Raycaster();
    const [cx, cz] = toWorld(81, 20.5);
    let mismatches = 0;
    for (let i = 0; i < 400; i++) {
      // Rays slanted like the isometric camera, aimed around the columns from the east.
      const dir = new THREE.Vector3(-1, -1 - r(), r() - 0.5).normalize();
      const aim = new THREE.Vector3(cx + (r() - 0.3) * 12, r() * 3, cz + (r() - 0.5) * 8);
      raycaster.set(aim.clone().addScaledVector(dir, -100), dir);
      const exact = raycaster.intersectObject(columns, true)[0]?.object.userData.region ?? null;
      if (pick(raycaster.ray) !== exact) mismatches++;
    }
    // Only rays grazing an edge within the bisection tolerance may differ.
    expect(mismatches).toBeLessThanOrEqual(2);
  });

  test('finds nothing over the sea or for a horizontal ray', () => {
    const [x, z] = toWorld(85, 20.5);
    expect(pick(new THREE.Ray(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)))).toBeNull();
    expect(pick(new THREE.Ray(new THREE.Vector3(x, 1, z), new THREE.Vector3(-1, 0, 0)))).toBeNull();
  });
});

describe('paintBiomeAsync', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('paints on this thread when workers are unavailable', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(await paintBiomeAsync(biomeBounds(), 8)).toEqual(paintBiome(biomeBounds(), 8));
  });

  test('falls back to painting here when the worker fails', async () => {
    const workers = [];
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          workers.push(this);
        }
        postMessage() {
          queueMicrotask(() => this.onerror(new Event('error')));
        }
        terminate() {
          this.terminated = true;
        }
      },
    );
    expect(await paintBiomeAsync(biomeBounds(), 8)).toEqual(paintBiome(biomeBounds(), 8));
    expect(workers[0].terminated).toBe(true);
  });
});
