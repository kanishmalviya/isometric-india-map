import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../geo.js';

// Collects coloured primitives and bakes them into one flat-shaded geometry.
class MB {
  constructor() {
    this.parts = [];
  }
  add(geo, hex, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    if (o.sx || o.sy || o.sz) g.scale(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    if (o.rx) g.rotateX(o.rx);
    if (o.rz) g.rotateZ(o.rz);
    if (o.ry) g.rotateY(o.ry);
    g.translate(o.x ?? 0, o.y ?? 0, o.z ?? 0);
    const c = new THREE.Color(hex);
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) arr.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.normal === undefined) g.computeVertexNormals();
    this.parts.push(g);
    return this;
  }
  // All helpers place the primitive's base at o.y (default 0).
  box(w, h, d, hex, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return this.add(g, hex, o);
  }
  cyl(rt, rb, h, seg, hex, o = {}) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    g.translate(0, h / 2, 0);
    return this.add(g, hex, o);
  }
  cone(r, h, seg, hex, o = {}) {
    const g = new THREE.ConeGeometry(r, h, seg);
    g.translate(0, h / 2, 0);
    return this.add(g, hex, o);
  }
  roof(w, h, d, hex, o = {}) {
    const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    g.rotateY(Math.PI / 4);
    g.translate(0, 0.5, 0);
    g.scale(w, h, d);
    return this.add(g, hex, o);
  }
  dome(r, hex, o = {}) {
    const g = new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    return this.add(g, hex, o);
  }
  sphere(r, hex, o = {}, detail = 1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), hex, o);
  }
  onion(r, hex, o = {}) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pts.push(new THREE.Vector2(r * Math.sin(Math.PI * t ** 0.8) * (1 - t * 0.15), t * r * 1.9));
    }
    pts.push(new THREE.Vector2(0, r * 1.9));
    const g = new THREE.LatheGeometry(pts, 10);
    this.add(g, hex, o);
    return this.cone(r * 0.1, r * 0.6, 5, '#f3c43b', { ...o, y: (o.y ?? 0) + r * 1.85 });
  }
  pad(r, top = '#8fd14f', stone = '#b8ae9c', o = {}) {
    this.cyl(r, r * 1.06, 0.22, 10, stone, { ...o, y: -0.12 });
    return this.cyl(r * 0.93, r * 0.93, 0.04, 10, top, { ...o, y: 0.08 });
  }
  flag(h, colors, o = {}) {
    const y = o.y ?? 0,
      x = o.x ?? 0,
      z = o.z ?? 0;
    this.cyl(0.025, 0.025, h, 4, '#5a4a3a', { x, y, z });
    const fh = 0.36 / colors.length;
    colors.forEach((c, i) => {
      this.box(0.5, fh, 0.03, c, { x: x + 0.26, y: y + h - (i + 1) * fh, z });
    });
    return this;
  }
  build() {
    const g = mergeGeometries(this.parts);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const TRICOLOR = ['#ff9933', '#ffffff', '#138808'];
const ROOFS = ['#d8473a', '#2f74d0', '#8e44ad', '#16a085', '#e67e22', '#c0392b', '#2c80b4'];
const WALL = '#f3e4c6';

function nationalCapital() {
  const m = new MB().pad(2.5, '#8fd14f', '#a39a88');
  const wallC = '#ddd0b4';
  for (const [x, z, w, d] of [
    [0, -1.5, 3.3, 0.3],
    [0, 1.5, 3.3, 0.3],
    [-1.5, 0, 0.3, 3.3],
    [1.5, 0, 0.3, 3.3],
  ]) {
    m.box(w, 0.75, d, wallC, { x, z, y: 0.1 });
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      m.box(0.18, 0.18, 0.18, wallC, { x: x + (w > d ? t * w : 0), z: z + (d > w ? t * d : 0), y: 0.85 });
    }
  }
  m.box(0.7, 0.55, 0.12, '#4a3326', { z: 1.62, y: 0.1 });
  for (const [x, z] of [
    [-1.5, -1.5],
    [1.5, -1.5],
    [-1.5, 1.5],
    [1.5, 1.5],
  ]) {
    m.cyl(0.4, 0.44, 1.4, 8, '#eadfc6', { x, z, y: 0.1 });
    m.cone(0.55, 0.7, 8, '#d8473a', { x, z, y: 1.5 });
  }
  m.box(1.5, 1.6, 1.5, '#f6ead0', { y: 0.1 });
  m.box(1.62, 0.12, 1.62, '#c9b48a', { y: 1.7 });
  m.roof(1.7, 1.0, 1.7, '#2f74d0', { y: 1.82 });
  m.box(0.4, 0.5, 0.05, '#3a2a20', { y: 0.1, z: 0.76 });
  m.sphere(0.12, '#f3c43b', { y: 2.85 });
  m.flag(1.1, TRICOLOR, { y: 2.8 });
  return m.build();
}

