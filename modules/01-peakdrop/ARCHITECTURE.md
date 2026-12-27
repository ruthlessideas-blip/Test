# 01 PeakDrop
Turns a real mountain and a hike into a two-color 3D print, or drops the mountain into any town on a map.

- `src/geo.js` elevation tiles, GPX reading, route estimate. `src/solid.js` the watertight mountain and trail. `src/export.js` 3MF and STL files. `src/worker.js` runs the heavy work off the main thread. `src/town.js` the map view. `src/peaks.js` the built-in peaks. `src/main.js` the page.
- **Data:** nothing is stored. It fetches AWS terrain tiles, OpenFreeMap and open-meteo place search.
- **Env vars:** none.
- **Limits:** the drawn route is calculated from the slope and is not a real trail. Upload a GPX file for a real one. Gaps over 100 m between recordings are left out of the trail and the distance. There are separate 3MF files for Bambu/Orca and PrusaSlicer because they store colors differently. PrusaSlicer has sliced models from two real recorded hikes. Bambu Studio and a physical print are untested.
- **Extend:** add peaks in `src/peaks.js` and file formats in `src/export.js`.
