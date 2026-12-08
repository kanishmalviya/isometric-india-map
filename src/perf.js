// Lite mode for slower devices: lower pixel ratio, no shadows, fewer particles.
// Turns on automatically on low-end hardware or a software/weak GPU, when the browser asks to save data,
// or when the frame rate stays low, unless the player has made a choice (saved in localStorage). On sharp
// screens a low frame rate first lowers the resolution a step at a time, and lite mode is the last resort.

const KEY = 'indiascape-lite';
const SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i;

// True when WebGL runs without a real graphics card (software rendering) or on a very small GPU.
export function weakGpu(gl) {
  if (!gl) return false;
  let name = String(gl.getParameter(gl.RENDERER) ?? '');
  // Chromium and Safari hide the real name behind a generic one; Firefox reports it directly.
  if (/^webkit webgl$/i.test(name)) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? '');
  }
  return SOFTWARE_GPU.test(name) || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096;
}

export function createPerf({ renderer, sun, env, life, props, onResize }) {
  const saved = localStorage.getItem(KEY); // '1' | '0' | null
  const lowEnd =
    (navigator.hardwareConcurrency || 8) <= 4 ||
    (navigator.deviceMemory || 8) <= 4 ||
    !!navigator.connection?.saveData ||
    weakGpu(renderer.getContext?.());
  const listeners = [];
  const autoListeners = [];
  const maxRatio = () => Math.min(2, window.devicePixelRatio);
  const state = { lite: false, auto: false, fps: 60, pixelRatio: maxRatio() };
  let watch = saved === null; // only auto-switch when the player hasn't chosen
  let slowFor = 0,
    frames = 0,
    acc = 0,
    settle = 3;

  function apply(on) {
    state.lite = on;
    state.pixelRatio = on ? 1 : maxRatio();
    renderer.setPixelRatio(state.pixelRatio);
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
    if (state.lite) return;
    // Resolution only ever goes down during a visit, so it cannot see-saw.
    if (state.fps < 45 && state.pixelRatio > 1) {
      state.pixelRatio = Math.max(1, state.pixelRatio - 0.25);
      renderer.setPixelRatio(state.pixelRatio);
      onResize?.();
      settle = 2;
      slowFor = 0;
      return;
    }
    if (!watch) return;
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
