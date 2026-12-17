import * as THREE from 'three';
import { createSound } from './audio/sound.js';
import { MapControls } from './camera/controls.js';
import { CITY_MAX_ZOOM, createCityMode, fitView, shouldExit, spotsFor } from './citymode.js';
import { createCloudSync } from './cloud.js';
import { toLonLat, topoFeatures, toWorld } from './geo.js';
import { createInstall } from './install.js';
import { createLoader, fetchText } from './loader.js';
import { createPassport } from './passport.js';
import { createIdleThrottle, createPerf, createShadowScheduler } from './perf.js';
import * as places from './places.js';
import { applyView, encodeView, parseView, slug } from './share.js';
import { spotCategory } from './spots.js';
import { Labels } from './ui/labels.js';
import { setupUI } from './ui/ui.js';
import { biome, mountainField } from './world/biome.js';
import { buildEnvironment } from './world/environment.js';
import { buildLife } from './world/life.js';
import { batchModels, cityModel, landmarkModel } from './world/models.js';
import { buildProps } from './world/props.js';
import { buildTerrain, paintBiomeAsync } from './world/terrain.js';

const FRUSTUM_H = 300;
const HOME = { x: 2, z: 0, zoom: 1 };
const TIER_SCALE = { national: 1.35, capital: 1.05, major: 0.85 };
const TIER_PRIORITY = { national: 90, capital: 70, major: 40 };

const loader = createLoader(document.getElementById('loading'));
// Listen straight away: the browser can announce that the app is installable before the map has loaded.
const install = createInstall();
// The ground colours take a while to paint and need nothing from the map data, so start them first.
const biomePixels = paintBiomeAsync();
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

async function loadData() {
  const text = await fetchText('./data/map.topo.json', {
    total: import.meta.env.MAP_BYTES,
    onProgress: loader.downloading,
  });
  const topo = JSON.parse(text);
  const names = ['states', 'outline', 'rivers', 'neighbours'];
  return Object.fromEntries(names.map((n) => [n, topoFeatures(topo, n)]));
}

