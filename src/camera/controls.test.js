import * as THREE from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { MapControls } from './controls.js';

function setup({ reduceMotion }) {
  vi.stubGlobal('window', { addEventListener: () => {} });
  vi.stubGlobal('matchMedia', (q) => ({ matches: reduceMotion && q === '(prefers-reduced-motion: reduce)' }));
  const dom = { style: {}, addEventListener: () => {} };
  return new MapControls(new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 1000), dom);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('flyTo', () => {
  test('animates over several frames by default', () => {
    const controls = setup({ reduceMotion: false });
    controls.flyTo(30, -20, 2);
    controls.update(1 / 60);
    expect(controls.flight).not.toBeNull();
    expect(controls.target.x).toBeLessThan(30);
  });

  test('jumps straight to the destination when the player prefers reduced motion', () => {
    const controls = setup({ reduceMotion: true });
    controls.flyTo(30, -20, 2);
    controls.update(1 / 60);
    expect(controls.flight).toBeNull();
    expect(controls.target.x).toBeCloseTo(30);
    expect(controls.target.z).toBeCloseTo(-20);
  });
});
