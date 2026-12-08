import * as THREE from 'three';
import { distToPolyline, fbm, toLonLat } from '../geo.js';

// Mountain ranges (lon, lat) used for snow, forests and procedural peaks.
export const RANGES = {
  himalaya: [
    [73.6, 34.9],
    [75, 34.3],
    [76.4, 33.3],
    [77.4, 32.4],
    [78.4, 31.3],
    [79.7, 30.5],
    [81, 29.9],
    [83.5, 28.6],
    [86, 27.95],
    [88.2, 27.75],
    [89.5, 27.9],
    [91.5, 27.95],
    [93, 28.15],
    [94.5, 28.75],
    [96.2, 28.6],
    [97.2, 28.1],
  ],
  karakoram: [
    [74.5, 35.6],
    [76, 35.5],
    [77.5, 35.2],
    [78.6, 34.6],
    [79.3, 33.6],
    [78.8, 32.6],
  ],
  zanskar: [
    [75.7, 33.9],
    [76.6, 33.4],
    [77.5, 32.9],
    [78.3, 32.5],
  ],
  ladakhRange: [
    [75.9, 34.7],
    [76.9, 34.2],
    [77.9, 33.6],
    [78.7, 33.0],
  ],
  aksaiChin: [
    [78.6, 35.6],
    [79.4, 35.2],
    [79.9, 34.6],
  ],
  westernGhats: [
    [73.2, 21],
    [73.6, 18.5],
    [73.9, 16.5],
    [74.4, 14.5],
    [75.2, 12.6],
    [76.4, 11.2],
    [76.9, 10],
    [77.2, 8.6],
  ],
  easternGhats: [
    [86, 20.6],
    [84.2, 19.2],
    [82.6, 18.1],
    [81, 17],
    [79.4, 14.8],
    [78.7, 13.2],
    [78.1, 11.9],
  ],
  aravalli: [
    [72.7, 24.4],
    [73.5, 25.3],
    [74.3, 26.1],
    [75.4, 27.1],
    [76.4, 27.9],
  ],
  vindhya: [
    [75.2, 23.0],
    [77.2, 23.5],
    [79.1, 24.1],
    [81.2, 24.6],
  ],
  satpura: [
    [74.5, 21.6],
    [76.5, 21.7],
    [78.5, 22.1],
    [80.5, 22.6],
    [81.9, 22.9],
  ],
  neHills: [
    [95.2, 27.3],
    [94.4, 26.2],
    [93.9, 25.2],
    [93.3, 24.2],
    [92.9, 23.2],
    [92.6, 22.3],
  ],
  shillong: [
    [89.9, 25.5],
    [91.2, 25.55],
    [92.4, 25.4],
  ],
};

const ell = (lon, lat, cx, cy, rx, ry) => Math.hypot((lon - cx) / rx, (lat - cy) / ry);
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Returns biome weights (0..1) for a location.
export function biome(lon, lat) {
  const n = fbm(lon * 0.9, lat * 0.9, 3);
  const n2 = fbm(lon * 3.1 + 7, lat * 3.1 - 3, 3);
  // Each limit is where the distance's effect below fades to exactly 0, noise included (fbm stays in [0, 1)).
  const dH = distToPolyline(RANGES.himalaya, lon, lat, 1.7);
  const dK = distToPolyline(RANGES.karakoram, lon, lat, 0.9);
  const dWG = distToPolyline(RANGES.westernGhats, lon, lat, 0.95);

  const ladakh = sstep(0.3, -0.2, Math.max(75.6 - lon, 32.4 - lat)) * (lat > 32 ? 1 : 0);
  const snow = Math.max(
    sstep(0.75, 0.25, dH + (n - 0.5) * 0.5) * (lat > 26.8 ? 1 : 0),
    sstep(0.7, 0.2, dK + (n - 0.5) * 0.4),
  );
  const desert = sstep(1.15, 0.65, ell(lon, lat, 71.4, 26.9, 3.4, 2.4) + (n - 0.5) * 0.6);
  const salt = sstep(1.1, 0.7, ell(lon, lat, 70.2, 23.85, 1.7, 0.45) + (n2 - 0.5) * 0.5);
  const himForest = sstep(1.7, 0.9, dH) * (1 - snow) * (lat > 26.5 ? 1 : 0) * (1 - ladakh);
  const forest =
    Math.max(
      sstep(0.75, 0.3, dWG + (n - 0.5) * 0.4),
      lon > 89.7 && lat < 27.6 ? 0.85 : 0,
      sstep(1.2, 0.6, ell(lon, lat, 82, 20.6, 1.8, 1.6) + (n - 0.5) * 0.5),
      sstep(1.2, 0.6, ell(lon, lat, 85.3, 23.0, 1.6, 1.0) + (n - 0.5) * 0.5),
      sstep(1.2, 0.6, ell(lon, lat, 80.6, 22.4, 1.5, 0.9) + (n - 0.5) * 0.5),
      sstep(1.2, 0.5, ell(lon, lat, 88.8, 21.95, 0.6, 0.35)),
      sstep(1.2, 0.5, ell(lon, lat, 92.7, 12, 0.8, 2.5)),
      himForest * 0.9,
    ) *
    (1 - desert);
  const dry = sstep(1.2, 0.6, ell(lon, lat, 77.3, 16.5, 3.6, 4.2) + (n - 0.5) * 0.5) * (1 - forest);
  return { snow, desert, salt, forest, dry, ladakh, himForest, noise: n2 };
}

