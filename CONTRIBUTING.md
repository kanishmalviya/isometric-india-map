# Contributing to IndiaScape

Thanks for your interest in improving IndiaScape! Bug reports, ideas, new landmarks, performance fixes and code contributions are all welcome.

## Ways to contribute

- **Report a bug:** open an [issue](https://github.com/kanishmalviya/isometric-india-map/issues) with the steps to reproduce, what you expected, what happened, and your browser, OS and device. A screenshot, the share link (🔗 button) and any console errors help a lot.
- **Suggest a feature:** open an issue that describes the idea and why it would be fun or useful. For big changes, please discuss them in an issue before you start coding.
- **Fix data:** wrong city facts, landmark positions or state info live in `src/places.js`; City Explorer spots live in `src/cityspots.js`.
- **Send a pull request:** see below.

## Development setup

You need [Node.js](https://nodejs.org) `^22.12.0`, `^24.0.0` or `>=26.0.0` and npm.

```bash
git clone https://github.com/<your-username>/isometric-india-map.git
cd isometric-india-map
npm install
npm run dev          # http://127.0.0.1:5173 with hot reload
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the Vite dev server on `127.0.0.1` |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run verify` | Runs `check`, `test`, `build` and `size`: the same gates as CI |
| `npm run size` | Checks the gzip size of `dist/` against `size-budget.json` |
| `npm run bench` | Loads `dist/` in headless Microsoft Edge and records startup time, draw calls, frame rate and screenshots in `bench-out/` |
| `npm run check` | Biome lint, format check and import order (changes nothing) |
| `npm run fmt` | Formats the code with Biome |
| `npm test` | Runs the Vitest unit tests once (`npm run test:watch` to re-run on change) |
| `npm run data` | Downloads the source datasets into `raw/` and regenerates `public/data/*.json` |

To try the map on a phone on the same Wi-Fi network, run `npx vite --host`. This exposes the dev server to your local network, so only do it on a network you trust.

## Project layout

See the [Project structure](README.md#project-structure) section of the README, and [AGENTS.md](AGENTS.md) for the conventions in one page. In short:

- `src/world/` builds the 3D world: terrain, biomes, models, props and moving life.
- `src/ui/` holds the HUD, minimap and labels.
- `src/camera/controls.js` handles all input: mouse, touch, keyboard and fly-to.
- `src/places.js` holds the curated cities, landmarks and state facts; `src/cityspots.js` holds the City Explorer spots.

## Coding guidelines

- **Plain JavaScript (ES modules)** with Three.js. There is no framework, and no TypeScript.
- [Biome](https://biomejs.dev) enforces the style: 2-space indentation, single quotes, semicolons and sorted imports. Run `npm run fmt` instead of formatting by hand. `src/places.js`, `src/cityspots.js`, CSS, HTML and Markdown are laid out by hand and excluded from the formatter. Otherwise, prefer `const`/`let` and small focused functions.
- Comment only where the code needs explaining (for example, the maths behind a projection or a gesture).
- **Never insert untrusted text with `innerHTML`.** Place names and other data come from external datasets and the URL. Use `textContent`, or the `esc()` helper in `src/ui/ui.js`.
- **Keep it fast.** Merge geometries and reuse materials, avoid per-frame allocations, and respect lite mode (`src/perf.js`) for anything expensive, such as particles, shadows or extra animated objects. For changes to loading or rendering, run `npm run bench -- --label before` on `main`, then `npm run bench -- --label after --compare bench-out/before.json` on your branch.
- **Keep it responsive.** HUD changes should work on phones, tablets, laptops and TVs, with touch, mouse and keyboard.
- Don't add runtime dependencies unless they're really needed. Discuss them in an issue first.
- Sound is generated procedurally (`src/audio/sound.js`), and the project ships no audio files.

## Map data

- The generated files in `public/data/` are committed, so most changes don't need `npm run data`.
- The source URLs in `scripts/build-data.mjs` are pinned to specific upstream commits. If you update a source, pin it to a new commit SHA, rebuild, and mention the reason in your PR.
- `raw/` is a download cache and is git-ignored. Never commit it.
- Only use data with an open license that allows redistribution (for example CC BY, ODbL or public domain), and add attribution to the README.
- Map boundaries are sensitive. Please don't change boundary data except by updating to a newer version of the documented sources.

## Testing your change

Run the same checks CI runs:

```bash
npm run verify
```

Unit tests live next to the module they cover (`src/share.js` → `src/share.test.js`) and run in Node with Vitest. Add or update one when you change pure logic such as share links, projection or lite mode. A bug fix should come with a test that fails without the fix.

The 3D scene itself is not covered by automated tests, so also check by hand:

1. The map loads with no errors in the browser console.
2. Pan, zoom, rotate, search, the place cards and the minimap still work.
3. Check a phone-sized viewport (browser dev tools) as well as a desktop one.
4. If you touched visuals or performance, also try lite mode (⚡ in the Layers panel).

## Pull requests

1. Fork the repo and create a branch from `main` (for example `fix/minimap-border` or `feat/new-landmark`).
2. Keep each PR focused on one change. A fix plus a refactor is two PRs, and small PRs are reviewed faster.
3. Fill in the PR template: what changed, why, and how you tested it. Add before and after screenshots or a GIF for anything visual.
4. Make sure `npm run verify` passes. CI runs it on every PR.
5. Add an entry under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) for anything players will notice.
6. Write commit messages in the imperative, for example `fix: keep minimap border on resize`.
7. Be ready for review feedback. We'll try to respond promptly.

Please don't commit `node_modules/`, `dist/`, `raw/` or any secrets or `.env` files. `.gitignore` already covers these.

## Publishing a release

1. Move the release notes from `Unreleased` in [CHANGELOG.md](CHANGELOG.md) into a dated section such as `## v1.0.0 - YYYY-MM-DD`. Leave `Unreleased` at the top for future changes.
2. Merge the changelog update into `main`. From the updated local `main`, tag that commit and push the tag:

   ```bash
   git tag -a v1.0.0 -m "IndiaScape v1.0.0"
   git push origin v1.0.0
   ```

3. The [release workflow](.github/workflows/release.yml) runs `npm run verify` and publishes the matching notes, followed by GitHub's generated list of merged pull requests, new contributors and a full-changelog link, plus a static-site `.tar.gz`, and its SHA-256 checksum on GitHub. Tags like `v1.1.0-rc.1` publish as prereleases. This does not change the separate Pages deployment from `main`.

## Reporting security issues

If you find a security problem, please don't open a public issue with exploit details. Follow [SECURITY.md](SECURITY.md) and use GitHub's [private vulnerability reporting](https://github.com/kanishmalviya/isometric-india-map/security/advisories/new) for this repository instead.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE) that covers this project.
