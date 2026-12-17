# IndiaScape – Interactive Game Map of India

A gamified, Clash of Clans–style 3D map of India that you can pan and zoom like Google Maps. It is built with [Three.js](https://threejs.org) and free open data.

<p align="center">
  <a href="https://kanishmalviya.github.io/isometric-india-map/"><b>▶ Play IndiaScape in your browser</b></a>
  · no install or sign-up needed, works on phones · optional Google sign-in syncs your passport
</p>

<p align="center">
  <a href="https://kanishmalviya.github.io/isometric-india-map/"><img alt="Play now" src="https://img.shields.io/badge/play-live%20demo-3f9a2b?style=for-the-badge" /></a>
  <a href="https://github.com/kanishmalviya/isometric-india-map/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/kanishmalviya/isometric-india-map/ci.yml?branch=main&style=for-the-badge&label=CI" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/kanishmalviya/isometric-india-map?style=for-the-badge" /></a>
  <a href="https://github.com/kanishmalviya/isometric-india-map/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/kanishmalviya/isometric-india-map?style=for-the-badge" /></a>
</p>

<a href="https://kanishmalviya.github.io/isometric-india-map/"><img width="1919" height="1049" alt="IndiaScape: an isometric 3D map of India with raised states, cities and landmarks" src="https://github.com/user-attachments/assets/a6450a2c-f672-43d8-8f4e-4b532113a92c" /></a>

### Why you'll like it

- 🗺️ **All of India as a game world:** all 36 states and union territories as raised plateaus, with 111 cities and 63 landmarks in 3D, from the Taj Mahal to India Gate.
- 🏙️ **City Explorer:** zoom into any city to find 560+ forts, temples, markets, parks and museums.
- 🛂 **Explorer passport:** stamp places, complete collections, earn ranks and achievements; sign in with Google (optional) to sync stamps across devices.
- 🌧️ **A living map:** trains, ships, planes, elephants, day and night, monsoon rain and Himalayan snow.
- 📸 **Postcards and share links:** send a friend the exact view you are looking at.
- 📲 **Plays anywhere:** phones, tablets, laptops and TVs; installs as an app and works offline.
- 🔓 **Free and open source:** MIT licensed, built only on open data, no tracking.

**⭐ If IndiaScape made you smile, a star helps other people find it.** Want to add your city's landmarks or a new feature? See [Contributing](#contributing-and-security).

## Requirements

- [Node.js](https://nodejs.org) `^22.12.0`, `^24.0.0` or `>=26.0.0` (required by Vite and Vitest), with npm.
- A modern browser with WebGL (Chrome, Edge, Firefox or Safari).

## Run

```bash
git clone https://github.com/kanishmalviya/isometric-india-map.git
cd isometric-india-map
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # production build -> dist/
npm run preview    # serve the production build
npm run verify     # lint, format check, unit tests, build and size budget (what CI runs)
npm run data       # (optional) rebuild public/data/map.topo.json from source datasets
npm run icons      # (optional) re-render the PNG app icons after editing public/icons/icon.svg
```

`npm run data` downloads the source datasets into `raw/`, which is a git-ignored download cache. The source URLs are pinned to fixed upstream commits. It then simplifies the data with mapshaper and packs the four layers (states, outline, rivers, neighbours) into one TopoJSON file, `public/data/map.topo.json`, whose coordinates sit on a 0.0005° grid. The generated file is already committed, so you only need this step to refresh the data.

The dev server listens on `127.0.0.1` only. To test on a phone on the same network, run `npx vite --host` (this exposes the server to your local network).

### Performance

`size-budget.json` sets the gzip budgets that `npm run verify` and CI enforce, a little above the current sizes, so any growth is a deliberate change to that file. `npm run bench` loads `dist/` in headless Edge and reports startup time, draw calls, frame rate and a `worldHash` that must not change when only performance work is done. Compare two builds with `npm run bench -- --label after --compare bench-out/before.json`.

### Deploy

`npm run build` creates a fully static site in `dist/` with relative paths (`base: './'`). Every push to `main` that changes more than docs deploys it to GitHub Pages through `.github/workflows/pages.yml` (set **Settings → Pages → Source** to **GitHub Actions** once). You can also host `dist/` on Netlify, Vercel or any static file server; no backend is needed.

#### Passport sync (optional)

Sign in with Google only appears when the build has an OAuth client ID. Without one, the site works as before and stamps stay in the browser.

1. In [Google Cloud Console](https://console.cloud.google.com), create a project, then enable the **Google Drive API** under **APIs & Services → Library**.
2. Under **Google Auth Platform → Branding**, fill in the app name, support email, home page (your Pages URL) and privacy policy link (`<Pages URL>/privacy.html`, built from `public/privacy.html`). Leave the logo empty: a logo triggers Google's brand verification. Add your `<user>.github.io` domain under authorised domains and verify it in [Google Search Console](https://search.google.com/search-console). Under **Data access**, add the `.../auth/drive.appdata` scope. Under **Audience**, publish the app to production. This scope is non-sensitive, so Google does not require a security review.
3. Under **Clients**, create an **OAuth client ID** of type **Web application**. Add `https://<user>.github.io` and `http://127.0.0.1:5173` under **Authorized JavaScript origins**. No redirect URI is needed.
4. Copy the client ID. It is public by design, so it is not a secret.
   - **Live site:** add it as a repository **variable** named `GOOGLE_CLIENT_ID` (**Settings → Secrets and variables → Actions → Variables**). The Pages workflow passes it to the build.
   - **Local development:** put `VITE_GOOGLE_CLIENT_ID=<client id>` in a git-ignored `.env.local`.

For a versioned build, download the site archive from [GitHub Releases](https://github.com/kanishmalviya/isometric-india-map/releases), extract it, and serve the extracted directory over HTTP.

## Controls

| Action | Input |
| --- | --- |
| Pan | Drag (mouse / one finger), WASD or arrow keys |
| Zoom | Mouse wheel, pinch, `+` / `−` buttons |
| Zoom in / out at a point | Double-click (Shift + double-click zooms out) |
| Select a state, city or landmark | Click it, or click its label |
| Search | `/` focuses the search box, Enter flies to the match |
| Close card / clear | Esc |
| Jump anywhere | Tap the small minimap tile (bottom left) or ⤢ to expand it, then click a spot; ⤡ shrinks it (the size is remembered). While a place card is open the minimap hides; 🗺️ brings it back |
| Rotate the map | Right-drag (or Ctrl/Alt + drag), `Q` / `E`, or a two-finger twist |
| Face north | Click the compass or press `N` |
| Reset view | Reset button, `0` or `Home` |
| Zoom out (touch) | Two-finger tap; double-tap zooms in |
| Mute / unmute | `M`; the 🔊 button (or More → Sound settings) opens the volume sliders |
| Explorer passport | `P` or the 🛂 Passport button (top right) |
| Time and season | The 🌙 05:00 chip (top right) or `T` opens the time slider and seasons |
| More | ⋯ holds Copy link, Make a postcard, Install app (when your browser can install it), Sound settings, Lite mode, Keyboard shortcuts (`?`), Star on GitHub and Privacy |
| Phones | A bottom bar holds Layers, World, the raised 🛂 button (Stamp the open place, or Next to fly to the closest unstamped one), Share (your phone's share sheet) and More; menus open as bottom sheets |
| Explore a city | Explore city ➜ on any city's card; ‹ India, `Esc` or zooming out returns |
| Toggle layers | 🗂️ Map layers button or `L`: tiles for cities, landmarks, rivers, forests, labels, life, weather and city lights, plus Everything / Explorer / Clean presets. The 🎚️ Places to show button under search (or `F`) has switches for Wonders, Sacred Trail, Wild India, Beaches and Mountains; a badge counts hidden types. Your choices are remembered |

## Features

- Every state and UT is a raised, tiled plateau seen through an isometric, tilted orthographic camera. Each one has a biome-based palette: desert, forest, snow, plains and more.
- The Himalayas, rivers, the ocean, and procedural trees and rocks.
- States, capitals and major cities appear as game "bases" in 3D.
- Procedural 3D landmarks, such as the Taj Mahal, India Gate and Gateway of India.
- Labels change with zoom, from states to cities to landmarks, and avoid overlapping each other.
- Info cards, search, a Places to show filter, a minimap and a Map layers menu.
- **City Explorer:** Explore city ➜ on any of the 111 city cards zooms right in and shows its forts, temples, markets, parks and museums (562 spots in all) as pins. The card lists them with kind filters, and share links keep the city and the chosen spot.

### Living world

- **Moving life:** cargo ships on coastal sea lanes, fishing dhows, flocks of birds over forests and wetlands, trains on seven main rail lines, and drifting clouds that cast shadows.
- **Regional life:** elephant herds in Periyar, Wayanad, Kaziranga and Manas, camel caravans across the Thar, houseboats and palms on the Kerala backwaters, the blue Darjeeling toy train climbing to Ghum and round the Batasia Loop, and planes that take off, cruise and land between Delhi, Mumbai, Kolkata, Chennai, Bengaluru and Hyderabad.
- **Day and night:** a sunrise sweep on load, a time-of-day slider with ▶ auto-play (one day every 90 seconds), glowing city and town lights at night, and lighthouse beams.
- **Seasons and weather:** Summer, Monsoon, Autumn and Winter buttons. They shift the fields between golden and lush green and change the Himalayan snow cover. Monsoon brings rain and grey clouds, winter brings snowfall in the mountains, and a heat haze sits over the Thar desert.
- **Rivers and ocean:** animated, flowing rivers with name labels (Ganga, Brahmaputra, Godavari and more), a shimmering wave ocean, and the Andaman & Nicobar and Lakshadweep islands as small clickable isles with lagoons and palms.
- The Map layers menu has 🚂 Life, 🌧️ Weather and 💡 City lights toggles.

### Polish

- **Sound:** all audio is generated live with the Web Audio API (no audio files). There is a tanpura drone with Raag Bhupali plucks as music, plus ambience that follows the view: waves over the ocean, wind in the mountains, birds over forests, rain in the monsoon and crickets at night. Clicks, zooms, selections and fly-tos have their own sounds. The 🔊 popover has master, music, ambience and effects sliders, saved in your browser.
- **Compass and reset:** the compass needle follows the map rotation; clicking it snaps back to north. Reset also faces north.
- **Mobile:** smoother pinch zoom anchored between the fingers, twist to rotate, double-tap and two-finger tap zoom, bigger buttons and a compact, expandable minimap.
- **Any screen:** the controls scale with the screen (phones, tablets, laptops and TVs), respect notches/safe areas, switch to a bottom bar with bottom-sheet menus on phones and short landscape screens, give touch screens larger targets, and show focus rings for keyboard or TV-remote navigation.
- **Offline:** after the first visit a service worker keeps the game's files in your browser, so it opens instantly and works without a connection. Each release installs a fresh copy and removes the old one.
- **Loading:** an outline of India fills up with a progress bar while the map downloads and the world is built. A failed or stalled download is retried; if it still cannot load, a Try again button appears, and it retries by itself when you come back online.
- **Battery friendly:** after a few seconds without input the map draws at half the frame rate, and returns to full speed as soon as you touch it.
- **Install as an app:** More → 📲 Install app adds IndiaScape to your desktop, Start menu or home screen with its own icon; it opens full screen and plays offline. On iPhone and iPad, the item explains how to use Share → Add to Home Screen. The game offers this once, after your first stamp or a few minutes of play.
- **Lite mode:** a ⚡ toggle in the More menu lowers resolution and drops shadows, rain and some moving life. It switches on automatically on low-end devices and software-rendered or very small GPUs, when the browser asks to save data, or if the frame rate stays low (with an Undo). On sharp (high-DPI) screens a low frame rate first lowers the resolution a step at a time, so lite mode is only the last resort. With the system's reduce-motion setting on, the camera jumps to places instead of flying.
- **Share links:** the address keeps track of the view, like Google Maps: `#@lat,lon,zoomz,bearingb[,place][,t=hour],s=season`. More → Copy link (or Share on phones) copies it, and opening the link restores the same spot, rotation, selected place, time and season.
- **Postcards:** the 📸 button (above the map controls, or in More) renders the current view as a framed "Greetings from …" postcard PNG with labels, a stamp and the game's address. You can download it or use your device's share sheet.
- **Explorer passport:** press 🛂 Stamp on a place's card to add it to your passport (🛂 or `P`). Stamps fill eight collections: States & UTs, Capital Cities, Big Cities, Wonders, Sacred Trail, Wild India, Beaches and Mountains. Each stamp is dated, and stamped places get a ✓ on the map and a red dot on the minimap. Tap an unstamped `?` for a clue, or press 🧭 Next stamp to fly to the closest unstamped place. Stamps raise your explorer rank from Tourist to Legend of Bharat and unlock achievements such as Four Metros, Golden Triangle and Seven Sisters. A fanfare plays when a collection is complete, and tapping a stamped place flies you back to it. Progress stays in your browser, or sign in with Google in the passport to sync it across devices.
- **Passport sync (optional):** Sign in with Google in the passport saves your stamps as one file in the hidden app-data folder of your own Google Drive, so they follow you to any device. IndiaScape has no server: the browser talks to Google directly, and the `drive.appdata` permission cannot see your other Drive files. Stamps from every device are combined, and Reset passport clears them everywhere. See [PRIVACY.md](PRIVACY.md).

## Project structure

```
index.html              HUD markup (buttons, panels, minimap, cards)
public/data/            Pre-built TopoJSON (states, outline, rivers, neighbours in map.topo.json)
public/fonts/           Lilita One font + its OFL license
public/icons/           App icon: icon.svg and the PNGs rendered from it (npm run icons)
public/manifest.webmanifest  Web app manifest that makes the game installable
public/og-image.jpg     Link-preview image (Open Graph) shown when the game's address is shared
public/privacy.html     Privacy policy page linked from the game and Google sign-in
scripts/build-data.mjs  Downloads and simplifies the source data (npm run data)
scripts/build-icons.mjs Renders the PNG app icons from icon.svg with headless Edge (npm run icons)
scripts/bench.mjs       Loads dist/ in headless Edge: startup, draw calls, fps, screenshots (npm run bench)
scripts/check-size.mjs  Checks gzip sizes of dist/ against size-budget.json (npm run size)
scripts/sw-plugin.mjs   Build step that writes dist/sw.js with the list of files to keep offline
src/
  sw.js                 Service worker template: offline copy of the page, code, data and font
  main.js               App entry: loads data, builds the world, wires everything up
  geo.js                Lon/lat <-> world projection helpers
  places.js             Curated cities, landmarks and state facts
  cityspots.js          City Explorer tourist spots (its own chunk, loaded alongside the map data)
  share.js              Share-link (URL hash) parsing and formatting
  postcard.js           Postcard PNG rendering
  passport.js           Explorer passport stamps and collections
  cloud.js              Optional passport sync: Google sign-in and Drive app-data storage
  install.js            Install as an app: held install prompt, iPhone/iPad hint, one-time offer
  star.js               One-time "Star on GitHub" offer after a few stamps
  links.js              The game's public address and source repository URL
  spots.js              Tourist-spot categories shared by layers and passport
  citymode.js           City Explorer: zoomed-in city view with its tourist spots
  perf.js               Lite mode and frame-rate watchdog
  loader.js             Loading screen progress
  style.css             All HUD styling and responsive layout
  audio/sound.js        Procedural music, ambience and effects (Web Audio)
  camera/controls.js    Pan, zoom, rotate, touch gestures and fly-to
  ui/ui.js              HUD logic: cards, search, minimap, layers, settings
  ui/popovers.js        Shared open/close manager for menus, popovers and bottom sheets
  ui/labels.js          Zoom-aware HTML labels with collision culling
  world/                Terrain, biomes, models, props, rivers, environment and moving life
  *.test.js             Vitest unit tests, next to the module they cover
```

## Contributing and security

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, coding conventions and the pull request process, [AGENTS.md](AGENTS.md) for the project's conventions in one page, and [CHANGELOG.md](CHANGELOG.md) for what changed.

To report a vulnerability, follow [SECURITY.md](SECURITY.md) rather than opening a public issue.

## Data & credits

- State and UT boundaries and the India outline: [DataMeet](https://github.com/datameet/maps) – [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Rivers and neighbouring countries: [Natural Earth](https://www.naturalearthdata.com) (India point-of-view edition) – public domain.
- Cities, landmarks and state facts: curated by hand in `src/places.js` and `src/cityspots.js`. Populations are Census of India 2011 figures.
- Font: [Lilita One](https://fonts.google.com/specimen/Lilita+One) by Juan Montoreano – [SIL Open Font License 1.1](public/fonts/OFL.txt). Shipped as WOFF2, converted from the original TrueType file with every glyph kept.
- Rendering: [Three.js](https://threejs.org) (MIT). Build tooling: [Vite](https://vite.dev), [mapshaper](https://github.com/mbloch/mapshaper), [Biome](https://biomejs.dev) and [Vitest](https://vitest.dev).

Boundaries are shown as provided by the source data and are for illustrative purposes only. This is not an official map, and it makes no claim about the authenticity or accuracy of international boundaries.

## License

The source code is released under the [MIT License](LICENSE). Bundled data and the font keep their own licenses, listed above and in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
