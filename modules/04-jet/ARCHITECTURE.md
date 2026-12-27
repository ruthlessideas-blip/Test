# 04 Jet
A browser flying game: 12 timed rings over a generated island.

- `src/terrain.js` land shape. `src/world.js` scene, light, sky and water. `src/jet.js` the plane. `src/flight.js` flight physics and the course (pure). `src/audio.js` engine sound. `src/main.js` controls, cameras and scoring.
- `npm run inspect` writes five camera angles, with realism off and on, to `shots/`.
- **Data:** the best time is stored in the browser.
- **Env vars:** none.
- **Limits:** looks stylized, not photorealistic. Frame rate on a real graphics card has not been measured.
- **Extend:** the course and handling numbers are in `src/flight.js`, and `test/flight.test.js` flies the whole course on autopilot.