function stateCapital(seed) {
  const r = rng(seed);
  const roof = ROOFS[Math.floor(r() * ROOFS.length)];
  const m = new MB().pad(1.5, '#8fd14f', '#b0a693');
  m.box(1.7, 0.85, 1.1, WALL, { y: 0.1 });
  m.roof(1.95, 0.6, 1.35, roof, { y: 0.95 });
  for (let i = -1; i <= 1; i++) m.box(0.22, 0.32, 0.04, '#5b86b8', { x: i * 0.5, y: 0.4, z: 0.56 });
  m.box(0.55, 1.75, 0.55, '#fbf0d8', { y: 0.1, z: -0.1 });
  m.roof(0.75, 0.6, 0.75, roof, { y: 1.85, z: -0.1 });
  m.flag(0.8, TRICOLOR, { y: 2.4, z: -0.1 });
  m.box(0.5, 0.45, 0.5, '#efd9b4', { x: -1.0, z: 0.75, y: 0.1 });
  m.roof(0.65, 0.4, 0.65, roof, { x: -1.0, z: 0.75, y: 0.55 });
  m.cyl(0.08, 0.1, 0.35, 6, '#7a4b25', { x: 1.0, z: 0.75, y: 0.1 });
  m.sphere(0.3, '#4caf3c', { x: 1.0, z: 0.75, y: 0.62 }, 0);
  return m.build();
}

function majorCity(seed) {
  const r = rng(seed);
  const m = new MB().pad(1.0, '#a3d65b', '#b8ae9c');
  const spots = [
    [-0.45, 0.3],
    [0.4, 0.35],
    [0, -0.35],
    [-0.5, -0.35],
    [0.5, -0.3],
  ];
  spots.slice(0, 3 + Math.floor(r() * 2)).forEach(([x, z]) => {
    const h = 0.35 + r() * 0.25;
    const w = 0.42 + r() * 0.12;
    m.box(w, h, w, WALL, { x, z, y: 0.1 });
    m.roof(w + 0.12, 0.3, w + 0.12, ROOFS[Math.floor(r() * ROOFS.length)], { x, z, y: 0.1 + h });
  });
  m.box(0.34, 1.1 + r() * 0.4, 0.34, '#8fb8d8', { x: 0.1, z: 0.0, y: 0.1 });
  m.box(0.38, 0.08, 0.38, '#5d7f99', { x: 0.1, z: 0.0, y: 1.2 + 0.1 });
  return m.build();
}

