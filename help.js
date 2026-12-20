// Swingset Help for the web app, and the welcome tour (the twins of swingset/ui/help.py and swingset/ui/tour.py,
// written for touch and for what the web version does).
const $ = (id) => document.getElementById(id);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function players(cat, part) {
  return `<ul class="players">${(cat.players[part] || []).map((p) => `<li><b>${esc(p.name)}</b>: ${esc(p.blurb)}</li>`).join("")}</ul>`;
}

/** [title, html] for every topic, in reading order. */
export function topics(cat) {
  return [
    ["Welcome to Swingset", `
<p class="lead">Swingset is a rhythm section for practising jazz. Pick a tune and a band of drums, bass and piano
plays it with you, with a vibraphone on the melody if you want one. It reads along on a Real Book–style chart as
it plays.</p>
<h3>Three steps to playing</h3>
<ol>
<li><b>Bring in your songs.</b> Tap <b>Import…</b> in the library and choose your Swingset songs (see
<a data-topic="Your song library">Your song library</a>).</li>
<li><b>Open a song</b> and pick a style and tempo in the <b>⚙︎</b> panel.</li>
<li><b>Tap the play button</b> and play along.</li>
</ol>
<p>The band improvises. Nothing is pre-recorded, so every time you press play you hear a new take, with the bass,
piano and drums reacting to the form, the melody and each other.</p>
<p class="tip">New here? <a data-action="tour">Take the welcome tour</a>. It takes about a minute and points out
each part of the screen.</p>`],

    ["Your song library", `
<p>The library is your shelf of tunes. Your songs are kept <b>on this device</b>, inside this browser (or the
Swingset icon on your Home Screen). Nothing is uploaded anywhere.</p>
<h3>Bringing songs in</h3>
<p>Tap <b>Import…</b> and choose one or more <b>.swing</b> songs, or a <b>.zip</b> holding many of them (such as
<i>Swingset-Library.zip</i>), from Files, iCloud Drive, OneDrive or Downloads. Songs already in your library are
skipped, so importing the same zip again only adds what's new.</p>
<p>Your songs come from Swingset on your computer, where each song in the library is a .swing file:</p>
<ul>
<li><b>Windows:</b> <span class="mono">%APPDATA%\\Swingset\\Library</span> (paste it into the File Explorer address bar)</li>
<li><b>Mac:</b> <span class="mono">~/Library/Application Support/Swingset/Library</span> (Finder ▸ Go ▸ Go to Folder…)</li>
</ul>
<p>Zip that folder, put the zip somewhere your iPad or phone can reach (iCloud Drive, OneDrive, AirDrop, email),
and import it here.</p>
<h3>Saving your library</h3>
<p>Tap <b>Export…</b> to save every song, with your chord changes, settings and favorites, in one file:
<i>Swingset-Library.zip</i>. On an iPad or iPhone the share sheet opens: choose <b>Save to Files</b> (iCloud Drive,
OneDrive, On My iPad) or AirDrop. In other browsers the zip is downloaded. Export after you've made changes, and
keep the zip somewhere safe.</p>
<p>The zip holds ordinary .swing files: Import… reads it back on any device, and on a computer you can unzip it
into the Swingset library folder above (that replaces the songs of the same name there).</p>
<h3>Finding songs</h3>
<ul>
<li><b>Search</b> by title, composer, year, style or tag as you type. Accents and apostrophes don't matter:
"prevert" finds Prévert.</li>
<li><b>★</b> shows only your favorites (the songs starred in Swingset on your computer).</li>
<li>Tap a song to open it. <b>‹ Library</b> takes you back, and <b>Back to song</b> returns to it.</li>
</ul>
<p class="tip">Your settings for each song (style, tempo, key, mix, players) are saved as you change them.</p>`],

    ["The lead sheet", `
<p>The chart is drawn like a page from a Real Book: hand-lettered chord symbols above the staff, rehearsal marks,
repeats and endings.</p>
<ul>
<li><b>Following along</b>: the bar being played is highlighted, a marker shows the beat, and the page scrolls with
the music.</li>
<li><b>Tap any bar</b> to start playing from there, even while the band is playing.</li>
<li><b>Hold a chord symbol</b> (half a second), or double-click it with a mouse, to change it: type the new name, such as Bb7, Ebmaj7, F-7 or G7b9, in the key on the screen. Handy for fixing a mistake in a converted chart; the band plays the new chord at once, and it is saved with the song on this device.</li>
<li><b>Bigger music</b>: turn the iPad sideways, or hide the ⚙︎ panel, and the chart grows to fill the space.</li>
<li><b>Chord symbols</b> follow Real Book conventions: <span class="mono">-</span> for minor,
<span class="mono">maj7</span>, <span class="mono">ø</span> for half-diminished and <span class="mono">°</span> for
diminished.</li>
<li>Songs without a melody are shown with <b>slash notation</b>, one slash per beat.</li>
<li><b>Transposing</b> redraws the chart in the new key.</li>
<li><b>Lyrics</b> in the top bar prints the words under the melody, for songs that have them.</li>
</ul>
<p>Turn on <a data-topic="Roman numerals and key changes">Analysis</a> in the top bar to see what each chord is
doing in the key.</p>`],

    ["Playing and practising", `
<p>The transport bar along the bottom shows how far through the song you are, and the time. On the lead sheet the
bar being played lights up, and the line being played stays in the middle of the screen.</p>
<ul>
<li>The big <b>play button</b> plays and pauses. <b>■</b> stops and goes back to the top, <b>⏮</b> goes back to
the start.</li>
<li><b>Drag the slider</b> or <b>tap a bar</b> on the lead sheet to jump around.</li>
<li>Change the <b>Tempo</b> in the settings (<b>⚙︎</b>), even while the band plays.</li>
<li>With a keyboard attached, <b>Space</b> or <b>Return</b> plays and pauses.</li>
<li>The screen stays awake while the band plays.</li>
</ul>
<h3>A live band</h3>
<p>Swingset makes up the accompaniment bar by bar while it plays, a moment ahead of what you hear. Every
play-through, every jump and every pass of a loop is a <b>new take</b>. The bassist walks different lines, the
pianist voices and places chords differently, and the drummer varies the ride pattern and fills.</p>
<p>The band also follows the shape of the performance. It plays lighter on the head, builds through the solo
choruses, sets up new sections with fills, and leaves space when the melody is busy.</p>
<h3>Ways to practise</h3>
<ul>
<li><b>Comp it yourself</b>: mute the piano and play the chords with the bass and drums.</li>
<li><b>Learn the head</b>: keep the melody on to hear the tune, then mute it and play it yourself.</li>
<li><b>Solo over the changes</b>: with Melody plays on <i>First and last chorus</i> (the usual setting), add
choruses, and the middle choruses are yours.</li>
<li><b>Work up the tempo</b>: start slow and move the <b>Tempo</b> slider up while the band plays (up to 240), or type the tempo in the box under it.</li>
<li><b>All twelve keys</b>: transpose a semitone at a time.</li>
</ul>`],

    ["Arrangement settings", `
<p>The <b>⚙︎</b> button in the top bar shows and hides the panel of settings. They're saved with the song.</p>
<dl>
<dt>Style</dt><dd>The feel: see <a data-topic="Styles">Styles</a>.</dd>
<dt>Tempo</dt><dd>40–240 beats per minute: drag the slider, or type a number in the box under it. Changes take effect while playing. The swing feel adjusts with tempo:
deeper at slow tempos, straighter when it's fast, as real players do.</dd>
<dt>Transpose</dt><dd>Moves the whole song up or down by semitones. The new key is shown underneath, and the lead
sheet, band and melody all follow.</dd>
<dt>Choruses</dt><dd>How many times the band plays the form before the ending.</dd>
<dt>Melody plays</dt><dd><i>First and last chorus</i> (the usual setting): the melody on the head in and out,
leaving the choruses in between for soloing. Or <i>Every chorus</i>.</dd>
<dt>Two-bar count-in</dt><dd>The drummer counts you in before the first bar.</dd>
<dt>Wake-up click (Bluetooth)</dt><dd>Plays one soft click a second and a half before the band starts from the top.
Bluetooth speakers fall asleep when it's quiet and miss the first sound: this wakes them, so you hear the whole
count-in. It's one setting for every song, on this device.</dd>
<dt>Loop</dt><dd>Plays round and round, so you can work on a tune without stopping. <b>From bar</b> and <b>to bar</b> pick the bars to loop (in the first chorus), for drilling a tricky passage; from 1 to the last bar loops the whole song, every chorus. Tapping a bar still jumps there. Loop is for this session only: it isn't saved, and every song opens with Loop off.</dd>
</dl>`],

    ["Styles", `
<dl>
<dt>Medium swing</dt><dd>The classic small-group feel. The bass walks in four (often in two on the first part of
the head), the piano comps around the melody, and the drums keep the ride cymbal with the hi-hat on 2 and 4.</dd>
<dt>Up-tempo swing</dt><dd>For fast tempos: a driving walking bass, sparer comping and the ride cymbal leading the
band.</dd>
<dt>Bebop</dt><dd>A 1940s small-group rhythm section, the Charlie Parker sound: time on the ride with a firm hi-hat
on 2 and 4, "bombs" on the bass drum, short punchy piano shells in the manner of Bud Powell, and a bass walking in
four from the first bar.</dd>
<dt>Ballad</dt><dd>Brushes, a spacious bass in two that starts walking as the solos build, and fuller, sustained
piano voicings. The swing is deep and relaxed.</dd>
<dt>Bossa nova</dt><dd>Straight eighths, a root–fifth bass, syncopated piano and a cross-stick clave pattern.</dd>
<dt>Jazz waltz</dt><dd>For songs in 3/4: bass on the downbeats, comping that floats across the bar, and a waltz
ride pattern.</dd>
<dt>Straight eighths</dt><dd>An even-eighths groove for jazz-rock and pop-flavoured tunes.</dd>
</dl>
<p class="tip">Songs start in the style they were saved with, and songs in 3/4 play as a jazz waltz. Change it at
any time.</p>`],

    ["Roman numerals and key changes", `
<p>With <b>Analysis</b> ticked in the top bar, each chord's <b>function</b> appears in brackets under the staff.
You can then see what the harmony is doing, not just what the chords are, which is how jazz musicians learn tunes
and recognise patterns between them.</p>
<h3>Reading the numerals</h3>
<ul>
<li>The numeral is the chord's <b>scale degree</b> in the key: I is the home chord, V is the dominant, and so on.</li>
<li><b>Upper case</b> means a major or dominant chord (I, IV, V7). <b>Lower case</b> means a minor,
half-diminished or diminished chord (ii7, iiø7, vii°7).</li>
<li>Degrees outside the scale get a flat or sharp: ♭VII7, ♭VImaj7, ♯iv°7.</li>
<li><b>V7/ii</b> is a <i>secondary dominant</i>: the V7 of the ii chord, borrowed to lead strongly to a chord other
than I. The minor chord in front of it is shown as ii7/ii.</li>
<li><b>subV7</b> is a <i>tritone substitute</i>: a dominant a half step above its target, standing in for the V7 a
tritone away. Example: D♭7 → Cmaj7.</li>
<li>In a blues, the I7 and IV7 chords keep their plain names.</li>
</ul>
<h3>Key changes</h3>
<p>When a tune settles in a new key, a note such as <i>Key: E♭</i> appears above the staff, and the chords from
there on are numbered in the new key until the tune moves again or comes home. Shorter visits stay in the home key
and are shown as secondary dominants.</p>
<p>Try it on tunes such as <i>All the Things You Are</i>, <i>Cherokee</i> or <i>Tune Up</i>, which move through
several keys.</p>
<p class="tip">Analysis is part science, part judgement. Musicians sometimes disagree about how to label a passage,
and so may you.</p>`],

    ["The mixer", `
<p>The mixer, at the bottom of the ⚙︎ panel, has a fader for each part of the band (melody, piano, bass and drums)
plus a master fader. The thin bar under each fader shows that part playing.</p>
<ul>
<li><b>Drag a fader</b> to set its level.</li>
<li><b>Mute</b> silences a part, for example to play the piano part yourself.</li>
<li>The mix is saved with the song.</li>
<li>If only the cymbals are too loud, turn down <b>Cymbals</b> in The Band instead of the drums.</li>
</ul>`],

    ["The Band", `
<p><b>The Band</b> in the top bar chooses who plays and how they sound. Changes are heard straight away, even while
the band plays: a new player sits in on the next bar. <b>▶ Hear it</b> plays a short preview of a sound.</p>
<h3>Who's playing</h3>
<h4>Piano</h4>${players(cat, "piano")}
<h4>Bass</h4>${players(cat, "bass")}
<h4>Drums</h4>${players(cat, "drums")}
<p><b>Cymbals</b>, under the drummer, sets how loud the ride, crashes and hi-hat are next to the snare, toms and bass
drum. It stays set for every song on this device.</p>
<p>The melody is always played as written.</p>
<h3>Sounds</h3>
<p>Each part can use an instrument from the two sound libraries built in (MuseScore General and GeneralUser GS),
with its own drum kit and a brush kit for ballads. Swingset matches the levels of different instruments, so
switching sounds doesn't upset your mix.</p>
<p>The band listens to itself as it goes: it builds over a few bars, peaks, cools back down and digs in for the
last chorus, a little differently every time, and each player rides that energy in his own way.</p>`],

    ["On your iPad or iPhone", `
<h3>Put Swingset on your Home Screen</h3>
<p>In Safari, tap the <b>Share</b> button, then <b>Add to Home Screen</b>. Swingset then opens full screen like an
app, with its own icon.</p>
<h3>Works offline</h3>
<p>Swingset keeps a complete copy of itself on this device and starts from it, so it opens quickly and works
without a connection. The first time you press play it downloads its sounds (about 70 MB, once); after that
everything works offline, songs and all.</p>
<h3>Updates</h3>
<p>When you're online, Swingset quietly checks for a new version and downloads it in the background. When it is
complete, a note says <b>A new version of Swingset is ready</b>: tap <b>Update</b> to switch (your song is saved
first), or <b>Later</b> to keep playing; the new version is then used the next time Swingset starts. An update
is only used once every file of it has arrived, so a dropped connection never leaves Swingset half updated.</p>
<h3>Keep your library safe</h3>
<p>Your songs live in this browser on this device. Clearing Safari's website data, or using a private window,
removes them, so tap <b>Export…</b> in the library now and then and keep the zip on iCloud Drive or OneDrive;
you can import it again any time.</p>
<h3>Swingset on your computer</h3>
<p>The desktop app does a few more things: it reads PDF lead sheets and Band-in-a-Box songs, prints and exports the
chart and the band, and takes extra sounds such as a concert grand. Songs you save there come here as .swing
files.</p>`],

    ["Troubleshooting", `
<dl>
<dt>I can't hear anything</dt><dd>Turn up the volume and check the master fader and the Mute buttons. The first
time, wait for the sounds to finish downloading (a note at the top shows how far along it is). On an iPhone, if
it's still silent, flip the Ring/Silent switch and try again.</dd>
<dt>The first click of the count-in is missing</dt><dd>A Bluetooth speaker may be waking up. Turn on <b>Wake-up click
(Bluetooth)</b> in the <b>⚙︎</b> settings.</dd>
<dt>The sound stopped when I switched apps</dt><dd>Tap play again. iPadOS pauses web audio in the background.</dd>
<dt>A file won't import</dt><dd>The web version reads Swingset songs (.swing) and zips of them. PDFs and
Band-in-a-Box songs need Swingset on your computer: open them there, save them to the library, and bring the .swing
files across.</dd>
<dt>My songs are gone</dt><dd>The browser's website data was cleared (or it was a private window). Import your zip
of songs again.</dd>
<dt>The Roman numerals look wrong</dt><dd>The analysis starts from the song's key. If a song has no key, Swingset
works it out from the chords, and this can occasionally choose the relative major or minor.</dd>
</dl>`],

    ["About Swingset", `
<p>Your rhythm section, ready when you are.</p>
<p><b>Version 1.2.6-c49d192-cd4cb2</b></p>
<p>Swingset updates itself when you're online: see <a data-topic="On your iPad or iPhone">On your iPad or iPhone</a>.</p>`],
  ];
}

