# Chess Coach: a visual Mac app installed from Claude

## Context
You want to improve using your own Chess.com games, in a highly visual app that installs from the Claude interface straight onto your Mac. Claude supports this: an artifact with the `desktop` capability can be installed ("Install as app") with its own window and icon. This replaces my earlier Tauri idea: no Rust, no Xcode, no packaging, no API key to manage.

Principle: **Stockfish evaluates, Claude explains.**

## Architecture
One private artifact (HTML + JS + CSS files), installed as a Mac app.

| Need | How |
| --- | --- |
| Window, icon, menu bar | `desktop` capability (icon drawn on a canvas, `app.dock.setIcon`) |
| Engine | Local Stockfish (`brew install stockfish`), driven over UCI with `desktop.childProcess.spawn` (needs `full-access`) |
| Your games | Chess.com public API fetched via `curl` through `childProcess` (the page itself can't call outside hosts) |
| Storage | JSON files under `~/Coding/Apps /Chess Coach/data/` via `desktop.fs`: one per month of games, plus analysis and puzzle schedule |
| Coach | `sample` capability (asks Claude from inside the app) |
| Libraries | `chess.js` from cdnjs (pinned); board and charts drawn in SVG/canvas |

Permissions: the app asks you once to allow full access (run programs, change files), and asks again after each new version is published. The code will only run `stockfish` and `curl`, and only write inside its own folder.

## Screens
1. **Home:** this week's focus, three biggest leaks, "Train now".
2. **Review:** large board, eval bar, move list, accuracy curve (click to jump), best-move arrows, "Explain this move".
3. **Insights:** blunder heatmap on a board, opening tree by result and loss, phase radar, rating and accuracy timeline, time-pressure scatter.
4. **Train:** puzzles from your own blunders with spaced repetition and a streak.
5. **Coach chat:** context-aware, fed your stats and the current position with its engine line.

Design: dark board-room look, one accent, the board as hero, data shown visually. Option to reuse your "Neo-Tactile Dieter" design system.

## Build steps
1. **Spike first (proves the risky parts):** a tiny installed app that spawns Stockfish, fetches your archive list, writes a file and asks Claude one question. If any of these fails, stop and switch to the Tauri fallback.
2. **Sync:** import monthly PGNs, parse result, ECO, time control, clocks; later runs fetch only new months.
3. **Analysis:** UCI queue, depth ~16 or 0.4s per move; store eval, best move, centipawn loss, classification, phase. Progress bar, resumable. Runs only while the app is open.
4. **Review screen.**
5. **Insights screen.**
6. **Train screen.**
7. **Coach:** explain move, weekly plan, chat; cache answers.
8. **Polish:** icon, animation, empty and error states (Stockfish missing, permission refused).

## Files
Everything lives in `/Users/ignacy/Coding/Apps /Chess Coach` (the folder exists and is empty; note the space after "Apps"). The session moves there before any code is written.

- `app/`: `index.html`, `app.css`, `js/{engine,sync,store,analysis,board,coach}.js`, `js/screens/{home,review,insights,train,chat}.js`
- `tests/`: Node tests
- `docs/PLAN.md`: a copy of this plan
- `data/`: your games, analysis and puzzle schedule (created by the app, excluded from git)

Paths with spaces are quoted everywhere. The installed app's own bundle is managed by Claude and lives wherever Claude puts it; publishing also uploads the code (not your data) to your private artifact.

## Verification
- Spike passes in the installed app, not just in the preview.
- Imported game count matches your profile.
- Three analyzed games roughly agree with Chess.com's Game Review.
- Node tests for PGN parsing, move classification and the puzzle scheduler.
- Click through every screen in the installed app; the coach cites the engine's move.

## Risks
- First analysis of ~300 games takes about an hour (incremental afterwards).
- Coach answers likely count against your Claude usage.
- The app depends on Claude desktop; Tauri remains the fallback if you want it fully independent.

## Needed from you
Chess.com username, rough rating, and a yes to installing Stockfish with Homebrew.
