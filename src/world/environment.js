import * as THREE from 'three';
import { rng, toWorld } from '../geo.js';

export const SEASONS = {
  summer: { gold: 0.45, lush: 0, snow: 0.25, rain: 0, snowfall: 0, haze: 1, cover: 10, grey: 0 },
  monsoon: { gold: 0, lush: 1, snow: 0.2, rain: 1, snowfall: 0, haze: 0, cover: 34, grey: 1 },
  autumn: { gold: 0.85, lush: 0.3, snow: 0.45, rain: 0, snowfall: 0.25, haze: 0.3, cover: 18, grey: 0 },
  winter: { gold: 0.15, lush: 0.15, snow: 1, rain: 0, snowfall: 1, haze: 0.15, cover: 14, grey: 0.2 },
};

const C = (hex) => new THREE.Color(hex);
const DAY_BG = C(0x1f6fa8),
  NIGHT_BG = C(0x0b1a33),
  DUSK_BG = C(0x6a5a8a);
const SKY_DAY = C(0xdff2ff),
  SKY_NIGHT = C(0x5468a8),
  SKY_DUSK = C(0xffc49a);
const GROUND_DAY = C(0x6b5a3a),
  GROUND_NIGHT = C(0x1c1a30);
const SUN_HIGH = C(0xfff1d6),
  SUN_LOW = C(0xff9a50),
  MOON = C(0x9fb4ff);

function glowMaterial(shared, uniforms, frag) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; varying vec3 vCol; varying float vSeed;
      void main() {
        vUv = uv;
        vCol = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #endif
        vSeed = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.11;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: frag,
  });
}

