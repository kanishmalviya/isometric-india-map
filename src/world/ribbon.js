import * as THREE from 'three';

// Flat strip along a polyline of [x, y, z] points. uv.x is distance along the strip, uv.y runs 0..1 across it.
export function ribbonGeometry(lines, width) {
  const pos = [],
    uv = [],
    idx = [];
  let base = 0;
  for (const pts of lines) {
    if (pts.length < 2) continue;
    let dist = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0],
        dz = b[2] - a[2];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      if (i > 0) dist += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);
      const nx = -dz,
        nz = dx;
      const h = width / 2;
      pos.push(p[0] + nx * h, p[1], p[2] + nz * h, p[0] - nx * h, p[1], p[2] - nz * h);
      uv.push(dist, 0, dist, 1);
      if (i > 0) {
        const k = base + (i - 1) * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    base += pts.length * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  geo.setIndex(idx);
  return geo;
}

// Walks a polyline by distance: returns position and heading at arc length s.
export class PathWalker {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++)
      this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    this.length = this.cum[this.cum.length - 1];
  }

  at(s, out) {
    const c = this.cum;
    s = Math.min(Math.max(s, 0), this.length);
    let lo = 0,
      hi = c.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (c[mid] <= s) lo = mid;
      else hi = mid;
    }
    const a = this.pts[lo],
      b = this.pts[hi];
    const f = (s - c[lo]) / (c[hi] - c[lo] || 1);
    out.x = a[0] + (b[0] - a[0]) * f;
    out.y = a[1] + (b[1] - a[1]) * f;
    out.z = a[2] + (b[2] - a[2]) * f;
    out.heading = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    return out;
  }
}
