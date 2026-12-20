// Swingset in the browser: library, lead sheet, transport, arrangement, mixer and The Band.
// The music itself (form, the band's improvising, the lead sheet) is Swingset's Python engine running in Pyodide
// (py/swingset_web.py); this file is the screen around it, the twin of swingset/ui/main_window.py.
import { startEngine } from "./py.js";
import { Audio, prefetchSounds } from "./audio.js";
import { Engine, TRACKS, xAt, placeAt } from "./engine.js";
import { songs, settings, persist } from "./store.js";
import { openHelp, Tour } from "./help.js";

const VERSION = "1.2.6-c49d192-cd4cb2";
const $ = (id) => document.getElementById(id);
const LABELS = { melody: "Melody", piano: "Piano", bass: "Bass", drums: "Drums" };
const COLORS = { melody: "#7fc4e8", piano: "#e3a548", bass: "#b48be8", drums: "#6fcf97" };
const KIND_LABELS = { melody: "Melody", piano: "Piano", bass: "Bass", drums: "Drum kit", brushes: "Brush kit (ballads)" };

let sw = null;            // the Python bridge
let cat = null;           // styles, sounds, players, channels
let audio = null, engine = null;
let soundsReady = null, soundsDone = false;
let current = null;       // library entry of the open song
let state = null;         // song state from Python
let sheet = null;         // engraving: {svg, w, h, bars, pickup_beats, bpb}
let library = [];
let saveTimer = 0, lastBar = undefined;
let syncPanel = () => {};
let tour = null;
const prefs = { numerals: true, lyrics: true, panel: true, cymbals: 100, wake: false };   // cymbals: level in The Band, %; wake: the wake-up click. Both for every song

// ---------------------------------------------------------------- saved copy and updates
// The service worker keeps the whole app on the device, so it starts without the network. A new version
// downloads in the background; when it is complete a note offers it, and it takes over only on a tap.
function watchForUpdates() {
  if (!("serviceWorker" in navigator)) return;
  const sws = navigator.serviceWorker;
  let reloading = false;
  sws.addEventListener("controllerchange", () => { if (offered && !reloading) { reloading = true; location.reload(); } });
  let offered = false;
  const offer = (reg) => {
    if (!reg.waiting || !sws.controller) return;    // first install: nothing to replace
    offered = true;
    const box = $("update");
    box.classList.remove("hidden");
    $("update-go").onclick = async () => {
      $("update-go").disabled = true;
      if (engine) engine.stop();
      try { if (saveTimer) await saveNow(); } catch (e) { /* the song stays as last saved */ }
      reg.waiting ? reg.waiting.postMessage("skip") : location.reload();
    };
    $("update-later").onclick = () => box.classList.add("hidden");
  };
  sws.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    offer(reg);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      if (w) w.addEventListener("statechange", () => { if (w.state === "installed") offer(reg); });
    });
    const check = () => reg.update().catch(() => {});   // offline: try again later
    document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
    setInterval(check, 3600e3);
  }).catch(() => {});
}

/** Safari on iPad/iPhone: suggest Add to Home Screen once (the app then opens full screen and stays saved). */
async function homeScreenTip() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  if (!ios || standalone || (await settings.get("homeTipSeen", false))) return;
  settings.set("homeTipSeen", true);
  const box = $("home-tip");
  box.classList.remove("hidden");
  $("home-tip-ok").onclick = () => box.classList.add("hidden");
}

// ---------------------------------------------------------------- start-up
function bootProgress(f, msg) {
  window.swingsetBoot.alive();
  $("boot-fill").style.width = `${Math.round(f * 100)}%`;
  if (msg) $("boot-msg").textContent = msg;
}

async function boot() {
  watchForUpdates();
  persist();
  let soundMsg = "";
  soundsReady = prefetchSounds((f, mb, total) => {
    soundMsg = f < 1 ? `Sounds: ${mb.toFixed(0)} of ${total.toFixed(0)} MB` : "";
    const t = $("toast");
    if (audio === null && !t.classList.contains("hidden") && t.dataset.kind === "sounds") toast(soundMsg || "Sounds ready", "sounds");
  });
  soundsReady.then(() => { soundsDone = true; }, (e) => toast(`Couldn't download the sounds: ${e.message}`));
  sw = await startEngine(VERSION, (f, msg) => bootProgress(f * 0.8, msg), window.swingsetBoot);
  cat = JSON.parse(sw.catalog());
  Object.assign(prefs, await settings.get("prefs", {}));
  buildControls();
  await refreshLibrary();
  await melodyOnHead();
  bootProgress(1, "Ready");
  window.swingsetBoot.done();
  const last = await settings.get("lastSong", null);
  show("library");
  if (last && library.some((s) => s.name === last)) await openSong(last);
  if (!(await settings.get("tourSeen", false))) setTimeout(startTour, 400);
  else setTimeout(homeScreenTip, 1500);
}

/** Once per device: songs imported while "melody every chorus" was the default switch to the first and last chorus,
 * the default now. Changes you make afterwards stay. */
async function melodyOnHead() {
  if (await settings.get("melodyHeadDefault", false)) return;
  const fix = [];
  for (const s of library) {
    try {
      const d = JSON.parse(s.json);
      if (d.melody_mode === "all") { d.melody_mode = "head"; fix.push({ ...s, json: JSON.stringify(d) }); }
    } catch { /* leave a song we can't read alone */ }
  }
  if (fix.length) { await songs.putMany(fix); await refreshLibrary(); }
  await settings.set("melodyHeadDefault", true);
}

function show(which) {
  for (const id of ["boot", "library", "song"]) $(id).classList.toggle("hidden", id !== which);
  if (which === "library") $("lib-back").classList.toggle("hidden", !current);
}

function toast(msg, kind = "", ms = 3500) {
  const t = $("toast");
  t.textContent = msg;
  t.dataset.kind = kind;
  t.classList.remove("hidden");
  clearTimeout(t._h);
  if (ms) t._h = setTimeout(() => t.classList.add("hidden"), ms);
}

// ---------------------------------------------------------------- library
async function refreshLibrary() {
  library = (await songs.all()).sort((a, b) => (a.title || a.name).localeCompare(b.title || b.name));
  renderLibrary();
}

