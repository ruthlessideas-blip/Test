# 05 Second Brain
Your Markdown notes as a 3D universe, with review cards, contradictions, projects and an AI council. Local only.

- `server/main.mjs` web server, limited to this computer. `server/api.mjs` every endpoint. `server/vault.mjs` files and Git history. `server/text.mjs` offline similarity, contradictions, cards and grading (pure). `src/Universe.jsx` the 3D view. `src/Mind.jsx` mind maps. `src/pages.jsx` the other pages. `seed/` the starter notes, with two planted contradictions.
- **Data:** notes are plain Markdown in the vault, and Git saves a version before and after each change. `data/brain.db` (SQLite) holds cards, mastery, projects, tasks and decisions.
- **Env vars:** `LOCAL_VAULT_PATH` (default `./vault`, relative to this folder). The AI settings are optional.
- **Limits:** grading and contradictions work without AI but are word-based. Adding notes from a web page or PDF has not been tried on real ones. The council is tested with a stand-in, not a real model. Embeddings are in the adapter but not used here yet.
- **Extend:** add an endpoint in `server/api.mjs` and a page in `PAGES` in `src/main.jsx`.
