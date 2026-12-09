const USER = "ign321";
const MOVETIME = 150; // shortcut: shallow search; raise if flagged blunders look wrong
const PIECE = /*PIECES*/{}; // filled in by build.js: data URIs keyed like wP, bN
const COACH = /*COACH*/{};  // filled in by build.js: neutral, pleased, concerned, thinking
const $ = id => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const status = t => { $("status").textContent = t; };
const fail = e => status("Stopped: " + (e.message || e));

// ---- The coach: expression, typed speech bubble, optional voice ----
let front = $("c1"), back = $("c2"), mood = "", typer = 0, voiceOn = false, said = "", figures = true;
const shownText = t => figures ? figurine(t) : t;
function setMood(m) {
  if (m === mood || !COACH[m]) return;
  mood = m;
  back.src = COACH[m];
  back.classList.add("on"); front.classList.remove("on");
  [front, back] = [back, front];
}
function speak(text) {
  speechSynthesis.cancel();
  if (!voiceOn || !text) return;
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  u.voice = voices.find(v => /daniel|oliver|alex|fred|tom/i.test(v.name)) ?? voices[0] ?? null;
  speechSynthesis.speak(u);
}
// Types the line out two letters at a time; a new line cancels the old one.
function say(m, text) {
  setMood(m);
  const id = ++typer, bubble = $("said");
  said = text;
  const out = shownText(text);
  if (calm) bubble.textContent = out;
  else (function step(n) {
    if (id !== typer) return;
    bubble.textContent = out.slice(0, n);
    if (n < out.length) setTimeout(step, 16, n + 2);
  })(0);
  speak(text);
}
// Streaming text from Claude is shown as it arrives, without the typewriter.
function sayNow(text) { typer++; said = text; $("said").textContent = shownText(text); }
function setNotation(value) {
  figures = value !== "letters";
  $("notation").value = figures ? "figures" : "letters";
  sayNow(said);
}
// A click on the bubble finishes the typing and stops the voice.
$("said").onclick = () => { sayNow(said); speechSynthesis.cancel(); };
setMood("neutral");
$("voice").onclick = () => {
  voiceOn = !voiceOn;
  $("voice").setAttribute("aria-pressed", String(voiceOn));
  $("voice").textContent = voiceOn ? "Voice on" : "Voice off";
  if (voiceOn) speak("I will read my notes aloud."); else speechSynthesis.cancel();
};
$("games-btn").onclick = e => {
  e.stopPropagation();
  const open = $("games").classList.toggle("open");
  $("games-btn").setAttribute("aria-expanded", String(open));
};
const closeGames = () => { $("games").classList.remove("open"); $("games-btn").setAttribute("aria-expanded", "false"); };
addEventListener("keydown", e => { if (e.key === "Escape") closeGames(); });
addEventListener("click", e => {
  if (!$("games").contains(e.target)) closeGames();
});

// Slides the tab thumb under the pressed tab; a new target starts from wherever the thumb is now.
function moveThumb() {
  const on = document.querySelector(".seg button[aria-pressed=true]");
  if (!on) return;
  $("thumb").style.width = on.offsetWidth + "px";
  $("thumb").style.transform = `translateX(${on.offsetLeft}px)`;
}
addEventListener("load", moveThumb);
addEventListener("resize", moveThumb);

// A right answer: Henrik nods once and a chalk check draws itself on his frame.
function celebrate() {
  if (calm) return;
  const c = $("check");
  c.classList.remove("on"); void c.getBoundingClientRect(); c.classList.add("on");
  document.querySelector(".portrait").animate([{ transform: "translateY(0)" }, { transform: "translateY(-5px)" }, { transform: "translateY(0)" }],
    { duration: 320, easing: "cubic-bezier(.34,1.4,.64,1)" });
}
