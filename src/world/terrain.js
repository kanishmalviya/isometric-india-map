import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { linesOf, polygonsOf, RegionIndex, rng, toLonLat, toWorld } from '../geo.js';
import { mountainField, outerMountainField, paintBiome } from './biome.js';
import { PathWalker, ribbonGeometry } from './ribbon.js';

const RIVER_NAMES = {
  Ganges: 'Ganga',
  Brahmaputra: 'Brahmaputra',
  Godävari: 'Godavari',
  Narmada: 'Narmada',
  Krishna: 'Krishna',
  Cauvery: 'Kaveri',
  'Mahäna Nadï': 'Mahanadi',
  Yamuna: 'Yamuna',
  Indus: 'Indus',
  Tapi: 'Tapi',
  Chambal: 'Chambal',
  Sutlej: 'Sutlej',
  Son: 'Son',
  Tungabhadra: 'Tungabhadra',
  Ghäghara: 'Ghaghara',
  Gandak: 'Gandak',
  Tista: 'Teesta',
  Mahi: 'Mahi',
  Penner: 'Penna',
  Betwa: 'Betwa',
  Jhelum: 'Jhelum',
  Chenab: 'Chenab',
  Beas: 'Beas',
  Ravi: 'Ravi',
};

function makeRiverMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uNight: shared.uNight },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uNight; varying vec2 vUv;
      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        vec3 c = mix(vec3(0.24, 0.74, 1.0), vec3(0.12, 0.5, 0.86), smoothstep(0.55, 1.0, across));
        float w = sin(vUv.x * 2.2 - uTime * 2.6 + sin(vUv.y * 6.0 + vUv.x * 0.7) * 0.9);
        float w2 = sin(vUv.x * 5.3 - uTime * 4.1 + vUv.y * 3.0);
        float streak = smoothstep(0.82, 1.0, w) * (1.0 - smoothstep(0.35, 0.7, across));
        c += vec3(0.55, 0.6, 0.55) * streak * 0.6 + vec3(0.12) * smoothstep(0.85, 1.0, w2);
        c = mix(c, c * vec3(0.25, 0.32, 0.55), uNight * 0.8);
        gl_FragColor = vec4(c, 1.0);
      }`,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

// Plateau heights give the "raised game board" look and hint at real relief.
const STATE_HEIGHT = {
  Ladakh: 3.2,
  'Jammu & Kashmir': 2.6,
  'Himachal Pradesh': 2.6,
  Sikkim: 2.6,
  Uttarakhand: 2.4,
  'Arunachal Pradesh': 2.4,
  Nagaland: 1.8,
  Manipur: 1.8,
  Meghalaya: 1.7,
  Mizoram: 1.7,
  Tripura: 1.4,
  Assam: 1.25,
  'Madhya Pradesh': 1.55,
  Chhattisgarh: 1.55,
  Jharkhand: 1.5,
  Karnataka: 1.5,
  Maharashtra: 1.45,
  Telangana: 1.45,
  'Andhra Pradesh': 1.3,
  Odisha: 1.35,
  Kerala: 1.3,
  Goa: 1.3,
  'Tamil Nadu': 1.25,
  Rajasthan: 1.3,
  Gujarat: 1.15,
  Punjab: 1.05,
  Haryana: 1.1,
  Delhi: 1.15,
  Chandigarh: 1.15,
  'Uttar Pradesh': 1.05,
  Bihar: 1.0,
  'West Bengal': 1.0,
  Puducherry: 1.05,
  'Dadra and Nagar Haveli and Daman and Diu': 1.1,
  'Andaman & Nicobar': 0.9,
  Lakshadweep: 0.8,
};
export const NEIGHBOUR_HEIGHT = 0.5;
const BASE = -1; // plateaus extend below the water line

const TINTS = ['#ffffff', '#f3ffe9', '#fff9e6', '#eefaf6', '#fff3ea', '#f6ffe0'];

// World-space rectangle covered by the biome texture.
export function biomeBounds() {
  const [minX, minZ] = toWorld(67.5, 37.5);
  const [maxX, maxZ] = toWorld(98, 6);
  return { minX, maxX, minZ, maxZ };
}

export const BIOME_SIZE = 768;

// Paints the ground colours in a worker, so it overlaps the map download and the rest of the build. The
// colours do not depend on the map data. Falls back to painting on this thread where workers are unavailable.
export function paintBiomeAsync(bounds = biomeBounds(), size = BIOME_SIZE) {
  const here = () => paintBiome(bounds, size);
  if (typeof Worker === 'undefined') return Promise.resolve(here());
  return new Promise((resolve) => {
    let worker;
    try {
      worker = new Worker(new URL('./biome.worker.js', import.meta.url), { type: 'module' });
    } catch {
      resolve(here());
      return;
    }
    const done = (pixels) => {
      worker.terminate();
      resolve(pixels);
    };
    worker.onmessage = (e) => done(e.data);
    worker.onerror = () => done(here());
    worker.postMessage({ bounds, size });
  });
}

function cleanRing(ring) {
  const out = [];
  for (const p of ring) {
    const q = out[out.length - 1];
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
  }
  const a = out[0],
    b = out[out.length - 1];
  if (out.length > 1 && a[0] === b[0] && a[1] === b[1]) out.pop();
  return out;
}

function shapesFromPolys(polys) {
  const v = ([lon, lat]) => {
    const [x, z] = toWorld(lon, lat);
    return new THREE.Vector2(x, -z);
  };
  const shapes = [];
  for (const poly of polys) {
    const outer = cleanRing(poly[0]);
    if (outer.length < 3) continue;
    const shape = new THREE.Shape(outer.map(v));
    for (let h = 1; h < poly.length; h++) {
      const hole = cleanRing(poly[h]);
      if (hole.length >= 3) shape.holes.push(new THREE.Path(hole.map(v)));
    }
    shapes.push(shape);
  }
  return shapes;
}

function extrude(polys, height) {
  const geo = new THREE.ExtrudeGeometry(shapesFromPolys(polys), {
    depth: height - BASE,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, BASE, 0);
  return geo;
}

// Finds the region a ray first hits, treating each region as a column from the ground to `region.height`,
// without raycasting its triangles. The ray is sampled at every column top, highest first; the first sample
// inside a column is refined by bisection, so hits on walls between two tops stay accurate.
export function createRayPicker(index, regions) {
  // Sea level is a sample too, so the coastal walls below the lowest top can be hit. Extra samples keep gaps
  // small, so a ray can't pass through a small region's wall between two samples.
  const tops = [...new Set([0, ...regions.map((r) => r.height)])].sort((a, b) => b - a);
  const levels = [tops[0]];
  for (let k = 1; k < tops.length; k++) {
    const n = Math.ceil((tops[k - 1] - tops[k]) / 0.1);
    for (let i = 1; i < n; i++) levels.push(tops[k - 1] + ((tops[k] - tops[k - 1]) * i) / n);
    levels.push(tops[k]);
  }
  let ray;
  const regionAt = (y) => {
    const t = (y - ray.origin.y) / ray.direction.y;
    if (t < 0) return null;
    const [lon, lat] = toLonLat(ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t);
    const r = index.find(lon, lat);
    return r && r.height >= y ? r : null;
  };
  return (r) => {
    if (Math.abs(r.direction.y) < 1e-9) return null;
    ray = r;
    for (let k = 0; k < levels.length; k++) {
      let hit = regionAt(levels[k]);
      if (!hit) continue;
      if (k > 0) {
        let lo = levels[k];
        let hi = levels[k - 1];
        for (let i = 0; i < 10; i++) {
          const mid = (lo + hi) / 2;
          const m = regionAt(mid);
          if (m) {
            hit = m;
            lo = mid;
          } else hi = mid;
        }
      }
      return hit;
    }
    return null;
  };
}

// Joins extruded shapes into one geometry with every cap first and every wall second, so the whole set draws
// with two calls. `extra` holds per-shape values written to every vertex as attributes, e.g. { aTop: 1.4 }.
export function mergeExtruded(items) {
  const ranges = [[], []];
  let total = 0;
  for (const it of items) {
    for (const g of it.geo.groups) {
      ranges[g.materialIndex].push([it, g.start, g.count]);
      total += g.count;
    }
  }
  const out = new THREE.BufferGeometry();
  const first = items[0];
  const attrs = {};
  for (const [name, a] of Object.entries(first.geo.attributes)) attrs[name] = new Float32Array(total * a.itemSize);
  for (const [name, val] of Object.entries(first.extra ?? {}))
    attrs[name] = new Float32Array(total * (val.length ?? 1));
  let v = 0;
  for (let m = 0; m < 2; m++) {
    const start = v;
    for (const [it, from, count] of ranges[m]) {
      for (const [name, a] of Object.entries(it.geo.attributes)) {
        attrs[name].set(a.array.subarray(from * a.itemSize, (from + count) * a.itemSize), v * a.itemSize);
      }
      for (const [name, val] of Object.entries(it.extra ?? {})) {
        const vals = val.length ? val : [val];
        for (let i = 0; i < count; i++) attrs[name].set(vals, (v + i) * vals.length);
      }
      v += count;
    }
    out.addGroup(start, v - start, m);
  }
  for (const [name, arr] of Object.entries(attrs)) {
    const size = first.geo.attributes[name]?.itemSize ?? first.extra[name].length ?? 1;
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  for (const it of items) it.geo.dispose();
  return out;
}

const WPOS_VERT = (vs) =>
  'varying vec3 vWPos;\n' +
  vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');

// One material for every state top. Each vertex carries its state's tint and index (aTint, aState);
// uHover/uSelect hold the index of the highlighted state, or -1.
function makeTopMaterial(map, shared) {
  const mat = new THREE.MeshLambertMaterial({ map });
  const u = {
    uHover: { value: -1 },
    uSelect: { value: -1 },
    uTime: shared.uTime,
    uGold: shared.uGold,
    uLush: shared.uLush,
    uSnow: shared.uSnow,
  };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      'attribute vec3 aTint;\nattribute float aState;\nvarying vec3 vTint;\nvarying float vState;\n' +
      WPOS_VERT(sh.vertexShader).replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTint = aTint;\nvState = aState;',
      );
    sh.fragmentShader =
      'varying vec3 vTint;\nvarying float vState;\nvarying vec3 vWPos;\nuniform float uHover;\nuniform float uSelect;\nuniform float uTime;\nuniform float uGold;\nuniform float uLush;\nuniform float uSnow;\n' +
      sh.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          diffuseColor.rgb *= vTint;
          {
            vec2 g = floor(vWPos.xz * 0.8);
            float chk = mod(g.x + g.y, 2.0);
            float fw = fwidth(vWPos.x);
            diffuseColor.rgb *= 1.0 - 0.06 * chk * (1.0 - smoothstep(0.1, 0.45, fw));
            // Seasons: green fields turn golden (harvest) or deep green (monsoon).
            vec3 c = diffuseColor.rgb;
            float green = clamp((c.g - max(c.r, c.b)) * 5.0, 0.0, 1.0);
            float lum = dot(c, vec3(0.3, 0.59, 0.11));
            c = mix(c, vec3(0.95, 0.74, 0.3) * (lum * 1.5 + 0.08), uGold * green * 0.75);
            c = mix(c, c * vec3(0.72, 1.12, 0.78), uLush * green);
            c = mix(c, c * vec3(0.92, 1.05, 0.88), uLush * (1.0 - green) * 0.6);
            float sn = sin(vWPos.x * 1.3 + sin(vWPos.z * 0.9) * 2.0) * 0.08;
            float snow = uSnow * smoothstep(2.15 + sn, 2.3 + sn, vWPos.y);
            diffuseColor.rgb = mix(c, vec3(0.93, 0.96, 1.0), snow * 0.85);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            float hov = 1.0 - step(0.5, abs(vState - uHover));
            float sel = 1.0 - step(0.5, abs(vState - uSelect));
            totalEmissiveRadiance += vec3(1.0, 0.85, 0.45) * (0.13 * hov + (0.12 + 0.06 * sin(uTime * 3.0)) * sel);
          }`,
        );
  };
  return mat;
}

