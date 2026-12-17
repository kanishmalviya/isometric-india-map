import { describe, expect, it } from 'vitest';
import { createStarOffer, STAR_AFTER_STAMPS, STAR_KEY } from './star.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

describe('star offer', () => {
  it('waits for enough stamps', () => {
    const offer = createStarOffer({ storage: memoryStorage() });
    expect(offer.shouldOffer(STAR_AFTER_STAMPS - 1)).toBe(false);
    expect(offer.shouldOffer(STAR_AFTER_STAMPS)).toBe(true);
  });

  it('is offered only once, across visits', () => {
    const storage = memoryStorage();
    createStarOffer({ storage }).markOffered();
    expect(storage.getItem(STAR_KEY)).toBe('offered');
    expect(createStarOffer({ storage }).shouldOffer(50)).toBe(false);
  });

  it('still offers only once per visit when storage is blocked', () => {
    const blocked = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    const offer = createStarOffer({ storage: blocked });
    expect(offer.shouldOffer(STAR_AFTER_STAMPS)).toBe(true);
    offer.markOffered();
    expect(offer.shouldOffer(STAR_AFTER_STAMPS)).toBe(false);
  });
});
