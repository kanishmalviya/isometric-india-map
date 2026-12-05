import * as THREE from 'three';

// HTML labels projected from world space with LOD + priority-based collision culling.
export class Labels {
  constructor(container, camera) {
    this.el = container;
    this.camera = camera;
    this.items = [];
    this.enabled = true;
    // Only labels whose `scope` matches are shown; null is the normal map, 'city' is City mode.
    this.scope = null;
    this.v = new THREE.Vector3();
  }

  // opts: { text, pos:Vector3, kind, priority, minW, maxW, icon, data, layer, group, scope }
  // `layer` and the optional parent `group` must both be switched on for the label to show.
  add(opts) {
    const div = document.createElement('div');
    div.className = `label label-${opts.kind}`;
    if (opts.icon) {
      const icon = document.createElement('span');
      icon.className = 'label-icon';
      icon.textContent = opts.icon;
      const text = document.createElement('span');
      text.textContent = opts.text;
      div.append(icon, text);
    } else {
      div.textContent = opts.text;
    }
    div.style.display = 'none';
    this.el.appendChild(div);
    const item = { ...opts, div, w: 0, h: 0, shown: false, rect: null };
    if (opts.entry) div.classList.add('clickable');
    this.items.push(item);
    return item;
  }

  remove(item) {
    const i = this.items.indexOf(item);
    if (i >= 0) this.items.splice(i, 1);
    item.div.remove();
  }

  // Labels don't receive pointer events (so drag/wheel reach the map); clicks are hit-tested here instead.
  hit(clientX, clientY) {
    const b = this.el.getBoundingClientRect();
    const x = clientX - b.left,
      y = clientY - b.top;
    for (const it of this.items) {
      const r = it.rect;
      if (it.shown && it.entry && r && x >= r.l && x <= r.r && y >= r.t && y <= r.b) return it.entry;
    }
    return null;
  }

  update(viewWidth, layers) {
    const W = this.el.clientWidth,
      H = this.el.clientHeight;
    const placed = [];
    const vis = [];
    for (const it of this.items) {
      const ok =
        this.enabled &&
        !it.hidden &&
        (it.scope ?? null) === this.scope &&
        (!it.layer || layers[it.layer] !== false) &&
        (!it.group || layers[it.group] !== false) &&
        viewWidth <= (it.maxW ?? Infinity) &&
        viewWidth >= (it.minW ?? 0);
      if (!ok) {
        this.hide(it);
        continue;
      }
      this.v.copy(it.pos).project(this.camera);
      const x = (this.v.x * 0.5 + 0.5) * W,
        y = (-this.v.y * 0.5 + 0.5) * H;
      if (x < -100 || x > W + 100 || y < -50 || y > H + 50) {
        this.hide(it);
        continue;
      }
      vis.push({ it, x, y });
    }
    vis.sort((a, b) => b.it.priority - a.it.priority);
    for (const { it, x, y } of vis) {
      if (!it.w) {
        it.div.style.display = '';
        it.w = it.div.offsetWidth;
        it.h = it.div.offsetHeight;
      }
      const ox = it.offsetY ?? 0;
      const r = { l: x - it.w / 2 - 2, r: x + it.w / 2 + 2, t: y - it.h + ox - 2, b: y + ox + 2 };
      if (placed.some((p) => r.l < p.r && r.r > p.l && r.t < p.b && r.b > p.t)) {
        this.hide(it);
        continue;
      }
      placed.push(r);
      it.rect = { l: x - it.w / 2, r: x + it.w / 2, t: y - it.h + ox, b: y + ox };
      it.div.style.display = '';
      it.div.style.transform = `translate(${(x - it.w / 2).toFixed(1)}px, ${(y - it.h + ox).toFixed(1)}px)`;
      it.shown = true;
    }
  }

  hide(it) {
    if (it.shown || it.div.style.display !== 'none') {
      it.div.style.display = 'none';
      it.shown = false;
    }
  }
}
