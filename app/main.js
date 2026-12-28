const sample = await claude.use("sample");
const desktop = await claude.use("desktop");
// The installed app's own icon: the header logo, drawn as the PNG the Dock needs.
if (desktop?.app?.dock) $("logo").decode().then(() => {
  const icon = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
  icon.getContext("2d").drawImage($("logo"), 0, 0, 256, 256);
  return desktop.app.dock.setIcon(icon.toDataURL("image/png"));
}).catch(console.error);
if (!desktop?.fs) {
  const state = await desktop?.install.state();
  status("This works only in the installed Chess Coach app.");
  say("neutral", "Welcome. I live in the installed Chess Coach app, so install it first. Open Settings, then press the button.");
  if (state === "available" || state === "installed") {
    $("sync").textContent = state === "installed" ? "Open app" : "Install as app";
    $("sync").disabled = false;
    $("sync").onclick = () => desktop.install[state === "installed" ? "open" : "request"]().catch(fail);
    $("games").classList.add("open");
  }
} else {
  start().catch(fail);
}

async function start() {
  const fs = desktop.fs;
  let root, games = [], analyses = new Map(), running = false, pausing = false, syncing = false;
  let scope = 50, greeted = "";
  $("sync").disabled = false;
  $("sync").onclick = () => {
    syncing = true; $("sync").disabled = $("analyze").disabled = true;
    init().then(sync).catch(fail).finally(() => { syncing = false; refresh(); });
  };
  $("analyze").onclick = () => {
    if (running) { pausing = true; refresh(); return; }
    running = true; pausing = false;
    analyze().catch(fail).finally(() => { running = false; refresh(); });
  };
  $("scope").onchange = () => {
    scope = Number($("scope").value);
    saveSettings();
    openLesson(null);
    refresh();
  };
  for (const name of ["overview", "lessons"]) $("tab-" + name).onclick = () => showTab(name);
  $("notation").onchange = () => { setNotation($("notation").value); saveSettings(); };
  $("model").onchange = saveSettings;
  // Nothing to write to until init has found the data folder.
  function saveSettings() {
    if (root) writeJson(root + "/data/settings.json", { scope, notation: $("notation").value, model: $("model").value }).catch(fail);
  }
  // One shared load, so a click during startup cannot read everything twice.
  let loading = null;
  const init = () => loading ??= load().catch(e => { loading = null; throw e; });
  const unreadable = new Set();
  async function load() {
    const dir = (await desktop.os.homedir()) + "/Coding/Apps /Chess Coach";
    // A moved or renamed folder must not be replaced by an empty one, which looks like lost games and history.
    if (!(await fs.readdir(dir).catch(() => [])).length) {
      const lost = `I cannot open your Chess Coach folder at ${dir}. If you moved or renamed it, put it back, then press Sync.`;
      say("concerned", lost);
      throw new Error(lost);
    }
    await fs.mkdir(dir + "/data/months", { recursive: true });
    await fs.mkdir(dir + "/data/analysis", { recursive: true });
    const loaded = await readMonths(dir);
    for (const f of await fs.readdir(dir + "/data/analysis")) {
      if (!f.name.endsWith(".json")) continue;
      analyses.set(f.name.slice(0, -5), await readJson(`${dir}/data/analysis/${f.name}`));
    }
    games = loaded;
    // A missing file is a fresh start. A file that exists but cannot be read is never overwritten.
    const files = (await fs.readdir(dir + "/data")).map(f => f.name);
    const stored = async name => {
      if (!files.includes(name + ".json")) return {};
      try { return await readJson(`${dir}/data/${name}.json`); }
      catch { unreadable.add(name); return {}; }
    };
    const past = await stored("progress");
    progress = { seen: past.seen ?? {}, told: past.told ?? [], done: past.done ?? [] };
    for (const [k, v] of Object.entries(await stored("checked"))) checked.set(k, v);
    root = dir;
    // No settings file yet means the default.
    const saved = await readJson(dir + "/data/settings.json").catch(() => null);
    scope = [0, 10, 25, 50, 100].includes(saved?.scope) ? saved.scope : 50;
    $("scope").value = String(scope);
    if (saved?.notation) setNotation(saved.notation);
    if (saved?.model === "complex") $("model").value = "complex";
    refresh();
  }

  async function readJson(path) { return JSON.parse(await fs.readFile(path, "utf8")); }
  async function readMonths(dir) {
    const all = [];
    for (const f of await fs.readdir(dir + "/data/months")) {
      if (f.name.endsWith(".json")) all.push(...await readJson(`${dir}/data/months/${f.name}`));
    }
    return all;
  }
  // Write then rename, so quitting mid-write never leaves a broken file.
  async function writeJson(path, value) {
    // A name per write, so two quick saves of one file cannot collide.
    const tmp = `${path}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(value), "utf8");
    await fs.rename(tmp, path);
  }

  function curl(url) {
    return new Promise((resolve, reject) => {
      const p = desktop.childProcess.spawn("/usr/bin/curl", ["-sSf", "--proto", "=https", "--max-time", "60", "-A", "chess-coach-app", "--", url]);
      let out = "";
      p.stdout.on("data", c => { out += c; });
      p.on("error", reject);
      p.on("close", code => {
        if (code !== 0) return reject(new Error("Chess.com download failed (curl " + code + ")"));
        try { resolve(JSON.parse(out)); } catch (e) { reject(e); }
      });
    });
  }

  async function sync() {
    $("sync").disabled = true;
    const { archives } = await curl(`https://api.chess.com/pub/player/${USER}/games/archives`);
    const saved = (await fs.readdir(root + "/data/months")).map(f => f.name).filter(n => n.endsWith(".json")).sort();
    const newest = saved.at(-1)?.slice(0, -5) ?? "";
    for (let i = 0; i < archives.length; i++) {
      const name = monthOf(archives[i], USER);
      if (!name) continue;
      const path = `${root}/data/months/${name}.json`;
      // Months before the newest saved one were complete when saved.
      if (name < newest && saved.includes(name + ".json")) continue;
      status(`Downloading ${name}…`);
      $("bar").value = i / archives.length;
      await writeJson(path, (await curl(archives[i])).games);
    }
    games = await readMonths(root);
    status("Games are up to date.");
  }

  const idOf = g => g.url.split("/").pop().replace(/\W/g, "");
  const wanted = () => games.filter(g => g.time_class === "rapid" && g.rules === "chess" && g.pgn)
    .sort((a, b) => b.end_time - a.end_time);
  const scoped = () => takeLast(wanted(), scope);
  const scopedAnalyses = () => scoped().map(g => analyses.get(idOf(g))).filter(Boolean);

  function startEngine(movetime = MOVETIME) {
    const p = desktop.childProcess.spawn(root + "/stockfish/stockfish-macos-universal");
    let buffer = "", waiting = null, dead = null;
    const die = e => { dead = e; waiting?.reject(e); waiting = null; };
    p.on("error", die);
    p.on("close", () => die(new Error("Stockfish stopped")));
    p.stdout.on("data", chunk => {
      const lines = (buffer + chunk).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!waiting) continue;
        if (line.startsWith("bestmove")) {
          const w = waiting; waiting = null;
          clearTimeout(w.timer);
          w.result ? w.resolve({ ...w.result, best: line.split(" ")[1] }) : w.reject(new Error("no evaluation"));
        } else {
          waiting.result = parseInfo(line, waiting.white) ?? waiting.result;
        }
      }
    });
    p.stdin.write("uci\nsetoption name Threads value 4\n");
    return {
      evaluate: fen => new Promise((resolve, reject) => {
        if (dead) return reject(dead);
        const timer = setTimeout(() => die(new Error("Stockfish did not answer")), 20000);
        waiting = { resolve, reject, timer, white: fen.split(" ")[1] === "w" };
        p.stdin.write(`position fen ${fen}\ngo movetime ${movetime}\n`);
      }),
      stop: () => p.kill().catch(() => {}),
    };
  }

  async function analyzeGame(engine, game) {
    const loaded = new Chess();
    if (!loaded.load_pgn(game.pgn)) throw new SyntaxError("unreadable PGN");
    const moves = loaded.history({ verbose: true });
    const board = new Chess(), clk = clocks(game.pgn), plies = [];
    for (let i = 0; i < moves.length; i++) {
      if (pausing) return null;
      const fen = board.fen();
      const { cp, best, pv } = await engine.evaluate(fen);
      const m = moves[i];
      plies.push({ fen, san: m.san, uci: m.from + m.to + (m.promotion || ""), cp, best, pv, clk: clk[i] ?? null });
      board.move(m.san);
    }
    // A finished position has no moves to search.
    const finalCp = board.in_checkmate() ? (board.turn() === "w" ? -10000 : 10000)
      : board.game_over() ? 0 : (await engine.evaluate(board.fen())).cp;
    const userWhite = game.white.username.toLowerCase() === USER;
    return { url: game.url, end: game.end_time, userWhite, pgn: game.pgn, finalCp, plies };
  }

  async function analyze() {
    stopLessonEngine();
    const todo = scoped().filter(g => !analyses.has(idOf(g)));
    const engine = startEngine();
    let skipped = 0;
    refresh();
    try {
      for (const game of todo) {
        let result;
        status(`Analysing game ${todo.indexOf(game) + 1} of ${todo.length}. Keep this window open.`);
        try {
          // Standard start only: other starting positions cannot be replayed from move one.
          if (/\[SetUp "1"\]/.test(game.pgn)) throw new SyntaxError("custom start");
          result = await analyzeGame(engine, game);
        } catch (e) {
          if (!(e instanceof SyntaxError)) throw e;
          skipped++; continue;
        }
        if (!result) break;
        if (!result.plies.length) { skipped++; continue; }
        await writeJson(`${root}/data/analysis/${idOf(game)}.json`, result);
        analyses.set(idOf(game), result);
        refresh();
      }
      status((pausing ? "Paused." : "Analysis finished.") + (skipped ? ` ${skipped} games could not be read.` : ""));
    } finally {
      engine.stop();
    }
  }

  function el(tag, props, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function barRow(tag, label, n, max, props = {}) {
    const fill = el("i");
    fill.style.width = (max ? 100 * n / max : 0) + "%";
    return el(tag, props, el("span", {}, label), el("span", {}, fill), el("span", {}, String(n)));
  }

  // One welcome line per top pattern, so progress updates do not retype it.
  function greet(found, analysed) {
    const key = found[0]?.tag ?? (analysed ? "clean" : "empty");
    if (key === greeted) return;
    greeted = key;
    if (key === "empty") say("neutral", "Welcome. Open Settings, press Sync, then Analyse. Once I have seen a few of your games I will show you what to fix first.");
    else if (key === "clean") say("pleased", "I have gone through your games and found no clear pattern yet. Analyse a few more.");
    else say("neutral", `Your most common mistake is "${PATTERNS[key][0].toLowerCase()}", ${found[0].items.length} times in your games. Open Lessons and we will work on it together.`);
  }

  // Every lesson you can open: the exercise first, then your mistake patterns.
  function lessonGroups() {
    const found = findPatterns(scopedAnalyses()), line = exercises(found);
    return line.items.length ? [line, ...found] : found;
  }

  function refresh() {
    const all = scoped(), mine = scopedAnalyses();
    $("sync").disabled = running || syncing;
    $("scope").disabled = !root || running || syncing;
    $("analyze").disabled = syncing || pausing && running || !all.length;
    $("analyze").textContent = running ? "Pause" : "Analyse";
    if (all.length) $("bar").value = mine.length / all.length;
    const s = summarize(mine);
    const per = n => s.games ? (n / s.games).toFixed(1) : "–";
    $("stats").replaceChildren(...[
      [all.length, "rapid games"], [mine.length, "analysed"],
      [per(s.blunder), "blunders per game"], [per(s.mistake), "mistakes per game"],
    ].map(([n, label]) => el("div", { className: "fig" }, el("b", {}, String(n)), label)));

    const found = findPatterns(mine), max = Math.max(0, ...found.map(g => g.items.length));
    $("patterns").replaceChildren(...found.map(g => barRow("button", PATTERNS[g.tag][0], g.items.length, max,
      { className: "row quiet", onclick: () => { showTab("lessons"); openLesson(g.tag); } })));
    if (!found.length) $("patterns").textContent = "Nothing yet. Analyse some games.";
    const phases = ["opening", "middlegame", "endgame"];
    $("phases").replaceChildren(...phases.map(p => barRow("div", p, s[p], Math.max(...phases.map(q => s[q])), { className: "row" })));
    const perGame = [...mine].reverse().map(a => summarize([a]).blunder), top = Math.max(1, ...perGame);
    $("timeline").setAttribute("aria-label", "Blunders per game: " + perGame.join(", "));
    $("timeline").replaceChildren(...perGame.map(n => {
      const bar = el("i", { className: n ? "hit" : "", title: n + " blunders" });
      bar.style.height = 100 * n / top + "%";
      return bar;
    }));
    $("chips").replaceChildren(...lessonGroups().map(g => {
      const b = el("button", { className: "quiet", onclick: () => openLesson(g.tag) }, `${PATTERNS[g.tag][0]} (${remaining(g.items, progress.done).length})`);
      b.setAttribute("aria-pressed", String(g.tag === lesson?.tag));
      b.dataset.tag = g.tag;
      return b;
    }));
    if (!$("overview").hidden && root) greet(found, mine.length);
  }

  // Lessons
  let solved = 0, solvedKeys = new Set(), lesson = null, cur = null, token = 0, lessonEngine = null, queue = Promise.resolve(), asking = null;
  let canAsk = !!sample;
  const checked = new Map(); // deeper engine results, kept in data/checked.json
  let progress = { seen: {}, told: [], done: [] }, saving = Promise.resolve();
  // One write at a time, taken at write time, so an older snapshot never lands last.
  function save(name, value) {
    if (root && !unreadable.has(name)) saving = saving.then(() => writeJson(`${root}/data/${name}.json`, value())).catch(fail);
  }

  function showTab(name) {
    for (const n of ["overview", "lessons"]) {
      $(n).hidden = n !== name;
      $("tab-" + n).setAttribute("aria-pressed", String(n === name));
    }
    if (name === "lessons" && !lesson) {
      const found = lessonGroups().sort((a, b) => (a.tag === "line") - (b.tag === "line"));
      const first = found.find(g => remaining(g.items, progress.done).length) ?? found[0];
      if (first) openLesson(first.tag);
      else say("neutral", "There is nothing to practise yet. Open Settings, then Sync and Analyse, and I will pick lessons from your own mistakes.");
    }
    if (name === "overview") { asking?.abort(); greeted = ""; refresh(); }
    moveThumb();
    setButtons();
  }

  const PAST = { solved: "You solved", hinted: "You solved, with some help,", shown: "You needed the answer for" };

  function openLesson(tag) {
    const group = tag && lessonGroups().find(g => g.tag === tag);
    const now = Date.now(), left = group ? remaining(group.items, progress.done) : [];
    lesson = group ? { tag, items: byDue(left, progress.seen, now), i: 0, told: progress.told.includes(tag),
      completed: group.items.length - left.length, upToDate: upToDate(left, tag, progress.seen, checked, now) } : null;
    $("lesson").hidden = !lesson;
    refresh();
    if (lesson?.items.length) showExample(1);
    else noExample(lesson ? "You have completed every example of this pattern. Well done. Pick another, or bring them back." : "Pick a pattern to practise.");
  }

  function noExample(text) {
    token++; cur = null; asking?.abort();
    $("boardwrap").hidden = true;
    $("where").textContent = "";
    setButtons();
    say(lesson ? "pleased" : "neutral", text);
  }

  function stopLessonEngine() { lessonEngine?.stop(); lessonEngine = null; }

  // One search at a time; resolves null when only the stored quick result can be used.
  function deepEval(board) {
    if (board.in_checkmate()) return Promise.resolve({ cp: board.turn() === "w" ? -10000 : 10000, pv: [] });
    if (board.game_over()) return Promise.resolve({ cp: 0, pv: [] });
    const fen = board.fen(), asked = token;
    const job = queue.then(async () => {
      // Skip searches for a position the player has already left.
      if (running || asked !== token) return null;
      try { return await (lessonEngine ??= startEngine(1000)).evaluate(fen); }
      catch { stopLessonEngine(); return null; }
    });
    queue = job;
    return job;
  }

  function play(fen, uci) {
    const board = new Chess(fen);
    const move = uci && board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return move ? { board, move } : null;
  }

  // The analysis searched each move only briefly, so search again before teaching it.
  async function recheck(m) {
    const key = m.fen + m.uci;
    if (checked.has(key)) return checked.get(key);
    const before = await deepEval(new Chess(m.fen));
    const played = play(m.fen, m.uci).board;
    const after = before && await deepEval(played);
    if (!after) return { ...m, quick: true };
    const next = { ...m, cp: before.cp, best: before.best, pv: before.pv, after: after.cp,
      reply: after.best, replyFen: played.fen(), replyPv: after.pv };
    next.tags = classify(next);
    checked.set(key, next);
    save("checked", () => Object.fromEntries(checked));
    return next;
  }

  async function showExample(step) {
    const mine = ++token, l = lesson;
    asking?.abort();
    cur = null;
    $("boardwrap").hidden = false;
    $("board").replaceChildren();
    $("gauge").classList.add("unknown");
    $("evaltext").textContent = "";
    say("thinking", "Let me set up the position…");
    setButtons();
    for (let tries = 0; tries < l.items.length; tries++) {
      const m = await recheck(l.items[l.i]);
      if (mine !== token) return;
      if (m.quick ? l.tag !== "line" || m.pv?.length >= 3 : fits(m, l.tag)) {
        cur = { m, revealed: false, view: "try", selected: null, line: null, hints: 0, hintSq: null, ply: 0, fen: m.fen };
        break;
      }
      l.i = (l.i + step + l.items.length) % l.items.length;
    }
    $("where").textContent = cur ? `${l.i + 1} of ${l.items.length}` : "";
    if (!cur) { say("neutral", "A longer search cleared every example of this pattern."); return; }
    const m = cur.m;
    scores.set(m.fen, m.cp);
    if (m.replyFen) scores.set(m.replyFen, m.after);
    let intro = l.told ? "" : PATTERNS[l.tag][1] + " ";
    if (!progress.told.includes(l.tag)) { progress.told.push(l.tag); save("progress", () => progress); }
    if (l.upToDate) intro += "You are up to date on this pattern, so this is extra practice. ";
    l.told = true; l.upToDate = false;
    const before = progress.seen[keyOf(m)];
    if (before) intro += `${PAST[before.result] ?? "You saw"} this one on ${new Date(before.last).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. `;
    say("neutral", intro + `Move ${m.move}, ${m.phase}${m.lowTime ? ", with under a minute on your clock" : ""}. You are ${m.userWhite ? "White" : "Black"}. In the game you played ${m.san}. `
      + (l.tag === "line" ? `Now find your best ${movesToFind(m)} moves in a row. I will play your opponent's answers.` : "Find something better and move the piece on the board.")
      + (m.quick ? " (Quick check only while analysis runs.)" : ""));
    draw();
  }

  function setButtons() {
    const shown = !!cur?.revealed;
    // CSS picks the one primary button for each view (see app.css, #actions).
    $("actions").dataset.view = cur?.view ?? "";
    $("actions").hidden = !cur || $("lessons").hidden;
    $("prev").hidden = $("next").hidden = $("done").hidden = !lesson?.items.length;
    $("done").disabled = !cur;
    $("restore").hidden = !lesson?.completed;
    $("restore").textContent = `Bring back completed (${lesson?.completed})`;
    $("show").hidden = !cur || shown;
    for (const id of ["compare", "mine", "better", "back", "forward"]) $(id).hidden = !shown;
    $("hint").hidden = !cur || shown;
    $("hint").disabled = !cur || cur.busy || cur.hints >= 2;
    $("askform").hidden = !cur || $("lessons").hidden || !canAsk;
    const line = cur?.view === "line" ? cur.line : null;
    $("better").disabled = !cur?.m.pv?.length;
    $("back").disabled = !line?.step;
    $("forward").disabled = !line || line.extending || line.step >= line.moves.length && new Chess(line.fens[line.step]).game_over();
  }

  const legal = (...fens) => fens.flatMap(f => new Chess(f).moves());
  const sanOf = (fen, uci) => play(fen, uci)?.move.san ?? uci;

  function sanLine(fen, pv = []) {
    const board = new Chess(fen);
    return pv.map(u => board.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })?.san).filter(Boolean).join(" ");
  }

  function reveal(note, feeling) {
    asking?.abort();
    const { m } = cur, [name, text] = PATTERNS[lesson.tag];
    cur.revealed = true; cur.busy = false; cur.view = "compare"; cur.selected = null;
    if (feeling === "pleased") { celebrate(); if (!cur.hints && !solvedKeys.has(cur.m.fen + cur.m.uci)) { solvedKeys.add(cur.m.fen + cur.m.uci); solved++; } }
    cur.hintSq = null;
    const result = feeling !== "pleased" ? "shown" : cur.hints || cur.missed ? "hinted" : "solved";
    progress.seen[keyOf(m)] = review(progress.seen[keyOf(m)], result, Date.now());
    save("progress", () => progress);
    say(feeling, `${note}${feeling === "pleased" && solved > 1 && !cur.hints ? ` That is ${solved} solved without a hint this session.` : ""} ${name}: you played ${m.san} (red arrow).`
      + (m.reply ? ` It is punished by ${sanOf(m.replyFen, m.reply)} (orange): ${sanLine(m.replyFen, m.replyPv)}.` : "")
      + ` Better was ${sanOf(m.fen, m.best)} (green): ${sanLine(m.fen, m.pv)}. ${text} Now you can move any piece to try your own ideas.`);
    draw();
  }

  // shortcut: a pawn reaching the last rank always becomes a queen, add a picker if a lesson needs a knight.
  const uciOf = (fen, from, to) => from + to + (/p/i.test(pieceAt(fen, from)) && /[18]/.test(to[1]) ? "q" : "");

  async function attempt(from, to) {
    if (cur.revealed || cur.busy) return draw();
    asking?.abort();
    const mine = token, { m, ply } = cur, fen = shown(), exercise = lesson.tag === "line";
    const tried = play(fen, uciOf(fen, from, to));
    if (!tried) { cur.selected = null; return draw(); }
    const uci = from + to + (tried.move.promotion || ""), san = tried.move.san;
    cur.selected = null;
    const right = uci === (exercise ? m.pv[ply] : m.best), last = !exercise || ply / 2 + 1 >= movesToFind(m);
    if (tried.board.in_checkmate() || right && last) return reveal(`${san} is right. Well done.`, "pleased");
    if (right) return carryOn(san, tried.board.fen());
    cur.busy = true;
    say("thinking", `Checking ${san}…`);
    draw();
    const result = m.quick ? null : await deepEval(tried.board);
    if (mine !== token || cur.revealed) return;
    cur.busy = false;
    // shortcut: later exercise moves are compared with the starting score, search each position if that misjudges tries.
    const good = result && solves(ply ? { ...m, uci: "" } : m, uci, result.cp);
    if (good && !exercise) return reveal(`${san} works too.`, "pleased");
    if (good) { say("neutral", `${san} is good, but there is an even better move. Try again.`); return draw(); }
    if (result) cur.missed = true;
    say("concerned", !ply && uci === m.uci ? `${san} is what you played in the game. Try something else.`
      : result ? `${san} is not good enough. Look again at what your opponent can do.`
      : `${san} could not be checked right now, so it may still be good. Try the engine's move or press Show answer.`);
    draw();
    if (!calm) $("board").animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" },
      { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 300, easing: "ease-out" });
  }

  // The exercise goes on: your opponent answers with the engine's move and you look for the next one.
  function carryOn(san, fen) {
    const { m } = cur, reply = play(fen, m.pv[cur.ply + 1]);
    if (!reply) return reveal(`${san} is right. Well done.`, "pleased");
    if (cur.hints) cur.missed = true;
    cur.ply += 2; cur.fen = reply.board.fen(); cur.hints = 0; cur.hintSq = null;
    scores.set(cur.fen, m.cp);
    say("pleased", `${san} is right. Your opponent answers ${reply.move.san} (orange arrow). Now find move ${cur.ply / 2 + 1} of ${movesToFind(m)}.`);
    draw();
  }

  // Board: a walnut frame holds the squares and the file and rank labels.
  const SVG = "http://www.w3.org/2000/svg", PAD = 20, SQ = 50;
  const COLORS = { red: "#d6402f", orange: "#f08c00", green: "#2f8f2f" };

  function shape(tag, attrs, parent = $("board")) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.append(node);
    return node;
  }

  const flipped = () => !cur.m.userWhite;
  const xy = sq => { const [c, r] = squareXY(sq, flipped()); return [PAD + c * SQ, PAD + r * SQ]; };
  // Where the pointer is, in the board's own coordinates.
  function toBoard(e) {
    const svg = $("board"), pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function sqAt(e) {
    const p = toBoard(e);
    const c = Math.floor((p.x - PAD) / SQ), r = Math.floor((p.y - PAD) / SQ);
    return c < 0 || c > 7 || r < 0 || r > 7 ? null : squareAt(c, r, flipped());
  }
  const pieceKey = p => (p === p.toUpperCase() ? "w" : "b") + p.toUpperCase();
  // The position on screen: the lesson position, or a step in a walkthrough or in your own exploring.
  const shown = () => cur.view === "line" ? cur.line.fens[cur.line.step] : cur.view === "try" ? cur.fen : cur.m.fen;
  // While solving you move your own pieces; afterwards, whichever side is to move.
  function movable(sq) {
    const p = pieceAt(shown(), sq);
    return !!p && (p === p.toUpperCase()) === (cur.revealed ? shown().split(" ")[1] === "w" : cur.m.userWhite);
  }

  function draw(focus) {
    const { m, view, selected, line } = cur;
    const fen = shown();
    let arrows = [];
    if (view === "compare") arrows = [[m.uci, "red"], [m.best, "green"]];
    // In an exercise, show the answer your opponent just played.
    if (view === "try" && cur.ply) arrows = [[m.pv[cur.ply - 1], "orange"]];
    if (view === "line") {
      const last = line.moves[line.step - 1];
      arrows = [[last && last.from + last.to, "orange"], [line.replies[line.step], "green"]];
    }
    $("board").replaceChildren();
    const defs = shape("defs", {});
    for (const [name, color] of Object.entries(COLORS)) {
      const marker = shape("marker", { id: "tip-" + name, viewBox: "0 0 10 10", refX: 6, refY: 5, markerWidth: 3.2, markerHeight: 3.2, orient: "auto" }, defs);
      shape("path", { d: "M0 0L10 5L0 10z", fill: color }, marker);
    }
    shape("rect", { width: 440, height: 440, fill: "#4a3020" });
    shape("rect", { x: PAD - 2, y: PAD - 2, width: 404, height: 404, fill: "none", stroke: "#2c1a0e", "stroke-width": 2 });
    const flip = flipped();
    for (let i = 0; i < 8; i++) {
      const label = { "text-anchor": "middle", "font-size": 12, fill: "#d9c39a", "font-family": "Georgia,serif" };
      shape("text", { ...label, x: PAD + i * SQ + SQ / 2, y: 436 }).textContent = "abcdefgh"[flip ? 7 - i : i];
      shape("text", { ...label, x: 10, y: PAD + i * SQ + SQ / 2 + 4 }).textContent = flip ? i + 1 : 8 - i;
    }
    const targets = new Set(selected ? new Chess(fen).moves({ square: selected, verbose: true }).map(x => x.to) : []);
    const playable = !cur.busy;
    for (const file of "abcdefgh") for (let rank = 1; rank <= 8; rank++) {
      const sq = file + rank, [x, y] = xy(sq), piece = pieceAt(fen, sq);
      const dark = (file.charCodeAt(0) + rank) % 2 === 0;
      const rect = shape("rect", { x, y, width: SQ, height: SQ, fill: dark ? "#b58863" : "#f0d9b5" });
      if (sq === cur.hintSq) shape("rect", { x: x + 2, y: y + 2, width: SQ - 4, height: SQ - 4, fill: "rgba(240,211,106,.4)", stroke: "#c98a00", "stroke-width": 4, "stroke-dasharray": "7 5", "pointer-events": "none" });
      if (sq === selected) shape("rect", { x, y, width: SQ, height: SQ, fill: "#f6e05e", opacity: .6, "pointer-events": "none" });
      if (piece) shape("image", { href: PIECE[pieceKey(piece)] ?? "", x, y, width: SQ, height: SQ, "data-sq": sq, "pointer-events": "none" });
      if (targets.has(sq)) {
        if (piece) shape("circle", { cx: x + 25, cy: y + 25, r: 22, fill: "none", stroke: "rgba(20,30,20,.35)", "stroke-width": 5, "pointer-events": "none" });
        else shape("circle", { cx: x + 25, cy: y + 25, r: 7, fill: "rgba(20,30,20,.32)", "pointer-events": "none" });
      }
      if (!playable) continue;
      const name = piece ? (piece === piece.toUpperCase() ? " white " : " black ") + NAMES[piece.toLowerCase()] : "";
      for (const [k, v] of [["role", "button"], ["tabindex", 0], ["aria-label", sq + name], ["aria-pressed", sq === selected]]) rect.setAttribute(k, v);
      rect.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(sq, sq); } };
      if (sq === focus) queueMicrotask(() => rect.focus());
    }
    for (const [uci, color] of arrows) {
      if (!uci) continue;
      const [x1, y1] = xy(uci.slice(0, 2)), [x2, y2] = xy(uci.slice(2, 4));
      shape("line", { x1: x1 + 25, y1: y1 + 25, x2: x2 + 25, y2: y2 + 25, stroke: COLORS[color], "stroke-width": 8,
        opacity: .9, filter: "url(#chalk-board)", "marker-end": `url(#tip-${color})`, "pointer-events": "none" });
    }
    setButtons();
    showEval();
    glide();
  }

  // Engine scores by position, from White's side. Filled from searches the lesson makes anyway.
  const scores = new Map();
  function showEval() {
    const fen = shown(), pos = new Chess(fen);
    const cp = pos.in_checkmate() ? (pos.turn() === "w" ? -10000 : 10000) : pos.game_over() ? 0 : scores.get(fen);
    const gauge = $("gauge");
    gauge.classList.toggle("flip", flipped());
    gauge.classList.toggle("unknown", cp == null);
    // An unscored position keeps the last height, dimmed, until the engine answers.
    const { white, text } = cp == null ? { text: "No score for this position yet." } : evalBar(cp, cur.m.userWhite);
    if (white != null) gauge.firstElementChild.style.transform = `scaleY(${white / 100})`;
    gauge.setAttribute("aria-label", text);
    $("evaltext").textContent = text;
  }

  // A dropped piece returns with a small overshoot, starting from where the pointer let go of it.
  let drop = null;
  function glide() {
    const d = drop; drop = null;
    if (!d || calm) return;
    board.querySelector(`[data-sq="${d.from}"]`)?.animate([{ transform: `translate(${d.dx}px, ${d.dy}px)` }, { transform: "none" }],
      { duration: 340, easing: "cubic-bezier(.34,1.4,.64,1)" });
  }

  // Selecting and moving: click, keyboard or drag. The piece follows the pointer 1:1.
  function pick(sq) {
    if (!cur || cur.busy) return;
    if (movable(sq)) { cur.selected = sq; draw(sq); }
    else if (cur.selected) moved(cur.selected, sq);
  }
  const moved = (from, to) => cur.revealed ? explore(from, to) : attempt(from, to);
  let drag = null;
  const board = $("board");
  board.onpointerdown = e => {
    if (!cur || cur.busy) return;
    const sq = sqAt(e);
    if (!sq) return;
    const own = movable(sq);
    drop = null;
    pick(sq);
    if (own) { drag = { from: sq, x: e.clientX, y: e.clientY, moved: false }; board.setPointerCapture(e.pointerId); }
  };
  board.onpointermove = e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    const img = board.querySelector(`[data-sq="${drag.from}"]`);
    if (!img) return;
    const p = toBoard(e);
    img.setAttribute("x", p.x - SQ / 2); img.setAttribute("y", p.y - SQ / 2);
    board.append(img); // on top of every other square
  };
  board.onpointerup = e => {
    const d = drag; drag = null;
    if (!d?.moved || !cur) return;
    const to = sqAt(e), p = toBoard(e), [ox, oy] = xy(d.from);
    drop = { from: d.from, dx: p.x - SQ / 2 - ox, dy: p.y - SQ / 2 - oy };
    if (to && to !== d.from) moved(d.from, to); else draw(d.from);
  };
  board.onpointercancel = () => { if (drag?.moved && cur) draw(); drag = null; };

  const move = step => { if (lesson?.items.length) { lesson.i = (lesson.i + step + lesson.items.length) % lesson.items.length; showExample(step); } };
  $("prev").onclick = () => move(-1);
  $("next").onclick = () => move(1);
  $("done").onclick = () => {
    const key = keyOf(cur.m), had = lesson.items.length;
    progress.done.push(key);
    save("progress", () => progress);
    lesson.items = lesson.items.filter(m => keyOf(m) !== key);
    lesson.completed += had - lesson.items.length;
    refresh();
    if (!lesson.items.length) return noExample("That was the last one. You have completed this pattern. Well done.");
    lesson.i %= lesson.items.length;
    showExample(1);
  };
  $("restore").onclick = () => {
    const keys = new Set(lessonGroups().find(g => g.tag === lesson.tag)?.items.map(keyOf));
    progress.done = progress.done.filter(k => !keys.has(k));
    save("progress", () => progress);
    openLesson(lesson.tag);
  };
  $("show").onclick = () => reveal("Here is the answer.", "neutral");
  $("compare").onclick = () => {
    asking?.abort();
    cur.view = "compare"; cur.selected = null;
    say("neutral", "Back to the position from your game. Red is what you played, green is better.");
    draw();
  };
  const goTo = step => { if (asking?.chat) asking.abort(); cur.line.step = step; cur.selected = null; draw(); tell(); };
  $("forward").onclick = () => cur.line.step < cur.line.moves.length ? goTo(cur.line.step + 1) : extend();

  // Past the stored moves the engine picks each next one, for as long as the game can go on.
  async function extend() {
    const line = cur.line, n = line.step, from = line.fens[n];
    if (line.extending) return;
    if (asking?.chat) asking.abort();
    line.extending = true; setButtons();
    say("thinking", "Let me work out the next move…");
    const result = await deepEval(new Chess(from));
    line.extending = false;
    // You may have stepped back, moved a piece or left while the engine was thinking.
    if (cur?.line !== line || cur.view !== "line" || line.step !== n || line.moves.length !== n || line.fens[n] !== from) return cur && setButtons();
    if (!result?.best || !addMove(line, result.best)) {
      say("neutral", "I cannot reach the engine right now, so I cannot look further. If analysis is running, pause it in Settings.");
      return setButtons();
    }
    scores.set(from, result.cp);
    if (!scores.has(line.fens[n + 1])) scores.set(line.fens[n + 1], result.cp);
    const over = new Chess(line.fens[n + 1]).game_over();
    line.notes[n] = `${describe(line.moves[n], cur.m.userWhite)} ${over ? "That ends the game." : evalText(result.cp, cur.m.userWhite)}`;
    line.step++; cur.selected = null; draw(); tell();
    if (canAsk && !over) narrate(line, "how play goes on if both sides keep playing their best moves", n);
  }
  $("back").onclick = () => goTo(cur.line.step - 1);
  $("mine").onclick = () => walk([cur.m.uci, ...(cur.m.replyPv || [])], cur.m.after, "what happens after the move the player chose in the game");
  $("better").onclick = () => walk(cur.m.pv, cur.m.cp, "the better move the engine recommends and how play continues");

  // A line of moves to step through: fens[i] is the position after i moves, notes[i] explains move i + 1.
  const newLine = fen => ({ fens: [fen], moves: [], notes: [], replies: [], step: 0 });
  function addMove(line, uci) {
    const next = play(line.fens.at(-1), uci);
    if (next) { line.moves.push(next.move); line.fens.push(next.board.fen()); }
    return !!next;
  }

  function tell() {
    const line = cur.line, i = line.step - 1;
    if (i < 0) return say("neutral", "This is where the line starts. Press Next move.");
    const more = !new Chess(line.fens[line.step]).game_over();
    say("neutral", (line.notes[i] || describe(line.moves[i], cur.m.userWhite)) + (more ? ` (Move ${line.step}. Press Next move to go on, or move a piece yourself.)` : ""));
  }

  // Walks through an engine line one move at a time. Plain descriptions show at once; Coach adds the reasons.
  function walk(ucis, cp, what) {
    asking?.abort();
    const line = newLine(cur.m.fen);
    for (const u of ucis) if (!addMove(line, u)) break;
    if (!line.moves.length) return;
    // shortcut: every position along an engine line gets the line's one score, search each if the bar should move step by step.
    for (const f of line.fens.slice(1)) if (!scores.has(f)) scores.set(f, cp);
    line.step = 1; cur.line = line; cur.view = "line"; cur.selected = null;
    draw(); tell();
    if (canAsk) narrate(line, what);
  }

  async function narrate(line, what, start = 0) {
    const ctl = asking = new AbortController();
    const moves = line.moves.slice(start), { userWhite } = cur.m;
    const prompt = `You are Coach Henrik, a warm, direct chess teacher. The player is ${userWhite ? "White" : "Black"}, rated about 570. Call the player "you" and the other side "your opponent".
This line shows ${what}. Position before move 1 (FEN): ${line.fens[start]}
${moves.map((mv, i) => `${i + 1}. ${describe(mv, userWhite)}`).join("\n")}
Reply with exactly ${moves.length} numbered lines, "1." to "${moves.length}.", one per move above, at most 25 words each: the reason for that move, naming the pieces it saves, attacks, defends or loses. Do not just repeat where the piece goes. Plain words a beginner knows. Mention no other moves.`;
    const modelTier = $("model").value, key = modelTier + prompt;
    let text = answers.get(key) || "";
    try {
      if (!text) await sample(prompt, { modelTier, signal: ctl.signal, onText: t => { text = t.text; } });
    } catch (e) {
      if (e.code !== "cancelled" && asking === ctl) refused(e);
      return;
    }
    if (ctl.signal.aborted || cur?.line !== line) return;
    answers.set(key, text);
    const sans = line.moves.map(mv => mv.san);
    numberedNotes(text).forEach((note, j) => {
      const i = start + j;
      // Skip moves you have since replaced.
      if (note && line.moves[i] === moves[j] && verified(note, legal(line.fens[i], line.fens[i + 1]), sans) === note) line.notes[i] = `${describe(line.moves[i], userWhite)} ${note}`;
    });
    if (cur.view === "line" && line.notes[line.step - 1]) tell();
  }

  // After the answer, any legal move can be tried; the engine says how good it is and how to answer it.
  async function explore(from, to) {
    const fen = shown();
    const line = cur.view === "line" ? cur.line : newLine(fen);
    const uci = uciOf(fen, from, to);
    cur.selected = null;
    if (!play(fen, uci)) return draw();
    asking?.abort();
    // A new move replaces whatever came after this point.
    line.fens.length = line.step + 1;
    line.moves.length = line.notes.length = line.step;
    line.replies.length = line.step + 1;
    addMove(line, uci);
    const step = ++line.step, mv = line.moves[step - 1], after = line.fens[step];
    cur.line = line; cur.view = "line";
    draw();
    say("thinking", `${describe(mv, cur.m.userWhite)} Let me check it…`);
    const result = await deepEval(new Chess(after));
    if (result) scores.set(after, result.cp);
    if (cur?.line !== line || line.fens[step] !== after) return;
    const over = new Chess(after).game_over();
    line.replies[step] = result?.best;
    line.notes[step - 1] = describe(mv, cur.m.userWhite) + (!result ? " The engine is busy, so I cannot judge it right now."
      : over ? " That ends the game." : ` ${evalText(result.cp, cur.m.userWhite)}` + (result.best ? ` The best answer is ${sanOf(after, result.best)} (green arrow).` : ""));
    if (cur.view === "line" && line.step === step) { draw(); tell(); }
  }
  $("hint").onclick = () => {
    asking?.abort();
    const h = hintsFor(lesson.tag === "line" ? { ...cur.m, best: cur.m.pv[cur.ply] } : cur.m, lesson.tag)[cur.hints++];
    if (h.square) cur.hintSq = h.square;
    say("neutral", h.text + (cur.hints === 2 ? " Still stuck? Press Show answer." : ""));
    draw();
  };

  // Henrik answers from facts the engine produced. Before the answer is revealed he must not give the move away.
  const answers = new Map();
  async function ask(question) {
    const { m } = cur, at = shown(), modelTier = $("model").value, key = [modelTier, m.fen, m.uci, at, lesson.tag, cur.revealed, question].join("|");
    const found = !cur.revealed && cur.ply ? sanLine(m.fen, m.pv.slice(0, cur.ply)).split(" ") : [];
    const tried = cur.view === "line" ? cur.line.moves.slice(0, cur.line.step).map(mv => mv.san) : found;
    const secret = cur.revealed ? null : sanOf(at, lesson.tag === "line" ? m.pv[cur.ply] : m.best);
    asking?.abort();
    const ctl = asking = new AbortController();
    ctl.chat = true;
    if (answers.has(key)) { setMood("neutral"); sayNow(answers.get(key)); speak(answers.get(key)); return; }
    setMood("thinking"); sayNow("Let me think about this one…");
    const facts = `Position (FEN): ${m.fen}
Player is ${m.userWhite ? "White" : "Black"} (rated about 570). Move played in the game: ${m.san}.
Pattern: ${PATTERNS[lesson.tag][0]}.
Their commonest mistakes across analysed games: ${findPatterns(scopedAnalyses()).slice(0, 3).map(g => `${PATTERNS[g.tag][0]} (${g.items.length} times)`).join(", ")}.
This position: ${progress.seen[keyOf(m)] ? `practised ${progress.seen[keyOf(m)].seen} times, last result: ${{ solved: "solved alone", hinted: "solved with help", shown: "needed the answer" }[progress.seen[keyOf(m)].result]}` : "new to them"}.
` + (cur.revealed ? `Engine line after the played move: ${m.reply ? sanLine(m.replyFen, m.replyPv) : "none (game ended)"}
Engine's better line: ${sanLine(m.fen, m.pv)}` : "The player has not found the better move yet. Do NOT name or hint at the best move; guide with questions only.")
      + (tried.length ? `\nThe player is now exploring. Moves tried from the position above: ${tried.join(" ")}. Position on screen now (FEN): ${at}. Answer about this position.` : "");
    const prompt = `You are Coach Henrik, a warm, direct chess teacher. Plain text, at most 120 words, speak to the player as "you", short sentences, explain any term in a few words.
Use only the facts below. Never invent a move: name only moves that appear in the lines below or that are legal in the position.
${facts}
Player's question: ${question}`;
    let said = "";
    try {
      await sample(prompt, { modelTier, signal: ctl.signal, onText: ({ text }) => { if (asking === ctl && !ctl.signal.aborted) { said = text; if (cur.revealed) sayNow(text); } } });
      if (asking !== ctl || ctl.signal.aborted) return;
      const lines = cur.revealed ? [sanLine(m.fen, m.pv), m.reply ? sanLine(m.replyFen, m.replyPv) : ""] : [];
      said = verified(said, legal(m.fen, at), [...lines, m.san, ...tried], secret);
      answers.set(key, said); sayNow(said); setMood("neutral"); speak(said);
    } catch (e) {
      if (e.code === "cancelled" || asking !== ctl) return;
      if (!refused(e)) { setMood("concerned"); sayNow((e.text && cur.revealed ? e.text + "\n" : "") + "I could not put that into words. Try again later."); }
    }
  }

  // Claude is switched off for this app: hide the question box and stop asking.
  function refused(e) {
    if (!["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(e.code)) return false;
    canAsk = false; setButtons(); say("neutral", "I cannot reach my notes right now, so use the engine lines.");
    return true;
  }

  $("askform").onsubmit = e => {
    e.preventDefault();
    const q = $("q").value.trim();
    if (q) { $("q").value = ""; ask(q); }
  };

  // The first file call asks for permission, so wait for a click unless already granted.
  if (await desktop.permissions.state("full-access") === "granted") { await init(); status("Ready."); }
  else { status("Press Sync games to begin."); say("neutral", "Welcome. Open Settings and press Sync. The app will ask your permission once to read the games and run the chess engine."); }
}