// Mountain field for scattering peaks:
// crest  – 0..1 closeness to a range's ridge line (drives peak size),
// strength – crest broken into clusters and valleys by noise (drives density),
// high   – how much of the crest belongs to the snowy high ranges.
const FLAT = Object.freeze({ strength: 0, crest: 0, high: 0, snowy: false });
// The ridge noise moves a range's edge by less than this many degrees.
const WOBBLE = 0.2;

// Distances to each range, or null when every range is too far away to raise anything here.
function rangeDistances(ranges, widths, lon, lat) {
  let near = false;
  const d = {};
  for (const r in widths) {
    d[r] = distToPolyline(ranges[r], lon, lat, widths[r] + WOBBLE);
    if (d[r] < widths[r] + WOBBLE) near = true;
  }
  return near ? d : null;
}

const INNER_WIDTHS = {
  himalaya: 0.9,
  karakoram: 0.75,
  zanskar: 0.55,
  ladakhRange: 0.5,
  aksaiChin: 0.5,
  westernGhats: 0.5,
  easternGhats: 0.45,
  aravalli: 0.4,
  vindhya: 0.35,
  satpura: 0.35,
  neHills: 0.6,
  shillong: 0.35,
};

export function mountainField(lon, lat) {
  const d = rangeDistances(RANGES, INNER_WIDTHS, lon, lat);
  if (!d) return { ...FLAT };
  const n = fbm(lon * 1.7 + 11, lat * 1.7, 3);
  const wob = (n - 0.5) * 0.4;
  // 1 on the ridge line, fading to 0 at `w` degrees; noise makes the flanks ragged.
  const ridge = (r) => sstep(INNER_WIDTHS[r], 0, d[r] + wob);
  const high = Math.max(
    ridge('himalaya') * (lat > 26.8 ? 1 : 0),
    ridge('karakoram'),
    ridge('zanskar') * 0.9,
    ridge('ladakhRange') * 0.85,
    ridge('aksaiChin') * 0.75,
  );
  const hills = Math.max(
    ridge('westernGhats') * 0.55,
    ridge('easternGhats') * 0.4,
    ridge('aravalli') * 0.45,
    ridge('vindhya') * 0.35,
    ridge('satpura') * 0.35,
    ridge('neHills') * 0.5,
    ridge('shillong') * 0.4,
  );
  const crest = Math.max(high, hills);
  if (!crest) return { ...FLAT };
  const gaps = sstep(0.28, 0.55, fbm(lon * 2.6 - 5, lat * 2.6 + 9, 2));
  return { strength: crest * (0.35 + gaps * 0.8), crest, high, snowy: high > 0.45 };
}

// Ranges beyond India's borders, so the mountains carry on into the neighbouring countries.
const OUTER_RANGES = {
  hinduKush: [
    [74.6, 36.6],
    [72.5, 36.3],
    [71, 35.7],
    [69.5, 35],
    [67.5, 34.7],
    [65.5, 34.5],
    [63.5, 34.4],
  ],
  kunlun: [
    [75.5, 37.8],
    [78.5, 36.6],
    [81.5, 36.1],
    [85, 36.2],
    [89, 36.1],
    [93, 35.7],
    [96.5, 35.1],
  ],
  transHimalaya: [
    [80.3, 31.7],
    [82.5, 31],
    [85, 30.6],
    [88, 30.4],
    [90.5, 30.5],
    [93, 30.4],
    [95.5, 30],
  ],
  hengduan: [
    [97.6, 30.5],
    [98.4, 28.6],
    [98.9, 26.8],
    [99.2, 25],
  ],
  sulaiman: [
    [70.4, 33],
    [70, 31.6],
    [69.5, 30.3],
    [68.6, 29.1],
  ],
  kirthar: [
    [67.8, 28.4],
    [67.5, 27],
    [67.3, 25.7],
  ],
  balochistan: [
    [66.5, 30],
    [65, 29.2],
    [63.5, 28.3],
    [62.2, 27.3],
  ],
  arakan: [
    [94.3, 24.2],
    [93.9, 22.6],
    [94.1, 21],
    [94.4, 19.4],
    [94.7, 17.8],
  ],
  shan: [
    [97.3, 24.2],
    [97.9, 22.5],
    [98.4, 20.8],
    [98.8, 19],
  ],
  srilanka: [
    [80.4, 7.6],
    [80.8, 6.9],
  ],
};