// One material for every state wall; aTop is the height of the state the vertex belongs to.
function makeSideMaterial(shared) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const u = { uBiome: shared.uBiome, uBounds: shared.uBounds };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      'attribute float aTop;\nvarying float vTop;\n' +
      WPOS_VERT(sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\nvTop = aTop;');
    sh.fragmentShader =
      'varying float vTop;\nvarying vec3 vWPos;\nuniform sampler2D uBiome;\nuniform vec4 uBounds;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `{
          float y = vWPos.y;
          float wob = 0.06 * sin(vWPos.x * 1.7 + vWPos.z * 1.3);
          float band = step(0.5, fract(y * 2.2 + wob + 0.3));
          vec3 dirt = mix(vec3(0.62, 0.40, 0.22), vec3(0.52, 0.33, 0.18), band);
          dirt = mix(dirt, vec3(0.45, 0.42, 0.38), smoothstep(0.4, -0.6, y));
          vec2 buv = vec2((vWPos.x - uBounds.x) / (uBounds.z - uBounds.x), 1.0 - (vWPos.z - uBounds.y) / (uBounds.w - uBounds.y));
          vec3 lipC = texture2D(uBiome, clamp(buv, 0.0, 1.0)).rgb * 0.82;
          float lip = smoothstep(vTop - 0.2 + wob, vTop - 0.16 + wob, y);
          vec3 c = mix(pow(dirt, vec3(2.2)), lipC, lip);
          c *= mix(0.5, 1.0, smoothstep(-0.7, 0.3, y));
          diffuseColor.rgb *= c;
        }`,
      );
  };
  return mat;
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length);
  const pass = (a, b, horiz) => {
    const n = horiz ? w : h,
      m = horiz ? h : w;
    for (let j = 0; j < m; j++) {
      let sum = 0;
      const idx = (i) => (horiz ? j * w + i : i * w + j);
      for (let i = -r; i <= r; i++) sum += a[idx(Math.min(n - 1, Math.max(0, i)))];
      for (let i = 0; i < n; i++) {
        b[idx(i)] = sum / (2 * r + 1);
        sum += a[idx(Math.min(n - 1, i + r + 1))] - a[idx(Math.max(0, i - r))];
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(src, tmp, true);
    pass(tmp, src, false);
  }
}

function makeLandMask(polyLists, bounds, size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fff';
  const px = (lon, lat) => {
    const [x, z] = toWorld(lon, lat);
    return [
      ((x - bounds.minX) / (bounds.maxX - bounds.minX)) * size,
      ((z - bounds.minZ) / (bounds.maxZ - bounds.minZ)) * size,
    ];
  };
  for (const polys of polyLists) {
    for (const poly of polys) {
      ctx.beginPath();
      for (const ring of poly) {
        ring.forEach(([lon, lat], i) => {
          const [x, y] = px(lon, lat);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
  }
  const img = ctx.getImageData(0, 0, size, size);
  const f = new Float32Array(size * size);
  for (let i = 0; i < f.length; i++) f[i] = img.data[i * 4] / 255;
  boxBlur(f, size, size, 7);
  for (let i = 0; i < f.length; i++) {
    const v = Math.min(255, f[i] * 255);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// Distance (world units) from the focus area - India plus the small neighbours it wraps around -
// baked into a texture: R = distance / FOCUS_RANGE, G = "open sea" weight (real ocean, as opposed
// to the gaps where countries outside the dataset would be). Drives the fog and the calm-down of
// far neighbour land.
const FOCUS_RANGE = 160;
const FOCUS_BOUNDS = { minX: -600, maxX: 600, minZ: -600, maxZ: 600 };
function makeFocusField(focusPolys, landPolys, size = 384) {
  const b = FOCUS_BOUNDS;
  const cell = (b.maxX - b.minX) / size;
  const raster = (polyLists) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    for (const polys of polyLists) {
      for (const poly of polys) {
        ctx.beginPath();
        for (const ring of poly) {
          ring.forEach(([lon, lat], i) => {
            const [x, z] = toWorld(lon, lat);
            const px = (x - b.minX) / cell,
              py = (z - b.minZ) / cell;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
    }
    const d = ctx.getImageData(0, 0, size, size).data;
    const out = new Float32Array(size * size);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
    return out;
  };

  // Two-pass chamfer distance transform (in cells).
  const inside = raster(focusPolys);
  const dist = new Float32Array(size * size);
  for (let i = 0; i < dist.length; i++) dist[i] = inside[i] > 0.5 ? 0 : 1e6;
  const D = Math.SQRT2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let v = dist[i];
      if (x > 0) v = Math.min(v, dist[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, dist[i - size] + 1);
        if (x > 0) v = Math.min(v, dist[i - size - 1] + D);
        if (x < size - 1) v = Math.min(v, dist[i - size + 1] + D);
      }
      dist[i] = v;
    }
  }
  for (let y = size - 1; y >= 0; y--) {
    for (let x = size - 1; x >= 0; x--) {
      const i = y * size + x;
      let v = dist[i];
      if (x < size - 1) v = Math.min(v, dist[i + 1] + 1);
      if (y < size - 1) {
        v = Math.min(v, dist[i + size] + 1);
        if (x < size - 1) v = Math.min(v, dist[i + size + 1] + D);
        if (x > 0) v = Math.min(v, dist[i + size - 1] + D);
      }
      dist[i] = v;
    }
  }
  for (let i = 0; i < dist.length; i++) dist[i] *= cell;

  // Real open ocean lies south of ~lat 22.5 between the Arabian Sea and the Andaman Sea; anything
  // else that isn't land is a gap in the data and must stay under cloud.
  const land = raster(landPolys);
  boxBlur(land, size, size, 3);
  const sea = new Float32Array(size * size);
  const sstep = (a, c, v) => THREE.MathUtils.smoothstep(v, a, c);
  for (let y = 0; y < size; y++) {
    const z = b.minZ + (y + 0.5) * cell;
    for (let x = 0; x < size; x++) {
      const wx = b.minX + (x + 0.5) * cell;
      const region = sstep(-5, 25, z) * (1 - sstep(118, 150, wx));
      sea[y * size + x] = (1 - Math.min(1, land[y * size + x])) * region;
    }
  }
  boxBlur(sea, size, size, 4);

  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.min(255, Math.round((dist[i] / FOCUS_RANGE) * 255));
    data[i * 4 + 1] = Math.round(Math.min(1, sea[i]) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return {
    tex,
    bounds: new THREE.Vector4(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ),
    // Distance from the focus area at a world point (nearest cell).
    distance(x, z) {
      const px = Math.floor((x - b.minX) / cell),
        py = Math.floor((z - b.minZ) / cell);
      if (px < 0 || py < 0 || px >= size || py >= size) return Infinity;
      return dist[py * size + px];
    },
  };
}

// Painted relief for the neighbour land: R = hillshade (0.5 flat), G = mountain height, B = snowy.
// Lets distant ranges read clearly at every zoom without thousands of tiny peak models.
function makeReliefTexture(w = 240, h = 210) {
  const [minX, minZ] = toWorld(60, 44.5);
  const [maxX, maxZ] = toWorld(108.5, 5);
  const hgt = new Float32Array(w * h),
    high = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const z = minZ + ((y + 0.5) / h) * (maxZ - minZ);
    for (let x = 0; x < w; x++) {
      const wx = minX + ((x + 0.5) / w) * (maxX - minX);
      const [lon, lat] = toLonLat(wx, z);
      const a = mountainField(lon, lat),
        o = outerMountainField(lon, lat);
      const pick = a.crest >= o.crest ? a : o;
      hgt[y * w + x] = pick.crest * (0.55 + 0.45 * Math.min(1, pick.strength / Math.max(0.01, pick.crest)));
      high[y * w + x] = pick.high;
    }
  }
  boxBlur(hgt, w, h, 1);
  boxBlur(high, w, h, 1);
  const data = new Uint8Array(w * h * 4);
  const at = (x, y) => hgt[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Light from the north-west, as on the India terrain.
      const dx = at(x + 1, y) - at(x - 1, y),
        dy = at(x, y + 1) - at(x, y - 1);
      const shade = THREE.MathUtils.clamp(0.5 + (dx + dy) * 2.5, 0, 1);
      const i = (y * w + x) * 4;
      data[i] = Math.round(shade * 255);
      data[i + 1] = Math.round(Math.min(1, hgt[y * w + x]) * 255);
      data[i + 2] = Math.round(Math.min(1, high[y * w + x]) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return { tex, bounds: new THREE.Vector4(minX, minZ, maxX - minX, maxZ - minZ) };
}

function makeOcean(maskTex, mb, shared) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMask: { value: maskTex },
      uTime: shared.uTime,
      uNight: shared.uNight,
      uB: { value: new THREE.Vector4(mb.minX, mb.minZ, mb.maxX, mb.maxZ) },
    },
    vertexShader: `varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D uMask; uniform float uTime; uniform float uNight; uniform vec4 uB; varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 uv = vec2((vW.x - uB.x) / (uB.z - uB.x), 1.0 - (vW.z - uB.y) / (uB.w - uB.y));
        float m = 0.0;
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) m = texture2D(uMask, uv).r;
        vec3 deep = vec3(0.09, 0.42, 0.76), mid = vec3(0.13, 0.6, 0.88), shallow = vec3(0.36, 0.86, 0.94);
        vec3 c = mix(deep, mid, smoothstep(0.0, 0.22, m));
        c = mix(c, shallow, smoothstep(0.2, 0.48, m));
        float n = noise(vW.xz * 0.3 + vec2(uTime * 0.12, uTime * 0.07));
        float n2 = noise(vW.xz * 0.9 - vec2(uTime * 0.18, 0.0));
        c += vec3(0.07) * smoothstep(0.6, 0.82, n * 0.55 + n2 * 0.45);
        // Stylised wave crests: short wobbly dashes drifting across open water.
        vec2 wp = vW.xz * vec2(0.22, 0.5) + vec2(uTime * 0.25, 0.0);
        float crestLine = abs(fract(wp.y + noise(wp * 0.7) * 1.4) - 0.5);
        float crestDash = smoothstep(0.55, 0.8, noise(wp * vec2(1.6, 0.6) + 3.0));
        c += vec3(0.16) * (1.0 - smoothstep(0.015, 0.05, crestLine)) * crestDash * (1.0 - smoothstep(0.1, 0.3, m));
        // Sparkle glints that blink in and out.
        vec2 cell = floor(vW.xz * 0.7);
        float hc = hash(cell);
        vec2 f = fract(vW.xz * 0.7) - 0.5;
        float blink = max(0.0, sin(uTime * (1.5 + hc * 2.0) + hc * 40.0));
        float glint = step(0.93, hc) * (1.0 - smoothstep(0.03, 0.11, length(f))) * pow(blink, 6.0);
        c += vec3(0.6) * glint * (1.0 - smoothstep(0.05, 0.3, m)) * (1.0 - uNight * 0.7);
        float ring = sin(m * 55.0 - uTime * 1.8);
        float foam = smoothstep(0.7, 0.95, ring) * smoothstep(0.12, 0.35, m) * (1.0 - smoothstep(0.5, 0.56, m));
        c = mix(c, vec3(1.0), foam * 0.75);
        c = mix(c, vec3(0.97, 0.88, 0.64), smoothstep(0.5, 0.58, m));
        c = mix(c, c * vec3(0.22, 0.3, 0.5), uNight * 0.85);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const geo = new THREE.PlaneGeometry(4000, 4000);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.renderOrder = -1;
  return mesh;
}