export function buildEnvironment({ scene, sun, hemi, terrain, places }) {
  const shared = terrain.shared;
  const r = rng(909);
  const env = {
    hour: 5,
    season: 'winter',
    auto: false,
    weather: true,
    lights: true,
    sunDir: new THREE.Vector3(),
    night: 0,
    onHour: null,
    lite: false,
  };
  const cur = { ...SEASONS.winter };
  let sweep = { from: 5, to: 10, t: 0, dur: 6 }; // sunrise sweep when the map opens

  // ---------- city lights ----------
  const lightSpots = [];
  const TIER_R = { national: 6, capital: 4, major: 3 };
  for (const c of places.CITIES) lightSpots.push([c.lon + (c.dx ?? 0), c.lat + (c.dy ?? 0), TIER_R[c.tier] ?? 3]);
  for (let tries = 0; lightSpots.length < places.CITIES.length + 320 && tries < 20000; tries++) {
    const lon = 68 + r() * 29,
      lat = 7 + r() * 28;
    const s = terrain.stateIndex.find(lon, lat);
    if (!s || (s.height >= 2.4 && r() < 0.8)) continue;
    lightSpots.push([lon, lat, 0.7 + r() * 1.1]);
  }
  const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const cityLightMat = glowMaterial(
    shared,
    { uNight: shared.uNight },
    `uniform float uTime; uniform float uNight; varying vec2 vUv; varying vec3 vCol; varying float vSeed;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float core = exp(-d * d * 9.0), halo = exp(-d * d * 3.0) * 0.45;
      float tw = 0.85 + 0.15 * sin(uTime * 3.0 + vSeed * 13.0);
      float a = (core + halo) * tw * uNight * (1.0 - smoothstep(0.85, 1.0, d));
      gl_FragColor = vec4(vCol * a, a);
    }`,
  );
  const cityLights = new THREE.InstancedMesh(quad, cityLightMat, lightSpots.length);
  const dummy = new THREE.Object3D();
  lightSpots.forEach(([lon, lat, rad], i) => {
    const [x, z] = toWorld(lon, lat);
    dummy.position.set(x, terrain.heightAt(lon, lat) + 0.12, z);
    dummy.scale.setScalar(rad);
    dummy.updateMatrix();
    cityLights.setMatrixAt(i, dummy.matrix);
    cityLights.setColorAt(i, C(r() < 0.8 ? 0xffc35a : 0xfff0b0));
  });
  cityLights.renderOrder = 6;
  cityLights.frustumCulled = false;
  scene.add(cityLights);

  // ---------- rain (monsoon) ----------
  const RAIN = 2200,
    RW = 120,
    RH = 45;
  const rainPos = new Float32Array(RAIN * 2 * 3),
    rainEnd = new Float32Array(RAIN * 2);
  for (let i = 0; i < RAIN; i++) {
    const x = (r() - 0.5) * RW,
      y = r() * RH,
      z = (r() - 0.5) * RW;
    rainPos.set([x, y, z, x, y, z], i * 6);
    rainEnd[i * 2 + 1] = 1;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(rainEnd, 1));
  const rainMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uAmount: { value: 0 }, uH: { value: RH } },
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float aEnd; uniform float uTime; uniform float uH; varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - uTime * 38.0, uH);
        p += aEnd * vec3(0.35, 1.4, 0.1);
        vA = aEnd;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uAmount; varying float vA;
      void main() { gl_FragColor = vec4(0.78, 0.86, 1.0, uAmount * (0.25 + vA * 0.45)); }`,
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 8;
  scene.add(rain);

  // ---------- Himalayan snowfall ----------
  const flakes = [];
  for (let tries = 0; flakes.length < 1800 && tries < 40000; tries++) {
    const lon = 72.5 + r() * 25,
      lat = 26.5 + r() * 10;
    const h = terrain.heightAt(lon, lat);
    if (h < 2.4) continue;
    const [x, z] = toWorld(lon, lat);
    flakes.push(x, h + r() * 12, z);
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(flakes, 3));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uAmount: { value: 0 }, uPx: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float uTime; uniform float uPx; varying float vSeed;
      void main() {
        vec3 p = position;
        vSeed = fract(p.x * 0.731 + p.z * 0.317);
        p.y = 2.4 + mod(p.y - uTime * (1.2 + vSeed), 12.0);
        p.x += sin(uTime * 0.8 + vSeed * 30.0) * 0.6;
        p.z += cos(uTime * 0.6 + vSeed * 20.0) * 0.4;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (2.0 + vSeed * 2.5) * uPx;
      }`,
    fragmentShader: `uniform float uAmount; varying float vSeed;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(1.0, 1.0, 1.0, uAmount * (1.0 - smoothstep(0.4, 1.0, d)) * 0.9);
      }`,
  });
  const snowfall = new THREE.Points(snowGeo, snowMat);
  snowfall.frustumCulled = false;
  snowfall.renderOrder = 8;
  scene.add(snowfall);

  // ---------- Thar desert haze ----------
  const hazeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uAmount: { value: 0 }, uNight: shared.uNight },
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; varying vec3 vW;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform float uAmount; uniform float uNight; varying vec2 vUv; varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float n = noise(vW.xz * 0.08 + vec2(uTime * 0.15, uTime * 0.04)) * 0.6 + noise(vW.xz * 0.2 - vec2(uTime * 0.3, 0.0)) * 0.4;
        float a = (1.0 - smoothstep(0.3, 1.0, d)) * (0.35 + n * 0.65) * uAmount * 0.55 * (1.0 - uNight * 0.6);
        gl_FragColor = vec4(mix(vec3(0.96, 0.82, 0.55), vec3(0.5, 0.45, 0.5), uNight), a);
      }`,
  });
  const haze = new THREE.Group();
  for (const [lon, lat, s] of [
    [71, 27, 42],
    [73.5, 26.2, 36],
    [70.2, 25.3, 30],
    [72.6, 28.4, 34],
    [74.8, 27.6, 26],
  ]) {
    const [x, z] = toWorld(lon, lat);
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.8).rotateX(-Math.PI / 2), hazeMat);
      m.position.set(x, 2.2 + k * 1.6, z);
      m.renderOrder = 7;
      haze.add(m);
    }
  }
  scene.add(haze);

  // ---------- controls ----------
  const mix = (a, b, t) => a + (b - a) * t;
  const tmpC = new THREE.Color();

  function setHour(h, fromUser = true) {
    env.hour = ((h % 24) + 24) % 24;
    if (fromUser) sweep = null;
  }

  function update(_t, dt, { target, vw, pixelRatio = 1 }) {
    if (sweep) {
      sweep.t += dt;
      const k = Math.min(1, sweep.t / sweep.dur);
      env.hour = mix(sweep.from, sweep.to, k * k * (3 - 2 * k));
      if (k >= 1) sweep = null;
    } else if (env.auto) env.hour = (env.hour + dt * (24 / 90)) % 24;
    env.onHour?.(env.hour);

    // Sun path: rises in the east (+x), arcs over the south (+z), sets in the west.
    const th = ((env.hour - 6) / 12) * Math.PI;
    const elev = Math.sin(th);
    const night = 1 - THREE.MathUtils.smoothstep(elev, -0.1, 0.15);
    const dusk = Math.max(0, 1 - Math.abs(elev) / 0.35) * (1 - night * 0.5);
    env.night = night;
    shared.uNight.value = night;
    if (elev > -0.05) env.sunDir.set(Math.cos(th) * 0.95, Math.max(elev, 0.12) * 1.15, 0.5).normalize();
    else env.sunDir.set(-0.35, 1, 0.4).normalize(); // moonlight

    const day = THREE.MathUtils.smoothstep(elev, -0.05, 0.35);
    sun.color
      .copy(SUN_LOW)
      .lerp(SUN_HIGH, THREE.MathUtils.smoothstep(elev, 0.05, 0.5))
      .lerp(MOON, night);
    sun.intensity = mix(0.45, 2.1, day) * (1 - cur.grey * 0.25);
    hemi.intensity = mix(0.75, 1.55, day) * (1 - cur.grey * 0.12);
    hemi.color
      .copy(SKY_DAY)
      .lerp(SKY_DUSK, dusk * 0.6)
      .lerp(SKY_NIGHT, night);
    hemi.groundColor.copy(GROUND_DAY).lerp(GROUND_NIGHT, night);
    scene.background
      .copy(DAY_BG)
      .lerp(DUSK_BG, dusk * 0.5)
      .lerp(NIGHT_BG, night);

    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(env.sunDir, 400);

    // Seasons blend smoothly towards the chosen preset.
    const goal = SEASONS[env.season];
    const k = 1 - Math.exp(-dt * 1.8);
    for (const key in cur) cur[key] = mix(cur[key], goal[key], k);
    shared.uGold.value = cur.gold;
    shared.uLush.value = cur.lush;
    shared.uSnow.value = cur.snow;

    const w = env.weather ? 1 : 0;
    rainMat.uniforms.uAmount.value = cur.rain * w;
    rain.visible = cur.rain * w > 0.02;
    rain.position.set(target.x, 0, target.z);
    const rs = Math.max(0.5, vw / 100);
    rain.scale.set(rs, rs, rs);
    snowMat.uniforms.uAmount.value = cur.snowfall * w;
    snowMat.uniforms.uPx.value = pixelRatio * THREE.MathUtils.clamp(90 / vw, 0.6, 2.2);
    snowfall.visible = cur.snowfall * w > 0.02;
    hazeMat.uniforms.uAmount.value = cur.haze * w;
    haze.visible = !env.lite && cur.haze * w > 0.02;

    const clouds = terrain.clouds;
    const cover = Math.round(env.weather ? cur.cover : 14);
    clouds.setCover(env.lite ? Math.min(cover, 8) : cover);
    clouds.mat.color.copy(tmpC.set(0xffffff).lerp(C(0x9aa3ae), cur.grey * w)).multiplyScalar(1 - night * 0.55);
    clouds.mat.emissiveIntensity = 0.35 * (1 - night * 0.85);
    cityLights.visible = env.lights && night > 0.01;
  }

  return {
    env,
    cityLights,
    rain,
    snowfall,
    haze,
    current: cur,
    setHour,
    setSeason(s) {
      if (SEASONS[s]) env.season = s;
    },
    setAuto(on) {
      env.auto = on;
      if (on) sweep = null;
    },
    setWeather(on) {
      env.weather = on;
    },
    setLite(on) {
      env.lite = on;
      rainGeo.setDrawRange(0, on ? Math.floor(rainGeo.attributes.position.count / 4) * 2 : Infinity);
      snowGeo.setDrawRange(0, on ? Math.floor(snowGeo.attributes.position.count / 3) : Infinity);
    },
    update,
  };
}
