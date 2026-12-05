import * as THREE from 'three';
import { toWorld } from './geo.js';

export const SPOT_KINDS = {
  fort: { icon: '🏰', label: 'Forts', one: 'Fort', color: '#c8553d' },
  heritage: { icon: '🏛️', label: 'Heritage', one: 'Heritage site', color: '#d99a2b' },
  sacred: { icon: '🛕', label: 'Sacred', one: 'Sacred site', color: '#e2703a' },
  market: { icon: '🛍️', label: 'Markets', one: 'Market', color: '#b04aa8' },
  nature: { icon: '🌳', label: 'Nature', one: 'Park & nature', color: '#3f9a52' },
  museum: { icon: '🖼️', label: 'Museums', one: 'Museum', color: '#3a6fb0' },
};

// Leave City mode when the view widens past this or the camera drifts this far from the city.
export const EXIT_WIDTH = 24;
export const EXIT_DIST = 12;
export const CITY_MAX_ZOOM = 400;

export function spotsFor(spotsByCity, cityName) {
  return spotsByCity[cityName] ?? [];
}

// Centre and zoom that frame every spot, given the camera frustum height and aspect.
export function fitView(points, { aspect = 1.6, frustum = 300, elevation = 52, pad = 0.4 } = {}) {
  if (!points.length) return null;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const [x, z] of points) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const span = Math.max(x1 - x0, z1 - z0) * 1.3 + pad;
  // Ground depth is foreshortened by sin(elevation) on screen, so the visible ground height is larger.
  const visW = frustum * aspect;
  const visH = frustum / Math.sin((elevation * Math.PI) / 180);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, zoom: Math.min(visW, visH) / span };
}

export function shouldExit({ vw, dist }) {
  return vw > EXIT_WIDTH || dist > EXIT_DIST;
}

function makePinGeometry() {
  const stem = new THREE.ConeGeometry(0.28, 1.1, 10);
  stem.rotateX(Math.PI);
  stem.translate(0, 0.55, 0);
  const head = new THREE.SphereGeometry(0.42, 16, 12);
  head.translate(0, 1.3, 0);
  return { stem, head };
}

export function createCityMode({ scene, terrain, labels }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const { stem, head } = makePinGeometry();
  const stemMat = new THREE.MeshLambertMaterial({ color: '#4a3b2c' });
  const headMats = {};
  for (const [k, v] of Object.entries(SPOT_KINDS)) headMats[k] = new THREE.MeshLambertMaterial({ color: v.color });

  let city = null;
  let entries = [];
  let items = [];
  let filter = null;

  function clear() {
    for (const e of entries) group.remove(e.holder);
    for (const it of items) labels.remove(it);
    entries = [];
    items = [];
  }

  function enter(cityEntry, spots) {
    clear();
    city = cityEntry;
    filter = null;
    entries = spots.map((s, i) => {
      const [x, z] = toWorld(s.lon, s.lat);
      const holder = new THREE.Group();
      const y = Math.max(0, terrain.heightAt(s.lon, s.lat));
      holder.position.set(x, y, z);
      const pin = new THREE.Group();
      pin.add(new THREE.Mesh(stem, stemMat), new THREE.Mesh(head, headMats[s.kind] ?? headMats.heritage));
      holder.add(pin);
      group.add(holder);
      const entry = {
        kind: 'spot',
        data: { ...s, place: cityEntry.data.name },
        world: [x, z],
        zoom: null,
        city: cityEntry,
        holder,
        pin,
        baseY: y,
        phase: i * 1.7,
      };
      holder.userData.entry = entry;
      return entry;
    });
    items = entries.map((e) =>
      labels.add({
        text: e.data.name,
        icon: e.data.icon,
        kind: 'spot',
        pos: new THREE.Vector3(e.world[0], e.baseY, e.world[1]),
        offsetY: -6,
        priority: 40,
        entry: e,
        scope: 'city',
      }),
    );
    group.visible = true;
    labels.scope = 'city';
  }

  function exit() {
    clear();
    city = null;
    filter = null;
    group.visible = false;
    labels.scope = null;
  }

  function setFilter(kind) {
    filter = kind;
    for (const e of entries) e.holder.visible = !filter || e.data.kind === filter;
    for (const it of items) it.hidden = !!filter && it.entry.data.kind !== filter;
  }

  function update(t, vw, lite) {
    if (!city) return;
    const s = vw * 0.018;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      e.holder.scale.setScalar(s);
      e.pin.position.y = lite ? 0 : Math.sin(t * 2 + e.phase) * 0.12;
      items[i].pos.y = e.baseY + 1.9 * s;
    }
  }

  function pickables() {
    const out = [];
    for (const e of entries) if (e.holder.visible) out.push(e.holder);
    return out;
  }

  return {
    group,
    enter,
    exit,
    update,
    setFilter,
    pickables,
    active: () => !!city,
    city: () => city,
    spots: () => entries,
    filter: () => filter,
    find: (pred) => entries.find(pred) ?? null,
  };
}
