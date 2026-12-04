// Procedural Web Audio: no sound files. A tanpura drone with Raag Bhupali plucks,
// ambience beds (ocean, mountain wind, rain, birds, crickets) mixed from what the
// camera is looking at, and small game-style sound effects.

const KEY = 'indiascape-sound';
const DEFAULTS = { enabled: true, master: 0.8, music: 0.5, ambience: 0.7, sfx: 0.8 };
const SA = 146.83; // D3
const BHUPALI = [0, 2, 4, 7, 9]; // Sa Re Ga Pa Dha
const hz = (semi) => SA * 2 ** (semi / 12);

function load() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function createSound() {
  const settings = load();
  let ctx = null;
  let bus = null;
  let amb = null;
  let nextMusic = 0,
    nextDrone = 0,
    dronePos = 0,
    melodyIdx = 7;
  const scene = { ocean: 0, mountain: 0, forest: 0, rain: 0, night: 0, height: 0 };
  const lastSfx = {};
  let timer = null;

  const save = () => localStorage.setItem(KEY, JSON.stringify(settings));

  function noiseBuffer(sec = 2) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    const master = ctx.createGain();
    master.connect(comp);
    const mk = () => {
      const g = ctx.createGain();
      g.connect(master);
      return g;
    };
    bus = { master, music: mk(), amb: mk(), sfx: mk() };

    // Music gets a soft echo for space.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    bus.musicIn = ctx.createGain();
    bus.musicIn.connect(bus.music);
    bus.musicIn.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(bus.music);

    // Ambience beds from looping noise.
    const noise = noiseBuffer(3);
    const bed = (setup) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      const out = setup(src);
      out.connect(g).connect(bus.amb);
      src.start(0, Math.random() * 2);
      return g;
    };
    const ocean = bed((src) => {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const swell = ctx.createGain();
      swell.gain.value = 0.6;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.11;
      const depth = ctx.createGain();
      depth.gain.value = 0.4;
      lfo.connect(depth).connect(swell.gain);
      lfo.start();
      src.connect(lp).connect(swell);
      return swell;
    });
    let windBp;
    const wind = bed((src) => {
      windBp = ctx.createBiquadFilter();
      windBp.type = 'bandpass';
      windBp.frequency.value = 500;
      windBp.Q.value = 1.4;
      return src.connect(windBp);
    });
    const rain = bed((src) => {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1400;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7000;
      return src.connect(hp).connect(lp);
    });
    amb = { ocean, wind, windBp, rain };
    applyVolumes(true);
    return true;
  }

  function applyVolumes(instant) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const set = (p, v) => (instant ? p.setValueAtTime(v, t) : p.setTargetAtTime(v, t, 0.15));
    set(bus.master.gain, settings.enabled ? settings.master : 0);
    set(bus.music.gain, settings.music * 0.55);
    set(bus.amb.gain, settings.ambience);
    set(bus.sfx.gain, settings.sfx * 0.7);
  }

  // ---------- instruments ----------
  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function tanpura(freq, t, vel = 1) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + 3.5);
    lp.Q.value = 3;
    for (const [type, mul, det, amp] of [
      ['sawtooth', 1, -4, 0.5],
      ['sawtooth', 1, 5, 0.5],
      ['triangle', 2, 0, 0.3],
    ]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq * mul;
      o.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og).connect(lp);
      o.start(t);
      o.stop(t + 4.2);
    }
    lp.connect(g).connect(bus.musicIn);
    env(g, t, 0.09 * vel, 0.04, 4);
  }
  function pluck(freq, t, vel = 1) {
    const g = ctx.createGain();
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.01;
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(bus.musicIn);
    env(g, t, 0.16 * vel, 0.006, 1.3);
    o.start(t);
    o2.start(t);
    o.stop(t + 1.4);
    o2.stop(t + 1.4);
  }

  function scheduleMusic() {
    if (!ctx || settings.music <= 0) return;
    const ahead = ctx.currentTime + 0.6;
    if (nextDrone < ctx.currentTime) nextDrone = ctx.currentTime + 0.05;
    if (nextMusic < ctx.currentTime) nextMusic = ctx.currentTime + 0.3;
    // Tanpura cycle: Pa  Sa'  Sa'  Sa
    const cycle = [7, 12, 12, 0];
    while (nextDrone < ahead) {
      tanpura(hz(cycle[dronePos % 4] - 12), nextDrone, dronePos % 4 === 3 ? 1.2 : 0.9);
      nextDrone += dronePos % 4 === 3 ? 1.6 : 0.8;
      dronePos++;
    }
    // Melody: a gentle random walk over Bhupali, sparser at night.
    const beat = 0.62;
    while (nextMusic < ahead) {
      const rest = Math.random() < 0.3 + scene.night * 0.3;
      if (!rest) {
        melodyIdx = Math.max(0, Math.min(14, melodyIdx + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]));
        const semi = BHUPALI[melodyIdx % 5] + 12 * Math.floor(melodyIdx / 5);
        pluck(hz(semi + 12), nextMusic, 0.6 + Math.random() * 0.4);
      }
      nextMusic += beat * (Math.random() < 0.25 ? 2 : 1);
    }
  }

  // ---------- ambience ----------
  function chirp(t) {
    const g = ctx.createGain();
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f = 2600 + Math.random() * 1800;
    const n = 2 + Math.floor(Math.random() * 3);
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < n; i++) {
      const s = t + i * 0.11;
      o.frequency.setValueAtTime(f, s);
      o.frequency.exponentialRampToValueAtTime(f * (1.3 + Math.random() * 0.3), s + 0.07);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.05, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.09);
    }
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    o.connect(g);
    (pan ? g.connect(pan) : g).connect(bus.amb);
    o.start(t);
    o.stop(t + n * 0.11 + 0.1);
  }
  function cricket(t) {
    const g = ctx.createGain();
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 4300 + Math.random() * 600;
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 6; i++) {
      const s = t + i * 0.045;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.018, s + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.035);
    }
    o.connect(g).connect(bus.amb);
    o.start(t);
    o.stop(t + 0.3);
  }

  function tickAmbience() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const far = Math.min(1, Math.max(0, (scene.height - 0.5) / 0.5)); // 0 close .. 1 zoomed right out
    const near = 1 - far * 0.6;
    const land = 1 - scene.ocean;
    amb.ocean.gain.setTargetAtTime(scene.ocean * 0.5 * near, t, 0.8);
    amb.wind.gain.setTargetAtTime((scene.mountain * 0.55 + far * 0.12) * (1 - scene.rain * 0.3), t, 0.8);
    amb.windBp.frequency.setTargetAtTime(380 + Math.random() * 520, t, 1.2);
    amb.rain.gain.setTargetAtTime(scene.rain * 0.32, t, 0.8);
    const day = 1 - scene.night;
    if (Math.random() < scene.forest * land * day * near * 0.55 * (1 - scene.rain * 0.7))
      chirp(t + Math.random() * 0.4);
    if (Math.random() < scene.night * land * near * 0.8) cricket(t + Math.random() * 0.4);
  }

  function loop() {
    scheduleMusic();
    tickAmbience();
  }

  // ---------- effects ----------
  function blip(f0, f1, dur, type = 'sine', vol = 0.2, t = ctx.currentTime) {
    const g = ctx.createGain();
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(g).connect(bus.sfx);
    env(g, t, vol, 0.005, dur);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  let whooshBuf = null;
  function whoosh(from, to, dur, vol = 0.25) {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    whooshBuf ??= noiseBuffer(1.5);
    src.buffer = whooshBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(bus.sfx);
    src.start(t);
    src.stop(t + dur + 0.05);
  }
  const FX = {
    click: () => blip(900, 420, 0.06, 'triangle', 0.22),
    toggle: (on) => blip(on ? 520 : 700, on ? 880 : 400, 0.09, 'square', 0.06),
    select: () => {
      const t = ctx.currentTime;
      blip(hz(31), hz(31), 0.35, 'triangle', 0.16, t);
      blip(hz(36), hz(36), 0.5, 'triangle', 0.14, t + 0.09);
    },
    deselect: () => blip(600, 300, 0.12, 'triangle', 0.12),
    zoomIn: () => whoosh(500, 2200, 0.28, 0.16),
    zoomOut: () => whoosh(2000, 400, 0.28, 0.16),
    rotate: () => blip(1500, 1300, 0.03, 'square', 0.025),
    north: () => {
      const t = ctx.currentTime;
      blip(hz(28), hz(28), 0.2, 'sine', 0.14, t);
      blip(hz(31), hz(31), 0.3, 'sine', 0.14, t + 0.08);
    },
    fly: () => whoosh(300, 1600, 0.9, 0.22),
    toast: () => {
      const t = ctx.currentTime;
      blip(hz(26), hz(26), 0.18, 'sine', 0.12, t);
      blip(hz(33), hz(33), 0.25, 'sine', 0.12, t + 0.1);
    },
    // Collection fanfare; starts just after the toast chime it accompanies.
    badge: () => {
      const t = ctx.currentTime + 0.22;
      [26, 31, 33, 38].forEach((n, i) => {
        blip(hz(n), hz(n), i === 3 ? 0.6 : 0.2, 'triangle', 0.13, t + i * 0.09);
      });
    },
    shutter: () => {
      whoosh(4000, 1500, 0.08, 0.35);
      setTimeout(() => ctx && whoosh(2500, 5000, 0.07, 0.3), 90);
    },
  };
  const MIN_GAP = { rotate: 0.06, zoomIn: 0.12, zoomOut: 0.12, click: 0.03 };

  function sfx(name, arg) {
    if (ctx?.state !== 'running' || !settings.enabled || !FX[name]) return;
    const now = ctx.currentTime;
    if (now - (lastSfx[name] ?? -1) < (MIN_GAP[name] ?? 0.02)) return;
    lastSfx[name] = now;
    FX[name](arg);
  }

  function start() {
    if (!timer) timer = setInterval(loop, 250);
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }

  // Browsers only allow audio after a user gesture.
  function unlock() {
    if (!settings.enabled) return;
    if (!ctx && !init()) return;
    if (ctx.state !== 'running' && !document.hidden) ctx.resume();
    start();
  }
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      ctx.suspend();
      stop();
    } else if (settings.enabled) {
      ctx.resume();
      start();
    }
  });

  return {
    settings,
    get context() {
      return ctx;
    },
    set(key, value) {
      settings[key] = value;
      save();
      if (key === 'enabled') {
        if (value) unlock();
        else if (ctx) {
          applyVolumes();
          stop();
          setTimeout(() => !settings.enabled && ctx.suspend(), 250);
          return;
        }
      }
      applyVolumes();
    },
    setScene(s) {
      Object.assign(scene, s);
    },
    sfx,
  };
}
