# 05 Second Brain
Your Markdown notes as a 3D universe, with review cards, contradictions, projects and an AI council. Local only.

- `server/main.mjs` web server, limited to this computer. `server/api.mjs` every endpoint. `server/vault.mjs` files and Git history. `server/meaning.mjs` compares notes by meaning when an embedding model is connected, and by words when not. `server/text.mjs` offline similarity, contradictions, cards and grading (pure). `src/Universe.jsx` the 3D view. `src/Mind.jsx` mind maps. `src/pages.jsx` the other pages. `seed/` the starter notes, with two planted contradictions.
- **Data:** notes are plain Markdown in the vault, and Git saves a version before and after each change. `data/brain.db` (SQLite) holds cards, mastery, projects, tasks, decisions and saved embeddings.
- **Env vars:** `LOCAL_VAULT_PATH` (default `./vault`, relative to this folder). The AI settings are optional.
- **AI:** `ollama pull nomic-embed-text` turns on matching by meaning. If the adapter points at a cloud provider, note text is sent to it.
- **Limits:** without AI, grading and contradictions are word-based. A long page or PDF becomes 12 notes at most, and the page says how many parts are left. Embeddings are compared one by one, which is fine for thousands of notes and slow beyond that. AI features are tested with stand-ins, not a real model.
- **Extend:** add an endpoint in `server/api.mjs` and a page in `PAGES` in `src/main.jsx`.