// Neighbouring countries: muted, regionally tinted ground (desert west, Tibetan plateau north,
// jungle east) so they read as real land but stay quieter than India.
function makeNeighbourMaterial(shared) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.uniforms.uLush = shared.uLush;
    sh.uniforms.uFog = shared.uFog;
    sh.uniforms.uFogB = shared.uFogB;
    sh.uniforms.uRelief = shared.uRelief;
    sh.uniforms.uReliefB = shared.uReliefB;
    sh.vertexShader = WPOS_VERT(sh.vertexShader);
    sh.fragmentShader =
      'varying vec3 vWPos;\nuniform float uSnow;\nuniform float uLush;\nuniform sampler2D uFog;\nuniform vec4 uFogB;\nuniform sampler2D uRelief;\nuniform vec4 uReliefB;\n' +
      NOISE_GLSL +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float lon = vWPos.x / 9.272 + 82.5, lat = 22.0 - vWPos.z / 10.0;
          float n = vnoise(vWPos.xz * 0.12), n2 = vnoise(vWPos.xz * 0.45 + 7.0);
          vec3 sage = vec3(0.62, 0.68, 0.5), sand = vec3(0.8, 0.72, 0.53), plateau = vec3(0.66, 0.6, 0.5);
          vec3 jungle = vec3(0.47, 0.6, 0.43);
          float west = 1.0 - smoothstep(70.5, 74.0, lon + (n - 0.5) * 3.0);
          float tibet = smoothstep(29.0, 30.5, lat + (n - 0.5) * 1.5) * smoothstep(77.5, 79.5, lon);
          float east = smoothstep(91.5, 93.5, lon + (n - 0.5) * 2.0) * (1.0 - tibet);
          vec3 c = mix(sage, sand, west);
          c = mix(c, jungle, east);
          c = mix(c, plateau, tibet);
          c = mix(c, c * vec3(0.9, 1.06, 0.92), uLush * (1.0 - tibet) * (1.0 - west * 0.6));
          c *= 0.92 + 0.1 * n + 0.04 * n2;
          // Painted relief: hillshade plus snowy ridges, so far ranges read as mountains at any zoom.
          vec2 ruv = (vWPos.xz - uReliefB.xy) / uReliefB.zw;
          if (ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
            vec3 rel = texture2D(uRelief, ruv).rgb;
            float hgt = rel.g;
            c *= mix(1.0, 0.72 + rel.r * 0.6, smoothstep(0.04, 0.3, hgt));
            float snow = smoothstep(0.35, 0.7, rel.b) * smoothstep(0.25, 0.55, hgt + (n2 - 0.5) * 0.2);
            c = mix(c, vec3(0.93, 0.95, 0.98) * (0.8 + rel.r * 0.3), snow * (0.75 + uSnow * 0.25));
          }
          // Focus + context: the further from India, the calmer and hazier the land.
          float fd = texture2D(uFog, (vWPos.xz - uFogB.xy) / uFogB.zw).r * ${FOCUS_RANGE.toFixed(1)};
          float calm = smoothstep(12.0, 70.0, fd);
          float grey = dot(c, vec3(0.3, 0.59, 0.11));
          c = mix(c, vec3(grey), calm * 0.35);
          c = mix(c, vec3(0.8, 0.84, 0.87), calm * 0.38);
          diffuseColor.rgb = c;
        }`,
      );
  };
  return mat;
}

const NOISE_GLSL = `
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
  float fbm3(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.1 + 3.1) * 0.3 + vnoise(p * 4.3 - 1.7) * 0.15; }
