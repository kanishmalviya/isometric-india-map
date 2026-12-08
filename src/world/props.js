import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, toWorld } from '../geo.js';
import { biome, mountainField, outerMountainField } from './biome.js';
import { NEIGHBOUR_HEIGHT } from './terrain.js';

export function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) {
    arr[i] = c.r;
    arr[i + 1] = c.g;
    arr[i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function snowPeakGeometry() {
  const body = new THREE.ConeGeometry(1, 1, 6, 1);
  body.translate(0, 0.5, 0);
  const cap = new THREE.ConeGeometry(0.45, 0.45, 6, 1);
  cap.translate(0, 0.78, 0);
  return mergeGeometries([colored(body, '#8f8a80'), colored(cap, '#ffffff')]);
}

function twinPeakGeometry() {
  const a = new THREE.ConeGeometry(1, 1, 6, 1);
  a.translate(0, 0.5, 0);
  const aCap = new THREE.ConeGeometry(0.45, 0.45, 6, 1);
  aCap.translate(0, 0.78, 0);
  const b = new THREE.ConeGeometry(0.75, 0.72, 6, 1);
  b.translate(0.62, 0.36, 0.2);
  const bCap = new THREE.ConeGeometry(0.3, 0.29, 6, 1);
  bCap.translate(0.62, 0.58, 0.2);
  return mergeGeometries([
    colored(a, '#8f8a80'),
    colored(aCap, '#ffffff'),
    colored(b, '#857f74'),
    colored(bCap, '#f4f8ff'),
  ]);
}

function rockPeakGeometry() {
  const body = new THREE.ConeGeometry(1, 1, 5, 1);
  body.translate(0, 0.5, 0);
  const top = new THREE.ConeGeometry(0.4, 0.4, 5, 1);
  top.translate(0, 0.8, 0);
  return mergeGeometries([colored(body, '#9a8a70'), colored(top, '#b5a587')]);
}

function hillGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 0);
  g.scale(1, 0.6, 1);
  return colored(g, '#7d9a52');
}

function pineGeometry() {
  const trunk = new THREE.CylinderGeometry(0.05, 0.07, 0.2, 5);
  trunk.translate(0, 0.1, 0);
  const a = new THREE.ConeGeometry(0.24, 0.36, 6);
  a.translate(0, 0.33, 0);
  const b = new THREE.ConeGeometry(0.18, 0.3, 6);
  b.translate(0, 0.52, 0);
  return mergeGeometries([colored(trunk, '#7a4b25'), colored(a, '#2f7d32'), colored(b, '#3c9440')]);
}

function broadleafGeometry() {
  const trunk = new THREE.CylinderGeometry(0.05, 0.07, 0.24, 5);
  trunk.translate(0, 0.12, 0);
  const crown = new THREE.IcosahedronGeometry(0.25, 0);
  crown.translate(0, 0.42, 0);
  return mergeGeometries([colored(trunk, '#7a4b25'), colored(crown, '#4caf3c')]);
}

function palmGeometry() {
  const trunk = new THREE.CylinderGeometry(0.035, 0.05, 0.5, 5);
  trunk.translate(0, 0.25, 0);
  const leaves = new THREE.ConeGeometry(0.3, 0.12, 5);
  leaves.translate(0, 0.52, 0);
  return mergeGeometries([colored(trunk, '#8d6236'), colored(leaves, '#5cbf3a')]);
}

function cactusGeometry() {
  const a = new THREE.CylinderGeometry(0.06, 0.06, 0.32, 6);
  a.translate(0, 0.16, 0);
  const b = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 5);
  b.translate(0.09, 0.2, 0);
  return mergeGeometries([colored(a, '#6f9e3a'), colored(b, '#6f9e3a')]);
}

class Scatter {
  constructor(geo, mat, max) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.count = 0;
    this.max = max;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.c = new THREE.Color();
  }
  add(x, y, z, sx, sy, rot, tint) {
    if (this.count >= this.max) return;
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sx));
    this.mesh.setMatrixAt(this.count, this.m);
    this.mesh.setColorAt(this.count, this.c.setScalar(tint));
    this.count++;
  }
  done() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
    return this.mesh;
  }
}

