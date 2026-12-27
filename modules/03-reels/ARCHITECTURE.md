# 03 Reels
Turns a clip or script into a vertical captioned reel, with previews first and the MP4 second.

- `lib/transcribe.py` word timings with faster-whisper. `lib/beats.mjs` splits words into captions (pure). `lib/pipeline.mjs` runs prepare, preview, safe-zone check, render and sound mix. `remotion/index.jsx` the four styles. `server.mjs` and `public/` the page. `cli.mjs` the same from a terminal: `npm run reel -- clip.mp4`.
- **Data:** one folder per reel in `data/` with `project.json`: style, hook, dur, beats (words with start and end times), check, out.
- **Env vars:** none needed. Optional: `WHISPER_MODEL` (default `base`), `PYTHON`, `CHROME`, `DATA`, `PORT`.
- **Setup:** FFmpeg, then `pip install -r requirements.txt`. The first run downloads the speech model.
- **Limits:** three minutes at most. The safe-zone check samples the hook and up to five of the longest captions, not every frame. No words behind the speaker's head, stock footage or AI script writing yet. Remotion is free for individuals and companies of up to three people, and larger ones need a license.
- **Extend:** a style is one component in `LOOK`, plus entries in `STYLES`, `ACCENT` and `BACK`.