function fold(s) {
  return (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function renderLibrary() {
  const q = fold($("search").value.trim());
  const favOnly = $("fav-filter").getAttribute("aria-pressed") === "true";
  const list = library.filter((s) => {
    if (favOnly && !(s.info && s.info.favorite)) return false;
    if (!q) return true;
    const info = s.info || {};
    return fold([s.title, s.name, s.composer, info.composer, info.year, cat.styles[s.style], (info.tags || []).join(" ")].join(" ")).includes(q);
  });
  const ul = $("songs");
  ul.textContent = "";
  const frag = document.createDocumentFragment();
  for (const s of list) {
    const li = document.createElement("li");
    const info = s.info || {};
    const sub = [s.composer || info.composer, info.year].filter(Boolean).join(" · ");
    li.innerHTML = `<span class="fav">${info.favorite ? "★" : ""}</span><div class="t"><div class="title"></div><div class="sub"></div></div><span class="style"></span>`;
    li.querySelector(".title").textContent = s.title || s.name;
    li.querySelector(".sub").textContent = sub;
    li.querySelector(".style").textContent = cat.styles[s.style] || "";
    li.onclick = () => openSong(s.name);
    frag.appendChild(li);
  }
  ul.appendChild(frag);
  $("lib-empty").classList.toggle("hidden", library.length > 0);
  $("lib-count").textContent = library.length ? (list.length === library.length ? `${library.length} songs` : `${list.length} of ${library.length} songs`) : "";
}

/** Save the whole library as Swingset-Library.zip: the share sheet on iPad/iPhone (Save to Files, iCloud Drive,
 *  OneDrive, AirDrop…), a download elsewhere. Built without awaiting so Safari still counts the tap. */
function exportLibrary() {
  if (!library.length) { toast("Your library is empty: there's nothing to export yet."); return; }
  const list = library.map((s) => ({ name: s.name, json: s.json }));
  if (current) {                                   // the open song as it is now, even if not saved yet
    const i = list.findIndex((s) => s.name === current.name);
    if (i >= 0) list[i].json = sw.project_json();
  }
  const proxy = sw.library_zip(JSON.stringify(list));
  const bytes = proxy.toJs();
  proxy.destroy();
  const name = "Swingset-Library.zip";
  const file = new File([bytes], name, { type: "application/zip" });
  const done = `${list.length} song${list.length === 1 ? "" : "s"} exported`;
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) {
    navigator.share({ files: [file], title: name }).then(() => toast(done), (e) => {
      if (e.name !== "AbortError") download(file, name, done);
    });
  } else download(file, name, done);
}

function download(blob, name, msg) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(msg);
}

async function importFiles(files) {
  let added = 0, skipped = 0, bad = 0;
  const have = new Set(library.map((s) => s.name));
  for (const f of files) {
    toast(`Reading ${f.name}…`, "", 0);
    const data = new Uint8Array(await f.arrayBuffer());
    let found;
    try { found = JSON.parse(sw.read_library_file(f.name, data)); } catch { found = []; }
    if (!found.length) { bad++; continue; }
    const fresh = [];
    for (const s of found) {
      if (have.has(s.name)) { skipped++; continue; }       // never overwrite a song (and your notes) already here
      have.add(s.name);
      fresh.push({ name: s.name, json: s.json, title: s.title, composer: s.composer, style: s.style, info: s.info });
    }
    await songs.putMany(fresh);
    added += fresh.length;
  }
  await refreshLibrary();
  const parts = [`${added} song${added === 1 ? "" : "s"} added`];
  if (skipped) parts.push(`${skipped} already in your library`);
  if (bad) parts.push(`${bad} file${bad === 1 ? "" : "s"} not recognised`);
  toast(parts.join(" · "));
}

// ---------------------------------------------------------------- song
async function openSong(name) {
  const entry = await songs.get(name);
  if (!entry) return;
  if (engine) engine.stop();
  current = entry;
  try {
    state = JSON.parse(sw.load(entry.json));
  } catch (e) {
    toast(`Swingset couldn't open this song (${e.message.split("\n").slice(-2)[0]})`);
    return;
  }
  settings.set("lastSong", name);
  await showSong();
}

/** The demo blues (for the tour when no song is open): played, never saved to the library. */
async function openDemo() {
  if (engine) engine.stop();
  current = null;
  state = JSON.parse(sw.load(sw.demo_json()));
  await showSong();
}

async function showSong() {
  lastBar = undefined;
  show("song");
  syncControls();
  await engrave();
  scrollPage(0, 0); followLine = null;
  if (engine) {
    applySounds(true);
    engine.loop = state.loop;
    engine.setTempo(state.tempo);
    engine.load(state.perf, false);
    engine.setRegion(state.perf && state.perf.loop_region);
  }
  updatePosition(0);
}

function syncControls() {
  const s = state;
  $("song-name").textContent = s.title;
  $("song-meta").textContent = `${s.bars} bars · ${s.time_sig[0]}/${s.time_sig[1]}`;
  $("page-title").textContent = s.title;
  $("page-right").textContent = s.composer || "";
  $("style").value = s.style;
  setRange($("tempo"), s.tempo);
  $("tempo-num").value = s.tempo;
  $("transpose-out").textContent = s.transpose > 0 ? `+${s.transpose}` : `${s.transpose}`;
  $("key-label").textContent = s.key_label;
  $("choruses-out").textContent = s.choruses;
  $("melody-mode").value = s.melody_mode;
  $("count-in").checked = s.count_in;
  $("loop").checked = s.loop;
  syncLoopBars();
  // a song without lyrics greys the box out and leaves your choice as it was for the next song
  $("lyrics").disabled = !s.has_lyrics;
  $("lyrics").checked = prefs.lyrics;
  $("lyrics-wrap").classList.toggle("disabled", !s.has_lyrics);
  $("lyrics-wrap").title = s.has_lyrics ? "The words under the melody" : "This song has no lyrics";
  subtitle();
  for (const t of TRACKS) {
    setRange($(`vol-${t}`), Math.round(s.mix[t].volume * 100));
    $(`mute-${t}`).setAttribute("aria-pressed", String(s.mix[t].mute));
  }
  setRange($("vol-master"), Math.round(s.master * 100));
  $("mute-master").setAttribute("aria-pressed", String(s.master_mute));
}

