# 02 FitShuffle
Say what you own, get a cutout for each piece, then spin an outfit.

**On hold:** this is a standalone front end and a small search proxy. It is not connected to the live FitLink Worker. Connect that source before extending the backend here.

- `src/closet.js` understands items and picks outfits (pure). `src/cutout.js` removes backgrounds in the browser. `src/db.js` storage. `src/shapes.js` drawn stand-ins. `src/main.js` the pages. `worker/index.js` photo search and image proxy.
- **Data:** IndexedDB on the device. `items`: id, name, slot, kind, color, brand, warmth, style, cutout, source_type, retail_url. `looks`: id, fit, locked, at, generated_by_randomizer.
- **Env vars:** `SERPER_API_KEY`. Without it, use your own photo or a drawn shape.
- **Limits:** photo search is tested only against a stand-in, not real Serper. Voice uses the browser's speech service, which Firefox lacks. The first cutout downloads about 40 MB. `@imgly/background-removal` is AGPL licensed, so check that before selling a closed-source product. `npm audit` flags the `zod` it brings in. It only checks our own fixed settings, so nothing a user enters reaches it, and the offered fix is a breaking downgrade.
- **Extend:** clothing words, colors and brands are lists at the top of `src/closet.js`.
