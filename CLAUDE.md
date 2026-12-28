# Ruthless Studio

Eight separate apps in one repo. Each folder in `modules/` runs, builds and deploys alone. `index.html` in the root is the existing Ruthless Ideas site and is not part of the apps.

| # | Folder | Runs on | Dev port |
|---|---|---|---|
| 01 | `modules/01-peakdrop` | Browser | 5173 |
| 02 | `modules/02-fitshuffle` | Browser + Cloudflare Worker | 5102 |
| 03 | `modules/03-reels` | Your computer (FFmpeg, Whisper) | 5103 |
| 04 | `modules/04-jet` | Browser. Its screenshot loop is local | 5173 |
| 05 | `modules/05-second-brain` | Your computer (Git, SQLite, files) | 5105 |
| 06 | `modules/06-broken-records` | Browser + Cloudflare Worker | 5106 |
| 07 | `modules/07-light-plug` | Browser. Firmware needs PlatformIO | 5173 |
| 08 | `modules/08-roadtrip-arcade` | Browser, works offline | 5108 |

## Commands
- `npm run setup` installs the root and every module.
- `npm run dev -- 05` starts one module.
- `npm run verify` checks types, isolation, tests and every page in a real browser. Add numbers to check only some: `npm run verify -- 04 05`. Screenshots go to `artifacts/screenshots/`.

## Rules
- Modules import only from `shared/` and npm. `verify` fails if one imports another.
- Every AI call goes through `shared/lib/ai.ts` (`src/lib/ai.ts` re-exports it). Roles are `fast`, `reasoning`, `vision` and `council`. To change a model, edit one line in `MODELS` or set `AI_MODEL_<ROLE>`.
- 03 and 05 answer `/api/health` with `{"local": true}`. Without that, their pages show a "Needs your computer" notice.
- 02 and 06 have live versions, the Workers `fitlink` and `broken-requests`. The code for those is not in this repo. Never deploy over them. Ask the owner to connect their source before changing backend logic in 02 or 06.
- 01, 04, 07 and 08 are live as the Workers `peakdrop`, `ruthless-jet`, `light-plug` and `roadtrip-arcade`. Each serves only that module's `dist` folder. Pushing does not update them, so deploy again after a change when the owner asks.
- Work on one module at a time. Run `verify`, update that module's `ARCHITECTURE.md`, then stop so the owner can pick the next one.
- Keep changes inside one module folder so parallel worktrees do not conflict. Each module's pages are listed in its own `verify.json`.
- For 04 and 05, do 3 to 5 screenshot-and-polish passes before calling visual work done.

## Conventions
- New shared code is strict TypeScript that Node runs directly, so use no enums or parameter properties. Existing modules are plain JavaScript and `tsc` does not check them.
- Keys go in the root `.env`, never in code. `.env.example` lists them all.
- `shared/ui/` does not exist yet. Create it when two modules need the same component.
