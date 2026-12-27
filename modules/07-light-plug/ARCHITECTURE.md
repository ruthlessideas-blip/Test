# 07 Light Plug
A simulator for music-synced holiday light plugs that also writes the ESP32 firmware.

- `src/engine.js` light patterns and safety limits (pure). `src/house.js` the drawn house. `src/firmware.js` creates the leader and follower code. `src/main.js` controls, microphone, Bluetooth and the zip download.
- **Data:** your scene and plug settings are saved in the browser.
- **Env vars:** none.
- **Limits:** both firmware images compile on Arduino core 2.x, but nothing has run on real hardware. Bluetooth and the microphone are untested. Strobe is capped at 3 flashes a second for safety. No line-in, Art-Net or Ableton Link yet. **The plugs switch 120 V mains. Have a qualified person check the circuit before anything is plugged in.**
- **Extend:** add a pattern to `src/engine.js`. The simulator and firmware must match.
