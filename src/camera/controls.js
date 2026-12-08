import * as THREE from 'three';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const TWIST_LATCH = THREE.MathUtils.degToRad(4);

// Google-Maps-like controls for a tilted, rotatable orthographic camera.
export class MapControls {
  constructor(camera, dom, opts = {}) {
    this.camera = camera;
    this.dom = dom;
    this.elevation = THREE.MathUtils.degToRad(opts.elevation ?? 52);
    this.minZoom = opts.minZoom ?? 0.8;
    this.maxZoom = opts.maxZoom ?? 40;
    this.bounds = opts.bounds ?? { minX: -160, maxX: 160, minZ: -180, maxZ: 190 };
    this.view = opts.view ?? null;
    this.target = new THREE.Vector3(0, 1.2, 0);
    this.azimuth = this.azimuthT = 0;
    this.logZ = this.logZT = Math.log(camera.zoom);
    this.anchor = new THREE.Vector2();
    this.velocity = new THREE.Vector2();
    this.zoomVel = 0;
    this.rotVel = 0;
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
    this.ray = new THREE.Raycaster();
    this.pointers = new Map();
    this.flight = null;
    this.keys = new Set();
    this.listeners = { click: [], hover: [], change: [], zoom: [], rotate: [] };
    this.changed = true;
    this.place();
    this.bind();
  }

  on(evt, fn) {
    this.listeners[evt].push(fn);
  }
  emit(evt, ...a) {
    for (const fn of this.listeners[evt]) fn(...a);
  }