`;

// A soft bank of clouds that frames the game board: it hugs India's real outline (via the
// baked distance field), thins to a light haze over genuine open ocean, and fully hides the
// gaps where countries outside the dataset would be.
function makeCloudRing(shared) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: shared.uTime, uNight: shared.uNight, uFog: shared.uFog, uFogB: shared.uFogB },
    vertexShader: `varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform float uNight; uniform sampler2D uFog; uniform vec4 uFogB; varying vec3 vW;
      ${NOISE_GLSL}
      void main() {
        vec4 f = texture2D(uFog, (vW.xz - uFogB.xy) / uFogB.zw);
        float d = f.r * ${FOCUS_RANGE.toFixed(1)};
        float sea = f.g;
        vec2 drift = vec2(uTime * 0.6, uTime * 0.25);
        float billow = fbm3((vW.xz + drift) * 0.035);
        float fine = fbm3((vW.xz - drift * 0.7) * 0.085);
        float edge = d + (billow - 0.5) * 30.0 + (fine - 0.5) * 8.0;
        float landFog = smoothstep(34.0, 72.0, edge);
        float seaFog = smoothstep(60.0, 150.0, edge) * 0.4;
        float a = mix(landFog, seaFog, sea);
        if (a < 0.003) discard;
        vec3 shade = mix(vec3(0.76, 0.84, 0.93), vec3(1.0), smoothstep(0.35, 0.75, billow * 0.7 + fine * 0.3));
        shade = mix(shade, vec3(0.9, 0.94, 0.99), smoothstep(70.0, 140.0, edge) * 0.5);
        shade = mix(shade, vec3(0.86, 0.93, 1.0), sea * 0.5);
        shade = mix(shade, shade * vec3(0.2, 0.26, 0.42), uNight * 0.88);
        gl_FragColor = vec4(shade, a);
      }`,
  });
  const geo = new THREE.PlaneGeometry(4000, 4000);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 7;
  mesh.renderOrder = 5;
  mesh.name = 'cloudRing';
  return mesh;
}

function makeClouds(scene, _shared) {
  const r = rng(77);
  const puff = new THREE.IcosahedronGeometry(1, 1);
  // Clouds drift east across the whole map and wrap around; their shadows sweep over the land.
  const X0 = -235,
    X1 = 245;
  const clouds = [];
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
    emissive: 0x8899aa,
    emissiveIntensity: 0.35,
  });
  for (let k = 0; k < 34; k++) {
    const parts = [];
    const n = 4 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const g = puff.clone();
      const s = 2 + r() * 2.5;
      g.scale(s, s * 0.75, s);
      g.translate((i - n / 2) * 2.4 + r() * 1.5, r() * 1.2, (r() - 0.5) * 3);
      parts.push(g);
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.castShadow = true;
    const [, z] = toWorld(82, 4 + r() * 33);
    mesh.position.set(0, 16 + r() * 6, z);
    mesh.userData = { x0: X0 + r() * (X1 - X0), speed: 1.2 + r() * 1.6, phase: r() * 100, y0: mesh.position.y };
    mesh.visible = k < 18;
    scene.add(mesh);
    clouds.push(mesh);
  }
  return {
    mat,
    meshes: clouds,
    setCover(n) {
      clouds.forEach((c, i) => {
        c.visible = i < n;
      });
    },
    update(t) {
      for (const c of clouds) {
        const u = c.userData;
        c.position.x = X0 + THREE.MathUtils.euclideanModulo(u.x0 - X0 + t * u.speed, X1 - X0);
        c.position.y = u.y0 + Math.sin(t * 0.5 + u.phase) * 0.3;
      }
    },
  };
}

export function buildTerrain(scene, data) {
  const shared = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uGold: { value: 0 },
    uLush: { value: 0 },
    uSnow: { value: 0 },
    uFog: { value: null },
    uFogB: { value: new THREE.Vector4() },
    uRelief: { value: null },
    uReliefB: { value: new THREE.Vector4() },
  };
  const bb = biomeBounds();
  // Blank until setBiome() hands over the painted pixels, which must happen before the first frame.
  const biomeCanvas = document.createElement('canvas');
  biomeCanvas.width = biomeCanvas.height = BIOME_SIZE;
  const biomeTex = new THREE.CanvasTexture(biomeCanvas);
  biomeTex.colorSpace = THREE.SRGBColorSpace;
  biomeTex.anisotropy = 4;
  const w = bb.maxX - bb.minX,
    h = bb.maxZ - bb.minZ;
  biomeTex.repeat.set(1 / w, 1 / h);
  biomeTex.offset.set(-bb.minX / w, bb.maxZ / h);
  shared.uBiome = { value: biomeTex };
  shared.uBounds = { value: new THREE.Vector4(bb.minX, bb.minZ, bb.maxX, bb.maxZ) };

  const group = new THREE.Group();
  scene.add(group);

  const stateIndex = new RegionIndex();
  const states = [];
  const borderPos = [];
  const stateParts = [];
  data.states.features.forEach((f, i) => {
    const name = f.properties.name;
    const height = STATE_HEIGHT[name] ?? 1.1;
    const polys = polygonsOf(f.geometry);
    const tint = new THREE.Color(TINTS[i % TINTS.length]);
    stateParts.push({
      geo: extrude(polys, height),
      extra: { aTint: [tint.r, tint.g, tint.b], aTop: height, aState: i },
    });
    const state = { name, height, polys, id: i, feature: f, label: [f.properties.lx, f.properties.ly] };
    states.push(state);
    stateIndex.add(polys, state);
    for (const poly of polys) {
      for (const ring of poly) {
        for (let k = 0; k < ring.length - 1; k++) {
          const [x1, z1] = toWorld(ring[k][0], ring[k][1]);
          const [x2, z2] = toWorld(ring[k + 1][0], ring[k + 1][1]);
          borderPos.push(x1, height + 0.03, z1, x2, height + 0.03, z2);
        }
      }
    }
  });

  const stateTop = makeTopMaterial(biomeTex, shared);
  const stateMesh = new THREE.Mesh(mergeExtruded(stateParts), [stateTop, makeSideMaterial(shared)]);
  stateMesh.castShadow = stateMesh.receiveShadow = true;
  group.add(stateMesh);
  const stateOnRay = createRayPicker(stateIndex, states);
  const highlight = (key, state) => {
    stateTop.userData.u[key].value = state ? state.id : -1;
  };

  const lineMats = [];
  const borderGeo = new LineSegmentsGeometry().setPositions(borderPos);
  const borderMat = new LineMaterial({ color: 0x3d5a1e, linewidth: 1.6, transparent: true, opacity: 0.7 });
  lineMats.push(borderMat);
  const borders = new LineSegments2(borderGeo, borderMat);
  group.add(borders);

  const neighbourIndex = new RegionIndex();
  const neighbourMat = [makeNeighbourMaterial(shared), new THREE.MeshLambertMaterial({ color: 0x857e6c })];
  const neighbourPolys = [];
  const neighbourParts = [];
  for (const f of data.neighbours.features) {
    const polys = polygonsOf(f.geometry);
    neighbourPolys.push(polys);
    neighbourIndex.add(polys, f.properties.name);
    neighbourParts.push({ geo: extrude(polys, NEIGHBOUR_HEIGHT) });
  }
  const neighbourMesh = new THREE.Mesh(mergeExtruded(neighbourParts), neighbourMat);
  neighbourMesh.receiveShadow = true;
  group.add(neighbourMesh);

  const heightAt = (lon, lat) => {
    const s = stateIndex.find(lon, lat);
    if (s) return s.height;
    return neighbourIndex.find(lon, lat) ? NEIGHBOUR_HEIGHT : 0;
  };

  // Ocean with a coast-aware shader (shallows, animated foam, sand).
  const [mMinX, mMinZ] = toWorld(58, 44);
  const [mMaxX, mMaxZ] = toWorld(108, -2);
  const mb = { minX: mMinX, minZ: mMinZ, maxX: mMaxX, maxZ: mMaxZ };
  const outlinePolys = data.outline.features.flatMap((f) => polygonsOf(f.geometry));
  const mask = makeLandMask([outlinePolys, ...neighbourPolys], mb);
  const FOCUS_NEIGHBOURS = new Set(['Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka']);
  const focusPolys = data.neighbours.features
    .filter((f) => FOCUS_NEIGHBOURS.has(f.properties.name))
    .map((f) => polygonsOf(f.geometry));
  const focus = makeFocusField([outlinePolys, ...focusPolys], [outlinePolys, ...neighbourPolys]);
  shared.uFog.value = focus.tex;
  shared.uFogB.value = focus.bounds;
  const relief = makeReliefTexture();
  shared.uRelief.value = relief.tex;
  shared.uReliefB.value = relief.bounds;
  group.add(makeOcean(mask, mb, shared));

  // Rivers: ribbons with a downstream-scrolling flow shader (NE lines run source → mouth).
  const riverMat = makeRiverMaterial(shared);
  const riverLines = { big: [], small: [] };
  const riverByName = {};
  for (const f of data.rivers.features) {
    const key = f.properties.scalerank <= 5 ? 'big' : 'small';
    for (const line of linesOf(f.geometry)) {
      const pts = line.map(([lon, lat]) => {
        const [x, z] = toWorld(lon, lat);
        return [x, heightAt(lon, lat) + 0.05, z, lon, lat];
      });
      riverLines[key].push(pts);
      const name = RIVER_NAMES[f.properties.name];
      if (name) {
        riverByName[name] ??= [];
        riverByName[name].push(pts);
      }
    }
  }
  const rivers = new THREE.Group();
  for (const [key, width] of [
    ['big', 0.5],
    ['small', 0.32],
  ]) {
    if (!riverLines[key].length) continue;
    const mesh = new THREE.Mesh(ribbonGeometry(riverLines[key], width), riverMat);
    mesh.renderOrder = 1;
    rivers.add(mesh);
  }
  group.add(rivers);

  // Label each named river at the middle of its longest stretch inside India.
  const riverLabels = [];
  for (const [name, lines] of Object.entries(riverByName)) {
    let best = null,
      bestLen = 0;
    for (const pts of lines) {
      const inside = pts.filter((p) => stateIndex.find(p[3], p[4]));
      if (inside.length < 2) continue;
      const w = new PathWalker(inside);
      if (w.length > bestLen) {
        bestLen = w.length;
        best = w;
      }
    }
    if (!best) continue;
    const p = best.at(best.length / 2, {});
    riverLabels.push({ name, x: p.x, y: p.y, z: p.z, length: bestLen });
  }

  const clouds = makeClouds(group, shared);
  group.add(makeCloudRing(shared));

  return {
    group,
    shared,
    states,
    // One mesh holds every state: pick with stateOnRay(ray), highlight with setHover/setSelected.
    stateMesh,
    stateOnRay,
    setHover: (state) => highlight('uHover', state),
    setSelected: (state) => highlight('uSelect', state),
    stateIndex,
    neighbourIndex,
    focusDistance: focus.distance,
    heightAt,
    rivers,
    riverLabels,
    clouds,
    borders,
    setResolution(wpx, hpx) {
      for (const m of lineMats) m.resolution.set(wpx, hpx);
    },
    setBiome(pixels) {
      biomeCanvas.getContext('2d').putImageData(new ImageData(pixels, BIOME_SIZE, BIOME_SIZE), 0, 0);
      biomeTex.needsUpdate = true;
    },
    update(t) {
      shared.uTime.value = t;
      clouds.update(t);
    },
  };
}