// Mountains and vegetation, avoiding the spots reserved for cities/landmarks. They are generated
// after the map first appears: `build()` works in short slices so frames keep flowing, then `show()`
// adds them to the scene and grows them out of the ground.
export function buildProps(scene, terrain, reserved) {
  const root = new THREE.Group();
  const mountains = new THREE.Group();
  // Far peaks are a zoomed-in detail; when zoomed out the relief shading carries the ranges.
  const farMountains = new THREE.Group();
  const trees = new THREE.Group();
  mountains.add(farMountains);
  root.add(mountains, trees);
  let lite = false;
  let grow = -1;

  function setLite(on) {
    lite = on;
    trees.traverse((o) => {
      if (o.isMesh) o.castShadow = !on;
    });
  }

  // Runs the generator in slices of about `sliceMs`, yielding to the browser in between.
  function build(sliceMs = 8) {
    const steps = generate(terrain, reserved, { mountains, farMountains, trees });
    return new Promise((resolve) => {
      const pump = () => {
        const end = performance.now() + sliceMs;
        while (performance.now() < end) {
          if (steps.next().done) {
            setLite(lite);
            resolve(root);
            return;
          }
        }
        setTimeout(pump, 0);
      };
      pump();
    });
  }

  function show() {
    scene.add(root);
    grow = 0;
  }

  function update(dt) {
    if (grow < 0 || grow >= 1) return;
    grow = Math.min(1, grow + dt / 0.8);
    const s = Math.max(0.01, grow * grow * (3 - 2 * grow));
    mountains.scale.y = trees.scale.y = s;
  }
  mountains.scale.y = trees.scale.y = 0.01;

  return { root, mountains, trees, farMountains, build, show, update, setLite };
}