async function main() {
  // City Explorer data is a separate chunk; it downloads while the map data does.
  const [data, { CITY_SPOTS }] = await Promise.all([loadData(), import('./cityspots.js')]);
  // Let the loading screen show the new step before the long synchronous build.
  loader.step('Shaping the land…', 0);
  await nextFrame();
  const host = document.getElementById('scene');

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1f6fa8);

  const aspect = host.clientWidth / host.clientHeight;
  const camera = new THREE.OrthographicCamera(
    (-FRUSTUM_H * aspect) / 2,
    (FRUSTUM_H * aspect) / 2,
    FRUSTUM_H / 2,
    -FRUSTUM_H / 2,
    1,
    2000,
  );
  // India spans ~1.61 NDC tall and ~1.82/aspect NDC wide at zoom 1; leave room for the top bar.
  const fitZoom = (a) => Math.min(0.92, 0.9 * a);
  HOME.zoom = fitZoom(aspect);
  camera.zoom = HOME.zoom;
  camera.updateProjectionMatrix();

  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x6b5a3a, 1.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
  sun.castShadow = true;
  const shadowNeedsUpdate = createShadowScheduler(sun);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const terrain = buildTerrain(scene, data);
  terrain.setResolution(host.clientWidth, host.clientHeight);

  // ---------- cities & landmarks ----------
  const cityGroup = new THREE.Group();
  const landmarkGroup = new THREE.Group();
  scene.add(cityGroup, landmarkGroup);
  const entries = [];
  const reserved = [];

  // Each model is an empty holder carrying its transform; the frame loop copies holders into the batches.
  const modelGeos = new Map([
    [cityGroup, []],
    [landmarkGroup, []],
  ]);
  const placeModel = (group, geometry, lon, lat, scale, entry) => {
    const holder = new THREE.Object3D();
    const [x, z] = toWorld(lon, lat);
    holder.position.set(x, terrain.heightAt(lon, lat), z);
    holder.userData = { baseScale: scale, bounce: 0, hover: 0, entry };
    group.add(holder);
    modelGeos.get(group).push(geometry);
    reserved.push([lon, lat]);
    return holder;
  };

  places.CITIES.forEach((c, i) => {
    const entry = { kind: 'city', data: c, world: toWorld(c.lon, c.lat), zoom: 7 };
    entry.holder = placeModel(
      cityGroup,
      cityModel(c, i),
      c.lon + (c.dx ?? 0),
      c.lat + (c.dy ?? 0),
      TIER_SCALE[c.tier],
      entry,
    );
    entries.push(entry);
  });
  places.LANDMARKS.forEach((l) => {
    const lon = l.lon + (l.dx ?? 0),
      lat = l.lat + (l.dy ?? 0);
    const entry = { kind: 'landmark', data: l, world: toWorld(lon, lat), zoom: 10, cat: spotCategory(l) };
    entry.holder = placeModel(landmarkGroup, landmarkModel(l), lon, lat, 0.9, entry);
    entry.holder.userData.cat = entry.cat;
    entries.push(entry);
  });
  const cityBatch = batchModels(modelGeos.get(cityGroup));
  const landmarkBatch = batchModels(modelGeos.get(landmarkGroup));
  scene.add(cityBatch, landmarkBatch);
  const syncBatch = (batch, group) => {
    batch.visible = group.visible;
    if (!group.visible) return;
    group.children.forEach((h, i) => {
      batch.setVisibleAt(i, h.visible);
      if (!h.visible) return;
      h.updateMatrix();
      batch.setMatrixAt(i, h.matrix);
    });
  };
  syncBatch(cityBatch, cityGroup);
  syncBatch(landmarkBatch, landmarkGroup);
  for (const s of terrain.states) {
    const [x, z] = toWorld(s.label[0], s.label[1]);
    const area = s.feature.properties.areaKm ?? 0;
    const entry = {
      kind: 'state',
      data: { name: s.name, areaKm: area, info: places.STATE_INFO[s.name] },
      state: s,
      world: [x, z],
      zoom: THREE.MathUtils.clamp(5.2 - Math.log10(area + 10) * 0.9, 1.1, 9),
    };
    s.entry = entry;
    entries.push(entry);
  }

  loader.step('Filling the seas and skies…', 0.4);
  await nextFrame();
  const props = buildProps(scene, terrain, reserved);
  const life = buildLife(scene, terrain);
  const env = buildEnvironment({ scene, sun, hemi, terrain, places });

  // Selection marker: a bouncing golden arrow like the game's "target" indicator.
  const marker = new THREE.Mesh(
    new THREE.ConeGeometry(0.6, 1.2, 4).rotateX(Math.PI),
    new THREE.MeshLambertMaterial({ color: 0xffcf3f, emissive: 0x7a4a00, flatShading: true }),
  );
  marker.visible = false;
  scene.add(marker);

  // ---------- controls ----------
  const controls = new MapControls(camera, renderer.domElement, {
    minZoom: HOME.zoom * 0.95,
    bounds: { minX: -165, maxX: 165, minZ: -185, maxZ: 175 },
    // India plus a fog-framed band of context; the view never shows past it.
    view: { minX: -198, maxX: 202, minZ: -205, maxZ: 205 },
  });
  controls.target.set(HOME.x, 1.2, HOME.z);
  controls.logZ = controls.logZT = Math.log(HOME.zoom);
  controls.place();

  // ---------- labels ----------
  const labels = new Labels(document.getElementById('labels'), camera);
  const sound = createSound();
  const perf = createPerf({ renderer, sun, env, life, props, onResize: () => resize() });
  const passport = createPassport({ entries });
  const cloud = createCloudSync({ clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID, passport });
  const cityMode = createCityMode({ scene, terrain, labels });
  const ui = setupUI({
    controls,
    data,
    places,
    home: HOME,
    lookup: (kind, name) => entries.find((e) => e.kind === kind && e.data.name === name),
    onSelect: select,
    onLayer: applyLayer,
    env,
    sound,
    perf,
    onShare: copyLink,
    onNativeShare: shareLink,
    onPostcard: postcard,
    passport,
    cloud,
    install,
    onPassportChange: () => syncStampMarks(),
    cityMode,
    spotCount: (entry) => (entry?.kind === 'city' ? spotsFor(CITY_SPOTS, entry.data.name).length : 0),
    onVisit: (entry) => enterCity(entry),
    onExitCity: () => exitCity(true),
    onSpotFilter: (kind) => cityMode.setFilter(kind),
  });
  // A small ✓ badge on the map label of every stamped place.
  function syncStampMarks() {
    for (const it of labels.items) if (it.entry) it.div.classList.toggle('stamped', passport.has(it.entry));
  }

  for (const s of terrain.states) {
    const area = s.entry.data.areaKm;
    const big = area > 90000;
    const it = labels.add({
      text: s.name,
      kind: 'state',
      pos: new THREE.Vector3(s.entry.world[0], s.height + 0.2, s.entry.world[1]),
      priority: 20 + Math.log10(area + 1) * 5,
      maxW: big ? Infinity : area > 20000 ? 330 : 200,
      minW: 0,
      layer: 'labels',
      entry: s.entry,
    });
    if (big) it.div.classList.add('big');
  }
  for (const e of entries) {
    if (e.kind === 'state') continue;
    const d = e.data;
    const h = e.holder.position.y;
    if (e.kind === 'city') {
      labels.add({
        text: d.name,
        kind: d.tier,
        icon: d.tier === 'national' ? '👑' : '',
        pos: new THREE.Vector3(e.holder.position.x, h, e.holder.position.z),
        offsetY: -38,
        priority: TIER_PRIORITY[d.tier],
        maxW: d.tier === 'national' ? Infinity : d.tier === 'capital' ? 230 : 140,
        layer: 'cities',
        entry: e,
      });
    } else {
      e.label = labels.add({
        text: d.name,
        kind: 'landmark',
        icon: d.icon,
        pos: new THREE.Vector3(e.holder.position.x, h, e.holder.position.z),
        offsetY: -30,
        priority: 30,
        maxW: 150,
        layer: e.cat ?? 'landmarks',
        group: 'landmarks',
        entry: e,
      });
    }
  }
  syncStampMarks();
  cloud.start();
  for (const [text, lon, lat] of [
    ['Arabian Sea', 65.5, 15.5],
    ['Bay of Bengal', 88.5, 15],
    ['Indian Ocean', 80, 3],
    ['Laccadive Sea', 74.6, 9.2],
    ['Andaman Sea', 95.6, 13.6],
  ]) {
    const [x, z] = toWorld(lon, lat);
    labels.add({ text, kind: 'sea', pos: new THREE.Vector3(x, 0, z), priority: 5, layer: 'labels' });
  }
  for (const [text, lon, lat, y] of [
    ['Pakistan', 69.3, 29.6, 0.6],
    ['Afghanistan', 65.5, 32.6, 0.6],
    ['China', 86, 33.6, 2.5],
    ['Nepal', 84.1, 28.3, 3],
    ['Bhutan', 90.4, 27.5, 3],
    ['Bangladesh', 90.2, 24.1, 0.6],
    ['Myanmar', 96, 21.6, 0.6],
    ['Sri Lanka', 80.7, 7.9, 0.8],
  ]) {
    const [x, z] = toWorld(lon, lat);
    labels.add({ text, kind: 'country', pos: new THREE.Vector3(x, y, z), priority: 6, layer: 'labels' });
  }
  for (const rv of terrain.riverLabels) {
    labels.add({
      text: rv.name,
      kind: 'river',
      pos: new THREE.Vector3(rv.x, rv.y + 0.1, rv.z),
      priority: 22 + Math.min(8, rv.length / 10),
      maxW: 260,
      layer: 'rivers',
    });
  }

  // ---------- selection & hover ----------
  let selected = null;
  let hovered = null;
  function select(entry) {
    if (cityMode.active()) {
      const city = cityMode.city();
      // Closing a spot goes back to its city; closing the city leaves City Explorer.
      if (!entry && selected?.kind === 'spot') entry = city;
      else if (!entry) return exitCity(true);
      else if (entry.kind !== 'spot' && entry !== city) exitCity(false);
    }
    if (entry !== selected) sound.sfx(entry ? 'select' : 'deselect');
    selected = entry;
    terrain.setSelected(entry?.state ?? null);
    if (entry?.holder) entry.holder.userData.bounce = 1;
    ui.showCard(entry);
    queueHash();
  }
  // ---------- City Explorer ----------
  const BASE_MAX_ZOOM = controls.maxZoom;
  let cityFit = null;
  let cityArrived = false;
  let restoreZoomCap = false;
  function enterCity(entry, { fly = true } = {}) {
    const spots = spotsFor(CITY_SPOTS, entry?.data.name);
    if (entry?.kind !== 'city' || !spots.length) return false;
    if (cityMode.active()) cityMode.exit();
    cityMode.enter(entry, spots);
    cityFit = fitView(
      cityMode.spots().map((e) => e.world),
      { aspect: host.clientWidth / host.clientHeight, frustum: FRUSTUM_H },
    );
    cityFit.zoom = Math.min(cityFit.zoom, CITY_MAX_ZOOM);
    cityGroup.visible = landmarkGroup.visible = false;
    controls.maxZoom = CITY_MAX_ZOOM;
    restoreZoomCap = false;
    cityArrived = !fly;
    if (fly) controls.flyTo(cityFit.x, cityFit.z, cityFit.zoom, 1800);
    ui.setCityMode(entry);
    if (selected !== entry) select(entry);
    else ui.showCard(entry);
    queueHash();
    return true;
  }
  function exitCity(fly) {
    if (!cityMode.active()) return;
    const city = cityMode.city();
    cityMode.exit();
    cityFit = null;
    cityGroup.visible = ui.layers.cities !== false;
    landmarkGroup.visible = ui.layers.landmarks !== false;
    ui.setCityMode(null);
    // The zoom cap drops back once any flight out has finished (see the frame loop).
    restoreZoomCap = true;
    if (fly) controls.flyTo(city.world[0], city.world[1], Math.min(BASE_MAX_ZOOM, 7), 1400);
    if (selected?.kind === 'spot') selected = city;
    if (selected === city) ui.showCard(city);
    queueHash();
  }

  function applyLayer(layer, on) {
    // City Explorer keeps the national models hidden; exitCity restores them from the layer state.
    if (cityMode.active() && (layer === 'cities' || layer === 'landmarks')) return;
    if (layer === 'cities') cityGroup.visible = on;
    if (layer === 'landmarks') landmarkGroup.visible = on;
    if (layer === 'rivers') terrain.rivers.visible = on;
    if (layer === 'trees') props.trees.visible = on;
    if (layer === 'life') life.group.visible = on;
    if (layer === 'weather') env.setWeather(on);
    if (layer === 'lights') env.env.lights = on;
  }

  const raycaster = new THREE.Raycaster();
  function pick(ndc) {
    raycaster.setFromCamera(ndc, camera);
    if (cityMode.active()) {
      // Inside a city only its spots are clickable; empty ground does nothing.
      const hit = raycaster.intersectObjects(cityMode.pickables(), true)[0];
      let o = hit?.object;
      while (o && !o.userData.entry) o = o.parent;
      return o ? o.userData.entry : null;
    }
    // Batches skip hidden models when raycasting, so models hidden by zoom or a layer can't be picked.
    const targets = [];
    if (cityGroup.visible) targets.push(cityBatch);
    if (landmarkGroup.visible) targets.push(landmarkBatch);
    const hitModel = raycaster.intersectObjects(targets, false)[0];
    if (hitModel) {
      const group = hitModel.object === cityBatch ? cityGroup : landmarkGroup;
      return group.children[hitModel.batchId].userData.entry;
    }
    if (life.group.visible) {
      const isle = life.isleOnRay(raycaster);
      if (isle) return entries.find((e) => e.kind === 'state' && e.data.name === isle) ?? null;
    }
    return terrain.stateOnRay(raycaster.ray)?.entry ?? null;
  }
  function setHover(entry, ev) {
    if (hovered === entry) {
      if (entry && ev) ui.tooltip(entry.data.name, ev.clientX, ev.clientY);
      return;
    }
    if (hovered?.holder) hovered.holder.userData.hover = 0;
    hovered = entry;
    terrain.setHover(entry?.state ?? null);
    if (entry?.holder) entry.holder.userData.hover = 1;
    host.classList.toggle('pointer', !!entry);
    ui.tooltip(entry && ev ? entry.data.name : null, ev?.clientX, ev?.clientY);
  }
  // A mouse can report moves many times per frame; only the latest one is picked, once per frame.
  let hoverNdc = null;
  let hoverEv = null;
  let hoverPending = false;
  controls.on('hover', (ndc, ev) => {
    hoverNdc = ndc;
    hoverEv = ev;
    hoverPending = true;
  });
  function flushHover() {
    if (!hoverPending) return;
    hoverPending = false;
    setHover(hoverNdc ? labels.hit(hoverEv.clientX, hoverEv.clientY) || pick(hoverNdc) : null, hoverEv);
  }
  controls.on('click', (ndc, ev) => {
    const e = labels.hit(ev.clientX, ev.clientY) || pick(ndc);
    if (!e && cityMode.active()) return;
    select(e && e === selected ? null : e);
  });
  renderer.domElement.addEventListener('pointerdown', () => ui.tooltip(null));
  window.addEventListener('keydown', (e) => e.key === 'Escape' && select(null));

  // ---------- sound hooks ----------
  controls.on('zoom', (f) => sound.sfx(f > 1 ? 'zoomIn' : 'zoomOut'));
  controls.on('rotate', (r) => r === 'north' && sound.sfx('north'));
  const ndc = new THREE.Vector2();
  const gp = new THREE.Vector3();
  function sampleScene() {
    let ocean = 0,
      mountain = 0,
      forest = 0,
      n = 0;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        ndc.set(i * 0.6, j * 0.6);
        if (!controls.ground(ndc, gp)) continue;
        const [lon, lat] = toLonLat(gp.x, gp.z);
        n++;
        if (terrain.heightAt(lon, lat) <= 0) {
          ocean++;
          continue;
        }
        mountain += mountainField(lon, lat).crest > 0.5 ? 1 : 0;
        forest += biome(lon, lat).forest;
      }
    }
    n = Math.max(1, n);
    sound.setScene({
      ocean: ocean / n,
      mountain: mountain / n,
      forest: forest / n,
      rain: env.env.weather ? env.current.rain : 0,
      night: env.env.night,
      height: THREE.MathUtils.clamp(controls.viewWidth() / 300, 0, 1),
    });
  }
  setInterval(sampleScene, 500);

  // ---------- share links ----------
  let hashTimer = 0;
  let lastHash = '';
  function queueHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      if (controls.flight) return queueHash();
      lastHash = encodeView({ controls, selected, env, city: cityMode.city() });
      history.replaceState(null, '', lastHash);
    }, 400);
  }
  controls.on('change', queueHash);
  function openHash(animate) {
    const v = parseView(location.hash);
    if (!v) return false;
    const city = v.city ? entries.find((e) => e.kind === 'city' && slug(e.data.name) === v.city) : null;
    if (city && city !== cityMode.city()) enterCity(city, { fly: false });
    else if (!city && cityMode.active()) exitCity(false);
    const entry = applyView(v, { controls, entries, env, animate });
    ui.syncWorld();
    if (city && cityMode.active()) {
      cityArrived = !animate;
      const spot = v.spot ? cityMode.find((e) => slug(e.data.name) === v.spot) : null;
      select(spot ?? city);
    } else if (entry) select(entry);
    return true;
  }
  window.addEventListener('hashchange', () => location.hash !== lastHash && openHash(true));
  async function copyLink() {
    lastHash = encodeView({ controls, selected, env, city: cityMode.city() });
    history.replaceState(null, '', lastHash);
    try {
      await navigator.clipboard.writeText(location.href);
      ui.toast('🔗 Link copied! It opens the map right here.');
    } catch {
      ui.toast('Copy this link from the address bar to share.');
    }
  }
  // The phone share sheet when there is one, otherwise copy the link.
  async function shareLink() {
    if (!navigator.share) return copyLink();
    lastHash = encodeView({ controls, selected, env, city: cityMode.city() });
    history.replaceState(null, '', lastHash);
    try {
      await navigator.share({ title: document.title, text: 'Explore India with me on IndiaScape', url: location.href });
    } catch (err) {
      if (err?.name !== 'AbortError') copyLink();
    }
  }

  // ---------- postcard ----------
  let snapping = false;
  async function postcard() {
    if (snapping) return;
    snapping = true;
    sound.sfx('shutter');
    const flash = document.createElement('div');
    flash.className = 'flash';
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 700);
    try {
      const [lon, lat] = toLonLat(controls.target.x, controls.target.z);
      const name = selected?.data.name ?? 'India';
      const { makePostcard } = await import('./postcard.js');
      const blob = await makePostcard({
        renderer,
        scene,
        camera,
        labelsEl: document.getElementById('labels'),
        title: name,
        subtitle: `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`,
      });
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      ui.showPostcard(blob, `indiascape-${slug || 'india'}.png`);
    } catch (err) {
      console.error(err);
      ui.toast('Could not create the postcard.');
    } finally {
      snapping = false;
    }
  }
  perf.onAutoLite(() => ui.toast('⚡ Switched to Lite mode for smoother play', 'Undo', () => perf.set(false)));

  // ---------- resize ----------
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    const a = w / h;
    camera.left = (-FRUSTUM_H * a) / 2;
    camera.right = (FRUSTUM_H * a) / 2;
    camera.updateProjectionMatrix();
    HOME.zoom = fitZoom(a);
    controls.minZoom = HOME.zoom * 0.95;
    if (controls.camera.zoom < controls.minZoom) {
      controls.setZoom(controls.minZoom);
      controls.logZT = controls.logZ;
    }
    renderer.setSize(w, h);
    terrain.setResolution(w, h);
    controls.place();
  }
  window.addEventListener('resize', resize);

  // ---------- loop ----------
  const timer = new THREE.Timer();
  const idle = createIdleThrottle();
  const poke = () => idle.poke(performance.now());
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) {
    window.addEventListener(type, poke, { passive: true, capture: true });
  }
  let lastHour = -1;
  function frame() {
    const now = performance.now();
    // A flight or a moving sun counts as activity.
    if (controls.flight || env.env.hour !== lastHour) idle.poke(now);
    lastHour = env.env.hour;
    if (!idle.shouldRender(now)) {
      requestAnimationFrame(frame);
      return;
    }
    timer.update();
    const rawDt = timer.getDelta();
    // Throttled frames would look like a slow device to the lite-mode watchdog.
    if (!idle.state.idle) perf.tick(rawDt);
    const dt = Math.min(0.05, rawDt);
    const t = timer.getElapsed();
    controls.update(dt);
    flushHover();
    const vw = controls.viewWidth();

    // Models keep a readable size when zoomed out, and settle to true size when zoomed in.
    const zoomScale = THREE.MathUtils.clamp(vw / 90, 1, 3.2);
    for (const g of [cityGroup, landmarkGroup]) {
      if (!g.visible) continue;
      for (const h of g.children) {
        const u = h.userData;
        u.bounce = Math.max(0, u.bounce - dt * 1.6);
        u.hoverS = THREE.MathUtils.lerp(u.hoverS ?? 0, u.hover, 1 - Math.exp(-dt * 12));
        const b = Math.sin(u.bounce * Math.PI * 3) * u.bounce * 0.25;
        const s = u.baseScale * zoomScale * (1 + 0.12 * u.hoverS + b);
        h.scale.set(s, s * (1 + b * 0.5), s);
      }
    }
    // Landmark models are hidden at the widest zooms to avoid clutter, and per tourist-spot layer.
    for (const h of landmarkGroup.children) h.visible = vw < 260 && ui.layers[h.userData.cat] !== false;
    // Neighbour peaks rise out of the relief shading as you zoom in (semantic zoom).
    const rise = perf.state.lite ? 0 : 1 - THREE.MathUtils.smoothstep(vw, 120, 210);
    props.farMountains.visible = rise > 0.01;
    props.farMountains.scale.y = Math.max(0.01, rise);
    props.update(dt);
    for (const h of cityGroup.children) {
      const tier = h.userData.entry.data.tier;
      h.visible = tier !== 'major' || vw < 200;
    }
    syncBatch(cityBatch, cityGroup);
    syncBatch(landmarkBatch, landmarkGroup);

    if (cityMode.active()) {
      if (!controls.flight) cityArrived = true;
      const dist = Math.hypot(controls.target.x - cityFit.x, controls.target.z - cityFit.z);
      if (cityArrived && !controls.flight && shouldExit({ vw, dist })) exitCity(false);
      else cityMode.update(t, vw, perf.state.lite);
    } else if (restoreZoomCap && !controls.flight) {
      restoreZoomCap = false;
      controls.maxZoom = BASE_MAX_ZOOM;
      controls.setZoom(camera.zoom);
      controls.logZT = Math.min(controls.logZT, controls.logZ);
    }

    if (selected?.kind === 'spot') {
      const p = selected.holder.position;
      const s = vw * 0.018;
      marker.position.set(p.x, p.y + 2.6 * s + Math.abs(Math.sin(t * 4)) * 0.3 * s, p.z);
      marker.scale.setScalar(s * 0.6);
      marker.rotation.y = t * 2;
      marker.visible = true;
    } else if (selected && !cityMode.active()) {
      const p = selected.holder ? selected.holder.position : null;
      const [x, z] = p ? [p.x, p.z] : selected.world;
      const y =
        (p ? p.y + 4.2 * zoomScale * selected.holder.userData.baseScale : selected.state.height + 3.5 * zoomScale) +
        Math.abs(Math.sin(t * 4)) * 0.8 * zoomScale;
      marker.position.set(x, y, z);
      marker.scale.setScalar(zoomScale);
      marker.rotation.y = t * 2;
      marker.visible = true;
    } else marker.visible = false;

    // Shadow frustum follows the view.
    const half = vw * 0.75;
    const sc = sun.shadow.camera;
    if (sc.right !== half) {
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.near = 1;
      sc.far = 900;
      sc.updateProjectionMatrix();
    }
    env.update(t, dt, { target: controls.target, vw, pixelRatio: renderer.getPixelRatio() });
    if (life.group.visible) life.update(t, dt, { zoomScale, night: env.env.night });

    terrain.update(t);
    const iconOnly = vw > 70;
    for (const e of entries) {
      if (e.label && e.label.iconOnly !== iconOnly) {
        e.label.iconOnly = iconOnly;
        e.label.div.classList.toggle('icon-only', iconOnly);
        e.label.w = 0;
      }
    }
    labels.update(vw, ui.layers);
    ui.drawMinimap();
    // Idle frames are already throttled, so they redraw shadows every time.
    renderer.shadowMap.needsUpdate = shadowNeedsUpdate(idle.state.idle ? 1 : 2);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  openHash(false);
  terrain.setBiome(await biomePixels);
  loader.step('Painting…', 0.7);
  // Compile every shader (in parallel where the browser can) and draw a first frame, shadow map
  // included, while the loader still covers the map, so the first visible frame does not stall.
  await renderer.compileAsync(scene, camera);
  frame();
  loader.step('Ready!', 1);
  await nextFrame();
  document.getElementById('loading').classList.add('done');
  // Mountains and trees are generated once the map is up, then grow in.
  const worldReady = props.build().then(async (root) => {
    await renderer.compileAsync(root, camera, scene);
    props.show();
  });
  // Keep a copy of the app for offline play and instant return visits. Registered once the world is
  // built so the downloads never compete with the first load.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    worldReady.then(() => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  // Handy for debugging in the console.
  window.__map = {
    scene,
    camera,
    controls,
    terrain,
    props,
    life,
    env,
    entries,
    select,
    sound,
    perf,
    renderer,
    labels,
    ui,
    postcard,
    worldReady,
    get selected() {
      return selected;
    },
  };
}

main().catch((err) => {
  console.error(err);
  const box = document.querySelector('#loading .loading-box');
  if (box) {
    const title = document.createElement('div');
    title.textContent = navigator.onLine === false ? '📡 You seem to be offline' : '⚠️ Could not build the map';
    const msg = document.createElement('small');
    msg.style.font = '14px sans-serif';
    msg.textContent = String(err.message || err);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-gold loading-retry';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => location.reload());
    box.replaceChildren(title, msg, retry);
    retry.focus();
    if (navigator.onLine === false) addEventListener('online', () => location.reload(), { once: true });
  }
});
