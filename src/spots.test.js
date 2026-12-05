import { describe, expect, it } from 'vitest';
import { LANDMARKS } from './places.js';
import { SPOT_CATEGORIES, spotCategory } from './spots.js';

describe('spotCategory', () => {
  it('puts every curated landmark in a tourist-spot layer', () => {
    const ids = new Set(SPOT_CATEGORIES.map((c) => c.id));
    for (const l of LANDMARKS) expect(ids.has(spotCategory(l)), l.name).toBe(true);
  });

  it('maps beach and peak models to their layers', () => {
    expect(spotCategory({ type: 'beach' })).toBe('beaches');
    expect(spotCategory({ type: 'peak' })).toBe('mountains');
  });

  it('returns null for an unknown model type', () => {
    expect(spotCategory({ type: 'spaceport' })).toBeNull();
  });
});
