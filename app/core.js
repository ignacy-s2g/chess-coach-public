// Pure logic, tested by tests/core.test.js.
function winPct(cp) { return 100 / (1 + Math.exp(-0.00368208 * cp)); }

// Both evals are from White's side; thresholds are win-chance points lost by the mover.
function judge(before, after, whiteMoved) {
  const lost = (winPct(before) - winPct(after)) * (whiteMoved ? 1 : -1);
  return lost >= 30 ? "blunder" : lost >= 20 ? "mistake" : lost >= 10 ? "inaccuracy" : null;
}

function phaseOf(fen, ply) {
  if (ply < 20) return "opening";
  return fen.split(" ")[0].replace(/[^nbrqNBRQ]/g, "").length <= 6 ? "endgame" : "middlegame";
}

// Score of a UCI info line from White's side, mate mapped far outside normal centipawns.
function parseInfo(line, whiteToMove) {
  const m = line.match(/ score (cp|mate) (-?\d+)\b(?! (lower|upper)bound).* pv (.+)$/);
  if (!m) return null;
  const n = Number(m[2]);
  const cp = m[1] === "cp" ? n : (n > 0 ? 1 : -1) * (10000 - Math.abs(n));
  return { cp: whiteToMove ? cp : -cp, pv: m[4].trim().split(" ").slice(0, 6) };
}

function clocks(pgn) {
  return [...pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map(m => m[1] * 3600 + m[2] * 60 + Number(m[3]));
}

// "2026-12" for one of this player's monthly archive links on Chess.com, null for anything else.
function monthOf(url, user) {
  const m = String(url).match(/^https:\/\/api\.chess\.com\/pub\/player\/([\w-]+)\/games\/(\d{4})\/(\d{2})$/);
  return m && m[1].toLowerCase() === user ? `${m[2]}-${m[3]}` : null;
}

const takeLast = (newestFirst, n) => n ? newestFirst.slice(0, n) : newestFirst;

function pieceAt(fen, sq) {
  const row = fen.split(" ")[0].split("/")[8 - sq[1]].replace(/\d/g, d => ".".repeat(d));
  const c = row["abcdefgh".indexOf(sq[0])];
  return c === "." ? null : c;
}

// A pawn changing file onto an empty square is en passant.
function isCapture(fen, uci) {
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  return !!pieceAt(fen, to) || (/p/i.test(pieceAt(fen, from) || "") && from[0] !== to[0]);
}

const PATTERNS = {
  intoCapture: ["Moved into a capture", "Before you let go of a piece, count who attacks and who defends its new square."],
  hanging: ["Left a piece hanging", "Before moving, ask what your opponent attacks right now and what your move stops defending."],
  missedCapture: ["Missed a free capture", "Look at every capture on the board before you consider quiet moves."],
  missedMate: ["Missed a mate", "Check every check. You had a forced mate here."],
  allowedMate: ["Allowed a mate", "Before moving, list the checks your opponent will have against your king."],
  line: ["Find the next moves", "Think ahead: after your move, what will your opponent answer, and what do you do then?"],
  other: ["Weaker plan", "Compare your move with the better one: which pieces become more active, and what does it threaten?"],
};

// Hint ladder: hint 1 asks the habit question, hint 2 points at the square that matters; hint 3 is Show answer.
// shortcut: the square is chosen per pattern, not by engine reasoning, so it is a nudge, not a proof.
function hintsFor(m, tag) {
  const best = m.best?.slice(0, 2), moved = m.uci.slice(2, 4), taken = m.reply?.slice(2, 4), mater = m.reply?.slice(0, 2);
  const table = {
    intoCapture: ["Where did your piece land? Who attacks that square, and who defends it?", moved, "Your piece ended on the marked square. Count the attackers and the defenders."],
    hanging: ["After your move, which of your pieces has nobody guarding it?", taken, "This piece was left without protection. What was guarding it before you moved?"],
    missedCapture: ["Before a quiet move, list every capture you have. Is one of them free?", best, "The marked piece can take something. Look at what it attacks."],
    missedMate: ["Check every check you have. One of them wins by force.", best, "The marked piece starts the forced mate."],
    allowedMate: ["After your move, list every check your opponent has against your king.", mater, "The marked piece gives the mating move. How can you stop it?"],
    line: ["Look at every check, capture and threat. Which one can your opponent not ignore?", best, "The marked piece makes the next move."],
    other: ["Which of your pieces is doing the least? Where could it be more active?", best, "The marked piece has a stronger move than the one you played."],
  };
  const [q, sq, text] = table[tag] || table.other;
  return [{ text: q }, { text, square: sq }];
}

// Moves a written answer names. Used to check them against the engine lines and the legal moves.
// shortcut: bare squares ("e4", "on d1") and plain pawn pushes are skipped, since prose uses them as squares.
function moveTokens(text) {
  const found = text.match(/\b(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN])(?![a-z0-9])/g) || [];
  return [...new Set(found)];
}