// ---------------------------------------------------------------- the Help window
let built = false;

export function openHelp(cat, topic, onAction) {
  const list = topics(cat);
  const nav = $("help-topics"), page = $("help-page"), search = $("help-search");
  const showTopic = (title) => {
    const t = list.find((x) => x[0] === title) || list[0];
    page.innerHTML = `<h1>${esc(t[0])}</h1>${t[1]}`;
    page.scrollTop = 0;
    for (const li of nav.children) li.classList.toggle("on", li.dataset.title === t[0]);
    $("help").dataset.topic = t[0];
    if (window.matchMedia("(max-width: 640px)").matches) $("help").classList.add("reading");
  };
  const renderNav = () => {
    const q = search.value.trim().toLowerCase();
    nav.textContent = "";
    for (const [title, body] of list) {
      if (q && !(title + " " + body.replace(/<[^>]+>/g, " ")).toLowerCase().includes(q)) continue;
      const li = document.createElement("li");
      li.textContent = title;
      li.dataset.title = title;
      li.classList.toggle("on", $("help").dataset.topic === title);
      li.onclick = () => showTopic(title);
      nav.appendChild(li);
    }
  };
  if (!built) {
    built = true;
    $("help-close").onclick = () => $("help").classList.add("hidden");
    $("help").onclick = (e) => { if (e.target.id === "help") $("help").classList.add("hidden"); };
    $("help-back").onclick = () => $("help").classList.remove("reading");
    page.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (!a) return;
      e.preventDefault();
      if (a.dataset.topic) showTopic(a.dataset.topic);
      else if (a.dataset.action) { $("help").classList.add("hidden"); onAction(a.dataset.action); }
    });
  }
  search.oninput = renderNav;
  search.value = "";
  $("help").classList.remove("hidden", "reading");
  $("help").dataset.topic = "";
  renderNav();
  showTopic(topic || list[0][0]);
  if (topic && window.matchMedia("(max-width: 640px)").matches) $("help").classList.add("reading");
  else if (!topic) $("help").classList.remove("reading");
}

