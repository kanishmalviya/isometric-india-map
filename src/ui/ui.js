import * as THREE from 'three';
import { SPOT_KINDS } from '../citymode.js';
import { polygonsOf, toWorld } from '../geo.js';
import {
  LAYER_IDS,
  LAYERS_KEY,
  MAP_LAYERS,
  PRESETS,
  parseLayerPrefs,
  presetOf,
  SPOT_LAYERS,
  serializeLayerPrefs,
} from '../layers.js';
import { clueFor, kmBetween, nearestFirst, nextAward } from '../passport.js';
import { createPopovers } from './popovers.js';

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TIER = { national: ['National Capital', '👑'], capital: ['State Capital', '🏛️'], major: ['Major City', '🏙️'] };

function setupWorld(env) {
  const slider = $('world-time'),
    clock = $('world-clock'),
    auto = $('world-auto'),
    chip = $('world-chip'),
    seasonIcon = $('world-season'),
    navIcon = $('nav-world-icon');
  const buttons = [...document.querySelectorAll('#world-seasons [data-season]')];
  const icon = (h) => (h < 5 || h >= 19.5 ? '🌙' : h < 7.5 ? '🌅' : h < 17 ? '☀️' : '🌇');
  let shown = -1,
    time = '05:00';
  // The chip is a status line: time and season at a glance; its label says what it opens.
  function labelChip() {
    const season = buttons.find((b) => b.dataset.season === env.env.season)?.getAttribute('aria-label') ?? '';
    chip.setAttribute('aria-label', `Time and season: ${time}${season ? `, ${season}` : ''}. Change them`);
  }
  env.env.onHour = (h) => {
    const m = Math.floor(h * 60) % 1440;
    if (m === shown) return;
    shown = m;
    time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    clock.textContent = `${icon(h)} ${time}`;
    if (document.activeElement !== slider) slider.value = h;
    labelChip();
  };
  function syncAuto() {
    const on = !!env.env.auto;
    auto.classList.toggle('on', on);
    auto.textContent = on ? '⏸' : '▶';
    auto.title = on ? 'Pause the day/night cycle' : 'Play the day/night cycle';
    auto.setAttribute('aria-label', auto.title);
  }
  function syncSeason() {
    for (const o of buttons) {
      const on = o.dataset.season === env.env.season;
      o.classList.toggle('on', on);
      o.setAttribute('aria-pressed', String(on));
      if (on) seasonIcon.textContent = navIcon.textContent = o.textContent;
    }
    labelChip();
  }
  slider.addEventListener('input', () => {
    env.setHour(+slider.value);
    env.setAuto(false);
    syncAuto();
  });
  auto.addEventListener('click', () => {
    env.setAuto(!env.env.auto);
    syncAuto();
  });
  for (const b of buttons) {
    b.addEventListener('click', () => {
      env.setSeason(b.dataset.season);
      syncSeason();
    });
  }
  // Re-sync controls after the world state changes from outside (e.g. a shared link).
  function sync() {
    syncSeason();
    syncAuto();
    slider.value = env.env.hour;
  }
  sync();
  return sync;
}

