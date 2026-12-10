// Assembles app/ into one HTML file and inlines the piece SVGs, coach photos and logo.
// Usage: node build.js [output path]   (default: dist/index.html)
const fs = require("fs"), path = require("path");
const root = __dirname, out = process.argv[2] || path.join(root, "dist", "index.html");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const uri = (file, mime) => `data:${mime};base64,` + fs.readFileSync(path.join(root, file)).toString("base64");

const pieces = {};
for (const c of "wb") for (const p of "PNBRQK") pieces[c + p] = uri(`assets/pieces/${c}${p}.svg`, "image/svg+xml");
const coach = {};
for (const m of ["neutral", "pleased", "concerned", "thinking"]) coach[m] = uri(`assets/coach/${m}.jpg`, "image/jpeg");

// Function replacers: the inlined text contains "$" characters.
const fill = (html, token, text) => {
  if (!html.includes(token)) throw new Error("missing " + token);
  return html.replace(token, () => text);
};
let html = read("app/index.html");
html = fill(html, "/*CSS*/", read("app/app.css"));
html = fill(html, "/*CORE*/", read("app/core.js"));
html = fill(html, "/*MODULE*/", read("app/coach.js") + "\n" + read("app/main.js"));
html = fill(html, "/*PIECES*/{}", JSON.stringify(pieces));
html = fill(html, "/*COACH*/{}", JSON.stringify(coach));
html = fill(html, "/*LOGO*/", uri("assets/logo.svg", "image/svg+xml"));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KB`);
