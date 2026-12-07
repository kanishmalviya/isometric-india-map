import { SPOT_CATEGORIES } from './spots.js';

// Map layers the player can show or hide, and the quick presets in the Layers menu.
export const LAYERS_KEY = 'indiascape-layers';

export const MAP_LAYERS = [
  { id: 'cities', title: 'Cities', icon: '🏘️' },
  { id: 'landmarks', title: 'Landmarks', icon: '🛕' },
  { id: 'rivers', title: 'Rivers', icon: '🌊' },
  { id: 'trees', title: 'Forests', icon: '🌳' },
  { id: 'labels', title: 'Labels', icon: '🏷️' },
  { id: 'life', title: 'Life', icon: '🚂' },
  { id: 'weather', title: 'Weather', icon: '🌧️' },
  { id: 'lights', title: 'City lights', icon: '💡' },
];
export const SPOT_LAYERS = SPOT_CATEGORIES.map(({ id, title, icon }) => ({ id, title, icon }));
export const LAYER_IDS = [...MAP_LAYERS, ...SPOT_LAYERS].map((l) => l.id);

const all = (on) => Object.fromEntries(LAYER_IDS.map((id) => [id, on]));
const only = (ids) => Object.fromEntries(LAYER_IDS.map((id) => [id, ids.includes(id)]));
const SPOTS = SPOT_LAYERS.map((l) => l.id);

export const PRESETS = [
  { id: 'all', title: 'Everything', icon: '✨', layers: all(true) },
  {
    id: 'explorer',
    title: 'Explorer',
    icon: '🧭',
    layers: only(['cities', 'landmarks', 'rivers', 'labels', ...SPOTS]),
  },
  { id: 'clean', title: 'Clean', icon: '🗺️', layers: only(['cities', 'rivers', 'labels', ...SPOTS]) },
];

export const defaultLayers = () => all(true);

// Saved shape: { v: 1, layers: { id: boolean } }. Anything else (missing, broken JSON, an older shape, unknown or
// non-boolean entries) falls back to the default for that layer, so a bad save can never hide the map.
export function parseLayerPrefs(raw) {
  const state = defaultLayers();
  let saved = null;
  try {
    saved = JSON.parse(raw ?? 'null');
  } catch {
    return state;
  }
  const layers = saved?.v === 1 && saved.layers && typeof saved.layers === 'object' ? saved.layers : {};
  for (const id of LAYER_IDS) if (typeof layers[id] === 'boolean') state[id] = layers[id];
  return state;
}

export const serializeLayerPrefs = (state) =>
  JSON.stringify({ v: 1, layers: Object.fromEntries(LAYER_IDS.map((id) => [id, state[id] !== false])) });

// Id of the preset that matches every layer exactly, or null for a custom mix.
export function presetOf(state) {
  return PRESETS.find((p) => LAYER_IDS.every((id) => (state[id] !== false) === p.layers[id]))?.id ?? null;
}
