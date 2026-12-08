import { paintBiome } from './biome.js';

// Paints the ground texture off the main thread; see paintBiomeAsync in terrain.js.
self.onmessage = ({ data: { bounds, size } }) => {
  const pixels = paintBiome(bounds, size);
  self.postMessage(pixels, [pixels.buffer]);
};
