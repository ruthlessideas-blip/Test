# 04 Jet
A browser flying game: 12 timed rings over a generated island.

- `src/terrain.js` land shape. `src/world.js` scene, light, sky, trees and clouds. `src/surface.js` per-pixel land and sea. `src/jet.js` the plane. `src/flight.js` flight physics and the course (pure). `src/audio.js` engine sound. `src/main.js` controls, cameras and scoring.
- `npm run inspect` writes five camera angles, with realism off and on, to `shots/`, and prints how much each view draws.
- **Data:** the best time is stored in the browser.
- **Env vars:** none.
- **Speed:** land and trees are split into tiles, so what is behind the camera is skipped. Phones get a third of the trees and a coarser land mesh. If frames drop, the game lowers its resolution.
- **Limits:** close to realistic from the air, but trees and the plane look simple up close. Everything is generated, with no photo textures. Frame rate on a real graphics card has not been measured.
- **Extend:** the course and handling numbers are in `src/flight.js`, and `test/flight.test.js` flies the whole course on autopilot.
