import { toLonLat, toWorld } from './geo.js';

// Shareable view links: #@lat,lon,ZOOMz,BEARINGb[,place-slug][,city=SLUG][,spot=SLUG][,t=HOUR][,s=SEASON]
// `city` marks City Explorer mode; `spot` is a tourist spot inside it.
export const slug = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '');

export function encodeView({ controls, selected, env, city }) {
  const [lon, lat] = toLonLat(controls.target.x, controls.target.z);
  const deg = Math.round((-controls.bearing() * 180) / Math.PI);
  const parts = [
    lat.toFixed(3),
    lon.toFixed(3),
    `${controls.camera.zoom.toFixed(2)}z`,
    `${((deg % 360) + 360) % 360}b`,
  ];
  if (city) {
    parts.push(`city=${slug(city.data.name)}`);
    if (selected?.kind === 'spot') parts.push(`spot=${slug(selected.data.name)}`);
  } else if (selected) parts.push(slug(selected.data.name));
  if (env) {
    // Only pin the hour when the player paused the day cycle.
    if (!env.env.auto) parts.push(`t=${env.env.hour.toFixed(1)}`);
    parts.push(`s=${env.env.season}`);
  }
  return `#@${parts.join(',')}`;
}

export function parseView(hash) {
  const m = /^#@(-?[\d.]+),(-?[\d.]+)(.*)$/.exec(decodeURIComponent(hash || ''));
  if (!m) return null;
  const out = { lat: +m[1], lon: +m[2] };
  if (!Number.isFinite(out.lat) || !Number.isFinite(out.lon)) return null;
  for (const p of m[3].split(',').filter(Boolean)) {
    const zoom = /^([\d.]+)z$/.exec(p);
    const bearing = /^(-?[\d.]+)b$/.exec(p);
    const hour = /^t=([\d.]+)$/.exec(p);
    const season = /^s=(\w+)$/.exec(p);
    const city = /^city=([\w-]+)$/.exec(p);
    const spot = /^spot=([\w-]+)$/.exec(p);
    if (zoom) out.zoom = +zoom[1];
    else if (city) out.city = city[1];
    else if (spot) out.spot = spot[1];
    else if (bearing) out.bearing = +bearing[1];
    else if (hour) out.hour = +hour[1];
    else if (season) out.season = season[1];
    else if (/^[\w-]+$/.test(p)) out.place = p;
  }
  return out;
}

// Applies a parsed view. Returns the matching entry for `place`, if any.
export function applyView(v, { controls, entries, env, animate }) {
  const [x, z] = toWorld(v.lon, v.lat);
  const azimuth = v.bearing != null ? (-v.bearing * Math.PI) / 180 : undefined;
  if (animate) controls.flyTo(x, z, v.zoom, 1200, azimuth);
  else controls.setView({ x, z, zoom: v.zoom, azimuth });
  if (env && v.hour != null && v.hour >= 0 && v.hour < 24) {
    env.setAuto(false);
    env.setHour(v.hour);
  }
  if (env && v.season) env.setSeason(v.season);
  return v.place ? (entries.find((e) => slug(e.data.name) === v.place) ?? null) : null;
}