/** The loop's From / To bar fields (1 ... the last bar = the whole song); dimmed while Loop is off. */
function syncLoopBars() {
  const s = state, n = s.bars;
  for (const [id, v] of [["loop-from", s.loop_from || 1], ["loop-to", s.loop_to || n]]) {
    const el = $(id);
    el.max = n;
    if (document.activeElement !== el) el.value = v;
  }
  $("loop-bars").classList.toggle("off", !s.loop);
  if (engine) engine.setRegion(s.perf && s.perf.loop_region);
}

function subtitle() {
  $("page-left").textContent = `${cat.styles[state.style] || ""}   ♩ = ${state.tempo}`;
}

function setRange(el, v) {
  el.value = v;
  const pct = ((v - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty("--pct", `${pct}%`);
}

/** Apply setting changes in Python (re-arranges when needed), keep playing from the same spot, save. */
function change(changes, { rearranged = false, reengrave = false } = {}) {
  state = JSON.parse(sw.update(JSON.stringify(changes)));
  if (engine) {
    if ("tempo" in changes) engine.setTempo(state.tempo);
    if ("loop" in changes) engine.loop = state.loop;
    engine.setRegion(state.perf && state.perf.loop_region);
    if (rearranged) {
      applySounds(false);
      engine.load(state.perf, true);
    }
  }
  if (reengrave) engrave();
  subtitle();
  scheduleSave();
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 700);
}

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!current) return;
  current = { ...current, json: sw.project_json(), style: state.style, info: state.info };
  await songs.put(current);
  const i = library.findIndex((s) => s.name === current.name);
  if (i >= 0) library[i] = current;
}

// ---------------------------------------------------------------- lead sheet
async function engrave() {
  const host = $("svg-host");
  const width = Math.max(320, Math.round($("sheet").clientWidth || 900));
  try {
    sheet = JSON.parse(sw.sheet(width, prefs.numerals, prefs.lyrics && state.has_lyrics));
  } catch (e) {
    host.innerHTML = `<p style="padding:20px">This song couldn't be laid out.</p>`;
    sheet = null;
    return;
  }
  host.innerHTML = sheet.svg;
  const svg = host.querySelector("svg");
  if (svg) { svg.removeAttribute("width"); svg.removeAttribute("height"); }
  lastBar = undefined;
  if (engine) updatePosition(engine.heardPosition);
}

function scale() {
  return sheet ? $("svg-host").clientWidth / sheet.w : 1;
}

function barRect(bar) {
  const g = sheet && sheet.bars[String(bar)];
  if (!g) return null;
  const s = scale(), sp = (g.bottom - g.top) / 4;
  return { x: g.x0 * s, y: (g.top - 4.6 * sp) * s, w: (g.x1 - g.x0) * s, h: (g.bottom - g.top + 6.4 * sp) * s, g, s, sp };
}

/** Swap the bar highlight and the playhead for fresh copies. Safari on an iPad can stop drawing small overlays that
 *  move many times a second inside a scrolling page, and keeps them invisible until the page is reloaded; new
 *  elements on every bar (and every new layout) mean a lost one is back by the next bar. */
function renewMarks() {
  for (const id of ["hilite", "playhead"]) {
    const old = $(id);
    if (old) old.replaceWith(old.cloneNode(false));
  }
}

function placePlayhead(bar, beat) {
  if (bar !== lastBar) renewMarks();
  const hl = $("hilite"), ph = $("playhead");
  const r = bar === null || bar === undefined ? null : barRect(bar);
  if (!r) { hl.classList.add("hidden"); ph.classList.add("hidden"); return; }
  Object.assign(hl.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  hl.classList.remove("hidden");
  const beats = bar < 0 ? sheet.pickup_beats : sheet.bpb;
  const b = bar < 0 ? beat - (sheet.bpb - sheet.pickup_beats) : beat;
  const x = xAt(r.g, Math.max(0, b), beats) * r.s;
  const y0 = (r.g.top - 1.6 * r.sp) * r.s, y1 = (r.g.bottom + 1.4 * r.sp) * r.s;
  Object.assign(ph.style, { left: `${x}px`, top: `${y0}px`, height: `${y1 - y0}px` });
  ph.classList.remove("hidden");
  lastBar = bar;
  follow(r);
}

// ---------------------------------------------------------------- the page follows the band
// The line being played is kept in the middle of the screen: the first lines play from the top of the page, then
// each time the band moves on to a new line the page glides up so that line sits in the middle (as far as the page
// allows at the end). Checked on every frame, so the bar being played can never stay off screen; a big jump (the
// next chorus back at the top, a tap far away) moves at once. After you scroll the page yourself it waits a moment.
let followLine = null, glide = null, userScrollAt = -1e9;
const USER_GRACE_MS = 2500;

function follow(r) {
  if (!engine || !engine.playing) { followLine = null; return; }
  const sc = $("sheet-scroll");
  const sheetTop = $("sheet").getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
  const top = sheetTop + r.y, bottom = top + r.h;
  const max = sc.scrollHeight - sc.clientHeight;
  const target = Math.round(Math.max(0, Math.min(max, (top + bottom) / 2 - sc.clientHeight / 2)));
  const line = Math.round(r.y);
  const visible = top >= sc.scrollTop && bottom <= sc.scrollTop + sc.clientHeight;
  const userBusy = performance.now() - userScrollAt < USER_GRACE_MS;
  if (line === followLine && (visible || userBusy || glide)) return;   // same line: leave the page alone
  if (userBusy && visible) return;                                       // you're looking around: don't fight you
  followLine = line;
  if (Math.abs(target - sc.scrollTop) < 2) return;
  if (!visible && Math.abs(target - sc.scrollTop) > sc.clientHeight) scrollPage(target, 0);   // far away: jump
  else scrollPage(target, 450);
}

/** Move the sheet to `y` over `ms` (ease in-out; 0 = at once). Our own animation: the same on every browser,
 *  and a newer target simply takes over. */
function scrollPage(y, ms) {
  const sc = $("sheet-scroll");
  if (glide) cancelAnimationFrame(glide.raf);
  glide = null;
  if (!ms) { sc.scrollTop = y; return; }
  const from = sc.scrollTop, t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    sc.scrollTop = from + (y - from) * e;
    if (k < 1) glide.raf = requestAnimationFrame(step); else glide = null;
  };
  glide = { raf: requestAnimationFrame(step) };
}

