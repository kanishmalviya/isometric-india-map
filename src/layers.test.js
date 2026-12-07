import { describe, expect, test } from 'vitest';
import { LAYER_IDS, PRESETS, parseLayerPrefs, presetOf, serializeLayerPrefs } from './layers.js';

describe('layer prefs', () => {
  test('round-trips a saved mix', () => {
    const state = parseLayerPrefs(null);
    state.weather = false;
    state.beaches = false;
    expect(parseLayerPrefs(serializeLayerPrefs(state))).toEqual(state);
  });

  test('falls back to every layer on for missing, broken or foreign data', () => {
    for (const raw of [null, '', '{nope', '"x"', '[1]', '{"v":2,"layers":{"cities":false}}', '{"v":1}']) {
      const state = parseLayerPrefs(raw);
      expect(LAYER_IDS.every((id) => state[id] === true)).toBe(true);
    }
  });

  test('keeps valid entries and ignores unknown or non-boolean ones', () => {
    const state = parseLayerPrefs(JSON.stringify({ v: 1, layers: { rivers: false, life: 'no', dragons: false } }));
    expect(state.rivers).toBe(false);
    expect(state.life).toBe(true);
    expect('dragons' in state).toBe(false);
  });

  test('names the preset that matches exactly, or null for a custom mix', () => {
    for (const p of PRESETS) expect(presetOf({ ...p.layers })).toBe(p.id);
    expect(presetOf({ ...PRESETS[0].layers, rivers: false })).toBeNull();
  });
});
