# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Entries describe what players see; list tooling changes only when contributors
need to act on them. A release heading starts with its Git tag, for example
`## v1.0.0 - YYYY-MM-DD`; the matching section becomes the GitHub release notes.
Add changes that are merged but not yet released under `Unreleased`, grouped as
Added, Changed, Removed, Fixed and Contributors.

## Unreleased

### Added

- Links to IndiaScape now show a preview picture and description when shared
  on WhatsApp, LinkedIn, X, Reddit and other apps.

### Changed

- The floating controls are now see-through amber glass, in the spirit of
  Apple's Liquid Glass: the search bar, top buttons, time chip, zoom and
  compass buttons, menus, the phone bottom bar, the mini-map frame, tooltips,
  messages and the info card's title. The map shows softly through them, menus
  grow out of the button that opened them, and the glass turns warm at sunrise
  and sunset and deep blue at night. Search, place details and passport pages
  stay on parchment so they are easy to read. Lite mode, and the system
  settings for less transparency, more contrast or forced colours, bring back
  the solid panels.
- Postcards carry the game's address in the footer, and sharing a postcard
  includes a link, so friends can find the map.
- The More menu's GitHub item is now ⭐ Star on GitHub. After your third stamp
  the game asks once whether you would like to star the project; it never asks
  again, and never right after the install offer.

## v1.0.5 - 2026-12-17

### Added

- More moving life: elephant herds amble through Periyar, Wayanad, Kaziranga
  and Manas; camel caravans cross the Thar; houseboats drift along the Kerala
  backwaters; the Darjeeling toy train puffs up to Ghum and round the Batasia
  Loop; and planes fly between Delhi, Mumbai, Kolkata, Chennai, Bengaluru and
  Hyderabad. They follow the 🚂 Life layer, and lite mode keeps fewer planes
  in the air.
- Install IndiaScape as an app: 📲 Install app in the More menu adds it to
  your desktop, Start menu or home screen with its own icon, and it opens full
  screen and works offline. On iPhone and iPad it shows how to add it from the
  Share menu. After your first stamp, or a few minutes of play, the game offers
  this once.

## v1.0.4 - 2026-12-09

### Changed

- The ground colours are painted in the background while the map downloads,
  so the map is ready to explore sooner.
- The map is ready to explore sooner: building the world takes about a
  quarter of the time it did, with the same mountains, forests and towns in
  the same places.
- No more stutter when the map first appears: shaders are prepared while the
  loading screen is still showing.
- The map appears sooner: mountains and trees now grow in just after it
  shows, instead of holding up the loading screen.
- The map data downloads about 70% faster: borders, coast and rivers now come
  as one compact file instead of four large ones.
- The game font downloads a quarter faster.
- The map data and font start downloading straight away, alongside the code,
  instead of waiting for it.
- Less code to download before the map starts: City Explorer spots and the
  postcard maker load separately, and the 3D engine stays cached between
  updates.
- Lighter on the graphics card while you look around: shadows are redrawn
  only as often as they change.
- Uses less battery when left alone: after a few seconds without input the
  map draws at half the frame rate, and goes back to full speed as soon as you
  touch it.
- Smoother on phones and sharp screens: if the frame rate drops, the map
  lowers its resolution a little at a time before falling back to lite mode.
- Smoother panning and zooming: all states and neighbouring countries are
  drawn in two batches instead of a hundred separate pieces.
- Islands and lighthouses are drawn in a handful of batches too, so the whole
  map now takes about a tenth of the drawing work it used to.
- Moving the mouse over the map no longer slows it down: finding the state
  under the pointer is now hundreds of times quicker.

### Added

- With your system's reduce-motion setting on, the camera jumps straight to
  a place instead of flying there.
- Lite mode switches on by itself when your browser's data saver is on.
- Lite mode switches on by itself when the browser draws without a real
  graphics card (software rendering).
- The loading screen shows how far along it is: an outline of India fills up
  with a progress bar as the map downloads and the world is built.
- A shaky connection no longer leaves the loading screen stuck: the map data
  download is tried again if it fails or stalls, and if it still cannot load
  a Try again button appears (it also retries by itself when you come back
  online).
- IndiaScape works offline and opens instantly on return visits: after the
  first load, its files are kept in your browser.

## v1.0.3 - 2026-12-07

### Added

- Map layers presets: 🗂️ Map layers (or `L`) opens picture tiles for each
  layer plus one-tap Everything / Explorer / Clean looks. Your layer choices
  are now remembered between visits.
- A ⋯ More menu with Copy link, Make a postcard, Sound settings, Lite mode,
  Keyboard shortcuts, Source on GitHub and Privacy. Press `?` for the list of
  shortcuts; `L` opens Map layers, `T` time and season, `F` Places to show.
- A bottom bar on phones and short landscape screens: Layers, World, a raised
  🛂 button that stamps the open place (or flies you to the closest place you
  have not stamped), Share through your phone's share sheet, and More.

### Changed

- A simpler Explorer passport. Each collection is now one row with a progress
  meter; tap it to open. An open collection shows your stamps and only the six
  unknown places closest to you, with "+ more to find" for the rest. The
  Achievements row shows the goal you are closest to. With no stamps yet, a
  glowing "Find your first stamp" button points the way.