function watchUserScroll() {
  const sc = $("sheet-scroll");
  const mark = () => {
    userScrollAt = performance.now();
    if (glide) { cancelAnimationFrame(glide.raf); glide = null; }
  };
  for (const ev of ["touchstart", "touchmove", "wheel", "mousedown"]) sc.addEventListener(ev, mark, { passive: true });
}

// ---------------------------------------------------------------- fixing a chord: long press on its symbol
// Hold a chord symbol for half a second to type a new name for it (in the key on the screen). A tap still jumps.
const LONG_PRESS_MS = 500;
let press = null, swallowTap = false;

function watchLongPress() {
  const sh = $("sheet");
  sh.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    const at = { x: e.clientX, y: e.clientY };
    press = { at, timer: setTimeout(() => { press = null; longPress(at); }, LONG_PRESS_MS) };
  });
  const cancel = () => { if (press) { clearTimeout(press.timer); press = null; } };
  sh.addEventListener("pointermove", (e) => { if (press && Math.hypot(e.clientX - press.at.x, e.clientY - press.at.y) > 12) cancel(); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) sh.addEventListener(ev, cancel);
  sh.addEventListener("contextmenu", (e) => e.preventDefault());
  sh.addEventListener("dblclick", (e) => {     // with a mouse: double-click a chord symbol, as on the desktop
    if (e.pointerType === "touch" || !chordAt(e.clientX, e.clientY)) return;
    e.preventDefault();
    longPress({ x: e.clientX, y: e.clientY });
  });
}

/** The chord symbol at (or within a finger's width of) a screen point: {bar, index, el}, or null. */
function chordAt(x, y) {
  let best = null, bestD = 36;
  for (const g of document.querySelectorAll('#svg-host g.harm[id^="hc"]')) {
    const r = g.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bestD) { bestD = d; best = g; }
  }
  if (!best) return null;
  const m = /^hc(\d+)_(\d+)$/.exec(best.id);
  return m ? { bar: Number(m[1]), index: Number(m[2]), el: best } : null;
}

function longPress(at) {
  const c = chordAt(at.x, at.y);
  if (!c || !state) return;
  swallowTap = true;                       // the finger lifting must not also jump to the bar
  setTimeout(() => { swallowTap = false; }, 800);
  c.el.classList.add("editing");
  const now = sw.chord_label(c.bar, c.index);
  setTimeout(() => {                       // let the highlight paint before the dialog opens
    const typed = window.prompt(`Change the chord in bar ${c.bar + 1} (now ${now}).\nType the new chord name:`, now);
    c.el.classList.remove("editing");
    if (typed === null || !typed.trim() || typed.trim() === now) return;
    try {
      state = JSON.parse(sw.set_chord(c.bar, c.index, typed));
    } catch (e) {
      const msg = String(e.message || e).split("\n").filter((l) => l.trim()).pop() || "";
      toast(msg.replace(/^ValueError:\s*/, "") || "That chord couldn't be used.", "", 6000);
      return;
    }
    if (engine) { applySounds(false); engine.load(state.perf, true); engine.setRegion(state.perf.loop_region); }
    engrave();
    scheduleSave();
    toast(`Bar ${c.bar + 1}: ${now} → ${sw.chord_label(c.bar, c.index)}`);
  }, 30);
}

function sheetTap(ev) {
  if (swallowTap) { swallowTap = false; return; }
  if (!sheet || !state) return;
  const box = $("sheet").getBoundingClientRect();
  const x = ev.clientX - box.left, y = ev.clientY - box.top;
  for (const b of Object.keys(sheet.bars)) {
    const r = barRect(b);
    if (r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      const bar = Math.max(0, Number(b));
      const start = sw.bar_start(bar, engine ? engine.position : 0);
      if (start >= 0) {
        if (engine) engine.seek(start);
        else pendingSeek = start;
        updatePosition(start);
      }
      return;
    }
  }
}
let pendingSeek = null;

// ---------------------------------------------------------------- playback
async function ensureAudio() {
  if (audio) { await audio.resume(); return true; }
  // Safari starts audio only from inside the tap: Audio.create makes the AudioContext before its first await
  const creating = Audio.create(cat.output_gain);
  if (!soundsDone) toast("Downloading the sounds (first time only)…", "sounds", 0);
  try {
    audio = await creating;
  } catch (e) {
    toast(`Sound couldn't start: ${e.message}`);
    audio = null;
    return false;
  }
  $("toast").classList.add("hidden");
  engine = new Engine({
    synth: audio.sink(), now: () => audio.now(), latency: () => audio.latency(), channels: cat.channels, cymbals: cat.cymbals, levels: cat.levels,
    gate: (t, g) => audio.gate(t, g),
    band: { start: (s) => sw.band_start(s), bar: (s, loop) => JSON.parse(sw.band_bar(s, loop)) },
  });
  engine.setCymbals(prefs.cymbals / 100);
  engine.wakeClick = prefs.wake;
  applySounds(true);
  pushMix();
  engine.loop = state.loop;
  engine.setTempo(state.tempo);
  engine.load(state.perf, false);
  engine.setRegion(state.perf && state.perf.loop_region);
  if (pendingSeek !== null) { engine.seek(pendingSeek); pendingSeek = null; }
  setInterval(() => engine.tick(), 25);
  requestAnimationFrame(frame);
  return true;
}

let appliedSounds = "";
function applySounds(force) {
  if (!engine || !state) return;
  const kit = state.perf && state.perf.kit === "brush" ? "brushes" : "drums";
  const want = JSON.stringify([state.sounds, kit]);
  if (!force && want === appliedSounds) return;
  appliedSounds = want;
  for (const k of ["melody", "piano", "bass"]) engine.setSound(k, JSON.parse(sw.sound_settings(k, state.sounds[k])));
  engine.setSound("drums", JSON.parse(sw.sound_settings(kit, state.sounds[kit])));
  pushMix();
}

function pushMix() {
  if (!engine || !state) return;
  const vol = {}, aud = {};
  for (const t of TRACKS) { vol[t] = state.mix[t].volume; aud[t] = !state.mix[t].mute; }
  engine.setMix(vol, aud);
  audio.setMaster(state.master_mute ? 0 : state.master);
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}

