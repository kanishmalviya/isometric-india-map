import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { mergeExtruded } from './terrain.js';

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
