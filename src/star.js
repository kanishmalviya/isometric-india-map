// The one-time "star IndiaScape on GitHub" offer. It waits until the player has stamped a few places, so it only
// asks people who are enjoying the game, and it never asks again once shown or once the player visits GitHub.
export const STAR_KEY = 'indiascape-star';
export const STAR_AFTER_STAMPS = 3;

export function createStarOffer({ storage = globalThis.localStorage } = {}) {
  // Also kept in memory, so a blocked storage still limits the offer to once per visit.
  let offered = false;
  const read = () => {
    try {
      return storage?.getItem(STAR_KEY) ?? null;
    } catch {
      return null;
    }
  };

  return {
    shouldOffer: (stamps) => !offered && stamps >= STAR_AFTER_STAMPS && read() === null,
    markOffered() {
      offered = true;
      try {
        storage?.setItem(STAR_KEY, 'offered');
      } catch {}
    },
  };
}
