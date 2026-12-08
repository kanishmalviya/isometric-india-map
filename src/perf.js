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
    props.setLite(on);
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

// Decides each frame whether the shadow map must be redrawn. It is redrawn at once when the light
// or its frustum moves (pan, zoom, time of day) or shadows are switched back on, so the ground never slides under its shadows.
// Otherwise only drifting clouds and moving life change it, and every other frame is enough.
export function createShadowScheduler(sun) {
  const last = { x: Number.NaN, y: 0, z: 0, half: 0, cast: false };
  let frame = 0;
  return function needsUpdate(every = 2) {
    const p = sun.position;
    const half = sun.shadow.camera.right;
    frame++;
    if (p.x !== last.x || p.y !== last.y || p.z !== last.z || half !== last.half || sun.castShadow !== last.cast) {
      last.x = p.x;
      last.y = p.y;
      last.z = p.z;
      last.half = half;
      last.cast = sun.castShadow;
      frame = 0;
      return true;
    }
    return frame % every === 0;
  };
}

// Draws at a lower frame rate once nobody has touched the map for a while, to save battery: clouds
// and trains still move, just less often. Any input, flight or moving sun brings back the full rate.
export function createIdleThrottle({ idleAfter = 8000, fps = 30 } = {}) {
  // A little slack so a 60 Hz display reliably draws every other frame.
  const gap = 1000 / fps - 4;
  let lastInput = null;
  let lastFrame = -Infinity;
  const state = { idle: false };
  return {
    state,
    poke(now) {
      lastInput = now;
    },
    shouldRender(now) {
      lastInput ??= now;
      state.idle = now - lastInput >= idleAfter;
      if (state.idle && now - lastFrame < gap) return false;
      lastFrame = now;
      return true;
    },
  };
}