- Google sign-in, sync and Reset passport moved from the bottom of the passport
  to a small chip in its header. Signed in, it shows your photo with a green
  (synced), blue (syncing) or orange (paused) dot; tap it for Sync now, Sign
  out and Reset. Signed out, it is a gold ☁️ Save button.
- On phones the passport and every menu open as bottom sheets instead of
  covering the whole screen, so the map stays in view.
- A cleaner screen. The always-open Layers and World panels are gone; a small
  🌙 05:00 chip shows the time and season and opens their controls. The
  Wonders, Sacred Trail, Wild India, Beaches and Mountains filters moved to a
  🎚️ Places to show button on the right, with a badge counting hidden types.
- The 🛂 Passport button is now the main button, with a progress ring, your
  stamp count and rank. Sound and More step back to quieter buttons.
- Compass, zoom and Show all of India form one group, with Map layers and
  Postcard above them. Touch screens get larger buttons.

### Fixed

- A place card opened after scrolling another one now starts at the top, so
  its title and close button are visible.

## v1.0.2 - 2026-12-07

### Added

- Optional passport sync: press Sign in with Google in the Explorer passport to
  save your stamps to a hidden IndiaScape folder in your own Google Drive.
  They then follow you to every device where you sign in. Stamps from all
  devices are combined, and Reset passport clears them everywhere. For safety
  the Google access is never saved, so after reloading the page an orange dot
  on 🛂 shows that sync is paused until you press Sync now. Playing
  without signing in works exactly as before. See `PRIVACY.md`.
- A privacy policy page, linked from the footer and from a short description
  of IndiaScape on the loading screen.

### Contributors

- Passport sync appears only when the build has a Google OAuth client ID: set
  the `GOOGLE_CLIENT_ID` repository variable for Pages, or
  `VITE_GOOGLE_CLIENT_ID` in `.env.local` for local development. See the
  README's Deploy section.

## v1.0.1 - 2026-12-05

### Added

- An Explorer passport (🛂 button or `P`): press 🛂 Stamp on a place's card to
  collect it. Stamps fill eight themed collections with a fanfare when one is
  complete, and stamped places can be revisited from the passport. Progress is
  saved in your browser only, and pressing Reset passport twice clears it.
  Stamps show as dated, tilted ink stamps in each collection's colour, stamped
  places get a ✓ on their map label and a red dot on the minimap, and tapping
  an unstamped `?` gives a clue with a "Show me" button.
  Explorer ranks run from Tourist to Legend of Bharat, six achievements (such
  as Golden Triangle and Seven Sisters) unlock for themed sets of stamps, and
  🧭 Next stamp flies you to the closest place you have not stamped.
- 56 more cities, including Vadodara, Nashik, Prayagraj, Gwalior, Tirupati,
  Kozhikode, Manali, Ooty, Ujjain, Jhansi, Siliguri and Dibrugarh, each with an
  info card and a passport stamp.
- 20 travel destinations with 3D models: tiger reserves such as Jim Corbett and
  Ranthambore, lakes such as Chilika, Loktak and Tsomgo, Jog Falls, Radhanagar
  Beach, Ellora and Bhimbetka caves, Chittorgarh Fort, and pilgrim sites such as
  Bodh Gaya, Vaishno Devi, Badrinath and Rameswaram.
- Tourist-spot layers: a row of 🕌 Wonders, 🛕 Sacred Trail, 🐅 Wild India,
  🏖️ Beaches and 🏔️ Mountains toggles under Landmarks in the Layers panel
  shows or hides each kind of landmark and its label.
- 10 new beaches and mountains with their own 3D models and passport
  collections: Palolem, Om Beach, Gopalpur, Nagoa, Minicoy Island,
  Kangchenjunga, Nanda Devi, Gulmarg, Munnar and Mahabaleshwar. Radhanagar
  Beach moves to the Beaches collection.
- A GitHub button in the top bar that opens the project's source code in a new
  tab.
- City Explorer for all 111 cities: press Explore city ➜ on the
  city's card to zoom right in and see its forts, temples, markets, parks and
  museums as pins on the map. The card lists the places with kind filters, and
  ‹ India, Esc or zooming out returns to the full map. Share links keep the
  city and the chosen place.

### Fixed

- City names in the blue and green labels are centred instead of sitting against the left edge, and state capital labels no longer show a 🏛️ icon.

### Contributors

- Pushing a `v*` tag publishes a GitHub release. The tag needs a matching
  dated section in this changelog; see "Publishing a release" in
  CONTRIBUTING.md.

## v1.0.0 - 2026-12-03

First public version.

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

### Changed

- The interactive map is now called IndiaScape.
- Previously saved sound, minimap and Lite mode settings reset once as part of the rename.

### Fixed

- On phones, the World panel's time slider and season buttons no longer spill outside the panel, and the Sound panel no longer crowds the search bar.

### Contributors

- Node.js 22.12 or newer is required (Node 20 is no longer supported).
- `npm run verify` runs Biome, the Vitest unit tests and the production build;
  CI runs the same checks on every pull request.