function* generate(terrain, reserved, { mountains, farMountains, trees }) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const r = rng(2024);
  const nearReserved = (lon, lat, d) => reserved.some(([a, b]) => Math.abs(a - lon) < d && Math.abs(b - lat) < d);

  const snowPeaks = new Scatter(snowPeakGeometry(), mat, 4000);
  const twinPeaks = new Scatter(twinPeakGeometry(), mat, 1500);
  const rockPeaks = new Scatter(rockPeakGeometry(), mat, 3000);
  const hills = new Scatter(hillGeometry(), mat, 5000);

  // Nepal and Bhutan sit inside the Himalaya, so the range stays continuous there.
  const HOME_NEIGHBOURS = new Set(['Nepal', 'Bhutan']);
  const isHome = (lon, lat) =>
    !!terrain.stateIndex.find(lon, lat) || HOME_NEIGHBOURS.has(terrain.neighbourIndex.find(lon, lat));
  // On other neighbour land, mountains fade out within ~0.9° of the border.
  const FADE = 0.9;
  const borderFade = (lon, lat) => {
    for (let rad = 0.15; rad < FADE; rad += 0.15) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        if (isHome(lon + Math.cos(ang) * rad, lat + Math.sin(ang) * rad)) return 1 - rad / FADE;
      }
    }
    return 0;
  };

  // Collect candidates, then place the biggest first so smaller peaks fill around them.
  const mr = rng(77);
  const cands = [];
  const step = 0.13;
  for (let lat = 6; lat < 37.2; lat += step) {
    for (let lon = 67.5; lon < 98; lon += step) {
      const jl = lon + (mr() - 0.5) * step,
        jt = lat + (mr() - 0.5) * step;
      let { strength, crest, high } = mountainField(jl, jt);
      if (strength < 0.1) continue;
      const state = terrain.stateIndex.find(jl, jt);
      const neighbour = !state && terrain.neighbourIndex.find(jl, jt);
      if (!state && !neighbour) continue;
      if (state && nearReserved(jl, jt, 0.45)) continue;
      if (!state && !HOME_NEIGHBOURS.has(neighbour)) {
        const f = borderFade(jl, jt);
        if (f <= 0) continue;
        strength *= f * f;
        crest *= 0.4 + 0.6 * f;
      }
      if (mr() > strength * 1.1) continue;
      const kind = high > 0.6 ? 'snow' : high > 0.35 ? 'rock' : 'hill';
      let s;
      if (kind === 'snow') s = 1.1 + crest * crest * 2.0 + mr() * 0.4;
      else if (kind === 'rock') s = 0.9 + crest * 1.1 + mr() * 0.3;
      else s = 0.6 + crest * 0.9 + mr() * 0.3;
      const [x, z] = toWorld(jl, jt);
      cands.push({ x, z, s, kind, base: state ? state.height : 0.5 });
    }
    yield;
  }
  cands.sort((a, b) => b.s - a.s);
  yield;

  // Spatial hash keeps peaks from stacking on top of each other.
  const CELL = 4;
  const grid = new Map();
  const key = (i, j) => i * 100003 + j;
  const fits = (c) => {
    const ci = Math.floor(c.x / CELL),
      cj = Math.floor(c.z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        for (const o of grid.get(key(i, j)) || []) {
          if (Math.hypot(o.x - c.x, o.z - c.z) < 0.62 * (o.s + c.s)) return false;
        }
      }
    }
    return true;
  };
  for (const c of cands) {
    if (!fits(c)) continue;
    const k = key(Math.floor(c.x / CELL), Math.floor(c.z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(c);
    const rot = mr() * 6,
      tint = 0.85 + mr() * 0.2,
      y = c.base - 0.05;
    if (c.kind === 'snow') {
      const target = c.s > 2.2 && mr() < 0.35 ? twinPeaks : snowPeaks;
      target.add(c.x, y, c.z, c.s * 0.9, c.s * (1.3 + mr() * 0.5), rot, tint);
    } else if (c.kind === 'rock') {
      rockPeaks.add(c.x, y, c.z, c.s * 0.9, c.s * (1.0 + mr() * 0.4), rot, tint);
    } else {
      hills.add(c.x, c.base, c.z, c.s, c.s * (0.8 + mr() * 0.4), rot, 0.85 + mr() * 0.25);
    }
  }

  // Distant neighbour land (beyond the border fade): smaller, sparser, hazier peaks so ranges
  // carry on past the border instead of stopping dead. Own RNG keeps India's layout unchanged.
  const farMat = mat.clone();
  farMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(0.95, 0.97, 1.04), 0.5) * 0.92;`,
    );
  };
  const farSnow = new Scatter(snowPeakGeometry(), farMat, 2500);
  const farRock = new Scatter(rockPeakGeometry(), farMat, 2500);
  const farHills = new Scatter(hillGeometry(), farMat, 3000);
  const fr = rng(4242);
  const far = [];
  const inFirstPass = (lon, lat) => lat >= 6 && lat < 37.2 && lon >= 67.5 && lon < 98;
  for (let lat = 5.5; lat < 40.5; lat += step) {
    for (let lon = 60.5; lon < 103.5; lon += step) {
      const jl = lon + (fr() - 0.5) * step,
        jt = lat + (fr() - 0.5) * step;
      const a = mountainField(jl, jt),
        b = outerMountainField(jl, jt);
      const { strength, crest, high } = a.strength >= b.strength ? a : b;
      if (strength < 0.22 || fr() > strength * 0.5) continue;
      const neighbour = terrain.neighbourIndex.find(jl, jt);
      if (!neighbour || HOME_NEIGHBOURS.has(neighbour) || terrain.stateIndex.find(jl, jt)) continue;
      if (inFirstPass(jl, jt) && borderFade(jl, jt) > 0) continue;
      const kind = high > 0.6 ? 'snow' : high > 0.35 ? 'rock' : 'hill';
      const s =
        (kind === 'snow' ? 1.0 + crest * crest * 1.4 : kind === 'rock' ? 0.85 + crest * 0.9 : 0.6 + crest * 0.8) +
        fr() * 0.3;
      const [x, z] = toWorld(jl, jt);
      far.push({ x, z, s, kind });
    }
    yield;
  }
  far.sort((a, b) => b.s - a.s);
  yield;
  for (const c of far) {
    if (!fits(c)) continue;
    const k = key(Math.floor(c.x / CELL), Math.floor(c.z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(c);
    const rot = fr() * 6,
      tint = 0.85 + fr() * 0.2,
      y = NEIGHBOUR_HEIGHT - 0.05;
    if (c.kind === 'snow') farSnow.add(c.x, y, c.z, c.s * 0.9, c.s * (1.2 + fr() * 0.4), rot, tint);
    else if (c.kind === 'rock') farRock.add(c.x, y, c.z, c.s * 0.9, c.s * (0.95 + fr() * 0.35), rot, tint);
    else farHills.add(c.x, NEIGHBOUR_HEIGHT, c.z, c.s, c.s * (0.75 + fr() * 0.35), rot, tint);
  }

  const pine = new Scatter(pineGeometry(), mat, 9000);
  const broad = new Scatter(broadleafGeometry(), mat, 9000);
  const palm = new Scatter(palmGeometry(), mat, 3000);
  const cactus = new Scatter(cactusGeometry(), mat, 1500);
  const tstep = 0.13;
  for (let lat = 6; lat < 37.2; lat += tstep) {
    for (let lon = 67.5; lon < 98; lon += tstep) {
      const jl = lon + (r() - 0.5) * tstep,
        jt = lat + (r() - 0.5) * tstep;
      const state = terrain.stateIndex.find(jl, jt);
      if (!state || nearReserved(jl, jt, 0.3)) continue;
      const b = biome(jl, jt);
      if (b.snow > 0.4 || b.salt > 0.3 || b.ladakh > 0.5) continue;
      if (mountainField(jl, jt).strength > 0.5) continue;
      const [x, z] = toWorld(jl, jt);
      const y = state.height;
      const s = 0.9 + r() * 0.5;
      const tint = 0.85 + r() * 0.25;
      if (b.desert > 0.5) {
        if (r() < 0.05) cactus.add(x, y, z, s, s, r() * 6, tint);
        continue;
      }
      const p = 0.03 + b.forest * 0.6 + b.himForest * 0.3 - b.dry * 0.02;
      if (r() > p) continue;
      const coastal = jt < 21 && (jl < 76.5 || jl > 79.8) && jl < 87;
      if (b.himForest > 0.3 || state.height >= 2.4) pine.add(x, y, z, s, s, r() * 6, tint);
      else if (coastal && r() < 0.45) palm.add(x, y, z, s, s, r() * 6, tint);
      else broad.add(x, y, z, s, s, r() * 6, tint);
    }
    yield;
  }

  farMountains.add(farSnow.done(), farRock.done(), farHills.done());
  mountains.add(snowPeaks.done(), twinPeaks.done(), rockPeaks.done(), hills.done());
  trees.add(pine.done(), broad.done(), palm.done(), cactus.done());
}
