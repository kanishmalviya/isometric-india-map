# AGENTS.md - IndiaScape Project Context

## Tech Stack

| Layer | Technology |
|-------|------------|
| Rendering | [Three.js](https://threejs.org) (WebGL, orthographic isometric camera) |
| Language | Plain JavaScript ES modules. **No TypeScript, no UI framework.** |
| Build | Vite (static site, `base: './'`) |
| Lint/format | **Biome** (NOT ESLint/Prettier) |
| Tests | Vitest (unit tests, Node environment) |
| Package manager | **npm** (NOT yarn/pnpm/bun) |
| Data pipeline | mapshaper, `scripts/build-data.mjs` |

There is no backend. `npm run build` produces a static `dist/` that any file
server can host. GitHub Pages deploys it from `main`. Optional passport sync
(`src/cloud.js`) talks to Google directly from the browser and is enabled only
when `VITE_GOOGLE_CLIENT_ID` is set at build time.

## Commands

```bash
# Development
npm run dev            # Vite dev server on http://127.0.0.1:5173
npm run preview        # serve the production build

# Quality — run before every commit
npm run verify         # check + test + build + size budget, the same gates CI runs
npm run check          # Biome lint + format + import order (read-only)
npm run fmt            # apply formatting
npm run lint           # lint only
npm test               # Vitest, once
npm run test:watch     # Vitest, on change
npx vitest run src/share.test.js -t "round-trip"   # a single test

# Build and data
npm run build          # production build -> dist/
npm run data           # re-download sources into raw/ and regenerate public/data/
npm run icons          # render public/icons/icon.svg into the PNG app icons (headless Edge)

# Performance
npm run size           # gzip sizes of dist/ against size-budget.json (after a build)
npm run bench          # load dist/ in headless Edge: startup, draw calls, fps, screenshots
npm run bench -- --label after --compare bench-out/before.json   # compare two runs
```

## Directory Structure

```
index.html              HUD markup: buttons, panels, minimap, cards
public/data/            Generated TopoJSON map.topo.json (committed; rebuilt by `npm run data`)
public/fonts/           Lilita One + its OFL licence
public/icons/           App icon: icon.svg is the source; the PNGs come from `npm run icons` (committed)
public/manifest.webmanifest  Web app manifest, so the game can be installed
scripts/build-data.mjs  Downloads pinned sources and simplifies them
scripts/build-icons.mjs Renders the PNG app icons from icon.svg
scripts/sw-plugin.mjs   Writes dist/sw.js (precache list + content-hash version)
src/
  main.js               Entry: loads data, builds the world, runs the frame loop
  sw.js                 Service worker template, stamped at build time
  geo.js                Projection (lon/lat <-> world), polygons, RNG, noise
  places.js             Curated cities, landmarks and state facts (hand-formatted data)
  cityspots.js          City Explorer tourist spots (hand-formatted, loaded as its own chunk)
  share.js              Share-link hash encode/parse/apply
  postcard.js           Postcard PNG rendering
  passport.js           Explorer passport stamps and collections
  cloud.js              Optional passport sync (Google sign-in, Drive app-data)
  install.js            Install as an app: held install prompt, iOS hint, one-time offer
  layers.js             Map layer list, presets and saved layer choices
  perf.js               Lite mode and frame-rate watchdog
  loader.js             Loading screen progress
  style.css             All HUD styles and responsive layout
  audio/sound.js        Procedural Web Audio music, ambience and effects
  camera/controls.js    Pan, zoom, rotate, touch gestures, fly-to
  ui/ui.js              HUD: cards, search, minimap, layers, settings
  ui/labels.js          Zoom-aware HTML labels with collision culling
  ui/glass.js           Liquid Glass HUD: time-of-day tint and the solid-panel fallback
  world/                Terrain, biomes, models, props, rivers, environment, life
  *.test.js             Unit tests, next to the module they cover
```

## Code Style

Biome enforces formatting (2 spaces, single quotes, semicolons, trailing
commas, 120 columns) and import order. Run `npm run fmt` rather than formatting
by hand. `src/places.js`, `src/cityspots.js`, CSS, HTML and Markdown are excluded from the
formatter because they are laid out by hand.

### Modules

Each world system is a `build*`/`create*` factory that takes its dependencies
and returns a small object of methods. `main.js` wires them together and owns
the single `requestAnimationFrame` loop.

```javascript
export function buildThing(scene, terrain) {
  const group = new THREE.Group();
  scene.add(group);

  function update(t, dt) { /* per-frame work, no allocations */ }
  function setLite(on) { /* drop expensive work */ }

  return { group, update, setLite };
}
```

### Coordinates

World units: `x` = east, `z` = south, `y` = up. Convert with `toWorld(lon, lat)`
and `toLonLat(x, z)` from `geo.js`. Never hand-roll the projection.

### Determinism

Use `rng(seed)` from `geo.js` for anything that shapes the world (terrain,
props, models, life), never `Math.random()`, so the world looks the same on
every load. Audio is the exception: musical variation is meant to differ.

### Naming

- `camelCase` for functions and variables, `PascalCase` for classes,
  `UPPER_SNAKE` for module constants.
- Prefix intentionally unused parameters with `_`.
- `localStorage` keys use the `indiascape-` prefix (`indiascape-lite`, `indiascape-sound`, `indiascape-minimap`, `indiascape-passport`, `indiascape-cloud`, `indiascape-layers`, `indiascape-install`, `indiascape-star`).

## Performance

- Merge static geometry (`mergeGeometries`) and share materials; one draw call
  beats hundreds.
- Do not allocate in `update()` or the frame loop. Reuse vectors and arrays.
- Anything expensive (particles, shadows, extra animated objects) must respect
  lite mode via `setLite(on)` and be wired through `perf.js`.
- Glass HUD panels are listed in the Liquid Glass block at the end of
  `style.css`, behind `:root:not(.no-glass)`, so lite mode and the
  reduced-transparency, contrast and forced-colours settings get solid panels.
  Put glass only on floating controls, never on map labels or text-heavy
  content, and do not add SVG `url()` filters to `backdrop-filter`: they cost
  about 30% of the frame rate.
- Check the frame rate on a phone-sized viewport before and after a visual
  change.

## Tests

- Put unit tests next to the module: `src/foo.js` -> `src/foo.test.js`.
- Test pure logic (`share`, `geo`, `perf`) through its exports. Stub browser
  globals with `vi.stubGlobal`, and pass fakes for Three.js objects rather than
  creating a WebGL context.
- Each test builds its own fixtures and does not depend on another test.
- Assert what a caller can observe (return values, calls on fakes, stored
  values), not internal state.
- A bug fix comes with a test that fails without the fix.

## Critical Rules

### NEVER Do
- Insert untrusted text with `innerHTML`. Place names come from datasets and
  the URL; use `textContent` or the `esc()` helper in `src/ui/ui.js`.
- Use `Math.random()` for world generation → use `rng(seed)`
- Add a runtime dependency without an issue discussing it first
- Edit `public/data/map.topo.json` by hand → change `scripts/build-data.mjs` and run `npm run data`
- Change boundary data except by updating to a newer version of a documented source
- Commit `raw/`, `dist/`, `node_modules/`, `.env` files or secrets
- Ship audio files; sound is generated in `src/audio/sound.js`
- Commit without `npm run verify` passing

### ALWAYS Do
- Keep HUD changes working on phones, tablets, laptops and TVs, with touch,
  mouse and keyboard
- Pin data source URLs in `scripts/build-data.mjs` to a commit SHA
- Credit new data or assets in the README with their licence; only use
  openly licensed data that allows redistribution
- Add a `CHANGELOG.md` entry under `Unreleased` for player-facing changes
- Keep one concern per pull request