export function setupUI(ctx) {
  const { controls, data, places, onSelect, onLayer } = ctx;

  // ---------- responsive HUD scale ----------
  const rootStyle = document.documentElement.style;
  const foot = document.querySelector('.attribution');
  const nav = $('bottom-nav');
  const topbar = document.querySelector('.topbar');
  const app = $('app');
  const coarse = window.matchMedia('(pointer: coarse)');
  function layoutHUD() {
    const w = window.innerWidth,
      h = window.innerHeight;
    const vmin = Math.min(w, h);
    // Fluid scale: ~0.8 on phones, ~1 on laptops, up to 1.8 on 4K TVs. Touch phones get a slightly higher floor
    // so buttons stay comfortable to tap.
    const floor = coarse.matches ? 0.9 : 0.8;
    const ui = Math.min(1.8, Math.max(floor, 0.55 + vmin * 0.0005));
    const fh = foot ? foot.offsetHeight : 22;
    rootStyle.setProperty('--ui', ui.toFixed(3));
    rootStyle.setProperty('--hud-w', `${(w / ui).toFixed(1)}px`);
    rootStyle.setProperty('--hud-h', `${(h / ui).toFixed(1)}px`);
    rootStyle.setProperty('--foot', `${(fh / ui).toFixed(1)}px`);
    rootStyle.setProperty('--foot-px', `${fh}px`);
    // The bottom bar only shows on phones and short screens (CSS decides); everything else sits above it.
    const nh = nav && nav.getClientRects().length ? nav.getBoundingClientRect().height : 0;
    rootStyle.setProperty('--nav', `${(nh / ui).toFixed(1)}px`);
    rootStyle.setProperty('--nav-px', `${nh.toFixed(1)}px`);
    app.classList.toggle('has-nav', nh > 0);
    // Bottom edge of the top bar (search + chips), so cards and pills never slide under it.
    const tb = topbar ? topbar.getBoundingClientRect().bottom : 70 * ui;
    rootStyle.setProperty('--top', `${(tb / ui).toFixed(1)}px`);
  }
  layoutHUD();
  window.addEventListener('resize', layoutHUD);
  coarse.addEventListener?.('change', layoutHUD);
  // Phones fire resize late (or not at all) after a rotation; re-measure once the new size has settled.
  window.addEventListener('orientationchange', () => setTimeout(layoutHUD, 250));
  const popovers = createPopovers({ scrim: $('hud-scrim') });
  // Filled in by the quest-bar section below; earlier sections (card, city mode) call it when they change.
  const quest = { refresh: () => {} };
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(layoutHUD);
    if (foot) ro.observe(foot);
    if (nav) ro.observe(nav);
    if (topbar) ro.observe(topbar);
  }

  // ---------- info card ----------
  const card = $('card');
  let cardTarget = null;
  const cardStamp = $('card-stamp');
  const cardStampBtn = $('card-stamp-btn');
  function syncCardStamp(entry, fresh = false) {
    const stamped = !!entry && !!ctx.passport?.has(entry);
    cardStamp.hidden = !stamped;
    cardStamp.classList.toggle('fresh', fresh);
    cardStampBtn.hidden = !entry || entry.kind === 'spot' || !ctx.passport || stamped;
    quest.refresh();
  }

  // "Things to see" list with kind filters, shown on the city card inside City Explorer.
  function spotSection() {
    const spots = ctx.cityMode.spots();
    const wrap = document.createElement('div');
    wrap.className = 'city-spots';
    const title = document.createElement('div');
    title.className = 'city-spots-title';
    title.textContent = `Things to see (${spots.length})`;
    const chips = document.createElement('div');
    chips.className = 'city-spots-chips';
    const list = document.createElement('ul');
    list.className = 'city-spots-list';
    const kinds = [...new Set(spots.map((e) => e.data.kind))];
    const rows = spots.map((e) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      const ic = document.createElement('span');
      ic.className = 'ic';
      ic.textContent = e.data.icon;
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = e.data.name;
      const kd = document.createElement('small');
      kd.textContent = SPOT_KINDS[e.data.kind]?.one ?? '';
      b.append(ic, nm, kd);
      b.addEventListener('click', () => {
        onSelect(e);
        flyToEntry(e);
      });
      li.appendChild(b);
      list.appendChild(li);
      return { li, kind: e.data.kind };
    });
    const chipEls = [];
    const apply = (kind) => {
      ctx.onSpotFilter?.(kind);
      for (const c of chipEls) c.el.classList.toggle('on', c.kind === kind);
      for (const r of rows) r.li.hidden = !!kind && r.kind !== kind;
    };
    for (const kind of [null, ...kinds]) {
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'chip';
      c.textContent = kind ? `${SPOT_KINDS[kind].icon} ${SPOT_KINDS[kind].label}` : 'All';
      c.addEventListener('click', () => apply(kind === ctx.cityMode.filter() ? null : kind));
      chips.appendChild(c);
      chipEls.push({ el: c, kind });
    }
    wrap.append(title, chips, list);
    apply(ctx.cityMode.filter());
    return wrap;
  }
  function showCard(entry) {
    app.classList.toggle('card-open', !!entry);
    cardTarget = entry ?? null;
    syncCardStamp(entry);
    if (!entry) {
      card.hidden = true;
      return;
    }
    const d = entry.data;
    let kicker, icon, body;
    const inCity = !!ctx.cityMode && ctx.cityMode.city() === entry;
    const spotN = entry.kind === 'city' && !inCity ? (ctx.spotCount?.(entry) ?? 0) : 0;
    if (entry.kind === 'spot') {
      const k = SPOT_KINDS[d.kind];
      kicker = `${k?.one ?? 'Spot'} · ${d.place}`;
      icon = d.icon;
      body = `<dl class="stats"><dt>City</dt><dd>${esc(d.place)}</dd><dt>Location</dt><dd>${d.lat.toFixed(3)}°N, ${d.lon.toFixed(3)}°E</dd></dl><p>${esc(d.desc)}</p>`;
    } else if (entry.kind === 'state') {
      const info = d.info || {};
      kicker = info.type || 'Region';
      icon = info.type === 'Union Territory' ? '🏳️' : '🚩';
      body = `<dl class="stats"><dt>Capital</dt><dd>${esc(info.capital ?? '—')}</dd><dt>Population</dt><dd>${esc(info.pop ?? '—')} <small>(2011)</small></dd><dt>Area</dt><dd>${Math.round(d.areaKm ?? 0).toLocaleString('en-IN')} km²</dd></dl><p>${esc(info.known ?? '')}</p>`;
    } else if (entry.kind === 'city') {
      [kicker, icon] = TIER[d.tier];
      body = `<dl class="stats"><dt>State / UT</dt><dd>${esc(d.state)}</dd><dt>Location</dt><dd>${d.lat.toFixed(2)}°N, ${d.lon.toFixed(2)}°E</dd></dl><p>${esc(d.info)}</p>`;
    } else {
      kicker = d.type === 'tiger' || d.type === 'rhino' ? 'Wildlife' : 'Landmark';
      icon = d.icon;
      body = `<dl class="stats"><dt>Where</dt><dd>${esc(d.place)}</dd><dt>Location</dt><dd>${d.lat.toFixed(2)}°N, ${d.lon.toFixed(2)}°E</dd></dl><p>${esc(d.desc)}</p>`;
    }
    $('card-kicker').textContent = kicker;
    $('card-icon').textContent = icon;
    $('card-title').textContent = d.name;
    const cardBody = $('card-body');
    cardBody.innerHTML = body;
    if (spotN) {
      const hint = document.createElement('p');
      hint.className = 'city-hint';
      hint.textContent = `🔎 Press Explore to see ${spotN} places to visit here.`;
      cardBody.appendChild(hint);
    }
    if (inCity) cardBody.appendChild(spotSection());
    cardFly.hidden = inCity;
    cardFly.textContent = spotN ? 'Explore city ➜' : 'Visit ➜';
    card.classList.toggle('card-city', inCity);
    card.hidden = false;
    // The card element is reused: start each place at the top so its title and ✕ are in view.
    card.scrollTop = 0;
    card.style.animation = 'none';
    void card.offsetWidth;
    card.style.animation = '';
  }
  $('card-close').addEventListener('click', () => onSelect(null));
  const cardFly = $('card-fly');
  cardFly.addEventListener('click', () => {
    if (!cardTarget) return;
    if (ctx.onVisit?.(cardTarget)) ctx.sound?.sfx('fly');
    else flyToEntry(cardTarget);
  });

  // Back pill shown while exploring a city.
  const cityBack = $('city-back');
  cityBack.addEventListener('click', () => ctx.onExitCity?.());
  function setCityMode(city) {
    document.body.classList.toggle('city-mode', !!city);
    cityBack.hidden = !city;
    $('city-back-name').textContent = city ? city.data.name : '';
    quest.refresh();
  }

  function flyToEntry(entry) {
    const [x, z] = entry.world;
    ctx.sound?.sfx('fly');
    controls.flyTo(x, z, entry.zoom);
  }

  // ---------- search ----------
  const index = [
    ...data.states.features.map((f) => ({
      kind: 'state',
      name: f.properties.name,
      sub: places.STATE_INFO[f.properties.name]?.type ?? 'Region',
      icon: '🚩',
    })),
    ...places.CITIES.map((c) => ({ kind: 'city', name: c.name, sub: c.state, icon: TIER[c.tier][1] })),
    ...places.LANDMARKS.map((l) => ({ kind: 'landmark', name: l.name, sub: l.place, icon: l.icon })),
  ];
  const input = $('search');
  const list = $('results');
  let hits = [];
  let active = 0;
  function render() {
    const q = input.value.trim().toLowerCase();
    if (!q) {
      list.hidden = true;
      return;
    }
    hits = index
      .map((it) => {
        const n = it.name.toLowerCase();
        const i = n.indexOf(q);
        const score = n === q ? 0 : i === 0 ? 1 : i > 0 ? 2 : it.sub.toLowerCase().includes(q) ? 3 : -1;
        return { it, score };
      })
      .filter((h) => h.score >= 0)
      .sort((a, b) => a.score - b.score || a.it.name.localeCompare(b.it.name))
      .slice(0, 9)
      .map((h) => h.it);
    active = 0;
    list.innerHTML = hits.length
      ? hits
          .map(
            (h, i) =>
              `<li data-i="${i}" class="${i === 0 ? 'active' : ''}"><span>${h.icon}</span><span>${esc(h.name)}</span><small>${esc(h.sub)}</small></li>`,
          )
          .join('')
      : '<li><span>🤷</span><span>No places found</span></li>';
    list.hidden = false;
  }
  function choose(h) {
    if (!h) return;
    input.value = '';
    list.hidden = true;
    input.blur();
    const entry = ctx.lookup(h.kind, h.name);
    if (entry) {
      onSelect(entry);
      flyToEntry(entry);
    }
  }
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length);
      for (const [i, li] of [...list.children].entries()) li.classList.toggle('active', i === active);
    } else if (e.key === 'Enter') choose(hits[active]);
    else if (e.key === 'Escape') {
      input.value = '';
      list.hidden = true;
      input.blur();
    }
  });
  list.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) {
      e.preventDefault();
      choose(hits[+li.dataset.i]);
    }
  });
  input.addEventListener('blur', () => setTimeout(() => (list.hidden = true), 150));
  window.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input) {
      e.preventDefault();
      input.focus();
    }
  });

  // ---------- layers & buttons ----------
  // Layer tiles and the "Places to show" switches are built from layers.js so the list lives in one place.
  // Each is a label around a real checkbox, so keyboards, screen readers and TV remotes get native toggles.
  function layerToggle(cls, { id, title, icon }) {
    const label = document.createElement('label');
    label.className = cls;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.layer = id;
    cb.checked = true;
    const ic = document.createElement('b');
    ic.setAttribute('aria-hidden', 'true');
    ic.textContent = icon;
    const name = document.createElement('span');
    name.textContent = title;
    label.append(cb, ic, name);
    if (cls === 'switch-row') {
      const sw = document.createElement('i');
      sw.className = 'sw';
      sw.setAttribute('aria-hidden', 'true');
      label.append(sw);
    }
    return label;
  }
  $('layer-tiles').append(...MAP_LAYERS.map((l) => layerToggle('tile', l)));
  // "Places to show": the tourist-spot types as switches behind their own button, with a badge counting hidden ones.
  $('filter-list').append(...SPOT_LAYERS.map((l) => layerToggle('switch-row', l)));
  const filterBtn = $('filter-btn'),
    filterCount = $('filter-count');
  popovers.register('filter', $('filter-pop'), [filterBtn]);
  $('filter-all').addEventListener('click', () => {
    setLayers({ ...layers, ...Object.fromEntries(SPOT_LAYERS.map((l) => [l.id, true])) });
    toast('🎚️ Showing every type of place');
  });
  $('filter-landmarks').addEventListener('click', () => setLayers({ ...layers, landmarks: true }));
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) popovers.toggle('filter');
  });
  const presetBtns = PRESETS.map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.textContent = `${p.icon} ${p.title}`;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      setLayers(p.layers);
      toast(`${p.icon} ${p.title} map`);
    });
    b.dataset.preset = p.id;
    return b;
  });
  $('layer-presets').append(...presetBtns);
  popovers.register('layers', $('layers-pop'), [$('layers-btn'), $('nav-layers')]);
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if ((e.key === 'l' || e.key === 'L') && !e.ctrlKey && !e.metaKey && !e.altKey) popovers.toggle('layers');
  });

  const layers = loadLayers();
  const layerBoxes = [...document.querySelectorAll('[data-layer]')];
  function loadLayers() {
    try {
      return parseLayerPrefs(localStorage.getItem(LAYERS_KEY));
    } catch {
      return parseLayerPrefs(null);
    }
  }
  function saveLayers() {
    try {
      localStorage.setItem(LAYERS_KEY, serializeLayerPrefs(layers));
    } catch {}
  }
  // State is mirrored as classes (not :has()) so the look is right in every browser.
  function syncLayerControls() {
    for (const cb of layerBoxes) {
      cb.checked = layers[cb.dataset.layer] !== false;
      cb.parentElement.classList.toggle('off', !cb.checked);
    }
    const hidden = SPOT_LAYERS.filter((l) => layers[l.id] === false).length;
    const landmarksOff = layers.landmarks === false;
    filterCount.hidden = !hidden && !landmarksOff;
    filterCount.textContent = landmarksOff ? '!' : String(hidden);
    filterBtn.classList.toggle('filtered', hidden > 0 || landmarksOff);
    filterBtn.setAttribute(
      'aria-label',
      landmarksOff
        ? 'Places to show: landmarks are hidden'
        : hidden
          ? `Places to show: ${hidden} of ${SPOT_LAYERS.length} types hidden`
          : 'Places to show: all types shown',
    );
    $('filter-note').hidden = !landmarksOff;
    $('filter-list').classList.toggle('dim', landmarksOff);
    $('filter-all').hidden = !hidden;
    const preset = presetOf(layers);
    for (const b of presetBtns) b.setAttribute('aria-pressed', String(b.dataset.preset === preset));
  }
  // Switch several layers at once (presets); only changed layers reach the scene.
  function setLayers(next) {
    for (const id of LAYER_IDS) {
      const on = next[id] !== false;
      if (layers[id] === on) continue;
      layers[id] = on;
      onLayer(id, on);
    }
    syncLayerControls();
    saveLayers();
  }
  for (const cb of layerBoxes) {
    cb.addEventListener('change', () => {
      const id = cb.dataset.layer;
      layers[id] = cb.checked;
      onLayer(id, cb.checked);
      syncLayerControls();
      saveLayers();
    });
  }
  // Restore saved choices; the scene starts with everything on, so only hidden layers need applying.
  for (const id of LAYER_IDS) if (!layers[id]) onLayer(id, false);
  syncLayerControls();
  $('zoom-in').addEventListener('click', () => controls.zoomBy(2));
  const syncWorld = setupWorld(ctx.env);
  popovers.register('world', $('world-pop'), [$('world-chip'), $('nav-world')]);
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if ((e.key === 't' || e.key === 'T') && !e.ctrlKey && !e.metaKey && !e.altKey) popovers.toggle('world');
  });
  $('zoom-out').addEventListener('click', () => controls.zoomBy(0.5));
  $('reset').addEventListener('click', () => {
    onSelect(null);
    controls.flyTo(ctx.home.x, ctx.home.z, ctx.home.zoom, 1400, 0);
  });

  // ---------- compass ----------
  const compass = $('compass'),
    needle = $('compass-needle');
  compass.addEventListener('click', () => controls.resetNorth());
  const pc = new THREE.Vector3(),
    pn = new THREE.Vector3();
  let needleDeg = NaN;
  function updateCompass() {
    // Project a point due north of the view centre to find "up" on screen.
    pc.copy(controls.target).project(controls.camera);
    pn.copy(controls.target).add({ x: 0, y: 0, z: -20 }).project(controls.camera);
    const aspect = controls.dom.clientWidth / Math.max(1, controls.dom.clientHeight);
    const deg = (Math.atan2((pn.x - pc.x) * aspect, pn.y - pc.y) * 180) / Math.PI;
    if (Math.abs(deg - needleDeg) < 0.2) return;
    needleDeg = deg;
    needle.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    compass.classList.toggle('north', Math.abs(deg) < 1);
  }
  updateCompass();
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === '0' || e.key === 'Home') $('reset').click();
  });

  // ---------- sound popover ----------
  const sound = ctx.sound;
  const pop = $('sound-pop'),
    sndBtn = $('sound-btn'),
    sndOn = $('snd-enabled');
  const sliders = [...pop.querySelectorAll('[data-snd]')];
  function syncSound() {
    const st = sound.settings;
    sndOn.checked = st.enabled;
    for (const s of sliders) s.value = st[s.dataset.snd];
    sndBtn.textContent = st.enabled ? '🔊' : '🔇';
    sndBtn.classList.toggle('muted', !st.enabled);
    pop.classList.toggle('off', !st.enabled);
  }
  syncSound();
  popovers.register('sound', pop, [sndBtn]);
  sndOn.addEventListener('change', () => {
    sound.set('enabled', sndOn.checked);
    syncSound();
  });
  for (const s of sliders) s.addEventListener('input', () => sound.set(s.dataset.snd, +s.value));
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if (e.key === 'm' || e.key === 'M') {
      sound.set('enabled', !sound.settings.enabled);
      syncSound();
    }
  });

  // Click and toggle sounds for the HUD (zoom and compass have their own).
  const SILENT = new Set(['zoom-in', 'zoom-out', 'compass', 'postcard-btn', 'more-postcard', 'reset', 'card-fly']);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button, #results li, a.btn');
    if (b && !SILENT.has(b.id)) sound.sfx('click');
  });
  document.addEventListener('change', (e) => {
    if (e.target.type === 'checkbox') sound.sfx('toggle', e.target.checked);
  });

  // ---------- lite mode ----------
  const perf = ctx.perf;
  const lite = $('lite-toggle');
  lite.checked = perf.state.lite;
  lite.addEventListener('change', () => perf.set(lite.checked));
  perf.onChange((on) => (lite.checked = on));

  // ---------- toast ----------
  const toastEl = $('toast'),
    toastMsg = $('toast-msg'),
    toastBtn = $('toast-action');
  let toastTimer = 0;
  function toast(msg, actionLabel, action, ms = 3200) {
    clearTimeout(toastTimer);
    toastMsg.textContent = msg;
    toastBtn.hidden = !actionLabel;
    toastBtn.textContent = actionLabel ?? '';
    toastBtn.onclick = () => {
      toastEl.hidden = true;
      action?.();
    };
    toastEl.hidden = false;
    toastEl.style.animation = 'none';
    void toastEl.offsetWidth;
    toastEl.style.animation = '';
    toastTimer = setTimeout(() => (toastEl.hidden = true), actionLabel ? ms + 3000 : ms);
    sound.sfx('toast');
  }

  // ---------- more menu & keyboard shortcuts ----------
  popovers.register('more', $('more-pop'), [$('more-btn'), $('nav-more')]);
  popovers.register('keys', $('keys-pop'));
  $('more-sound').addEventListener('click', () => popovers.open('sound'));
  $('more-keys').addEventListener('click', () => popovers.open('keys'));
  $('more-postcard').addEventListener('click', () => {
    popovers.close(false);
    ctx.onPostcard?.();
  });
  for (const a of $('more-pop').querySelectorAll('a')) a.addEventListener('click', () => popovers.close(false));
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) popovers.toggle('keys');
  });

  // ---------- share & postcard ----------
  $('share-link').addEventListener('click', () => {
    popovers.close(false);
    ctx.onShare?.();
  });
  const modal = $('postcard'),
    img = $('postcard-img'),
    dl = $('pc-download'),
    shareBtn = $('pc-share');
  let pcUrl = null,
    pcFile = null;
  function showPostcard(blob, name) {
    if (pcUrl) URL.revokeObjectURL(pcUrl);
    pcUrl = URL.createObjectURL(blob);
    img.src = pcUrl;
    dl.href = pcUrl;
    dl.download = name;
    pcFile = new File([blob], name, { type: 'image/png' });
    shareBtn.hidden = !navigator.canShare?.({ files: [pcFile] });
    popovers.close(false);
    modal.hidden = false;
    quest.refresh();
  }
  function closePostcard() {
    modal.hidden = true;
    quest.refresh();
  }
  $('pc-close').addEventListener('click', closePostcard);
  modal.addEventListener('click', (e) => e.target === modal && closePostcard());
  window.addEventListener('keydown', (e) => e.key === 'Escape' && !modal.hidden && closePostcard());
  shareBtn.addEventListener('click', async () => {
    try {
      await navigator.share({ files: [pcFile], title: 'IndiaScape postcard', text: 'Greetings from IndiaScape!' });
    } catch (err) {
      if (err?.name !== 'AbortError') toast('Sharing is not available here. Use Download instead.');
    }
  });
  $('postcard-btn').addEventListener('click', () => ctx.onPostcard?.());

  // ---------- explorer passport ----------
  const passport = ctx.passport;
  const ppModal = $('passport'),
    ppBtn = $('passport-btn'),
    ppCount = $('passport-count'),
    ppList = $('passport-list'),
    ppClose = $('passport-close'),
    ppReset = $('passport-reset');
  let resetArmed = null;
  function disarmReset() {
    clearTimeout(resetArmed);
    resetArmed = null;
    ppReset.textContent = 'Reset passport';
    ppReset.classList.remove('armed');
  }
  function syncPassportBadge() {
    const { count, total, rank } = passport.progress();
    ppCount.textContent = count;
    // At least a sliver of ring once anything is stamped, so the first stamp visibly counts.
    const pct = total ? (100 * count) / total : 0;
    $('pass-ring').style.setProperty('--p', `${count ? Math.max(3, pct) : 0}%`);
    $('pass-sub').textContent = `${count} / ${total} · ${rank.title}`;
    ppBtn.setAttribute('aria-label', `Explorer passport: ${count} of ${total} places stamped, rank ${rank.title}`);
  }
  function renderPassport() {
    const { count, total, rank, collections, achievements } = passport.progress();
    $('passport-total').textContent = `${count} / ${total}`;
    $('passport-bar').style.width = `${total ? (100 * count) / total : 0}%`;
    const rankLine = $('passport-rank');
    const strong = document.createElement('strong');
    strong.textContent = `${rank.icon} ${rank.title}`;
    rankLine.replaceChildren(
      strong,
      rank.next
        ? ` · ${rank.toNext} more ${rank.toNext === 1 ? 'stamp' : 'stamps'} to ${rank.next.icon} ${rank.next.title}`
        : ' · the highest rank',
    );
    const next = $('passport-next');
    next.hidden = count === total;
    next.textContent = count ? '🧭 Next stamp' : '🧭 Find your first stamp';
    next.classList.toggle('first', !count);
    const frag = document.createDocumentFragment();
    if (achievements.length) frag.append(renderAchievements(achievements));
    for (const c of collections) {
      const sec = makeGroup(c.id, `${c.icon} ${c.title}`, c.got, c.of);
      sec.classList.toggle('done', c.got === c.of);
      const chips = document.createElement('div');
      chips.className = 'passport-chips';
      fillChips(chips, c);
      sec.append(chips);
      frag.append(sec);
    }
    hideClue();
    ppList.replaceChildren(frag);
  }
  // One accordion row per collection; only one is open at a time so the passport stays short.
  const MYSTERY_PREVIEW = 6;
  let openGroup = null;
  const showAllMysteries = new Set();
  function makeGroup(id, title, got, of, sub = '') {
    const sec = document.createElement('details');
    sec.className = 'passport-group';
    sec.dataset.c = id;
    const sum = document.createElement('summary');
    const name = document.createElement('span');
    name.className = 'pp-title';
    name.textContent = title;
    if (sub) {
      const small = document.createElement('small');
      small.textContent = sub;
      name.append(small);
    }
    const meter = document.createElement('span');
    meter.className = 'pp-meter';
    meter.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('i');
    fill.style.width = `${of ? (100 * got) / of : 0}%`;
    meter.append(fill);
    const tally = document.createElement('span');
    tally.className = 'pp-count';
    tally.textContent = got === of ? `🏅 ${got}/${of}` : `${got}/${of}`;
    sum.append(name, meter, tally);
    sec.append(sum);
    // The initial open state also fires a toggle event; skip it so a re-render never scrolls.
    let primed = openGroup === id;
    sec.open = primed;
    sec.addEventListener('toggle', () => {
      if (primed) {
        primed = false;
        return;
      }
      hideClue();
      if (!sec.open) {
        if (openGroup === id) openGroup = null;
        return;
      }
      openGroup = id;
      for (const other of ppList.querySelectorAll('details[open]')) if (other !== sec) other.open = false;
      sec.scrollIntoView({ block: 'nearest' });
    });
    return sec;
  }
  // Stamps first (newest first), then only a few unknown places, nearest to the camera, so a fresh
  // passport is not a wall of question marks.
  function fillChips(chips, c) {
    const done = c.items.filter((i) => i.stamped).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    const { x, z } = ctx.controls.target;
    const todo = nearestFirst(
      c.items.filter((i) => !i.stamped).map((i) => i.entry),
      x,
      z,
    );
    const shown = showAllMysteries.has(c.id) ? todo : todo.slice(0, MYSTERY_PREVIEW);
    const out = [];
    for (const { entry, date } of done) out.push(stampChip(entry, date, c.icon));
    for (const entry of shown) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'passport-chip';
      chip.textContent = '?';
      chip.title = 'Not stamped yet: show a clue';
      chip.setAttribute('aria-label', `Unstamped ${c.title.toLowerCase()} place: show a clue`);
      chip.setAttribute('aria-pressed', 'false');
      chip.addEventListener('click', () => showClue(entry, chip));
      out.push(chip);
    }
    const rest = todo.length - shown.length;
    if (rest > 0) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'passport-chip more';
      more.textContent = `+${rest} more to find`;
      more.addEventListener('click', () => {
        showAllMysteries.add(c.id);
        hideClue();
        fillChips(chips, c);
        chips.children[done.length + shown.length]?.focus();
      });
      out.push(more);
    }
    chips.replaceChildren(...out);
  }
  function stampChip(entry, date, fallbackIcon) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'passport-chip stamped';
    chip.style.setProperty('--tilt', `${stampTilt(entry)}deg`);
    const icon = document.createElement('span');
    icon.className = 'stamp-icon';
    icon.textContent = entry.data.icon || fallbackIcon;
    const name = document.createElement('span');
    name.className = 'stamp-name';
    name.textContent = entry.data.name;
    chip.append(icon, name);
    const when = formatStampDate(date);
    if (when) {
      const small = document.createElement('small');
      small.textContent = when;
      chip.append(small);
    }
    chip.title = `Visit ${entry.data.name}`;
    chip.addEventListener('click', () => {
      closePassport(false);
      onSelect(entry);
      flyToEntry(entry);
    });
    return chip;
  }
  function renderAchievements(achievements) {
    const goal = nextAward(achievements);
    const got = achievements.filter((a) => a.got).length;
    const sec = makeGroup(
      'awards',
      '🎖️ Achievements',
      got,
      achievements.length,
      goal ? `Next: ${goal.icon} ${goal.title} (${goal.have}/${goal.of})` : 'All unlocked!',
    );
    sec.classList.add('passport-awards');
    // Unlocked first, then the ones closest to done.
    const list = [...achievements].sort((a, b) => b.got - a.got || b.have / b.of - a.have / a.of);
    const grid = document.createElement('ul');
    grid.className = 'award-list';
    for (const a of list) {
      const li = document.createElement('li');
      li.className = 'award';
      li.classList.toggle('got', a.got);
      const icon = document.createElement('span');
      icon.className = 'award-icon';
      icon.textContent = a.got ? a.icon : '🔒';
      icon.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = a.title;
      const desc = document.createElement('small');
      desc.textContent = a.got ? a.desc : `${a.desc} (${a.have}/${a.of})`;
      text.append(title, desc);
      li.append(icon, text);
      li.setAttribute('aria-label', `${a.title}: ${a.got ? 'unlocked' : `locked, ${a.have} of ${a.of}`}. ${a.desc}`);
      grid.append(li);
    }
    sec.append(grid);
    return sec;
  }
  // Small, stable tilt per place so the stamp page looks hand-stamped but never reshuffles.
  function stampTilt(entry) {
    let h = 0;
    for (const ch of `${entry.kind}:${entry.data.name}`) h = (h * 31 + ch.charCodeAt(0)) | 0;
    return ((Math.abs(h) % 9) - 4) * 0.9;
  }
  function formatStampDate(date) {
    if (!date) return '';
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const ppClue = $('passport-clue'),
    ppClueText = $('passport-clue-text');
  let clueEntry = null,
    clueChip = null;
  function showClue(entry, chip) {
    if (clueEntry === entry) return hideClue();
    hideClue();
    clueEntry = entry;
    clueChip = chip;
    chip.setAttribute('aria-pressed', 'true');
    ppClueText.textContent = `🔎 ${clueFor(entry)}`;
    ppClue.hidden = false;
  }
  function hideClue() {
    clueChip?.setAttribute('aria-pressed', 'false');
    clueEntry = clueChip = null;
    ppClue.hidden = true;
  }
  $('passport-clue-go').addEventListener('click', () => {
    const entry = clueEntry;
    if (!entry) return;
    closePassport(false);
    onSelect(entry);
    flyToEntry(entry);
  });
  $('passport-next').addEventListener('click', () => {
    const { x, z } = ctx.controls.target;
    const entry = passport.nearestUnstamped(x, z);
    if (!entry) return toast('🏆 Every place is already stamped!');
    closePassport(false);
    onSelect(entry);
    flyToEntry(entry);
  });
  // ---------- passport sync (Google sign-in, saved to the player's own Drive) ----------
  const cloud = passport && ctx.cloud?.available ? ctx.cloud : null;
  const syncText = $('sync-text'),
    syncPhoto = $('sync-photo'),
    syncIn = $('sync-signin'),
    syncNowBtn = $('sync-now'),
    syncOut = $('sync-signout');
  const ppAccount = $('passport-account'),
    ppAccountSum = ppAccount.querySelector('summary');
  if (!cloud) {
    // Without sync the chip only holds Reset, so it becomes a plain settings cog.
    ppAccount.dataset.state = 'local';
    $('pp-avatar').textContent = '⚙️';
    $('passport-where').textContent = '';
    ppAccountSum.title = 'Passport settings. Stamps are saved in this browser.';
    ppAccountSum.setAttribute('aria-label', ppAccountSum.title);
  }
  // Light-dismiss: a tap anywhere else in the passport closes the menu.
  ppModal.addEventListener('pointerdown', (e) => {
    if (ppAccount.open && !ppAccount.contains(e.target)) ppAccount.open = false;
  });
  ppAccount.addEventListener('toggle', () => {
    if (!ppAccount.open) disarmReset();
  });
  const syncTime = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  function renderSync() {
    const { state, message, lastSync, user, ready } = cloud.status();
    const signedIn = state !== 'off';
    const who = user?.name || user?.email || 'your Google account';
    const text = {
      off: 'Keep your stamps on every device. They are saved in a hidden folder in your own Google Drive; IndiaScape cannot see your other files.',
      connecting: 'Waiting for Google…',
      syncing: `Signed in as ${who}. ☁️ Syncing…`,
      synced: `Signed in as ${who}. ✅ Synced${lastSync ? ` at ${syncTime(lastSync)}` : ''}.`,
      paused: `Signed in as ${who}. ⏸ Sync is paused: press Sync now to reconnect.`,
      error: `Signed in as ${who}.`,
    }[state];
    syncText.textContent = message ? `${text} ⚠️ ${message}` : text;
    // Header chip: the player's avatar with a status dot, plus a word only when something needs attention.
    const problem = !!message || state === 'error';
    ppAccount.dataset.state = problem
      ? 'warn'
      : { off: 'off', connecting: 'busy', syncing: 'busy', synced: 'ok', paused: 'warn' }[state];
    $('passport-where').textContent = problem
      ? 'Sync problem'
      : { off: 'Save', connecting: 'Connecting…', syncing: 'Syncing…', synced: '', paused: 'Paused' }[state];
    const chipTitle = problem ? `Sync problem: ${message || 'open to retry'}` : text;
    ppAccountSum.title = chipTitle;
    ppAccountSum.setAttribute('aria-label', `Sync and passport settings. ${chipTitle}`);
    const avatar = $('pp-avatar');
    if (signedIn && user?.photo) {
      if (avatar.firstElementChild?.src !== user.photo) {
        const img = document.createElement('img');
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.src = user.photo;
        avatar.replaceChildren(img);
      }
    } else {
      avatar.textContent = signedIn ? (user?.name || user?.email || '☁️').trim().charAt(0).toUpperCase() : '☁️';
    }
    syncIn.hidden = signedIn;
    syncIn.disabled = !ready;
    syncIn.title = text;
    $('passport-sync').classList.toggle('signed-out', !signedIn && !message);
    syncNowBtn.hidden = syncOut.hidden = !signedIn;
    syncNowBtn.disabled = state === 'connecting' || state === 'syncing';
    syncPhoto.hidden = !(signedIn && user?.photo);
    if (!syncPhoto.hidden && syncPhoto.src !== user.photo) syncPhoto.src = user.photo;
    ppBtn.classList.toggle('sync-off', state === 'paused' || state === 'error');
  }
  if (cloud) {
    $('passport-sync').hidden = false;
    renderSync();
    cloud.onStatus(renderSync);
    cloud.onMerge(({ gained }) => {
      passportChanged(false);
      if (!ppModal.hidden) renderPassport();
      syncCardStamp(cardTarget);
      if (gained > 0) toast(`☁️ ${gained} ${gained === 1 ? 'stamp' : 'stamps'} added from your other devices.`);
    });
    syncIn.addEventListener('click', () => cloud.connect());
    syncNowBtn.addEventListener('click', () => cloud.syncNow());
    syncOut.addEventListener('click', () => {
      cloud.signOut();
      toast('Signed out. Your stamps stay in this browser.');
    });
  }

  function openPassport() {
    cloud?.prepare();
    popovers.close(false);
    showAllMysteries.clear();
    renderPassport();
    ppModal.hidden = false;
    ppList.scrollTop = 0;
    ppClose.focus();
    quest.refresh();
  }
  function closePassport(refocus = true) {
    if (ppModal.hidden) return;
    disarmReset();
    hideClue();
    ppAccount.open = false;
    ppModal.hidden = true;
    if (refocus) ppBtn.focus();
    quest.refresh();
  }
  if (passport) {
    syncPassportBadge();
    ppBtn.addEventListener('click', () => (ppModal.hidden ? openPassport() : closePassport()));
    ppClose.addEventListener('click', () => closePassport());
    ppModal.addEventListener('click', (e) => e.target === ppModal && closePassport());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        // Close only the passport, not the card behind it (main.js deselects on Escape).
        if (!ppModal.hidden) e.stopImmediatePropagation();
        if (ppAccount.open) {
          ppAccount.open = false;
          return ppAccountSum.focus();
        }
        return closePassport();
      }
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
      if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        ppModal.hidden ? openPassport() : closePassport();
      }
    });
    // Two-step confirm in the HUD: window.confirm() is silently blocked in embedded/sandboxed views.
    ppReset.addEventListener('click', () => {
      if (!resetArmed) {
        resetArmed = setTimeout(disarmReset, 4000);
        ppReset.textContent = 'Press again to remove every stamp';
        ppReset.classList.add('armed');
        return;
      }
      disarmReset();
      passport.reset();
      passportChanged();
      renderPassport();
      syncCardStamp(cardTarget);
      toast('🛂 Passport reset. Every stamp has been removed.');
    });
    cardStampBtn.addEventListener('click', () => {
      if (!cardTarget) return;
      const entry = cardTarget;
      const result = passport.stamp(entry);
      const hadFocus = document.activeElement === cardStampBtn;
      syncCardStamp(entry, result.isNew);
      if (hadFocus) $('card-fly').focus();
      if (result.isNew) onStamp(entry, result);
    });
  } else {
    ppBtn.hidden = true;
  }
  function passportChanged(edited = true) {
    syncPassportBadge();
    quest.refresh();
    drawStampDots();
    ctx.onPassportChange?.();
    if (edited) cloud?.changed();
  }
  function onStamp(entry, { completed, achievements = [], rankUp }) {
    passportChanged();
    const { count, total } = passport.progress();
    ppBtn.classList.remove('bump');
    void ppBtn.offsetWidth;
    ppBtn.classList.add('bump');
    // One toast per stamp: list everything this stamp earned, biggest news first.
    const news = [];
    if (count === total) news.push(`🏆 Passport complete! You have stamped all ${total} places.`);
    for (const a of achievements) news.push(`${a.icon} Achievement: ${a.title}!`);
    for (const c of completed) news.push(`🏅 Collection complete: ${c.title}!`);
    if (rankUp && count !== total) news.push(`${rankUp.icon} New rank: ${rankUp.title}!`);
    if (!news.length) {
      const stamped = `🛂 Stamped: ${entry.data.name} · ${count}/${total}`;
      // A toast button counts as a click, so Google's popup is allowed to open from it.
      if (cloud?.status().state === 'paused') return toast(`${stamped} · sync paused`, 'Sync', cloud.syncNow, 6000);
      return toast(stamped);
    }
    toast(news.join(' · '), 'View', openPassport, 6000);
    sound.sfx('badge');
  }

  // ---------- quest bar: one clear next goal ----------
  const questWrap = $('quest-wrap');
  const QUEST_KEY = 'indiascape-quest-hidden';
  let questDismissed = false;
  try {
    questDismissed = sessionStorage.getItem(QUEST_KEY) === '1';
  } catch {}
  let questEntry = null,
    questTimer = 0,
    questShown = '';
  const fmtKm = (km) =>
    km < 20
      ? 'right here'
      : `${(km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10).toLocaleString('en-IN')} km`;
  // Raised bottom-bar button (phones): stamps the open place, else flies to the next goal, else opens the passport.
  const navStamp = $('nav-stamp'),
    navStampLabel = $('nav-stamp-label');
  let navMode = '';
  navStamp.hidden = !passport;
  function syncNavStamp() {
    if (!passport) return;
    const canStamp = !!cardTarget && !cardStampBtn.hidden;
    const { count, total } = passport.progress();
    const mode = canStamp ? 'stamp' : count < total ? 'next' : 'passport';
    navStamp.classList.toggle('ready', canStamp);
    navStamp.setAttribute(
      'aria-label',
      canStamp
        ? `Stamp ${cardTarget.data.name}`
        : mode === 'next'
          ? 'Fly to your next stamp'
          : 'Open your explorer passport',
    );
    if (mode === navMode) return;
    navMode = mode;
    navStampLabel.textContent = { stamp: 'Stamp', next: 'Next', passport: 'Passport' }[mode];
  }
  navStamp.addEventListener('click', () => {
    if (navMode === 'stamp') return cardStampBtn.click();
    if (navMode === 'passport') return openPassport();
    const { x, z } = controls.target;
    const goal = passport.nextGoal(x, z);
    if (!goal) return openPassport();
    onSelect(goal.entry);
    flyToEntry(goal.entry);
  });
  $('nav-share').addEventListener('click', () => (ctx.onNativeShare ?? ctx.onShare)?.());

  function refreshQuest() {
    syncNavStamp();
    const blocked =
      !passport ||
      questDismissed ||
      app.classList.contains('card-open') ||
      !ppModal.hidden ||
      !modal.hidden ||
      document.body.classList.contains('city-mode');
    const { x, z } = controls.target;
    const goal = blocked ? null : passport.nextGoal(x, z);
    questEntry = goal?.entry ?? null;
    questWrap.hidden = !goal;
    app.classList.toggle('quest-on', !!goal);
    if (!goal) return;
    const { award, entry } = goal;
    const icon = award ? award.icon : '🛂';
    const title = award ? `${award.title} · ${award.have} of ${award.of}` : 'Next stamp';
    const next = `Next: ${entry.data.name} · ${fmtKm(kmBetween([x, z], entry.world))}`;
    const key = `${icon}|${title}|${next}`;
    if (key === questShown) return;
    questShown = key;
    $('quest-icon').textContent = icon;
    $('quest-title').textContent = title;
    $('quest-next').textContent = next;
    $('quest-go').setAttribute('aria-label', `Go to ${entry.data.name}`);
  }
  quest.refresh = () => {
    clearTimeout(questTimer);
    questTimer = 0;
    refreshQuest();
  };
  // The camera moves every frame while panning; distances only need refreshing twice a second.
  controls.on('change', () => {
    if (questWrap.hidden || questTimer) return;
    questTimer = setTimeout(() => {
      questTimer = 0;
      refreshQuest();
    }, 500);
  });
  $('quest-go').addEventListener('click', () => {
    const entry = questEntry;
    if (!entry) return;
    onSelect(entry);
    flyToEntry(entry);
  });
  function setQuestDismissed(on) {
    questDismissed = on;
    try {
      if (on) sessionStorage.setItem(QUEST_KEY, '1');
      else sessionStorage.removeItem(QUEST_KEY);
    } catch {}
    quest.refresh();
  }
  $('quest-close').addEventListener('click', () => {
    setQuestDismissed(true);
    toast('Goal hidden for this visit. 🛂 Passport still has 🧭 Next stamp.', 'Undo', () => setQuestDismissed(false));
  });
  quest.refresh();

  // ---------- minimap size (compact by default, remembered) ----------
  const mmBox = $('minimap-box');
  const mmSize = $('mm-size');
  const MM_KEY = 'indiascape-minimap';
  function setMinimapBig(big, save = true) {
    mmBox.classList.toggle('big', big);
    app.classList.toggle('mm-big', big);
    mmSize.textContent = big ? '⤡' : '⤢';
    mmSize.title = big ? 'Shrink mini-map' : 'Expand mini-map';
    mmSize.setAttribute('aria-label', mmSize.title);
    mmSize.setAttribute('aria-expanded', String(big));
    $('minimap').title = big ? 'Click or drag to move the view' : 'Tap to expand the mini-map';
    if (save) {
      try {
        localStorage.setItem(MM_KEY, big ? 'big' : 'small');
      } catch {}
    }
    requestAnimationFrame(() => drawMinimap());
  }
  mmSize.addEventListener('click', (e) => {
    e.stopPropagation();
    setMinimapBig(!mmBox.classList.contains('big'));
  });
  // While the info card is open the minimap tucks away; this button closes the card and brings it back.
  $('mm-toggle').addEventListener('click', () => onSelect(null));

  // ---------- minimap ----------
  const mm = $('minimap');
  const mctx = mm.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  mm.width = 180 * dpr;
  mm.height = 200 * dpr;
  const B = { minX: -165, maxX: 165, minZ: -190, maxZ: 175 };
  const s = Math.min(180 / (B.maxX - B.minX), 200 / (B.maxZ - B.minZ));
  const ox = (180 - (B.maxX - B.minX) * s) / 2,
    oz = (200 - (B.maxZ - B.minZ) * s) / 2;
  const toMM = (x, z) => [(x - B.minX) * s + ox, (z - B.minZ) * s + oz];
  const fromMM = (u, v) => [(u - ox) / s + B.minX, (v - oz) / s + B.minZ];
  const base = document.createElement('canvas');
  base.width = mm.width;
  base.height = mm.height;
  {
    const g = base.getContext('2d');
    g.scale(dpr, dpr);
    const grad = g.createLinearGradient(0, 0, 0, 200);
    grad.addColorStop(0, '#3aa0dc');
    grad.addColorStop(1, '#1f73b0');
    g.fillStyle = grad;
    g.fillRect(0, 0, 180, 200);
    const draw = (features, fill, stroke) => {
      for (const f of features) {
        g.beginPath();
        for (const poly of polygonsOf(f.geometry))
          for (const ring of poly)
            ring.forEach(([lon, lat], i) => {
              const [u, v] = toMM(...toWorld(lon, lat));
              i ? g.lineTo(u, v) : g.moveTo(u, v);
            });
        g.fillStyle = fill;
        g.fill('evenodd');
        if (stroke) {
          g.strokeStyle = stroke;
          g.lineWidth = 0.6;
          g.stroke();
        }
      }
    };
    draw(data.neighbours.features, '#b9b493');
    draw(data.states.features, '#7cc35a', '#3f7a2a');
    // North marker.
    g.fillStyle = 'rgba(20,40,60,0.55)';
    g.beginPath();
    g.arc(166, 16, 11, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ff5a43';
    g.beginPath();
    g.moveTo(166, 5);
    g.lineTo(171, 15);
    g.lineTo(161, 15);
    g.closePath();
    g.fill();
    g.font = "bold 10px 'Segoe UI', sans-serif";
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.fillText('N', 166, 25);
  }
  // Stamped places as red dots; redrawn only when the passport changes.
  const stampLayer = document.createElement('canvas');
  stampLayer.width = mm.width;
  stampLayer.height = mm.height;
  function drawStampDots() {
    const g = stampLayer.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, stampLayer.width, stampLayer.height);
    if (!passport) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#d8321f';
    g.strokeStyle = '#fff';
    g.lineWidth = 1;
    const seen = new Set();
    for (const c of passport.progress().collections)
      for (const { entry, stamped } of c.items) {
        if (!stamped || seen.has(entry) || !entry.world) continue;
        seen.add(entry);
        const [u, v] = toMM(...entry.world);
        g.beginPath();
        g.arc(u, v, entry.kind === 'state' ? 3 : 2.4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
  }
  drawStampDots();
  const corners = [
    new THREE.Vector2(-1, -1),
    new THREE.Vector2(1, -1),
    new THREE.Vector2(1, 1),
    new THREE.Vector2(-1, 1),
  ];
  const tmp = new THREE.Vector3();
  function drawMinimap() {
    updateCompass();
    if (mm.offsetParent === null) return;
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.drawImage(base, 0, 0);
    mctx.drawImage(stampLayer, 0, 0);
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pts = corners.map((c) => {
      const p = controls.ground(c, tmp);
      return toMM(p.x, p.z);
    });
    const us = pts.map((p) => p[0]),
      vs = pts.map((p) => p[1]);
    // The whole minimap is in view: a frame hugging the border just looks like a stray line.
    if (Math.min(...us) <= 3 && Math.max(...us) >= 177 && Math.min(...vs) <= 3 && Math.max(...vs) >= 197) return;
    mctx.save();
    mctx.beginPath();
    mctx.rect(3, 3, 174, 194);
    mctx.clip();
    mctx.beginPath();
    for (const [i, [u, v]] of pts.entries()) {
      if (i) mctx.lineTo(u, v);
      else mctx.moveTo(u, v);
    }
    mctx.closePath();
    mctx.fillStyle = 'rgba(255,255,255,0.18)';
    mctx.fill();
    mctx.strokeStyle = '#ffcf3f';
    mctx.lineWidth = 2;
    mctx.stroke();
    mctx.restore();
  }
  let mmDrag = false;
  const mmGo = (e, fly) => {
    const r = mm.getBoundingClientRect();
    const [x, z] = fromMM(((e.clientX - r.left) / r.width) * 180, ((e.clientY - r.top) / r.height) * 200);
    if (fly) controls.flyTo(x, z, undefined, 700);
    else {
      controls.flight = null;
      controls.target.x = x;
      controls.target.z = z;
      controls.place();
    }
  };
  mm.addEventListener('pointerdown', (e) => {
    if (!mmBox.classList.contains('big')) {
      setMinimapBig(true);
      return;
    }
    mmDrag = true;
    mm.setPointerCapture(e.pointerId);
    mmGo(e, true);
  });
  mm.addEventListener('pointermove', (e) => mmDrag && e.buttons && !controls.flight && mmGo(e, false));
  mm.addEventListener('pointerup', () => (mmDrag = false));
  {
    let saved = null;
    try {
      saved = localStorage.getItem(MM_KEY);
    } catch {}
    setMinimapBig(saved === 'big', false);
  }

  // ---------- tooltip ----------
  const tip = $('tooltip');
  function tooltip(text, x, y) {
    if (!text) {
      tip.hidden = true;
      return;
    }
    tip.textContent = text;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.hidden = false;
  }

  return {
    showCard,
    drawMinimap,
    layers,
    setLayers,
    tooltip,
    flyToEntry,
    toast,
    showPostcard,
    syncWorld,
    syncSound,
    setCityMode,
  };
}