async function playPause() {
  if (!state) return;
  if (!(await ensureAudio())) return;
  if (engine.playing) engine.pause(); else engine.play();
  syncPlay();
}

function syncPlay() {
  const on = !!(engine && engine.playing);
  $("play").classList.toggle("playing", on);
  keepAwake(on);
}

function fmt(sec) {
  sec = Math.max(0, Math.round(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

let lastLabel = 0;
function updatePosition(pos) {
  if (!state || !state.perf) return;
  if (!Number.isFinite(pos)) pos = engine ? engine.position : 0;
  const p = state.perf.bars ? placeAt(state.perf, pos) : JSON.parse(sw.position(pos));   // older build: ask Python
  lastPos = { pos, bar: p.bar, beat: p.beat };
  placePlayhead(p.bar, p.beat);
  checkLost(pos, p.bar);
  const total = state.perf.total_beats, tempo = state.tempo || 120;
  $("time").textContent = `${fmt(pos * 60 / tempo)} / ${fmt(total * 60 / tempo)}`;
  if (!progressHeld && total) setRange($("progress"), Math.round(1000 * pos / total));
}

// ---------------------------------------------------------------- diagnostics
// While the band plays past the count-in, some bar is always being played. If the place is lost there, the readout
// opens by itself with the numbers behind it (tap the time to open or close it any time), for a screenshot.
let lastPos = { pos: 0, bar: null, beat: 0 }, lastError = "", lostShown = false;
function checkLost(pos, bar) {
  if (lostShown || !engine || !engine.playing || bar !== null && bar !== undefined) return;
  const perf = state.perf;
  if (pos > perf.loop_start + 1 && pos < perf.total_beats - perf.bpb - 1) {
    lostShown = true;
    $("diag").dataset.lost = "1";
    $("diag").classList.remove("hidden");
  }
}

function diagText() {
  const f = (v, d = 3) => (typeof v === "number" ? v.toFixed(d) : String(v));
  const c = audio && audio.ctx, e = engine;
  let ts = "";
  try { const t = c && c.getOutputTimestamp && c.getOutputTimestamp(); if (t) ts = `${f(t.contextTime)} / ${f(t.performanceTime, 0)}`; } catch (x) { ts = String(x); }
  return [
    $("diag").dataset.lost ? "LOST THE PLACE (please screenshot)" : "Diagnostics (tap the time to close)",
    `version ${VERSION}`,
    e ? `playing ${e.playing} · position ${f(e.position)} · heard ${f(e.heardPosition)} · tempo ${e.tempo}` : "no engine",
    e ? `anchor ${f(e._anchorBeat)} @ ${f(e._anchorTime)} · floor ${f(e._heardFloor)} · next slot ${e._nextSlot} · queue ${e._queue.length}` : "",
    c ? `audio ${c.state} · time ${f(c.currentTime)} · latency ${f(audio._lat)} · out ${f(c.outputLatency)} · base ${f(c.baseLatency)}` : "no audio",
    `output stamp ${ts} · now ${f(performance.now(), 0)}`,
    state && state.perf ? `song beats ${state.perf.total_beats} · loop ${state.perf.loop_start} · bar ${state.perf.bpb} beats` : "",
    `last place: pos ${f(lastPos.pos)} → bar ${lastPos.bar} beat ${f(lastPos.beat, 2)} · shown bar ${lastBar}`,
    `sheet ${sheet ? Object.keys(sheet.bars).length + " bars, w " + f(sheet.w, 0) : "none"} · host ${$("svg-host").clientWidth}px · follow line ${followLine} · glide ${!!glide}`,
    `marks: ${$("hilite") ? $("hilite").className : "missing"} / ${$("playhead") ? $("playhead").className : "missing"} · errors ${displayErrors} ${lastError}`,
  ].filter(Boolean).join(String.fromCharCode(10));
}

// an error while drawing the position must never stop the display for good: it is logged (once on screen, so it can
// be reported) and the next frame simply tries again
let displayErrors = 0;
function displayError(e) {
  displayErrors++;
  lastError = e && e.message ? e.message : String(e);
  console.error("Swingset display:", e);
  if (displayErrors === 1) toast(`Display problem (please report): ${e && e.message ? e.message : e}`, "", 8000);
}

function frame() {
  requestAnimationFrame(frame);
  if (!engine || !state) return;
  const now = performance.now();
  if (engine.finished) { engine.finished = false; syncPlay(); }
  if (engine.playing || now - lastLabel > 250) {
    if (now - lastLabel > 33) {
      lastLabel = now;
      try { updatePosition(engine.heardPosition); } catch (e) { displayError(e); }
    }
  }
  const dg = $("diag");
  if (dg && !dg.classList.contains("hidden")) { try { dg.textContent = diagText(); } catch (x) { dg.textContent = String(x); } }
  const lv = engine.decayLevels(0.9);
  for (const t of TRACKS) {
    const m = document.querySelector(`#strip-${t} .meter div`);
    if (m) m.style.width = `${Math.min(100, lv[t] * 120)}%`;
  }
}
let progressHeld = false;

// ---------------------------------------------------------------- controls
function buildControls() {
  const style = $("style");
  for (const [k, v] of Object.entries(cat.styles)) style.add(new Option(v, k));
  style.onchange = () => change({ style: style.value }, { rearranged: true });
  const tempo = $("tempo");
  tempo.oninput = () => {
    setRange(tempo, Number(tempo.value));
    $("tempo-num").value = tempo.value;
    change({ tempo: Number(tempo.value) });
  };
  const num = $("tempo-num");
  num.onchange = () => {                          // typed: take it on Return / leaving the box, kept in 40–240
    const v = Math.round(Number(num.value));
    if (!num.value || !Number.isFinite(v)) { num.value = state.tempo; return; }
    const t = Math.max(Number(tempo.min), Math.min(Number(tempo.max), v));
    num.value = t;
    setRange(tempo, t);
    if (t !== state.tempo) change({ tempo: t });
  };
  num.onkeydown = (e) => { if (e.key === "Enter") num.blur(); };
  for (const b of document.querySelectorAll("[data-step]")) {
    b.onclick = () => {
      const [k, d] = b.dataset.step.split(":");
      if (k === "transpose") {
        const v = Math.max(-11, Math.min(11, state.transpose + Number(d)));
        change({ transpose: v }, { rearranged: true, reengrave: true });
        $("transpose-out").textContent = v > 0 ? `+${v}` : `${v}`;
        $("key-label").textContent = state.key_label;
      } else {
        const v = Math.max(1, Math.min(12, state.choruses + Number(d)));
        change({ choruses: v }, { rearranged: true });
        $("choruses-out").textContent = v;
      }
    };
  }
  $("melody-mode").onchange = (e) => change({ melody_mode: e.target.value }, { rearranged: true });
  $("count-in").onchange = (e) => change({ count_in: e.target.checked }, { rearranged: true });
  $("wake").checked = prefs.wake;
  $("wake").onchange = (e) => { prefs.wake = e.target.checked; settings.set("prefs", prefs); if (engine) engine.wakeClick = prefs.wake; };
  $("loop").onchange = (e) => { change({ loop: e.target.checked }); syncLoopBars(); };
  for (const [id, key] of [["loop-from", "loop_from"], ["loop-to", "loop_to"]]) {
    $(id).onchange = (e) => {
      const n = state.bars, v = Math.max(1, Math.min(n, Math.round(Number(e.target.value) || 1)));
      const from = key === "loop_from" ? v : (state.loop_from || 1), to = key === "loop_to" ? v : (state.loop_to || n);
      // From after To swaps them, so the fields always read in order
      change({ loop_from: Math.min(from, to), loop_to: Math.max(from, to) });
      $("loop-from").blur(); $("loop-to").blur();
      syncLoopBars();
    };
  }

  // mixer
  const mixer = $("mixer");
  for (const t of [...TRACKS, "master"]) {
    const div = document.createElement("div");
    div.className = "strip" + (t === "master" ? " master" : "");
    div.id = `strip-${t}`;
    div.style.setProperty("--fill", COLORS[t] || "#ece8df");
    div.innerHTML = `<span class="name">${LABELS[t] || "Master"}</span><input type="range" min="0" max="100" id="vol-${t}"><button class="mute" id="mute-${t}" aria-pressed="false">Mute</button>${t === "master" ? "" : "<div class=\"meter\"><div></div></div>"}`;
    mixer.appendChild(div);
    const r = div.querySelector("input");
    r.style.setProperty("--fill", COLORS[t] || "#ece8df");
    r.oninput = () => {
      setRange(r, Number(r.value));
      if (t === "master") change({ master: r.value / 100 }); else change({ mix: { [t]: { volume: r.value / 100 } } });
      pushMix();
    };
    r.ondblclick = () => { const d = { melody: 70, piano: 75, bass: 85, drums: 70, master: 85 }[t]; r.value = d; r.oninput(); };
    const m = div.querySelector(".mute");
    m.onclick = () => {
      const on = m.getAttribute("aria-pressed") !== "true";
      m.setAttribute("aria-pressed", String(on));
      if (t === "master") change({ master_mute: on }); else change({ mix: { [t]: { mute: on } } });
      pushMix();
    };
  }

  // top bar
  $("numerals").checked = prefs.numerals;
  $("lyrics").checked = prefs.lyrics;
  $("numerals").onchange = (e) => { prefs.numerals = e.target.checked; settings.set("prefs", prefs); engrave(); };
  $("lyrics").onchange = (e) => { prefs.lyrics = e.target.checked; settings.set("prefs", prefs); engrave(); };
  const panelBtn = $("panel-btn"), panel = $("panel");
  const narrow = () => window.matchMedia("(max-width: 900px)").matches;
  syncPanel = () => {
    panel.classList.toggle("closed", !prefs.panel);
    panelBtn.setAttribute("aria-pressed", String(narrow() ? panel.classList.contains("open") : prefs.panel));
  };
  panelBtn.onclick = () => {
    if (narrow()) panel.classList.toggle("open");
    else { prefs.panel = !prefs.panel; settings.set("prefs", prefs); setTimeout(engrave, 50); }
    syncPanel();
  };
  $("sheet-scroll").addEventListener("pointerdown", () => { if (narrow() && panel.classList.contains("open")) { panel.classList.remove("open"); syncPanel(); } });
  watchUserScroll();
  $("time").addEventListener("click", () => {
    const dg = $("diag");
    if (dg.classList.contains("hidden")) dg.classList.remove("hidden");
    else { dg.classList.add("hidden"); delete dg.dataset.lost; }
  });
  syncPanel();
  $("to-library").onclick = () => { show("library"); renderLibrary(); };
  $("lib-back").onclick = () => show("song");
  $("band-btn").onclick = openBand;
  const help = (topic) => openHelp(cat, topic, (a) => { if (a === "tour") startTour(); });
  $("help-btn").onclick = () => help();
  $("help-btn-lib").onclick = () => help();
  $("empty-help").onclick = () => help("Your song library");
  $("empty-tour").onclick = () => startTour();
  $("band-close").onclick = () => $("band").classList.add("hidden");
  $("band").onclick = (e) => { if (e.target.id === "band") $("band").classList.add("hidden"); };

  // transport
  $("play").onclick = playPause;
  $("stop").onclick = () => { if (engine) { engine.stop(); syncPlay(); updatePosition(0); } };
  $("to-start").onclick = () => { if (engine) engine.seek(0); else pendingSeek = 0; updatePosition(0); };
  const prog = $("progress");
  prog.addEventListener("pointerdown", () => { progressHeld = true; });
  prog.addEventListener("pointerup", () => { progressHeld = false; });
  prog.oninput = () => {
    setRange(prog, Number(prog.value));
    const b = state.perf.total_beats * prog.value / 1000;
    if (engine) engine.seek(b); else pendingSeek = b;
    updatePosition(b);
  };
  $("sheet").addEventListener("click", sheetTap);
  watchLongPress();

  // library
  $("search").oninput = renderLibrary;
  $("fav-filter").onclick = (e) => {
    const b = e.currentTarget;
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    renderLibrary();
  };
  $("export-btn").onclick = exportLibrary;
  $("import-input").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) importFiles(f); };

  document.addEventListener("keydown", (e) => {
    if (tour || !$("help").classList.contains("hidden")) return;
    if ($("song").classList.contains("hidden") || e.target.tagName === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox") return;
    if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); playPause(); }
  });
  let rt = 0;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (state && !$("song").classList.contains("hidden")) engrave(); syncPanel(); }, 250); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && engine && engine.playing) keepAwake(true); });
}

