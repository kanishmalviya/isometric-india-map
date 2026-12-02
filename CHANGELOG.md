# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Entries describe what players see; list tooling changes only when contributors
need to act on them.

## Unreleased

First public version.

### Changed

- The interactive map is now called IndiaScape.
- Previously saved sound, minimap and Lite mode settings reset once as part of the rename.

### Fixed

- On phones, the World panel's time slider and season buttons no longer spill outside the panel, and the Sound panel no longer crowds the search bar.

### Added

- A 3D isometric map of every state and union territory with biome-based
  terrain, the Himalayas, rivers, the ocean and the island territories.
- Capitals, major cities and procedural landmarks with info cards, search, a
  minimap and a layers panel.
- Moving life (ships, dhows, birds, trains, clouds), a day and night cycle,
  four seasons with weather, and procedural Web Audio music and ambience.
- Share links that restore the view, place, time and season, and postcard
  PNG export.
- Lite mode that turns on automatically on low-end devices or when the frame
  rate stays low.

### Contributors

- Node.js 22.12 or newer is required (Node 20 is no longer supported).
- `npm run verify` runs Biome, the Vitest unit tests and the production build;
  CI runs the same checks on every pull request.
