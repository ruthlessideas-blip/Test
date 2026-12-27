# 07 Light Plug
A simulator for music-synced holiday light plugs that also writes the ESP32 firmware.

- `src/engine.js` light patterns and safety limits (pure). `src/house.js` the drawn house. `src/firmware.js` creates the leader and follower code, including Art-Net input and the choice of microphone or mixer line-in. `src/main.js` controls, microphone, Bluetooth and the zip download.
- **Data:** your scene and plug settings are saved in the browser.
- **Env vars:** none.
- **Limits:** the firmware compiles on Arduino core 2.x with line-in and Art-Net on, and with the microphone only. The Art-Net reader is tested on a computer. Nothing has run on real hardware, so Bluetooth, the microphone, line-in and Art-Net over Wi-Fi are untested. Strobe and Art-Net are capped at 3 flashes a second for safety. No Ableton Link: its library is GPL. **The plugs switch 120 V mains. Have a qualified person check the circuit before anything is plugged in.**
- **Extend:** add a pattern to `src/engine.js`. The simulator and firmware must match.
