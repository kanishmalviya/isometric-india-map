import * as THREE from 'three';

const byPriority = (a, b) => b.priority - a.priority;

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
    // Reused every frame so update() allocates nothing: candidates, and placed boxes as flat l,r,t,b runs.
    this.vis = [];
    this.placed = [];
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
    const item = {
      ...opts,
      div,
      w: 0,
      h: 0,
      shown: false,
      displayed: false,
      rect: null,
      sx: 0,
      sy: 0,
      tx: NaN,
      ty: NaN,
    };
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
    const vis = this.vis;
    const placed = this.placed;
    vis.length = 0;
    let np = 0;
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
      it.sx = x;
      it.sy = y;
      vis.push(it);
    }
    vis.sort(byPriority);
    for (const it of vis) {
      if (!it.w) {
        this.show(it);
        it.w = it.div.offsetWidth;
        it.h = it.div.offsetHeight;
      }
      const l = it.sx - it.w / 2,
        t = it.sy - it.h + (it.offsetY ?? 0);
      const r = l + it.w,
        b = t + it.h;
      let hit = false;
      for (let i = 0; i < np; i += 4) {
        if (l - 2 < placed[i + 1] && r + 2 > placed[i] && t - 2 < placed[i + 3] && b + 2 > placed[i + 2]) {
          hit = true;
          break;
        }
      }
      if (hit) {
        this.hide(it);
        continue;
      }
      placed[np++] = l - 2;
      placed[np++] = r + 2;
      placed[np++] = t - 2;
      placed[np++] = b + 2;
      if (it.rect) {
        it.rect.l = l;
        it.rect.r = r;
        it.rect.t = t;
        it.rect.b = b;
      } else it.rect = { l, r, t, b };
      this.show(it);
      // Only touch the DOM when the label moved by a visible amount (transforms are written to 0.1px).
      const tx = Math.round(l * 10),
        ty = Math.round(t * 10);
      if (tx !== it.tx || ty !== it.ty) {
        it.tx = tx;
        it.ty = ty;
        it.div.style.transform = `translate(${(tx / 10).toFixed(1)}px, ${(ty / 10).toFixed(1)}px)`;
      }
      it.shown = true;
    }
  }

  show(it) {
    if (!it.displayed) {
      it.div.style.display = '';
      it.displayed = true;
    }
  }

  hide(it) {
    if (it.shown || it.displayed) {
      it.div.style.display = 'none';
      it.shown = false;
      it.displayed = false;
    }
  }
}
