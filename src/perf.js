// Lite mode for slower devices: lower pixel ratio, no shadows, fewer particles.
// Turns on automatically on low-end hardware or when the frame rate stays low,
// unless the player has made a choice (saved in localStorage).

const KEY = 'indiascape-lite';

export function createPerf({ renderer, sun, env, life, props, onResize }) {
  const saved = localStorage.getItem(KEY); // '1' | '0' | null
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const listeners = [];
  const autoListeners = [];
  const state = { lite: false, auto: false, fps: 60 };
  let watch = saved === null; // only auto-switch when the player hasn't chosen
  let slowFor = 0,
    frames = 0,
    acc = 0,
    settle = 3;

  function apply(on) {
    state.lite = on;
    renderer.setPixelRatio(on ? 1 : Math.min(2, window.devicePixelRatio));
    sun.castShadow = !on;
    props.trees.traverse((o) => {
      if (o.isMesh) o.castShadow = !on;
    });
    env.setLite(on);
    life.setLite(on);
    onResize?.();
    settle = 3;
    for (const fn of listeners) fn(on);
  }

  function set(on, { remember = true, auto = false } = {}) {
    state.auto = auto;
    if (remember) {
      localStorage.setItem(KEY, on ? '1' : '0');
      watch = false;
    }
    if (on !== state.lite) apply(on);
  }

  // Called once per frame with the real (unclamped) frame time.
  function tick(dt) {
    if (document.hidden || dt <= 0 || dt > 0.5) return;
    frames++;
    acc += dt;
    if (acc < 1) return;
    state.fps = frames / acc;
    frames = 0;
    acc = 0;
    if (settle > 0) {
      settle--;
      return;
    }
    if (!watch || state.lite) return;
    slowFor = state.fps < 40 ? slowFor + 1 : 0;
    if (slowFor >= 4) {
      watch = false;
      set(true, { remember: false, auto: true });
      for (const fn of autoListeners) fn();
    }
  }

  if (saved === '1' || (saved === null && lowEnd)) apply(true);
  state.auto = saved === null && lowEnd;

  return {
    state,
    set,
    tick,
    onChange: (fn) => listeners.push(fn),
    onAutoLite: (fn) => autoListeners.push(fn),
  };
}