const L = {
  taj(m) {
    m.pad(1.5, '#8fd14f');
    m.box(2.3, 0.25, 2.3, '#e8e2d6', { y: 0.1 });
    m.box(0.25, 0.06, 1.0, '#4aa3e8', { z: 1.45, y: 0.1 });
    m.box(1.25, 0.85, 1.25, '#fbf8f2', { y: 0.35 });
    for (const [x, z] of [
      [-0.95, -0.95],
      [0.95, -0.95],
      [-0.95, 0.95],
      [0.95, 0.95],
    ]) {
      m.cyl(0.07, 0.09, 1.5, 8, '#f6f2ea', { x, z, y: 0.35 });
      m.dome(0.11, '#fbf8f2', { x, z, y: 1.85 });
    }
    for (const [x, z] of [
      [-0.45, -0.45],
      [0.45, -0.45],
      [-0.45, 0.45],
      [0.45, 0.45],
    ])
      m.dome(0.16, '#fbf8f2', { x, z, y: 1.2 });
    m.box(0.5, 0.5, 0.04, '#cfc4b0', { z: 0.63, y: 0.45 });
    m.cyl(0.42, 0.42, 0.25, 10, '#fbf8f2', { y: 1.2 });
    m.onion(0.5, '#ffffff', { y: 1.4 });
  },
  indiagate(m) {
    m.pad(1.3, '#8fd14f');
    m.box(0.45, 1.65, 0.55, '#d9b48a', { x: -0.55, y: 0.1 });
    m.box(0.45, 1.65, 0.55, '#d9b48a', { x: 0.55, y: 0.1 });
    m.box(1.6, 0.45, 0.6, '#d0a879', { y: 1.75 });
    m.box(1.2, 0.2, 0.45, '#c79d6c', { y: 2.2 });
    m.dome(0.2, '#c79d6c', { y: 2.4 });
    m.box(0.12, 0.15, 0.12, '#ff7a1a', { y: 0.1, z: 0.9 });
  },
  minar(m) {
    m.pad(1.1, '#8fd14f');
    let y = 0.1;
    const radii = [0.4, 0.34, 0.28, 0.23, 0.18];
    radii.forEach((rr, i) => {
      m.cyl(rr * 0.88, rr, 0.6, 10, i % 2 ? '#c9805a' : '#b5653a', { y });
      y += 0.6;
      m.cyl(rr * 0.88 + 0.08, rr * 0.88 + 0.08, 0.06, 10, '#e7c59a', { y: y - 0.06 });
    });
    m.dome(0.14, '#e7c59a', { y });
  },
  redfort(m) {
    m.pad(1.6, '#8fd14f');
    m.box(2.6, 0.65, 1.3, '#b8432f', { y: 0.1 });
    for (let i = 0; i < 9; i++) m.box(0.14, 0.14, 0.14, '#b8432f', { x: -1.2 + i * 0.3, y: 0.75, z: 0.6 });
    m.box(0.8, 1.05, 0.6, '#c24a33', { y: 0.1, z: 0.45 });
    m.box(0.36, 0.55, 0.05, '#3a2420', { y: 0.1, z: 0.76 });
    for (const x of [-0.3, 0.3]) {
      m.cyl(0.1, 0.1, 0.25, 6, '#f2ece0', { x, y: 1.15, z: 0.45 });
      m.dome(0.13, '#f7f3ea', { x, y: 1.4, z: 0.45 });
    }
    for (const x of [-1.3, 1.3]) {
      m.cyl(0.24, 0.27, 0.95, 8, '#a83b29', { x, y: 0.1, z: 0.6 });
      m.dome(0.2, '#f7f3ea', { x, y: 1.05, z: 0.6 });
    }
    m.flag(0.7, TRICOLOR, { y: 1.15, z: 0.2 });
  },
  gateway(m) {
    m.pad(1.4, '#e8d29a', '#8f9aa5');
    m.box(1.5, 1.15, 0.7, '#e0c48a', { y: 0.1 });
    m.box(0.5, 0.75, 0.05, '#5a4630', { y: 0.1, z: 0.36 });
    m.dome(0.32, '#e0c48a', { y: 1.25 });
    for (const [x, z] of [
      [-0.68, 0.3],
      [0.68, 0.3],
      [-0.68, -0.3],
      [0.68, -0.3],
    ]) {
      m.cyl(0.12, 0.12, 1.55, 8, '#d6b877', { x, z, y: 0.1 });
      m.onion(0.12, '#e0c48a', { x, z, y: 1.65 });
    }
  },
  charminar(m) {
    m.pad(1.3, '#d9c7a1', '#a39a88');
    m.box(1.15, 0.95, 1.15, '#d8c3a0', { y: 0.1 });
    for (const x of [-0.28, 0.28]) m.box(0.34, 0.55, 0.05, '#6b5640', { x, y: 0.1, z: 0.58 });
    m.box(0.95, 0.3, 0.95, '#cdb690', { y: 1.05 });
    for (const [x, z] of [
      [-0.55, -0.55],
      [0.55, -0.55],
      [-0.55, 0.55],
      [0.55, 0.55],
    ]) {
      m.cyl(0.11, 0.13, 2.0, 8, '#dcc7a4', { x, z, y: 0.1 });
      m.cyl(0.16, 0.16, 0.05, 8, '#bfa57e', { x, z, y: 1.4 });
      m.onion(0.12, '#e8d8bb', { x, z, y: 2.1 });
    }
  },
  hawamahal(m) {
    m.pad(1.3, '#e9c7a6', '#b0a08e');
    const widths = [2.0, 1.75, 1.45, 1.1, 0.75];
    let y = 0.1;
    widths.forEach((w) => {
      m.box(w, 0.4, 0.5, '#e8876a', { y });
      const n = Math.round(w / 0.25);
      for (let i = 0; i < n; i++)
        m.box(0.12, 0.16, 0.04, '#fbe3d4', { x: -w / 2 + (i + 0.5) * (w / n), y: y + 0.12, z: 0.26 });
      y += 0.4;
    });
    for (const x of [-0.25, 0, 0.25]) m.dome(0.09, '#f2a184', { x, y });
  },
  golden(m) {
    m.pad(1.6, '#f4f0e6', '#d9d2c2');
    m.box(2.6, 0.08, 2.6, '#3a8de0', { y: 0.1 });
    m.box(0.25, 0.12, 1.0, '#f4f0e6', { z: 0.85, y: 0.1 });
    m.box(0.8, 0.55, 0.8, '#f2c230', { y: 0.1 });
    m.box(0.62, 0.25, 0.62, '#e8b520', { y: 0.65 });
    m.onion(0.3, '#ffd23f', { y: 0.9 });
    for (const [x, z] of [
      [-0.3, -0.3],
      [0.3, -0.3],
      [-0.3, 0.3],
      [0.3, 0.3],
    ])
      m.onion(0.08, '#ffd23f', { x, z, y: 0.9 });
  },
  victoria(m) {
    m.pad(1.6, '#7ccb3f');
    m.box(2.2, 0.65, 1.1, '#f7f5ef', { y: 0.1 });
    m.box(0.9, 0.5, 0.9, '#f2efe6', { y: 0.75 });
    m.cyl(0.38, 0.4, 0.3, 10, '#f7f5ef', { y: 1.25 });
    m.dome(0.42, '#ffffff', { y: 1.55 });
    m.cone(0.08, 0.35, 5, '#2c2c2c', { y: 1.95 });
    for (const x of [-0.95, 0.95]) m.dome(0.2, '#ffffff', { x, y: 0.75 });
    m.box(0.25, 0.04, 0.9, '#4aa3e8', { z: 1.0, y: 0.1 });
  },
  palace(m) {
    m.pad(1.5, '#8fd14f');
    m.box(2.0, 0.75, 1.0, '#f1dcb5', { y: 0.1 });
    for (let i = 0; i < 6; i++) m.box(0.15, 0.3, 0.04, '#c0563f', { x: -0.75 + i * 0.3, y: 0.3, z: 0.51 });
    m.box(0.55, 1.4, 0.55, '#f4e1bd', { y: 0.1, z: 0.1 });
    m.onion(0.3, '#d76f7a', { y: 1.5, z: 0.1 });
    for (const x of [-0.9, 0.9]) m.onion(0.18, '#d76f7a', { x, y: 0.85 });
  },
  konark(m) {
    m.pad(1.5, '#d8c7a5', '#9c8f7c');
    m.box(1.7, 0.45, 1.2, '#8a6d58', { y: 0.1 });
    m.box(1.25, 0.45, 0.9, '#7d6250', { y: 0.55 });
    m.roof(0.95, 1.0, 0.75, '#735a49', { y: 1.0 });
    for (const x of [-0.55, 0, 0.55])
      for (const z of [-0.62, 0.62]) {
        const g = new THREE.TorusGeometry(0.25, 0.05, 5, 12);
        m.add(g, '#5c4636', { x, z, y: 0.35 });
      }
    for (const x of [-0.3, 0.3]) m.box(0.2, 0.3, 0.45, '#9b7d66', { x, y: 0.1, z: 0.9 });
  },
  temple(m, color = '#e6cf9f') {
    m.pad(1.3, '#8fd14f');
    m.box(1.1, 0.5, 1.1, color, { y: 0.1 });
    m.cone(0.62, 1.7, 8, color, { y: 0.6, sy: 1 });
    m.cyl(0.18, 0.18, 0.08, 10, '#bfa57e', { y: 2.2 });
    m.cone(0.07, 0.25, 6, '#f3c43b', { y: 2.28 });
    m.box(0.7, 0.4, 0.5, color, { y: 0.1, z: 0.75 });
    m.roof(0.85, 0.45, 0.65, color, { y: 0.5, z: 0.75 });
    m.flag(0.5, ['#ff7a1a'], { y: 2.2 });
  },
  gopuram(m) {
    m.pad(1.4, '#d9c7a1', '#a39a88');
    const cols = ['#e94f37', '#f6c445', '#3fa7d6', '#59cd90', '#ee6c4d', '#f6c445'];
    let y = 0.1;
    for (let i = 0; i < 6; i++) {
      const w = 1.5 - i * 0.2;
      m.box(w, 0.38, w * 0.55, cols[i], { y });
      y += 0.38;
    }
    m.add(new THREE.CylinderGeometry(0.16, 0.16, 0.6, 8), '#f3c43b', { rz: Math.PI / 2, y: y + 0.12 });
    m.box(0.35, 0.5, 0.05, '#4a3326', { y: 0.1, z: 0.42 });
  },
  statue(m) {
    m.pad(1.2, '#8fd14f');
    m.box(1.2, 0.3, 1.0, '#c8c3b8', { y: 0.1 });
    m.box(0.7, 0.35, 0.6, '#b8b2a5', { y: 0.4 });
    m.cyl(0.26, 0.34, 1.9, 8, '#8a6a4a', { y: 0.75 });
    m.box(0.8, 0.25, 0.4, '#8a6a4a', { y: 2.45 });
    m.sphere(0.2, '#7d5e40', { y: 2.88 });
    m.box(0.12, 1.0, 0.12, '#7d5e40', { x: 0.4, y: 1.6 });
  },
  stupa(m) {
    m.pad(1.4, '#8fd14f');
    m.cyl(0.95, 1.0, 0.28, 14, '#c9bba0', { y: 0.1 });
    m.dome(0.85, '#efe6d2', { y: 0.38 });
    m.box(0.3, 0.15, 0.3, '#c9bba0', { y: 1.2 });
    m.cyl(0.03, 0.03, 0.45, 4, '#8a7a60', { y: 1.35 });
    for (const [y, r] of [
      [1.5, 0.22],
      [1.62, 0.17],
      [1.74, 0.12],
    ])
      m.cyl(r, r, 0.03, 8, '#c9bba0', { y });
    for (const x of [-0.25, 0.25]) m.box(0.08, 0.6, 0.08, '#b8a888', { x, y: 0.1, z: 1.1 });
    m.box(0.7, 0.08, 0.1, '#b8a888', { y: 0.65, z: 1.1 });
  },
  ruins(m) {
    m.pad(1.5, '#c9b27a', '#a39a88');
    const r = rng(9);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      m.sphere(0.25 + r() * 0.25, '#c79b6d', { x: Math.cos(a) * 1.0, z: Math.sin(a) * 1.0, y: 0.25, sy: 0.8 }, 0);
    }
    for (let i = 0; i < 5; i++)
      m.cyl(0.07, 0.07, 0.35 + r() * 0.5, 6, '#b8a58a', { x: -0.6 + i * 0.3, y: 0.1, z: 0.25 });
    m.box(0.6, 0.35, 0.5, '#a98d6a', { y: 0.1, z: -0.3 });
    for (let i = 0; i < 3; i++) m.box(0.5 - i * 0.14, 0.25, 0.4 - i * 0.1, '#b0936e', { y: 0.45 + i * 0.25, z: -0.3 });
  },
  caves(m) {
    m.pad(1.5, '#7ccb3f');
    m.sphere(1.25, '#a9875c', { y: 0.1, sy: 0.75, sz: 0.6, z: -0.2 }, 0);
    for (const x of [-0.6, -0.2, 0.2, 0.6]) m.box(0.22, 0.35, 0.1, '#3a2a1c', { x, y: 0.15, z: 0.48 });
    m.box(2.0, 0.08, 0.3, '#b89a6c', { y: 0.1, z: 0.6 });
  },
  gumbaz(m) {
    m.pad(1.4, '#8fd14f');
    m.box(1.3, 1.1, 1.3, '#9c9f8a', { y: 0.1 });
    m.cyl(0.6, 0.62, 0.15, 12, '#8e917c', { y: 1.2 });
    m.dome(0.72, '#b5b8a6', { y: 1.3 });
    for (const [x, z] of [
      [-0.62, -0.62],
      [0.62, -0.62],
      [-0.62, 0.62],
      [0.62, 0.62],
    ]) {
      m.cyl(0.15, 0.17, 1.4, 8, '#a5a893', { x, z, y: 0.1 });
      m.dome(0.17, '#b5b8a6', { x, z, y: 1.5 });
    }
  },
  rhino(m) {
    m.pad(1.4, '#a9d94f');
    const grey = '#7d8285';
    m.box(1.0, 0.5, 0.5, grey, { y: 0.35 });
    m.box(0.38, 0.32, 0.34, grey, { x: 0.62, y: 0.42 });
    m.cone(0.07, 0.25, 5, '#d9d2c2', { x: 0.78, y: 0.72 });
    for (const [x, z] of [
      [-0.35, -0.17],
      [0.35, -0.17],
      [-0.35, 0.17],
      [0.35, 0.17],
    ])
      m.box(0.15, 0.27, 0.15, grey, { x, z, y: 0.1 });
    for (let i = 0; i < 8; i++)
      m.cone(0.08, 0.4, 4, '#d2c45a', { x: -1 + (i % 4) * 0.25, z: i < 4 ? 0.7 : -0.7, y: 0.1 });
  },
  tiger(m) {
    m.pad(1.4, '#5fae3c');
    const o = '#f08a24';
    m.box(0.9, 0.35, 0.36, o, { y: 0.4 });
    for (let i = 0; i < 4; i++) m.box(0.05, 0.37, 0.38, '#222', { x: -0.3 + i * 0.2, y: 0.39 });
    m.box(0.32, 0.3, 0.32, o, { x: 0.55, y: 0.5 });
    m.box(0.33, 0.12, 0.2, '#fff4e0', { x: 0.6, y: 0.46, z: 0.07 });
    for (const [x, z] of [
      [-0.3, -0.12],
      [0.3, -0.12],
      [-0.3, 0.12],
      [0.3, 0.12],
    ])
      m.box(0.1, 0.3, 0.1, o, { x, z, y: 0.1 });
    m.cyl(0.03, 0.04, 0.5, 4, o, { x: -0.6, y: 0.4, rz: 0.9 });
    for (const [x, z] of [
      [-0.9, -0.6],
      [0.9, -0.5],
      [-0.8, 0.7],
    ]) {
      m.cyl(0.05, 0.08, 0.45, 5, '#6b4423', { x, z, y: 0.1 });
      m.sphere(0.32, '#2f8a3a', { x, z, y: 0.7 }, 0);
    }
  },
  houseboat(m) {
    m.pad(1.4, '#3aa6e0', '#7cc66a');
    m.cyl(0.32, 0.25, 1.6, 8, '#6b4423', { rz: Math.PI / 2, x: 0.8, y: 0.3, sz: 0.9 });
    const g = new THREE.CylinderGeometry(0.34, 0.34, 1.0, 10, 1, false, 0, Math.PI);
    m.add(g, '#c9a25a', { rz: Math.PI / 2, y: 0.45 });
    for (const [x, z] of [
      [-1.0, -0.8],
      [1.0, -0.8],
    ]) {
      m.cyl(0.04, 0.06, 0.9, 5, '#8d6236', { x, z, y: 0.1 });
      m.cone(0.4, 0.15, 5, '#5cbf3a', { x, z, y: 0.95 });
    }
  },
  salt(m) {
    m.pad(1.5, '#f8f6ef', '#d8d2c4');
    const r = rng(4);
    for (let i = 0; i < 6; i++)
      m.cone(0.2 + r() * 0.12, 0.3, 6, '#ffffff', { x: -0.9 + i * 0.35, z: -0.5 + r() * 0.3, y: 0.1 });
    m.cone(0.4, 0.55, 8, '#e74c3c', { x: 0.3, z: 0.4, y: 0.1 });
    m.cone(0.3, 0.45, 8, '#f1c40f', { x: -0.4, z: 0.5, y: 0.1 });
    m.flag(0.9, ['#e67e22'], { x: 0.9, z: 0.4, y: 0.1 });
  },
  lake(m) {
    m.pad(1.5, '#cdb991', '#9b917e');
    m.cyl(1.05, 1.05, 0.06, 14, '#1f8fd6', { y: 0.1, sx: 1.2 });
    for (const [x, z, s] of [
      [-0.9, -0.9, 0.7],
      [0.6, -1.0, 0.9],
      [1.1, -0.4, 0.5],
    ]) {
      m.cone(s * 0.6, s * 1.4, 6, '#8f8a80', { x, z, y: 0.1 });
      m.cone(s * 0.25, s * 0.58, 6, '#ffffff', { x, z, y: 0.1 + s * 0.82 });
    }
  },
  dallake(m) {
    m.pad(1.4, '#8fd14f');
    m.cyl(1.1, 1.1, 0.06, 14, '#3aa6e0', { y: 0.1 });
    for (const [x, z, c] of [
      [-0.3, 0.2, '#c0392b'],
      [0.4, -0.2, '#2f74d0'],
    ]) {
      m.box(0.6, 0.08, 0.16, '#6b4423', { x, z, y: 0.16 });
      m.box(0.3, 0.14, 0.18, c, { x, z, y: 0.24 });
    }
    m.box(0.9, 0.3, 0.35, '#8a5a32', { x: 0.1, z: -0.65, y: 0.15 });
    m.roof(1.0, 0.25, 0.45, '#6b4423', { x: 0.1, z: -0.65, y: 0.45 });
    m.cyl(0.06, 0.08, 0.5, 5, '#6b4423', { x: -1.0, z: -0.6, y: 0.1 });
    m.sphere(0.4, '#e8742a', { x: -1.0, z: -0.6, y: 0.8 }, 0);
  },
  falls(m) {
    m.pad(1.4, '#5fae3c');
    m.box(1.6, 1.6, 0.8, '#7c7a6a', { y: 0.1, z: -0.45 });
    m.box(1.7, 0.08, 0.9, '#4f9a35', { y: 1.7, z: -0.45 });
    m.box(0.35, 1.6, 0.06, '#f3fbff', { y: 0.15, z: -0.03 });
    m.cyl(0.6, 0.6, 0.06, 10, '#3aa6e0', { y: 0.1, z: 0.45, sx: 1.3 });
    m.sphere(0.25, '#ffffff', { y: 0.2, z: 0.2 }, 0);
    for (const x of [-0.8, 0.8]) {
      m.cyl(0.05, 0.08, 0.4, 5, '#6b4423', { x, z: -0.45, y: 1.75 });
      m.sphere(0.3, '#2f8a3a', { x, z: -0.45, y: 2.25 }, 0);
    }
  },
  rootbridge(m) {
    m.pad(1.4, '#4f9a35');
    m.box(2.6, 0.05, 0.45, '#3aa6e0', { y: 0.1 });
    for (const x of [-0.95, 0.95]) {
      m.cyl(0.14, 0.22, 1.3, 6, '#6b4423', { x, z: -0.5, y: 0.1 });
      m.sphere(0.6, '#2f8a3a', { x, z: -0.5, y: 1.6 }, 0);
    }
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      m.box(0.24, 0.07, 0.4, '#7a5230', { x: -0.95 + t * 1.9, y: 0.75 - Math.sin(Math.PI * t) * 0.25, z: 0 });
    }
  },
  rock(m) {
    m.pad(1.4, '#3aa6e0', '#2f7fb8');
    m.sphere(0.9, '#8f8a80', { y: 0.05, sy: 0.55 }, 0);
    m.box(0.8, 0.5, 0.6, '#e9d7b4', { y: 0.45 });
    m.roof(0.95, 0.55, 0.75, '#d07a3a', { y: 0.95 });
    m.cone(0.12, 0.3, 6, '#d07a3a', { y: 1.45 });
  },
  beach(m) {
    m.pad(1.5, '#3aa6e0', '#2f7fb8');
    m.cyl(1.15, 1.2, 0.1, 14, '#f1dc9f', { x: -0.2, z: -0.3, y: 0.1, sx: 1.1 });
    m.box(1.4, 0.03, 0.08, '#ffffff', { x: 0.2, z: 0.95, y: 0.1 });
    for (const [x, z, h] of [
      [-0.85, -0.55, 1.3],
      [-0.35, -0.95, 1.0],
    ]) {
      m.cyl(0.05, 0.08, h, 5, '#8d6236', { x, z, y: 0.2 });
      m.cone(0.6, 0.22, 6, '#3fae3a', { x, z, y: 0.12 + h });
      m.sphere(0.08, '#6b4423', { x: x + 0.08, z, y: 0.08 + h }, 0);
    }
    m.cyl(0.03, 0.03, 0.75, 4, '#ffffff', { x: 0.45, z: -0.05, y: 0.2 });
    m.cone(0.42, 0.22, 8, '#e74c3c', { x: 0.45, z: -0.05, y: 0.88 });
    m.box(0.5, 0.03, 0.26, '#f1c40f', { x: 0.1, z: 0.25, y: 0.2 });
  },
  peak(m) {
    m.pad(1.5, '#6fae4a', '#5b7d3a');
    // Snow caps are the top slice of each rock cone, so they share its slope.
    for (const [x, z, r, h, snow, c] of [
      [0, -0.2, 1.0, 2.4, 1.05, '#8a8478'],
      [-0.85, 0.35, 0.7, 1.6, 0.6, '#7c776c'],
      [0.8, 0.45, 0.55, 1.2, 0.45, '#948e80'],
    ]) {
      m.cone(r, h, 6, c, { x, z, y: 0.1 });
      m.cone((r * snow) / h, snow, 6, '#ffffff', { x, z, y: 0.1 + h - snow });
    }
    for (const x of [-0.3, 0.2, 1.15]) m.cone(0.16, 0.5, 5, '#2f7a3a', { x, z: 1.0, y: 0.1 });
  },
  monastery(m) {
    m.pad(1.4, '#cdb991', '#9b917e');
    m.box(1.8, 0.65, 1.1, '#f2efe6', { y: 0.1 });
    m.box(1.84, 0.12, 1.14, '#a3332a', { y: 0.68 });
    m.box(1.1, 0.55, 0.75, '#b33a2d', { y: 0.8 });
    m.roof(1.35, 0.45, 0.95, '#e8b13a', { y: 1.35 });
    m.cone(0.08, 0.25, 6, '#f3c43b', { y: 1.78 });
    const cols = ['#2f74d0', '#ffffff', '#c0392b', '#27ae60', '#f1c40f'];
    for (let i = 0; i < 10; i++)
      m.box(0.12, 0.12, 0.02, cols[i % 5], {
        x: -1.0 + i * 0.22,
        y: 1.35 - Math.sin((i / 9) * Math.PI) * 0.2,
        z: 0.75,
      });
    m.dome(0.25, '#ffffff', { x: 1.1, z: 0.6, y: 0.1 });
    m.cone(0.06, 0.3, 5, '#f3c43b', { x: 1.1, z: 0.6, y: 0.33 });
  },
};

const MODEL_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

export function cityModel(city, index) {
  if (city.tier === 'national') return nationalCapital();
  return city.tier === 'capital' ? stateCapital(index + 3) : majorCity(index + 11);
}

export function landmarkModel(lm) {
  const m = new MB();
  (L[lm.type] || L.temple)(m, lm.color);
  return m.build();
}

// All models of one kind share a material, so they draw as one BatchedMesh (one call, plus one for shadows)
// instead of a mesh each. Instance i is geometries[i]; place it with setMatrixAt and hide it with setVisibleAt.
export function batchModels(geometries) {
  let vertices = 0;
  for (const g of geometries) vertices += g.attributes.position.count;
  const batch = new THREE.BatchedMesh(geometries.length, vertices, 0, MODEL_MAT);
  batch.castShadow = batch.receiveShadow = true;
  // The batch spans the whole map; per-model culling happens inside it.
  batch.frustumCulled = false;
  for (const g of geometries) {
    batch.addInstance(batch.addGeometry(g));
    g.dispose();
  }
  return batch;
}
