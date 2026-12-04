# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Entries describe what players see; list tooling changes only when contributors
need to act on them. A release heading starts with its Git tag, for example
`## v1.0.0 - YYYY-MM-DD`; the matching section becomes the GitHub release notes.

## Unreleased

First public version.

### Changed

- The interactive map is now called IndiaScape.
- Previously saved sound, minimap and Lite mode settings reset once as part of the rename.

### Fixed

- City names in the blue and green labels are centred instead of sitting against the left edge, and state capital labels no longer show a 🏛️ icon.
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
- An Explorer passport (🛂 button or `P`): press 🛂 Stamp on a place's card to
  collect it. Stamps fill six themed collections with a fanfare when one is
  complete, and stamped places can be revisited from the passport. Progress is
  saved in your browser only, and pressing Reset passport twice clears it.
  Stamps show as dated, tilted ink stamps in each collection's colour, stamped
  places get a ✓ on their map label and a red dot on the minimap, and tapping
  an unstamped `?` gives a clue with a "Show me" button.
  Explorer ranks run from Tourist to Legend of Bharat, six achievements (such
  as Golden Triangle and Seven Sisters) unlock for themed sets of stamps, and
  🧭 Next stamp flies you to the closest place you have not stamped.
- A GitHub button in the top bar that opens the project's source code in a new
  tab.

### Contributors

- Node.js 22.12 or newer is required (Node 20 is no longer supported).
- `npm run verify` runs Biome, the Vitest unit tests and the production build;
  CI runs the same checks on every pull request.
