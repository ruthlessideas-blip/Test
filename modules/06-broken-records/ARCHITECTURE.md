# 06 Broken Records
Guests scan a code and request songs, and the DJ runs the queue live. Also gig results, team notes and an FL Studio plugin page.

**On hold:** this has its own backend and is not connected to the live `broken-requests` Worker, which orders its queue by tips. Connect that source before changing the backend here.

- `src/worker.js` routes plus the `Hub` Durable Object, which holds all data and live connections. `src/rules.js` limits and blocked words (pure). `public/app.js` every page: `/` team, `/r/<gig>` guests, `/booth/<gig>`, `/tent/<gig>` table cards, `/stats/<gig>`, `/plugins`.
- **Data:** SQLite in `Hub`: gigs, reqs, votes, hits, blocks, notes, plugins, feedback. Plugin files go in R2.
- **Env vars:** `TEAM_PASSWORD`. To deploy, also create the R2 bucket named in `wrangler.jsonc`.
- **Limits:** tested only on a local Worker. One shared team password, no separate accounts. Tips are a link and do not affect the queue.
- **Extend:** guest endpoints go above the password check in `Hub.fetch`, team endpoints below it.