const OUTER_WIDTHS = {
  hinduKush: 0.85,
  kunlun: 0.8,
  transHimalaya: 0.7,
  hengduan: 0.7,
  sulaiman: 0.5,
  kirthar: 0.4,
  balochistan: 0.55,
  arakan: 0.55,
  shan: 0.6,
  srilanka: 0.45,
};

export function outerMountainField(lon, lat) {
  const plateau = lat > 30.6 && lat < 35.6 && lon > 79 && lon < 97;
  const d = rangeDistances(OUTER_RANGES, OUTER_WIDTHS, lon, lat);
  if (!d && !plateau) return { strength: 0, crest: 0, high: 0 };
  const n = fbm(lon * 1.7 + 11, lat * 1.7, 3);
  const wob = (n - 0.5) * 0.4;
  const ridge = (r) => (d ? sstep(OUTER_WIDTHS[r], 0, d[r] + wob) : 0);
  const high = Math.max(
    ridge('hinduKush'),
    ridge('kunlun') * 0.8,
    ridge('transHimalaya') * 0.7,
    ridge('hengduan') * 0.65,
  );
  const hills = Math.max(
    ridge('sulaiman') * 0.5,
    ridge('kirthar') * 0.4,
    ridge('balochistan') * 0.45,
    ridge('arakan') * 0.5,
    ridge('shan') * 0.45,
    ridge('srilanka') * 0.5,
    // Low, scattered hills across the high Tibetan plateau.
    plateau ? sstep(0.55, 0.75, fbm(lon * 1.3 - 3, lat * 1.3 + 5, 2)) * 0.3 : 0,
  );
  const crest = Math.max(high, hills);
  if (!crest) return { strength: 0, crest: 0, high };
  const gaps = sstep(0.28, 0.55, fbm(lon * 2.6 - 5, lat * 2.6 + 9, 2));
  return { strength: crest * (0.35 + gaps * 0.8), crest, high };
}

// Kept in raw sRGB so values can be written straight into the canvas.
const C = (hex) => new THREE.Color().setHex(parseInt(hex.slice(1), 16), THREE.LinearSRGBColorSpace);
const PAL = {
  grass: C('#7ccb3f'),
  grass2: C('#93d84c'),
  forest: C('#4e9e32'),
  pine: C('#3f8a3a'),
  dry: C('#b7c35a'),
  desert: C('#ecc97c'),
  desert2: C('#e2b766'),
  salt: C('#f4f1e6'),
  snow: C('#f7fbff'),
  rock: C('#a9a89a'),
  coldDesert: C('#cdb991'),
};

// Paints the ground texture covering the given world-space rectangle.
export function makeBiomeTexture(bounds, size = 768) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = bounds.minX + ((px + 0.5) / size) * (bounds.maxX - bounds.minX);
      // Canvas row 0 ends up at v=1 (north, smallest z) because of flipY.
      const z = bounds.minZ + ((py + 0.5) / size) * (bounds.maxZ - bounds.minZ);
      const [lon, lat] = toLonLat(x, z);
      const b = biome(lon, lat);
      col.copy(PAL.grass).lerp(PAL.grass2, sstep(0.35, 0.75, b.noise));
      col.lerp(PAL.dry, b.dry * 0.85);
      col.lerp(PAL.forest, b.forest * 0.85);
      col.lerp(PAL.pine, b.himForest * 0.4);
      col.lerp(tmp.copy(PAL.desert).lerp(PAL.desert2, b.noise), b.desert);
      col.lerp(PAL.salt, b.salt);
      col.lerp(PAL.coldDesert, b.ladakh * 0.85);
      col.lerp(PAL.rock, b.snow * 0.45);
      col.lerp(PAL.snow, sstep(0.45, 0.85, b.snow));
      const i = (py * size + px) * 4;
      img.data[i] = col.r * 255;
      img.data[i + 1] = col.g * 255;
      img.data[i + 2] = col.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
