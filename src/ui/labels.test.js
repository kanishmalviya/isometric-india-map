import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Labels } from './labels.js';

function fakeDiv() {
  const writes = { transform: 0 };
  const style = {
    display: '',
    _t: '',
    get transform() {
      return this._t;
    },
    set transform(v) {
      writes.transform++;
      this._t = v;
    },
  };
  return {
    style,
    writes,
    offsetWidth: 80,
    offsetHeight: 20,
    classList: { add() {} },
    append() {},
    remove() {},
  };
}

function setup() {
  const container = { clientWidth: 800, clientHeight: 600, appendChild() {} };
  const camera = new THREE.OrthographicCamera(-400, 400, 300, -300, 0.1, 1000);
  camera.position.set(0, 0, 100);
  camera.updateMatrixWorld();
  return { labels: new Labels(container, camera), camera };
}

describe('Labels', () => {
  beforeEach(() => vi.stubGlobal('document', { createElement: fakeDiv }));
  afterEach(() => vi.unstubAllGlobals());

  test('hides the lower-priority label when two overlap', () => {
    const { labels } = setup();
    const low = labels.add({ text: 'Low', kind: 'city', pos: new THREE.Vector3(0, 0, 0), priority: 1 });
    const high = labels.add({ text: 'High', kind: 'city', pos: new THREE.Vector3(10, 0, 0), priority: 9 });
    const apart = labels.add({ text: 'Apart', kind: 'city', pos: new THREE.Vector3(0, 200, 0), priority: 1 });
    labels.update(100, {});
    expect([high.shown, low.shown, apart.shown]).toEqual([true, false, true]);
    expect(low.div.style.display).toBe('none');
    expect(high.div.style.transform).toBe('translate(370.0px, 280.0px)');
  });

  test('does not rewrite a label that has not moved', () => {
    const { labels, camera } = setup();
    const it = labels.add({ text: 'A', kind: 'city', pos: new THREE.Vector3(0, 0, 0), priority: 1 });
    labels.update(100, {});
    labels.update(100, {});
    expect(it.div.writes.transform).toBe(1);

    camera.position.x = -5;
    camera.updateMatrixWorld();
    labels.update(100, {});
    expect(it.div.writes.transform).toBe(2);
    expect(it.div.style.transform).toBe('translate(365.0px, 280.0px)');
  });

  test('hit-tests only labels that are shown', () => {
    const { labels } = setup();
    const entry = { name: 'A' };
    const it = labels.add({ text: 'A', kind: 'city', pos: new THREE.Vector3(0, 0, 0), priority: 1, entry });
    labels.el.getBoundingClientRect = () => ({ left: 0, top: 0 });
    labels.update(100, {});
    expect(labels.hit(400, 290)).toBe(entry);
    it.hidden = true;
    labels.update(100, {});
    expect(labels.hit(400, 290)).toBeNull();
  });
});
