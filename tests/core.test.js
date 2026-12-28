const assert = require("node:assert");
const { judge, phaseOf, parseInfo, clocks, summarize, takeLast, pieceAt, classify, findPatterns, squareXY, squareAt, hintsFor, moveTokens, figurine, describe, evalText, numberedNotes, review, byDue, monthOf, solves, verified, upToDate } = require("../app/core.js");

assert.equal(judge(0, -500, true), "blunder");
assert.equal(judge(0, 500, false), "blunder");
assert.equal(judge(0, 500, true), null);
assert.equal(judge(900, 700, true), null); // still winning
assert.deepEqual(parseInfo("info depth 9 score cp 35 nodes 1 pv e2e4 e7e5", true), { cp: 35, pv: ["e2e4", "e7e5"] });
assert.equal(parseInfo("info depth 9 score cp 35 pv e7e5", false).cp, -35);
assert.equal(parseInfo("info depth 9 score mate -2 pv a7a6", true).cp, -9998);
assert.equal(parseInfo("info depth 9 score cp 35 upperbound nodes 1 pv e2e4", true), null);
assert.deepEqual(clocks("1. e4 {[%clk 0:09:59.9]} 1... e5 {[%clk 0:10:00]}"), [599.9, 600]);
assert.equal(phaseOf("4k3/8/8/8/8/8/8/R3K3 w - - 0 40", 80), "endgame");
const s = summarize([{ userWhite: true, finalCp: -900, plies: [{ fen: "x w", cp: 0 }] }]);
assert.deepEqual([s.games, s.moves, s.blunder, s.opening], [1, 1, 1, 1]);

assert.deepEqual(takeLast([3, 2, 1], 2), [3, 2]);
assert.deepEqual(takeLast([3, 2, 1], 0), [3, 2, 1]);
const fen = "4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1";
assert.deepEqual([pieceAt(fen, "d1"), pieceAt(fen, "d5"), pieceAt(fen, "a1")], ["Q", "p", null]);
const m = (o) => classify({ fen, uci: "d1d4", cp: 0, after: -900, best: "e1e2", userWhite: true, ...o });
const replyFen = "4k3/8/8/3p4/3Q4/8/8/4K3 b - - 1 1";
assert.deepEqual(m({}), ["other"]);
assert.deepEqual(m({ reply: "d5c4", replyFen }), ["hanging"]); // pawn changing file onto an empty square: en passant
assert.deepEqual(m({ reply: "e8d4", replyFen }), ["intoCapture"]);
assert.deepEqual(m({ uci: "e1e2", best: "d1d5", reply: "e8d4", replyFen }), ["hanging", "missedCapture"]);
assert.deepEqual(m({ cp: 9998, after: 900 }), ["missedMate"]);
assert.deepEqual(m({ after: -9998 }), ["allowedMate"]);
assert.equal(m({ after: 0 }), null);
assert.equal(m({ uci: "e1e2" }), null); // the engine's own choice
const g = findPatterns([{ userWhite: true, finalCp: -900, plies: [{ fen, uci: "d1d4", cp: 0, best: "e1e2" }] }]);
assert.deepEqual([g[0].tag, g[0].items.length], ["other", 1]);

// Clicks must land on the square that was drawn there, for White and for Black.
for (const flip of [false, true]) for (const f of "abcdefgh") for (let r = 1; r <= 8; r++) {
  const sq = f + r, [c, row] = squareXY(sq, flip);
  assert.ok(c >= 0 && c < 8 && row >= 0 && row < 8);
  assert.equal(squareAt(c, row, flip), sq);
}
assert.deepEqual([squareXY("a1", false), squareXY("a1", true)], [[0, 7], [7, 0]]); // White: a1 bottom-left; Black: top-right

// Hints: a habit question, then a marked square that is the right one for the pattern.
const hm = { uci: "e2e4", best: "d1h5", reply: "f8c5" };
assert.equal(hintsFor(hm, "intoCapture")[1].square, "e4");
assert.equal(hintsFor(hm, "hanging")[1].square, "c5");
assert.equal(hintsFor(hm, "missedCapture")[1].square, "d1");
assert.equal(hintsFor(hm, "allowedMate")[1].square, "f8");
assert.equal(hintsFor({ uci: "e2e4" }, "nope").length, 2); // unknown tag falls back
// Moves in a written answer are found; plain words are not.
assert.deepEqual(moveTokens("Play Qxh2+ then Nf3, not e4. Also O-O and exd5=Q while the game goes on."), ["Qxh2", "Nf3", "O-O", "exd5=Q"]);
assert.deepEqual(moveTokens("Your rook on d1 and the bishop on c4 are loose."), []); // squares are not moves
assert.deepEqual(moveTokens("Count attackers and defenders before you move."), []);

// Piece letters become figures; ordinary words, squares and castling stay as they are.
assert.equal(figurine("Better was Nf3, then Qxh2+ and exd8=Q. Rbd1 or O-O. Before d4 comes Black."), "Better was ♘f3, then ♕xh2+ and exd8=♕. ♖bd1 or O-O. Before d4 comes Black.");
const mv = { color: "w", piece: "n", to: "f3", flags: "n", san: "Nf3" };
assert.equal(describe(mv, true), "Nf3: Your knight goes to f3.");
assert.equal(describe({ ...mv, color: "b", captured: "q", flags: "c", san: "Nxf3+" }, true), "Nxf3+: Your opponent's knight takes the queen on f3, giving check.");
assert.equal(describe({ ...mv, flags: "k", san: "O-O" }, true), "O-O: You castle to keep your king safe.");
assert.deepEqual([evalText(20, true), evalText(110, true), evalText(-340, true), evalText(850, false), evalText(-9997, false)],
  ["The position is about even.", "You are a little ahead.", "You are clearly behind.", "You are losing badly.", "You can force checkmate."]);