// ---------------------------------------------------------------- the welcome tour
/** steps: {title, text, target: () => [elements] | null, before: () => (void|Promise), next, extra: [[label, fn]]} */
export class Tour {
  constructor(steps, onEnd) {
    this.steps = steps;
    this.onEnd = onEnd;
    this.i = 0;
    this.root = $("tour");
    this.spot = $("tour-spot");
    this.bubble = $("tour-bubble");
    this.keys = (e) => {
      if (["ArrowRight", "Enter", " "].includes(e.key)) { e.preventDefault(); e.stopPropagation(); this.next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); this.back(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.end("skipped"); }
    };
    this.resize = () => this.place();
  }

  start() {
    $("tour-next").onclick = () => this.next();
    $("tour-back").onclick = () => this.back();
    $("tour-skip").onclick = () => this.end("skipped");
    $("tour-never").onclick = () => this.end("never");
    this.root.classList.remove("hidden");
    document.addEventListener("keydown", this.keys, true);
    window.addEventListener("resize", this.resize);
    this.show(0);
  }

  next() { if (this.i + 1 >= this.steps.length) this.end("done"); else this.show(this.i + 1); }
  back() { if (this.i > 0) this.show(this.i - 1); }

  end(outcome) {
    if (this.done) return;
    this.done = true;
    document.removeEventListener("keydown", this.keys, true);
    window.removeEventListener("resize", this.resize);
    this.root.classList.add("hidden");
    this.onEnd(outcome);
  }

