// Builds the app and wraps it with a fake `claude` backed by your saved analyses, so it opens in a plain browser.
// No engine and no Claude in this mode: lessons use the stored quick evaluations.
// Usage: node tests/preview.js <output folder>, then serve that folder and open preview.html.
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const proj = path.join(__dirname, ".."), site = path.resolve(process.argv[2] || path.join(proj, "dist"));
execFileSync("node", [path.join(proj, "build.js"), path.join(site, "index.html")], { stdio: "inherit" });
const dir = "/h/Coding/Apps /Chess Coach", files = {}, games = [];
for (const f of fs.readdirSync(path.join(proj, "data/analysis")).filter(n => n.endsWith(".json")).slice(0, 8)) {
  const a = JSON.parse(fs.readFileSync(path.join(proj, "data/analysis", f), "utf8"));
  files[`${dir}/data/analysis/${f}`] = JSON.stringify(a);
  games.push({ url: a.url, time_class: "rapid", rules: "chess", pgn: a.pgn, end_time: a.end, white: { username: a.userWhite ? "ign321" : "x" } });
}
files[`${dir}/data/months/2026-12.json`] = JSON.stringify(games);
const stub = `<script>
const F = ${JSON.stringify(files)};
window.claude = { use: async n => n === "sample" ? async (q, o) => { const n = +(q.match(/exactly (\\d+) numbered/)?.[1] || 0); const text = n ? Array.from({ length: n }, (_, i) => (i + 1) + ". Preview reason " + (i + 1) + ".").join("\\n") : "Preview answer."; o?.onText?.({ text }); return { text }; } : { os: { homedir: async () => "/h" },
  permissions: { state: async () => "granted" }, install: { state: async () => "installed" },
  childProcess: { spawn() { throw new Error("no engine in preview"); } },
  fs: { mkdir: async () => {}, writeFile: async (p, v) => { F[p] = v; }, rename: async (a, b) => { F[b] = F[a]; delete F[a]; },
    readdir: async d => Object.keys(F).filter(k => k.startsWith(d + "/")).map(k => ({ name: k.slice(d.length + 1) })),
    readFile: async p => { if (!(p in F)) throw new Error("ENOENT"); return F[p]; } } } };
</script>`;
fs.writeFileSync(path.join(site, "preview.html"),
  fs.readFileSync(path.join(site, "index.html"), "utf8").replace('<script type="module">', () => stub + '<script type="module">'));
console.log(`preview.html ready in ${site} (${games.length} games)`);