// ---------------------------------------------------------------- the welcome tour
const narrowScreen = () => window.matchMedia("(max-width: 900px)").matches;

/** Show or hide the settings panel for the tour (it slides in on narrow screens). */
function tourPanel(open) {
  const panel = $("panel");
  if (narrowScreen()) {
    panel.classList.toggle("open", open);
    return new Promise((r) => setTimeout(r, open ? 260 : 0));
  }
  const was = panel.classList.contains("closed");
  panel.classList.toggle("closed", !(open || prefs.panel));
  if (was !== panel.classList.contains("closed")) return engrave();
}

async function tourSong() {
  if (!state) await openDemo();
  if ($("song").classList.contains("hidden")) show("song");
}

async function tourLibrary() {
  await tourPanel(false);
  show("library");
  renderLibrary();
}

function startTour() {
  if (tour || !cat) return;
  $("help").classList.add("hidden");
  $("band").classList.add("hidden");
  const onSong = async () => { await tourSong(); await tourPanel(false); };
  const inPanel = (el) => async () => { await tourSong(); await tourPanel(true); el.scrollIntoView({ block: "nearest" }); };
  const field = (id) => $(id).closest(".field") || $(id);
  const steps = [
    { title: "Welcome to Swingset", next: "Show me around",
      text: "Your rhythm section, ready when you are. This quick tour shows you around. It takes about a minute." +
        (library.length ? "" : "<br><br>Your library is empty, so Swingset will open a short demo blues to show you around."),
      before: () => tourPanel(false) },
    { title: "Bring in your songs",
      text: "Tap <b>Import…</b> and choose your Swingset songs (.swing files, or a .zip of them) from Files, iCloud Drive or OneDrive. They're kept on this device, and nothing is uploaded.",
      target: () => [$("import-btn")], before: tourLibrary },
    { title: "Your library",
      text: "Search by title, composer, style or year as you type. <b>★</b> shows only your favorites. Tap a song to open it.",
      target: () => [$("search"), $("fav-filter")], before: tourLibrary },
    { title: "The lead sheet",
      text: "Your chart, lettered like a Real Book. The bar being played lights up and the page follows along.<br><br><b>Tap any bar</b> to start the band from there.",
      target: () => [$("page")], before: onSong },
    { title: "Play",
      text: "The big button plays and pauses, <b>■</b> stops and <b>⏮</b> goes back to the start.<br><br>The band improvises live, so <b>every play is a new take</b>: new bass lines, new voicings, new fills.",
      target: () => [$("to-start"), $("play"), $("stop")], before: onSong },
    { title: "Where you are",
      text: "The slider and the time show how far through the song you are. Drag the slider to move around; the tempo is in the settings.",
      target: () => [$("progress"), $("time")], before: onSong },
    { title: "Settings",
      text: "<b>⚙︎</b> shows and hides the arrangement and the mixer. Everything you set is saved with the song.",
      target: () => [$("panel-btn")], before: onSong },
    { title: "Style and tempo",
      text: "Seven feels: medium and up-tempo swing, bebop, ballad with brushes, bossa nova, jazz waltz and straight eighths. Change the tempo while the band plays: the swing feel adjusts to it, as real players do.",
      target: () => [field("style"), field("tempo")], before: inPanel($("style")) },
    { title: "Key and choruses",
      text: "<b>Transpose</b> the whole song, lead sheet included, to practise in any key. <b>Choruses</b> sets how many times round the form before the band takes the ending.",
      target: () => [$("transpose-out").closest(".two")], before: inPanel($("transpose-out")) },
    { title: "Melody, count-in and loop",
      text: "Hear the melody in the first and last chorus, which leaves the middle choruses for your solo, or in every chorus. Add a two-bar count-in, or loop the form to keep practising.",
      target: () => [field("melody-mode"), $("count-in").closest(".checks")], before: inPanel($("loop")) },
    { title: "The mixer",
      text: "Set the level of each part. <b>Mute the piano</b> to comp the chords yourself, or mute the melody to play the head.",
      target: () => [$("mixer")], before: inPanel($("mixer")) },
    { title: "Analysis",
      text: "Shows each chord's function in the key under the staff (ii7, V7, V7/ii, subV7 …), with a note wherever the tune changes key. A good way to learn how a tune is put together. Untick it for a plain chart.",
      target: () => [$("numerals").closest(".toggle")], before: onSong },
    { title: "The Band",
      text: "Choose who's playing, from Straight Larry to Bill Evans, Ray Brown and Philly Joe Jones, and the sound of each instrument. Switch while the band plays: the new player sits in on the next bar.",
      target: () => [$("band-btn")], before: onSong },
    { title: "Back to the library",
      text: "<b>‹ Library</b> takes you back to your songs.",
      target: () => [$("to-library")], before: onSong },
    { title: "Help",
      text: "Everything is explained in <b>Help</b>: how to get your songs onto your iPad, the styles, the analysis, the players. You can take this tour again from there any time.",
      target: () => [$("help-btn")], before: onSong },
    { title: "You're ready to play",
      text: "Tip: in Safari, <b>Share ▸ Add to Home Screen</b> puts Swingset on your Home Screen like an app, and it works offline.<br><br>Count off and have fun.",
      next: "Done", before: onSong,
      extra: [["▶ Play", () => { tour && tour.end("done"); playPause(); }]] },
  ];
  tour = new Tour(steps, (outcome) => {
    tour = null;
    if (outcome === "done" || outcome === "never") settings.set("tourSeen", true);
    if (narrowScreen()) $("panel").classList.remove("open"); else tourPanel(false);
    syncPanel();
  });
  tour.start();
}