  ndc(e) {
    const r = this.dom.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  ground(ndc, out = new THREE.Vector3()) {
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(this.plane, out) || out.copy(this.target);
  }
  place() {
    const c = this.camera;
    const b = this.bounds;
    this.target.x = THREE.MathUtils.clamp(this.target.x, b.minX, b.maxX);
    this.target.z = THREE.MathUtils.clamp(this.target.z, b.minZ, b.maxZ);
    // Keep the visible ground footprint inside the content rect so the board edge never shows;
    // when the view is wider than the rect on an axis, centre on it instead.
    const v = this.view;
    if (v) {
      const hw = c.right / c.zoom,
        hd = c.top / c.zoom / Math.sin(this.elevation);
      const ca = Math.abs(Math.cos(this.azimuth)),
        sa = Math.abs(Math.sin(this.azimuth));
      const fit = (t, min, max, half) =>
        max - min <= half * 2 ? (min + max) / 2 : THREE.MathUtils.clamp(t, min + half, max - half);
      this.target.x = fit(this.target.x, v.minX, v.maxX, ca * hw + sa * hd);
      this.target.z = fit(this.target.z, v.minZ, v.maxZ, sa * hw + ca * hd);
    }
    const d = 500;
    const h = Math.cos(this.elevation) * d;
    c.position.set(
      this.target.x + Math.sin(this.azimuth) * h,
      this.target.y + Math.sin(this.elevation) * d,
      this.target.z + Math.cos(this.azimuth) * h,
    );
    c.lookAt(this.target);
    c.updateMatrixWorld();
    this.changed = true;
  }
  setZoom(z) {
    this.logZ = Math.log(THREE.MathUtils.clamp(z, this.minZoom, this.maxZoom));
    this.camera.zoom = Math.exp(this.logZ);
    this.camera.updateProjectionMatrix();
  }
  zoomBy(factor, ndc = new THREE.Vector2(0, 0)) {
    this.flight = null;
    this.anchor.copy(ndc);
    this.logZT = THREE.MathUtils.clamp(this.logZT + Math.log(factor), Math.log(this.minZoom), Math.log(this.maxZoom));
    this.emit('zoom', factor);
  }
  rotateBy(rad) {
    this.flight = null;
    this.azimuthT += rad;
  }
  // Animate back to north-up via the shortest turn.
  resetNorth() {
    this.flight = null;
    this.rotVel = 0;
    this.azimuthT = this.azimuth - wrap(this.azimuth);
    this.emit('rotate', 'north');
  }
  // Bearing in radians, normalised to (-PI, PI].
  bearing() {
    return wrap(this.azimuth);
  }
  // Visible ground width in world units (used for level-of-detail).
  viewWidth() {
    const c = this.camera;
    return (c.right - c.left) / c.zoom;
  }
  setView({ x, z, zoom, azimuth }) {
    this.flight = null;
    this.velocity.set(0, 0);
    if (x != null) this.target.x = x;
    if (z != null) this.target.z = z;
    if (zoom != null) {
      this.setZoom(zoom);
      this.logZT = this.logZ;
    }
    if (azimuth != null) this.azimuth = this.azimuthT = azimuth;
    this.place();
  }

  flyTo(x, z, zoom, duration = 1400, azimuth) {
    const from = { x: this.target.x, z: this.target.z, lz: this.logZ, az: this.azimuth };
    const lz = Math.log(THREE.MathUtils.clamp(zoom ?? this.camera.zoom, this.minZoom, this.maxZoom));
    const az = azimuth == null ? this.azimuth : this.azimuth + wrap(azimuth - this.azimuth);
    const dist = Math.hypot(x - from.x, z - from.z);
    const hop = Math.min(1.4, dist / Math.max(40, this.viewWidth()));
    this.velocity.set(0, 0);
    this.rotVel = 0;
    // With reduced motion the camera jumps straight there on the next frame.
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.flight = { from, to: { x, z, lz, az }, hop, t: 0, duration: still ? 0 : duration };
  }

  bind() {
    const el = this.dom;
    el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.flight = null;
      this.velocity.set(0, 0);
      this.zoomVel = this.rotVel = 0;
      const rotate = e.pointerType === 'mouse' && (e.button === 2 || e.ctrlKey || e.altKey);
      this.pointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        t: performance.now(),
        rotate,
        type: e.pointerType,
      });
      this.startGesture();
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse') this.emit('hover', this.ndc(e), e);
        return;
      }
      const px = p.x;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.rotate) this.mouseRotate(e.clientX - px);
      else this.moveGesture();
    });
    const end = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const wasMulti = this.pointers.size >= 2;
      const now = performance.now();
      this.pointers.delete(e.pointerId);
      const moved = Math.hypot(e.clientX - p.sx, e.clientY - p.sy);
      const tap = moved < 6 && now - p.t < 500;
      if (p.rotate) {
        this.azimuthT = this.azimuth;
      } else if (tap && this.pointers.size === 0 && !this.wasPinch) {
        this.emit('click', this.ndc(e), e);
        if (p.type !== 'mouse') this.touchTap(e, now);
      }
      let twoTap = false;
      if (wasMulti && this.pinch?.d) {
        // Two-finger tap zooms out; a released pinch/twist keeps a little momentum.
        const quick = now - this.pinch.t0 < 260 && !this.pinch.moved;
        if (quick) {
          twoTap = this.pointers.size === 0;
          this.pinch.tapped = this.pointers.size === 1;
        } else {
          const c = this.clientNdc(this.centroid({ x: e.clientX, y: e.clientY }));
          this.anchor.copy(c);
          this.logZT = THREE.MathUtils.clamp(
            this.logZ + THREE.MathUtils.clamp(this.zoomVel * 140, -0.45, 0.45),
            Math.log(this.minZoom),
            Math.log(this.maxZoom),
          );
          this.azimuthT = this.azimuth + THREE.MathUtils.clamp(this.rotVel * 140, -0.35, 0.35);
        }
      } else if (this.pinch?.tapped && this.pointers.size === 0) {
        twoTap = tap && now - p.t < 400;
      }
      if (twoTap) this.zoomBy(0.5, this.ndc(e));
      if (this.pointers.size === 0) {
        this.wasPinch = false;
        if (now - this.lastMove > 80) this.velocity.set(0, 0);
      }
      this.startGesture(true);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.emit('hover', null, e));
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
        if (e.altKey) this.rotateBy(dy * 0.002);
        else this.zoomBy(Math.exp(-dy * 0.0016), this.ndc(e));
      },
      { passive: false },
    );
    el.addEventListener('dblclick', (e) => {
      if (performance.now() - (this.lastTouch ?? -1e9) < 900) return;
      this.zoomBy(e.shiftKey ? 0.5 : 2, this.ndc(e));
    });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === '+' || e.key === '=') this.zoomBy(1.6);
      else if (e.key === '-' || e.key === '_') this.zoomBy(1 / 1.6);
      else if (e.key === 'n' || e.key === 'N') this.resetNorth();
      else this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  touchTap(e, now) {
    this.lastTouch = now;
    const prev = this.prevTap;
    if (prev && now - prev.t < 320 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40) {
      this.zoomBy(2, this.ndc(e));
      this.prevTap = null;
    } else {
      this.prevTap = { t: now, x: e.clientX, y: e.clientY };
    }
  }
  mouseRotate(dxPx) {
    const a = (dxPx / Math.max(300, this.dom.clientWidth)) * Math.PI * 1.4;
    this.azimuth += a;
    this.azimuthT = this.azimuth;
    this.place();
  }

  centroid(extra) {
    let x = 0,
      y = 0,
      n = 0;
    for (const p of this.pointers.values()) {
      if (p.rotate) continue;
      x += p.x;
      y += p.y;
      n++;
    }
    if (extra) {
      x += extra.x;
      y += extra.y;
      n++;
    }
    return { x: x / Math.max(1, n), y: y / Math.max(1, n) };
  }
  pair() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  clientNdc(c) {
    return this.ndc({ clientX: c.x, clientY: c.y });
  }
  startGesture(keepPinch = false) {
    const touches = [...this.pointers.values()].filter((p) => !p.rotate);
    if (touches.length === 0) return;
    const c = this.centroid();
    this.grab = this.ground(this.clientNdc(c)).clone();
    const prevTapped = keepPinch && this.pinch?.tapped;
    if (touches.length >= 2) {
      const pr = this.pair();
      this.pinch = {
        d: pr.d,
        a: pr.a,
        lz: this.logZ,
        az: this.azimuth,
        twist: false,
        t0: performance.now(),
        moved: false,
      };
      this.wasPinch = true;
    } else {
      this.pinch = prevTapped ? { tapped: true } : null;
    }
    this.logZT = this.logZ;
    this.azimuthT = this.azimuth;
  }
  moveGesture() {
    if (!this.grab) return;
    const t = performance.now();
    const dt = Math.max(1, t - (this.lastMove ?? t - 16));
    const c = this.clientNdc(this.centroid());
    if (this.pinch?.d) {
      const pr = this.pair();
      const lz0 = this.logZ,
        az0 = this.azimuth;
      const s = pr.d / Math.max(1, this.pinch.d);
      if (Math.abs(s - 1) > 0.02) this.pinch.moved = true;
      this.setZoom(Math.exp(this.pinch.lz) * s);
      this.logZT = this.logZ;
      let da = wrap(pr.a - this.pinch.a);
      if (!this.pinch.twist && Math.abs(da) > TWIST_LATCH) {
        // Latch in from the current angle so the map doesn't jump by the dead-zone.
        this.pinch.twist = true;
        this.pinch.a = pr.a;
        this.pinch.az = this.azimuth;
        da = 0;
      }
      if (this.pinch.twist) {
        this.pinch.moved = true;
        this.azimuth = this.pinch.az + da;
        this.azimuthT = this.azimuth;
      }
      this.zoomVel = THREE.MathUtils.lerp(this.zoomVel, (this.logZ - lz0) / dt, 0.35);
      this.rotVel = THREE.MathUtils.lerp(this.rotVel, (this.azimuth - az0) / dt, 0.35);
      this.place();
    }
    const now = this.ground(c);
    const dx = this.grab.x - now.x,
      dz = this.grab.z - now.z;
    if (Math.hypot(dx, dz) > 0) {
      if (this.pinch?.d && Math.hypot(dx, dz) > this.viewWidth() * 0.004) this.pinch.moved = true;
      this.target.x += dx;
      this.target.z += dz;
      this.place();
    }
    this.velocity.lerp(new THREE.Vector2(dx / dt, dz / dt), 0.5);
    this.lastMove = t;
  }

  update(dt) {
    const ms = dt * 1000;
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + ms / f.duration);
      const k = ease(f.t);
      this.target.x = f.from.x + (f.to.x - f.from.x) * k;
      this.target.z = f.from.z + (f.to.z - f.from.z) * k;
      this.azimuth = this.azimuthT = f.from.az + (f.to.az - f.from.az) * k;
      const lz = f.from.lz + (f.to.lz - f.from.lz) * k - f.hop * Math.sin(Math.PI * k);
      this.setZoom(Math.exp(lz));
      this.logZT = this.logZ;
      this.place();
      if (f.t >= 1) this.flight = null;
    }
    if (this.pointers.size === 0 && this.velocity.lengthSq() > 1e-8) {
      this.target.x += this.velocity.x * ms;
      this.target.z += this.velocity.y * ms;
      this.velocity.multiplyScalar(0.0025 ** dt);
      if (this.velocity.lengthSq() < 1e-7) this.velocity.set(0, 0);
      this.place();
    }
    if (this.keys.size) {
      const k = this.keys;
      const rot = (k.has('e') ? 1 : 0) - (k.has('q') ? 1 : 0);
      if (rot) this.rotateBy(rot * dt * 1.6);
      const speed = this.viewWidth() * 0.8 * dt;
      const dx = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
      const dz = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
      if (dx || dz) {
        this.flight = null;
        const cs = Math.cos(this.azimuth),
          sn = Math.sin(this.azimuth);
        // Screen-right is (cos, -sin) and screen-down is (sin, cos) in world XZ.
        this.target.x += (dx * cs + dz * sn) * speed;
        this.target.z += (-dx * sn + dz * cs) * speed;
        this.place();
      }
    }
    if (!this.flight && Math.abs(this.azimuthT - this.azimuth) > 1e-4) {
      this.azimuth += (this.azimuthT - this.azimuth) * (1 - Math.exp(-dt * 9));
      if (Math.abs(this.azimuthT - this.azimuth) < 1e-4) this.azimuth = this.azimuthT;
      this.place();
    }
    if (Math.abs(this.logZT - this.logZ) > 1e-4) {
      const before = this.ground(this.anchor).clone();
      this.setZoom(Math.exp(this.logZ + (this.logZT - this.logZ) * (1 - Math.exp(-dt * 14))));
      this.place();
      const after = this.ground(this.anchor);
      this.target.x += before.x - after.x;
      this.target.z += before.z - after.z;
      this.place();
    }
    const c = this.changed;
    this.changed = false;
    if (c) this.emit('change');
    return c;
  }
}
