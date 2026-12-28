# 08 Roadtrip Arcade
Five phone games in one page that work with no signal: Horde Survivor, Pocket Ricochet, Hill Drift, Canyon Jet 3D and Couch Duel.

- `index.html` is the whole app: styles, sound, the menu and one function per game. It also runs when opened as a plain file. `public/sw.js` saves a copy so the hosted page opens offline after one visit. `public/manifest.webmanifest` lets a phone add it to the home screen. `test/harness.js` plays the games without a browser.
- **Data:** in the browser. Best scores under `rta_` names, saved while you play. One unfinished run per game under `rta_run_<game>`, saved every 2 seconds and on leaving, cleared on death or New run. Couch Duel has no saved run.
- **Env vars:** none. No packages at run time, no AI.
- **Limits:** offline mode needs `https`, or `localhost`. An update shows on the second visit after it goes live. Tested in Chromium with simulated touch, including two fingers. Not tested on a real phone or in Safari. Leaving a game pauses it. Horde holds at most 260 enemies plus bosses so older phones keep up.
- **Extend:** write a function that returns `reset`, `update(dt)`, `draw` and the three pointer handlers, then add it to `GAMES`. To save runs too, also return `record`, `live`, `save` and `load`. Keep everything in `index.html`.
