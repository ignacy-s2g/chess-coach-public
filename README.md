# Chess Coach

A personal chess teacher for the Mac, built from my own Chess.com games.

**Stockfish evaluates, Claude explains.** The engine decides which moves were mistakes. Claude turns that into plain advice from "Coach Henrik".

![Overview screen](docs/screenshot.png)

## What it does

- Imports rapid games from the Chess.com public API.
- Analyses them locally with Stockfish and groups the mistakes into patterns (hanging pieces, missed captures, allowed mates and so on).
- Turns those mistakes into lessons and exercises: find the better move, with hints, on the real position.
- Explains moves in plain language, and holds back the answer while a puzzle is still unsolved.

## How it is built

Plain HTML, CSS and JavaScript, with no framework. It runs as a Claude artifact installed as a desktop app.

| Path | What is there |
| --- | --- |
| `app/core.js` | Chess logic with no DOM or network access, tested in Node |
| `app/main.js` | Sync, engine, lessons and the board |
| `app/coach.js` | The coach's face, speech and header controls |
| `build.js` | Puts everything into one HTML file |
| `tests/` | Unit tests and a browser preview |
| `docs/PLAN.md` | The first plan, written before any code |
| `docs/DESIGN.md` | Design brief and how the design changed |

## How I work

I build this with [Claude Code](https://claude.com/claude-code): I decide what the app should do and how it should feel, and Claude writes much of the code with me. Commits made that way say so.

## Running it

Run the tests (Node, no packages to install):

```bash
node tests/core.test.js
```

Build the single-file app into `dist/index.html`:

```bash
node build.js
```

The full app also needs:

- the Claude desktop app, with `dist/index.html` published as an artifact that has the `desktop` and `sample` capabilities;
- a [Stockfish](https://stockfishchess.org/download/) binary at `stockfish/stockfish-macos-universal`;
- the project folder at `~/Coding/Apps /Chess Coach` (the path is fixed in `app/main.js`);
- your own username in `app/coach.js`.

## Credits

- Chess pieces: "cburnett" by Colin M. L. Burnett, GPLv2+.
- Engine: [Stockfish](https://stockfishchess.org/), GPLv3, not included in this repository.
- Move rules: [chess.js](https://github.com/jhlywa/chess.js).