// ---------------------------------------------------------------- the band
function openBand() {
  const body = $("band-body");
  body.textContent = "";
  const parts = [
    ["melody", null, ["melody"]],
    ["piano", "piano", ["piano"]],
    ["bass", "bass", ["bass"]],
    ["drums", "drums", ["drums", "brushes"]],
  ];
  for (const [part, playerKey, kinds] of parts) {
    const sec = document.createElement("div");
    sec.className = "band-part";
    sec.innerHTML = `<h4 style="color:${COLORS[part]}">${LABELS[part]}</h4><div class="two"></div>`;
    const grid = sec.querySelector(".two");
    if (playerKey) {
      const f = document.createElement("label");
      f.className = "field";
      f.textContent = "Who's playing";
      const sel = document.createElement("select");
      for (const p of cat.players[playerKey]) sel.add(new Option(p.name, p.id));
      sel.value = state.players[playerKey] || cat.default_players[playerKey];
      const blurb = document.createElement("p");
      blurb.className = "blurb";
      const setBlurb = () => { blurb.textContent = (cat.players[playerKey].find((p) => p.id === sel.value) || {}).blurb || ""; };
      setBlurb();
      sel.onchange = () => { setBlurb(); change({ players: { [playerKey]: sel.value } }, { rearranged: true }); };
      f.append(sel, blurb);
      if (part === "drums") {
        const left = document.createElement("div");
        left.append(f, cymbalSlider());
        grid.appendChild(left);
      } else grid.appendChild(f);
    } else {
      const f = document.createElement("div");
      f.className = "field";
      f.innerHTML = `<span>The melody is always played as written.</span>`;
      grid.appendChild(f);
    }
    const sounds = document.createElement("div");
    for (const kind of kinds) {
      const f = document.createElement("label");
      f.className = "field";
      f.textContent = kinds.length > 1 || kind !== part ? KIND_LABELS[kind] : "Sound";
      const sel = document.createElement("select");
      for (const s of cat.sounds[kind]) sel.add(new Option(`${s.label}  ·  ${s.library}`, s.id));
      sel.value = state.sounds[kind];
      sel.onchange = () => { change({ sounds: { [kind]: sel.value } }); applySounds(false); preview(kind, sel.value); };
      const hear = document.createElement("button");
      hear.className = "btn preview";
      hear.textContent = "▶ Hear it";
      hear.onclick = (e) => { e.preventDefault(); preview(kind, sel.value); };
      f.append(sel, hear);
      sounds.appendChild(f);
    }
    grid.appendChild(sounds);
    body.appendChild(sec);
  }
  $("band").classList.remove("hidden");
}

