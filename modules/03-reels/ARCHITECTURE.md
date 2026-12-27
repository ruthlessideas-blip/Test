# 03 Reels
Turns a clip or script into a vertical captioned reel, with previews first and the MP4 second.

- `lib/transcribe.py` word timings with faster-whisper. `lib/beats.mjs` splits words into captions (pure). `lib/pipeline.mjs` runs prepare, preview, safe-zone check, render and sound mix. `lib/writer.mjs` hooks, script, shot list and style from the AI adapter. `lib/footage.mjs` stock clips from Pexels. `lib/matte.py` cuts the person out for the behind-the-head style. `remotion/index.jsx` the five styles. `server.mjs` and `public/` the page. `cli.mjs` the same from a terminal: `npm run reel -- clip.mp4`.
- **Data:** one folder per reel in `data/` with `project.json`: style, hook, dur, beats (words with start and end times), check, out, and when used, person (the cutout) and stock (footage with credits).
- **Env vars:** none needed. Optional: `PEXELS_API_KEY` for stock footage, the shared AI settings for script writing, `WHISPER_MODEL` (default `base`), `MATTE_MODEL`, `PYTHON`, `CHROME`, `DATA`, `PORT`.
- **Setup:** FFmpeg, then `pip install -r requirements.txt`. The first run downloads the speech model, and the first cutout downloads a 26 MB model to `models/`.
- **Limits:** three minutes at most. The safe-zone check samples the hook and up to five of the longest captions, not every frame. Cutting a person out takes about 4 seconds per second of clip on four CPU cores. Script writing and Pexels are tested with stand-ins, not real keys. The cutout is tested on a still photo of one person, not real footage. Remotion is free for individuals and companies of up to three people, and larger ones need a license.
- **Extend:** a style is one component in `LOOK`, plus entries in `STYLES`, `ACCENT` and `BACK`.