  async show(i) {
    this.i = i;
    const s = this.steps[i], n = this.steps.length;
    if (s.before) await s.before();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));   // let the screen lay out
    $("tour-count").textContent = `${i + 1} OF ${n}`;
    $("tour-title").textContent = s.title;
    $("tour-text").innerHTML = s.text;
    $("tour-back").classList.toggle("hidden", i === 0);
    $("tour-next").textContent = s.next || (i + 1 < n ? "Next" : "Done");
    for (const id of ["tour-skip", "tour-never"]) $(id).classList.toggle("hidden", i + 1 >= n);
    const extras = $("tour-extras");
    extras.textContent = "";
    for (const [label, fn] of s.extra || []) {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = label;
      b.onclick = fn;
      extras.appendChild(b);
    }
    this.place();
  }

  rect() {
    const s = this.steps[this.i];
    const els = s.target ? s.target().filter((e) => e && e.getClientRects().length) : [];
    if (!els.length) return null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const e of els) {
      const q = e.getBoundingClientRect();
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
    const pad = 6, W = window.innerWidth, H = window.innerHeight;
    l = Math.max(4, l - pad); t = Math.max(4, t - pad); r = Math.min(W - 4, r + pad); b = Math.min(H - 4, b + pad);
    return { l, t, r, b, w: r - l, h: b - t };
  }

  place() {
    const r = this.rect(), sp = this.spot, bb = this.bubble;
    const W = window.innerWidth, H = window.innerHeight;
    if (!r) {
      Object.assign(sp.style, { left: `${W / 2}px`, top: `${H / 2}px`, width: "0px", height: "0px" });
      sp.classList.add("none");
    } else {
      sp.classList.remove("none");
      Object.assign(sp.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
    bb.style.left = "0px"; bb.style.top = "0px";
    const bw = bb.offsetWidth, bh = bb.offsetHeight, gap = 14, m = 10;
    const clamp = (x, y) => [Math.max(m, Math.min(W - bw - m, x)), Math.max(m, Math.min(H - bh - m, y))];
    let x, y;
    if (!r) [x, y] = clamp((W - bw) / 2, (H - bh) / 2);
    else {
      const spots = [
        [r.l + r.w / 2 - bw / 2, r.b + gap],     // below
        [r.l + r.w / 2 - bw / 2, r.t - gap - bh], // above
        [r.r + gap, r.t + r.h / 2 - bh / 2],     // right
        [r.l - gap - bw, r.t + r.h / 2 - bh / 2], // left
      ];
      let found = false;
      for (const [sx, sy] of spots) {
        [x, y] = clamp(sx, sy);
        if (x + bw <= r.l || x >= r.r || y + bh <= r.t || y >= r.b) { found = true; break; }
      }
      if (!found) [x, y] = clamp(r.l + r.w / 2 - bw / 2, r.b - bh - 24);   // a big target: sit inside it, low down
    }
    bb.style.left = `${x}px`;
    bb.style.top = `${y}px`;
  }
}