/** The ride, crashes and hi-hat together, next to the rest of the drums: one setting for every song, on this device. */
function cymbalSlider() {
  const f = document.createElement("label");
  f.className = "field cymbals";
  f.innerHTML = `<span class="cymbals-head">Cymbals<output id="cymbals-out"></output></span><input type="range" id="cymbals" min="0" max="100" step="1" aria-label="Cymbal volume">`;
  const r = f.querySelector("input"), out = f.querySelector("output");
  r.style.setProperty("--fill", COLORS.drums);
  const show = () => { setRange(r, prefs.cymbals); out.textContent = `${prefs.cymbals}%`; };
  show();
  r.oninput = () => {
    prefs.cymbals = Number(r.value);
    show();
    if (engine) engine.setCymbals(prefs.cymbals / 100);
  };
  r.onchange = () => settings.set("prefs", prefs);
  return f;
}

/** A short phrase in a sound, on spare channels (audio/__init__.py Engine.preview). */
async function preview(kind, sid) {
  if (!(await ensureAudio())) return;
  const drums = kind === "drums" || kind === "brushes";
  const ch = drums ? 14 : 13, cymCh = 15;
  let notes;
  if (drums) {
    notes = [[0, .5, 51, 80], [1, .5, 51, 90], [1, .3, 44, 70], [1.66, .3, 51, 70], [2, .5, 51, 80], [3, .5, 51, 92], [3, .3, 44, 70],
      [3.66, .3, 51, 72], [0, .3, 36, 60], [2.66, .3, 38, 50], [4, .5, 51, 85], [5, .5, 51, 92], [5, .3, 44, 70], [5.66, .3, 51, 70],
      [6, .5, 51, 82], [6.66, .25, 38, 70], [7, .25, 38, 80], [7.33, .25, 38, 90], [7.66, .25, 38, 100], [8, 2, 49, 100], [8, .5, 36, 100]];
    if (kind === "brushes") notes = [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k, 1, 40, 60]), ...[1, 3, 5, 7].map((k) => [k, .3, 38, 70]), ...[1, 3, 5, 7].map((k) => [k, .3, 44, 55])];
  } else if (kind === "bass") {
    notes = [38, 41, 45, 48, 43, 47, 50, 44, 36].map((p, i) => [i, .9, p, 95]);
    notes[8] = [8, 2.5, 36, 100];
  } else if (kind === "piano") {
    notes = [...[53, 57, 60, 64].map((p) => [0, 1.8, p, 70]), ...[53, 57, 59, 64].map((p) => [2, 1.8, p, 70]),
      ...[52, 55, 57, 62].map((p) => [4, 3.5, p, 74]), [4, 3.5, 36, 70], [0, 3.5, 38, 70], ...[64, 67, 71, 74].map((p) => [7.5, .4, p, 80])];
  } else {
    notes = [[0, .5, 74], [.66, .34, 72], [1, .5, 71], [1.66, .34, 69], [2, 1, 67], [3, .5, 64], [3.66, .34, 66], [4, 2, 67],
      [6, .5, 71], [6.66, .34, 74], [7, 2, 79]].map(([t, d, p]) => [t, d, p, 92]);
  }
  const s = JSON.parse(sw.sound_settings(kind, sid));
  const sink = audio.sink();
  const c = engine.curves;
  const vt = drums ? "drums" : kind;
  const vol = Math.max(0.3, (state.mix[vt] || { volume: .8 }).volume);
  for (const k of drums ? [ch, cymCh] : [ch]) {
    sink.cc(k, 120, 0, 0);
    engine.setChannelSound(k, s);
    sink.cc(k, 7, engine.faderCC(k === cymCh ? vol * prefs.cymbals / 100 : vol), 0);
  }
  const t0 = audio.now() + 0.08, spb = 60 / 132;
  for (const [t, d, p, v] of notes) {
    const k = drums && cat.cymbals.notes.includes(p) ? cymCh : ch;
    sink.noteOn(k, p, c.velocity(v), t0 + t * spb);
    sink.noteOff(k, p, t0 + (t + d) * spb);
  }
}

boot().catch((e) => { window.swingsetBoot.fail(e); throw e; });