// Drops sentences that name a move which is neither in a known line (sans) nor legal, or that name the banned one.
function verified(text, legalMoves, sans, banned) {
  const strip = t => t.replace(/[+#]/g, "");
  const known = new Set([...moveTokens(sans.join(" ")), ...legalMoves].map(strip));
  const bad = t => { t = strip(t); return (banned && strip(banned) === t) || !known.has(t); };
  // A banned pawn push looks like a plain square, so match it as a word too.
  const spoils = x => banned && new RegExp(`\\b${strip(banned)}\\b`).test(x);
  const sentences = text.split(/(?<=[.!?])\s+/), kept = sentences.filter(x => !spoils(x) && !moveTokens(x).some(bad));
  return kept.length === sentences.length ? text : kept.join(" ") + " (I left out a move I could not check. Trust the engine lines.)";
}

const NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const FIGURES = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘" };

// "Nf3" is shown as "♘f3". Display only; engine lines, prompts and speech keep the letters.
function figurine(text) {
  return text.replace(/\b[KQRBN](?=[a-h]?[1-8]?x?[a-h][1-8](?![a-z0-9]))/g, c => FIGURES[c])
    .replace(/=([QRBN])/g, (_, c) => "=" + FIGURES[c]);
}

// A chess.js verbose move in plain words, said to the player.
function describe(mv, userWhite) {
  const mine = (mv.color === "w") === userWhite, whose = mine ? "Your" : "Your opponent's";
  let text = /[kq]/.test(mv.flags) ? (mine ? "You castle to keep your king safe" : "Your opponent castles to keep the king safe")
    : `${whose} ${NAMES[mv.piece]} ${mv.captured ? `takes the ${NAMES[mv.captured]} on` : "goes to"} ${mv.to}`;
  if (mv.promotion) text += ` and becomes a ${NAMES[mv.promotion]}`;
  if (mv.san.endsWith("#")) text += ". Checkmate";
  else if (mv.san.endsWith("+")) text += ", giving check";
  return `${mv.san}: ${text}.`;
}

// Engine score (centipawns, White's side) in plain words, said to the player.
function evalText(cp, userWhite) {
  const mine = (cp > 0) === userWhite, size = Math.abs(cp);
  if (size >= 9000) return `${mine ? "You" : "Your opponent"} can force checkmate.`;
  if (size < 75) return "The position is about even.";
  if (size < 500) return `You are ${size < 200 ? "a little" : "clearly"} ${mine ? "ahead" : "behind"}.`;
  return mine ? "You are winning easily." : "You are losing badly.";
}

// The bar beside the board: White's share in percent, and who is winning in words.
function evalBar(cp, userWhite) {
  const size = Math.abs(cp), mine = (cp > 0) === userWhite;
  if (size >= 9000) return { white: cp > 0 ? 100 : 0,
    text: size >= 10000 ? `Checkmate. You ${mine ? "win" : "lose"}.` : evalText(cp, userWhite) };
  return { white: Math.min(97, Math.max(3, winPct(cp))), text: evalText(cp, userWhite) };
}

// Reads "1. ..." lines; result[0] belongs to the first move, gaps stay empty.
function numberedNotes(text) {
  const notes = [];
  for (const [, n, note] of text.matchAll(/^\W*(\d+)[.):]\**\s+(.+)$/gm)) notes[n - 1] = note.trim();
  return notes;
}

// Spaced repetition: gaps are 1, 2, 4, 8 days. Each clean solve moves up one gap, a shown answer goes back to 1 day.
const DAY = 86400000, GAPS = [1, 2, 4, 8];
function review(prev, result, now) { // result: "solved", "hinted" or "shown"
  let box = prev?.box ?? 0;
  if (result === "shown") box = 0;
  // Solving it again before it is due does not count twice.
  else if (result === "solved" && (!prev || prev.due <= now)) box = Math.min(box + 1, GAPS.length - 1);
  return { seen: (prev?.seen ?? 0) + 1, box, due: now + GAPS[box] * DAY, result, last: now };
}

const keyOf = m => m.fen + m.uci;
// Examples you have not marked completed.
const remaining = (items, done) => items.filter(m => !done.includes(keyOf(m)));
const isDue = (m, seen, now) => !seen[keyOf(m)] || seen[keyOf(m)].due <= now;
// Whether a deeper-checked example still belongs. "line" takes any real mistake with enough moves to follow.
const fits = (m, tag) => tag === "line" ? !!m.tags && m.pv?.length >= 3 : !!m.tags?.includes(tag);
// Your own moves in an exercise: every second move of the engine's line, three at most.
const movesToFind = m => Math.min(3, Math.ceil(m.pv.length / 2));
// The exercise group: each mistake position once, costliest first.
function exercises(found) {
  const all = new Map(found.flatMap(g => g.items).filter(m => m.pv?.length >= 3).map(m => [keyOf(m), m]));
  return { tag: "line", items: [...all.values()].sort((a, b) => b.lost - a.lost) };
}
// True when nothing waits for practice. checked holds deeper results; an example whose tag they dropped is never shown.
const upToDate = (items, tag, seen, checked, now) => !items.some(m => {
  const deep = checked.get(keyOf(m));
  return (!deep || fits(deep, tag)) && isDue(m, seen, now);
});
// New and due examples first, the ones you know least before the rest, then the costliest.
function byDue(items, seen, now) {
  const box = m => seen[keyOf(m)]?.box ?? -1;
  return [...items].sort((a, b) => isDue(b, seen, now) - isDue(a, seen, now) || box(a) - box(b) || b.lost - a.lost);
}

// Whether a try solves the lesson; after is the engine score once it is played, from White's side.
// judge() alone misses mates: from a lost or won position a mate barely changes the winning chance.
function solves(m, uci, after) {
  const sign = m.userWhite ? 1 : -1, was = m.cp * sign, now = after * sign;
  if (uci === m.uci) return false;
  if (was >= 9000 && now < 9000) return false; // lets a forced mate slip
  if (now <= -9000 && was > -9000) return false; // walks into one
  return !judge(m.cp, after, m.userWhite);
}

// One user move. cp and after are from White's side; reply and replyFen are absent after the last move.
function classify(m) {
  const sign = m.userWhite ? 1 : -1, before = m.cp * sign, after = m.after * sign;
  if (m.uci === m.best) return null;
  const missedMate = before >= 9000 && after < 9000, allowedMate = after <= -9000 && before > -9000;
  const verdict = judge(m.cp, m.after, m.userWhite);
  if (!missedMate && !allowedMate && verdict !== "blunder" && verdict !== "mistake") return null;
  const tags = [];
  if (missedMate) tags.push("missedMate");
  if (allowedMate) tags.push("allowedMate");
  if (m.reply && m.replyFen && isCapture(m.replyFen, m.reply)) {
    tags.push(m.reply.slice(2, 4) === m.uci.slice(2, 4) ? "intoCapture" : "hanging");
  }
  if (m.best && isCapture(m.fen, m.best)) tags.push("missedCapture");
  return tags.length ? tags : ["other"];
}

function findPatterns(analyses) {
  const groups = {};
  for (const a of analyses) {
    a.plies.forEach((p, i) => {
      if ((i % 2 === 0) !== a.userWhite) return;
      const next = a.plies[i + 1];
      const m = { fen: p.fen, uci: p.uci, san: p.san, cp: p.cp, best: p.best, pv: p.pv, after: next?.cp ?? a.finalCp,
        reply: next?.best, replyFen: next?.fen, replyPv: next?.pv, userWhite: a.userWhite, end: a.end,
        phase: phaseOf(p.fen, i), lowTime: p.clk != null && p.clk < 60, move: Math.floor(i / 2) + 1 };
      const tags = classify(m);
      if (!tags) return;
      m.lost = (winPct(m.cp) - winPct(m.after)) * (m.userWhite ? 1 : -1);
      for (const t of tags) (groups[t] ??= []).push(m);
    });
  }
  return Object.entries(groups).map(([tag, items]) => ({ tag, items: items.sort((a, b) => b.lost - a.lost) }))
    // "other" is a leftover bucket, so it never outranks a real pattern.
    .sort((a, b) => (a.tag === "other") - (b.tag === "other") || b.items.length - a.items.length);
}

function summarize(analyses) {
  const s = { games: 0, moves: 0, blunder: 0, mistake: 0, opening: 0, middlegame: 0, endgame: 0 };
  for (const a of analyses) {
    s.games++;
    a.plies.forEach((p, i) => {
      if ((i % 2 === 0) !== a.userWhite) return;
      s.moves++;
      const next = a.plies[i + 1]?.cp ?? a.finalCp;
      const j = judge(p.cp, next, a.userWhite);
      if (j === "blunder") { s.blunder++; s[phaseOf(p.fen, i)]++; }
      if (j === "mistake") s.mistake++;
    });
  }
  return s;
}

// Board squares as [column, row] counted from the top-left of the screen; flip puts Black at the bottom.
function squareXY(sq, flip) {
  const f = "abcdefgh".indexOf(sq[0]), r = sq[1] - 1;
  return [flip ? 7 - f : f, flip ? r : 7 - r];
}
function squareAt(col, row, flip) {
  return "abcdefgh"[flip ? 7 - col : col] + (flip ? row + 1 : 8 - row);
}

if (typeof module !== "undefined") {
  module.exports = { winPct, judge, phaseOf, parseInfo, clocks, takeLast, pieceAt, isCapture, classify, findPatterns, summarize, squareXY, squareAt, PATTERNS, hintsFor, moveTokens, figurine, describe, evalText, evalBar, numberedNotes, review, byDue, isDue, keyOf, remaining, fits, movesToFind, exercises, monthOf, solves, verified, upToDate };
}