assert.deepEqual(numberedNotes("Here:\n1. Takes a pawn.\n**2.** Wins the queen.\n4) Mates."), ["Takes a pawn.", "Wins the queen.", , "Mates."]);

// History: clean solves climb the boxes only when due; a shown answer starts over.
const day = 86400000, first = review(undefined, "solved", 0);
assert.deepEqual([first.box, first.due, first.seen], [1, 2 * day, 1]);
assert.equal(review(first, "solved", day).box, 1); // not due yet
assert.equal(review(first, "solved", 3 * day).box, 2);
assert.equal(review(first, "hinted", 3 * day).box, 1);
assert.deepEqual([review(first, "shown", 3 * day).box, review(first, "shown", 3 * day).due], [0, 4 * day]);
// Unseen first, then due, and anything solved recently goes last.
const ex = ["a", "b", "c"].map((fen, i) => ({ fen, uci: "", lost: 30 - i }));
const seen = { a: { box: 1, due: 10 * day }, b: { box: 0, due: 0 } };
assert.deepEqual(byDue(ex, seen, day).map(m => m.fen), ["c", "b", "a"]);

// A try must not slip past the mate rules, and the game move never counts.
const lost = { uci: "a2a3", cp: -900, userWhite: true };
assert.equal(solves(lost, "a2a3", -900), false); // the move from the game
assert.equal(solves(lost, "b2b3", -9998), false); // allows mate again
assert.equal(solves(lost, "b2b3", -900), true);
assert.equal(solves({ uci: "a2a3", cp: 9998, userWhite: true }, "b2b3", 900), false); // misses the mate
assert.equal(solves({ uci: "a7a6", cp: -9998, userWhite: false }, "b7b6", -900), false); // same for Black
assert.equal(solves({ uci: "a2a3", cp: 0, userWhite: true }, "b2b3", -500), false); // plain blunder

// Spoilers and invented moves are cut; checked ones stay.
const cut = " (I left out a move I could not check. Trust the engine lines.)";
assert.equal(verified("Look at Nf3. It helps.", ["Nf3"], []), "Look at Nf3. It helps.");
assert.equal(verified("Play Qh5 now. Think first.", ["Nf3"], []), "Think first." + cut);
assert.equal(verified("Try Nf3+. Think first.", ["Nf3+"], [], "Nf3+"), "Think first." + cut);
assert.equal(verified("Push e4 now. Think first.", ["e4"], [], "e4"), "Think first." + cut);

// An example the deeper search dropped does not keep a pattern waiting.
const two = [{ fen: "a", uci: "" }, { fen: "b", uci: "" }], done = { a: { due: 10 * day } };
assert.equal(upToDate(two, "hanging", done, new Map(), day), false);
assert.equal(upToDate(two, "hanging", done, new Map([["b", { tags: null }]]), day), true);
assert.equal(upToDate(two, "hanging", done, new Map([["b", { tags: ["hanging"] }]]), day), false);

assert.equal(monthOf("https://api.chess.com/pub/player/Ign321/games/2026/12", "ign321"), "2026-12");
for (const url of ["file:///etc/2026/12", "https://evil.test/pub/player/ign321/games/2026/12", "-o/tmp/2026/12", "https://api.chess.com/pub/player/other/games/2026/12"])
  assert.equal(monthOf(url, "ign321"), null);

const { evalBar } = require("../app/core.js");
assert.equal(evalBar(-4, true).text, "The position is about even.");
assert.equal(Math.round(evalBar(-4, true).white), 50);
assert.equal(evalBar(300, false).text, "You are clearly behind.");
assert.ok(evalBar(300, true).white > 70 && evalBar(-300, true).white < 30);
assert.equal(evalBar(-3000, true).white, 3);
assert.deepEqual(evalBar(-9997, false), { white: 0, text: "You can force checkmate." });
assert.deepEqual(evalBar(10000, false), { white: 100, text: "Checkmate. You lose." });

const { remaining } = require("../app/core.js");
assert.deepEqual(remaining([{ fen: "a", uci: "1" }, { fen: "b", uci: "2" }], ["a1"]), [{ fen: "b", uci: "2" }]);

const { exercises, movesToFind, fits } = require("../app/core.js");
const deep = { fen: "a", uci: "1", lost: 20, pv: ["a", "b", "c"], tags: ["other"] };
assert.deepEqual(exercises([{ items: [deep, { fen: "b", uci: "2", lost: 50, pv: ["a"] }] }, { items: [deep] }]).items, [deep]);
assert.deepEqual([movesToFind(deep), movesToFind({ pv: Array(6).fill("a") })], [2, 3]);
assert.deepEqual([fits(deep, "line"), fits(deep, "other"), fits({ ...deep, tags: null }, "line")], [true, true, false]);

// The real engine's output must parse.
const { spawnSync } = require("node:child_process");
// stdin stays open for a moment: Stockfish stops searching as soon as it closes.
const out = spawnSync("/bin/sh", ["-c", '{ echo "position startpos"; echo "go depth 8"; sleep 3; } | "$1"', "sh",
  __dirname + "/../stockfish/stockfish-macos-universal"], { encoding: "utf8", timeout: 30000 }).stdout || "";
const last = out.split("\n").map(l => parseInfo(l, true)).filter(Boolean).pop();
assert.ok(last && last.pv.length, "no parsable engine line");
console.log("all checks passed");
