import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createIdleThrottle, createPerf, createShadowScheduler, weakGpu } from './perf.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    data,
  };
}

function fakeDeps() {
  const mesh = { isMesh: true, castShadow: true };
  const deps = {
    renderer: { pixelRatio: null, setPixelRatio: (r) => (deps.renderer.pixelRatio = r) },
    sun: { castShadow: true },
    env: { lite: null, setLite: (on) => (deps.env.lite = on) },
    life: { lite: null, setLite: (on) => (deps.life.lite = on) },
    props: { setLite: (on) => (mesh.castShadow = !on) },
    onResize: vi.fn(),
    mesh,
  };
  return deps;
}

// Feeds one second of frames at the given fps.
function runSecond(perf, fps) {
  for (let i = 0; i < fps; i++) perf.tick(1 / fps);
}

function setup({ saved, cores = 8, memory = 8, dpr = 1, saveData } = {}) {
  vi.stubGlobal('window', { devicePixelRatio: dpr });
  const storage = fakeStorage(saved == null ? {} : { 'indiascape-lite': saved });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', { hardwareConcurrency: cores, deviceMemory: memory, connection: { saveData } });
  const deps = fakeDeps();
  return { storage, deps, perf: createPerf(deps) };
}

beforeEach(() => {
  vi.stubGlobal('window', { devicePixelRatio: 3 });
  vi.stubGlobal('document', { hidden: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// A WebGL context reporting the given renderer names; `unmasked` is only readable through the debug extension.
function fakeGl({ renderer = 'WebKit WebGL', unmasked, maxTexture = 16384 } = {}) {
  const P = { RENDERER: 1, MAX_TEXTURE_SIZE: 2, UNMASKED: 3 };
  return {
    RENDERER: P.RENDERER,
    MAX_TEXTURE_SIZE: P.MAX_TEXTURE_SIZE,
    getExtension: (name) =>
      name === 'WEBGL_debug_renderer_info' && unmasked ? { UNMASKED_RENDERER_WEBGL: P.UNMASKED } : null,
    getParameter: (p) => ({ [P.RENDERER]: renderer, [P.MAX_TEXTURE_SIZE]: maxTexture, [P.UNMASKED]: unmasked })[p],
  };
}

describe('weakGpu', () => {
  test('spots software renderers behind a masked name or reported directly', () => {
    expect(weakGpu(fakeGl({ unmasked: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' }))).toBe(true);
    expect(weakGpu(fakeGl({ renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)' }))).toBe(true);
    expect(weakGpu(fakeGl({ unmasked: 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)' }))).toBe(true);
  });

  test('spots a GPU with a very small texture limit', () => {
    expect(weakGpu(fakeGl({ unmasked: 'Mali-400 MP', maxTexture: 2048 }))).toBe(true);
  });

  test('accepts real graphics cards and unknown contexts', () => {
    expect(weakGpu(fakeGl({ unmasked: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)' }))).toBe(false);
    expect(weakGpu(fakeGl({ renderer: 'Apple GPU' }))).toBe(false);
    expect(weakGpu(fakeGl())).toBe(false);
    expect(weakGpu(undefined)).toBe(false);
  });
});

describe('createPerf', () => {
  test('starts in full quality on a capable device', () => {
    const { perf, deps } = setup();
    expect(perf.state).toMatchObject({ lite: false, auto: false });
    expect(deps.renderer.pixelRatio).toBeNull();
  });

  test('starts in lite mode on a low-end device and marks it automatic', () => {
    const { perf, deps } = setup({ cores: 2 });
    expect(perf.state).toMatchObject({ lite: true, auto: true });
    expect(deps.renderer.pixelRatio).toBe(1);
    expect(deps.sun.castShadow).toBe(false);
    expect(deps.mesh.castShadow).toBe(false);
    expect(deps.env.lite).toBe(true);
    expect(deps.life.lite).toBe(true);
  });

  test('starts in lite mode when the browser asks to save data', () => {
    expect(setup({ saveData: true }).perf.state).toMatchObject({ lite: true, auto: true });
    expect(setup({ saveData: false }).perf.state.lite).toBe(false);
  });

  test('starts in lite mode on a software GPU', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('localStorage', fakeStorage());
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    const deps = fakeDeps();
    deps.renderer.getContext = () => fakeGl({ renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)' });
    expect(createPerf(deps).state).toMatchObject({ lite: true, auto: true });
  });

  test('honours a saved choice over device detection', () => {
    expect(setup({ saved: '0', cores: 2 }).perf.state.lite).toBe(false);
    expect(setup({ saved: '1' }).perf.state.lite).toBe(true);
  });

  test('set() saves the choice, notifies listeners and caps pixel ratio at 2', () => {
    const { perf, storage, deps } = setup({ dpr: 3 });
    const onChange = vi.fn();
    perf.onChange(onChange);

    perf.set(true);
    expect(storage.data.get('indiascape-lite')).toBe('1');
    expect(onChange).toHaveBeenLastCalledWith(true);

    perf.set(false);
    expect(storage.data.get('indiascape-lite')).toBe('0');
    expect(deps.renderer.pixelRatio).toBe(2);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  test('switches to lite after four slow seconds once settled, without saving', () => {
    const { perf, storage } = setup();
    const onAuto = vi.fn();
    perf.onAutoLite(onAuto);

    for (let s = 0; s < 3; s++) runSecond(perf, 20); // settling period
    for (let s = 0; s < 3; s++) runSecond(perf, 20);
    expect(perf.state.lite).toBe(false);

    runSecond(perf, 20);
    expect(perf.state).toMatchObject({ lite: true, auto: true });
    expect(onAuto).toHaveBeenCalledOnce();
    expect(storage.data.has('indiascape-lite')).toBe(false);
  });

  test('a fast second resets the slow-frame counter', () => {
    const { perf } = setup();
    for (let s = 0; s < 3; s++) runSecond(perf, 20);
    for (let s = 0; s < 3; s++) runSecond(perf, 20);
    runSecond(perf, 60);
    for (let s = 0; s < 3; s++) runSecond(perf, 20);
    expect(perf.state.lite).toBe(false);
  });

  test('never auto-switches once the player has chosen', () => {
    const { perf } = setup({ saved: '0' });
    for (let s = 0; s < 10; s++) runSecond(perf, 10);
    expect(perf.state.lite).toBe(false);
    expect(perf.state.fps).toBeCloseTo(10);
  });

  test('on a sharp screen, lowers the resolution a step at a time before lite mode', () => {
    const { perf, deps } = setup({ dpr: 2 });
    const onAuto = vi.fn();
    perf.onAutoLite(onAuto);
    for (let s = 0; s < 3; s++) runSecond(perf, 20); // settling period

    const ratios = [];
    for (let s = 0; s < 12; s++) {
      runSecond(perf, 20);
      ratios.push(deps.renderer.pixelRatio);
    }
    // One step per slow second, two quiet seconds to settle after each.
    expect(ratios.slice(0, 9)).toEqual([1.75, 1.75, 1.75, 1.5, 1.5, 1.5, 1.25, 1.25, 1.25]);
    expect(deps.onResize).toHaveBeenCalledTimes(4);
    expect(perf.state.lite).toBe(false);
    expect(onAuto).not.toHaveBeenCalled();

    for (let s = 0; s < 6; s++) runSecond(perf, 20);
    expect(perf.state).toMatchObject({ lite: true, auto: true });
  });

  test('keeps full resolution while the frame rate is fine', () => {
    const { perf, deps } = setup({ dpr: 2 });
    for (let s = 0; s < 10; s++) runSecond(perf, 60);
    expect(deps.renderer.pixelRatio).toBeNull();
    expect(perf.state.pixelRatio).toBe(2);
  });

  test('ignores frames while the tab is hidden', () => {
    const { perf } = setup();
    vi.stubGlobal('document', { hidden: true });
    for (let s = 0; s < 10; s++) runSecond(perf, 10);
    expect(perf.state.lite).toBe(false);
    expect(perf.state.fps).toBe(60);
  });
});

describe('createShadowScheduler', () => {
  const fakeSun = () => ({ castShadow: true, position: { x: 0, y: 1, z: 0 }, shadow: { camera: { right: 10 } } });

  test('redraws on the first frame, then every other frame while the light is still', () => {
    const needsUpdate = createShadowScheduler(fakeSun());
    expect([1, 2, 3, 4, 5].map(() => needsUpdate())).toEqual([true, false, true, false, true]);
  });

  test('can redraw every frame', () => {
    const needsUpdate = createShadowScheduler(fakeSun());
    expect([1, 2, 3].map(() => needsUpdate(1))).toEqual([true, true, true]);
  });

  test('redraws at once when the light moves or the frustum resizes', () => {
    const sun = fakeSun();
    const needsUpdate = createShadowScheduler(sun);
    needsUpdate();
    sun.position.x = 5;
    expect(needsUpdate()).toBe(true);
    expect(needsUpdate()).toBe(false);
    sun.shadow.camera.right = 20;
    expect(needsUpdate()).toBe(true);
    sun.castShadow = false;
    needsUpdate();
    sun.castShadow = true;
    expect(needsUpdate()).toBe(true);
  });
});

describe('createIdleThrottle', () => {
  // Feeds 60 Hz animation frames from `from` for `ms` and counts how many are drawn.
  const drawn = (throttle, from, ms) => {
    let n = 0;
    for (let i = 0; i < (ms * 60) / 1000; i++) if (throttle.shouldRender(from + (i * 1000) / 60)) n++;
    return n;
  };

  test('draws every frame until the map has been left alone', () => {
    const throttle = createIdleThrottle({ idleAfter: 1000 });
    expect(drawn(throttle, 0, 1000)).toBe(60);
    expect(throttle.state.idle).toBe(false);
  });

  test('halves the frame rate once idle', () => {
    const throttle = createIdleThrottle({ idleAfter: 1000 });
    drawn(throttle, 0, 1000);
    expect(drawn(throttle, 1000, 1000)).toBe(30);
    expect(throttle.state.idle).toBe(true);
  });

  test('input brings back the full frame rate', () => {
    const throttle = createIdleThrottle({ idleAfter: 1000 });
    drawn(throttle, 0, 2000);
    throttle.poke(2000);
    expect(drawn(throttle, 2000, 500)).toBe(30);
    expect(throttle.state.idle).toBe(false);
  });
});
