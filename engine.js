// Swingset's audio engine for the browser: the JavaScript twin of swingset/audio/__init__.py.
//
// Time is kept in beats so the tempo can change while playing. About a bar ahead of the playhead the engine asks the
// band (Python, via the `band` object) for the next bar's notes; every play is a new take. Notes go to a SpessaSynth
// synthesizer with sample-exact times, never more than HORIZON seconds ahead, so stopping and jumping stay crisp.
//
// The same class drives the real synthesizer in the page and an offline render in tests/node_render.mjs.

export const TRACKS = ["melody", "piano", "bass", "drums"];
export const HORIZON = 0.25;     // seconds of notes handed to the synthesizer ahead of time
const LOOKAHEAD = 1.0;           // bars the band has decided ahead of the playhead
const WAKE_CHAN = 12;            // a spare channel with the drum kit, for the wake-up click
const WAKE_LEAD = 1.5;           // seconds from the wake-up click to the first beat
const GAP = HORIZON + 0.06;      // a stop / jump silences already-queued notes for this long

// SoundFont files and the bank offset each one gets inside the synthesizer (so their presets can't collide)
export const SOUNDFONTS = { "MuseScore_General.sf3": 0, "GeneralUser-GS.sf2": 64 };

// The band was tuned on TinySoundFont (the desktop synth). SpessaSynth answers velocity and channel volume on different
// curves, so values are translated through lookup tables measured by web/tools/web_levels.py (web/py/web_levels.json).
export class Curves {
  constructor(levels) {
    this.vel = levels && levels.vel_map ? levels.vel_map : [...Array(128).keys()];
    this.cc = levels && levels.cc_map ? levels.cc_map : [...Array(128).keys()];
    this.ccDb = levels && levels.cc_db ? levels.cc_db : null;
  }
  velocity(v) { return Math.max(1, this.vel[Math.max(0, Math.min(127, Math.round(v)))]); }
  /** The desktop's CC 7/11 value -> the browser value with the same loudness. */
  volume(c) { const k = Math.max(0, Math.min(127, Math.round(c))); return k === 0 ? 0 : this.cc[k]; }
  /** CC 11 value for a linear gain (<= 1). */
  gain(g) {
    if (!this.ccDb) return Math.round(127 * Math.sqrt(Math.max(0, Math.min(1, g))));
    const db = 20 * Math.log10(Math.max(1e-6, g));
    let best = 127;
    for (let k = 1; k < 128; k++) if (Math.abs(this.ccDb[k] - db) < Math.abs(this.ccDb[best] - db)) best = k;
    return best;
  }
}

export class Engine {
  /**
   * @param {object} o
   * @param {object} o.synth  {noteOn(ch, pitch, vel, t), noteOff(ch, pitch, t), cc(ch, ctl, val, t), program(ch, p, t),
   *                           drums(ch, on), silence(t)}  t = audio-clock seconds (0 = now)
   * @param {() => number} o.now  current audio-clock time in seconds
   * @param {object} o.band  {start(slot), bar(slot, loop) -> [[start, dur, track, chan, pitch, vel], ...]}
   * @param {object} o.channels  track -> MIDI channel
   * @param {{channel: number, notes: number[]}} [o.cymbals]  the cymbals play the drum kit on this channel, so they
   *                                                          have a level of their own (setCymbals)
   * @param {(t: number, gain: number) => void} [o.gate]  fade the output to `gain` at time t (stop / jump gaps)
   * @param {object} [o.levels]  web_levels.json (velocity / volume curves)
   */
  constructor({ synth, now, latency, band, channels, cymbals, gate, levels }) {
    this.synth = synth;
    this.latency = latency || (() => 0);   // seconds between handing a sound to the output and hearing it
    this.curves = new Curves(levels);
    this.now = now;
    this.band = band;
    this.channels = channels;
    this.cymbalChan = cymbals ? cymbals.channel : null;
    this.cymbalNotes = new Set(cymbals ? cymbals.notes : []);
    this.cymbals = 1;            // cymbal level within the drums, 0..1
    this.gate = gate || (() => {});
    this._openAt = 0;            // audio time at which the output is open again after the last stop / jump
    this.wakeClick = false;      // a soft click ahead of the start, so a sleeping Bluetooth speaker misses nothing
    this.perf = null;
    this.tempo = 140;
    this.loop = false;
    this.region = null;          // [start, end] beats: with loop on, only these bars, round and round
    this.playing = false;
    this.finished = false;
    this.volumes = { melody: 0.7, piano: 0.75, bass: 0.85, drums: 0.7 };
    this.audible = { melody: true, piano: true, bass: true, drums: true };
    this.levels = { melody: 0, piano: 0, bass: 0, drums: 0 };
    this._anchorBeat = 0;        // position (beats) at audio time _anchorTime
    this._anchorTime = 0;
    this._queue = [];            // [beat, on, seq, chan, pitch, vel, track]; offs sort before ons
    this._seq = 0;
    this._sounding = new Map();  // "chan:pitch" -> seq of the note that owns the key
    this._nextSlot = 0;
    this._floor = 0;
    this._bandReady = false;
  }

  // ---- position ----
  get position() {
    if (!this.playing) return this._anchorBeat;
    return this._anchorBeat + Math.max(0, this.now() - this._anchorTime) * this.tempo / 60;
  }

  /** Where the music you HEAR is (beats): the position minus the output's delay. The playhead and the progress
   *  bar follow this, so the next bar lights up on the downbeat you hear, not a tenth of a second before it. */
  get heardPosition() {
    if (!this.playing) return this._anchorBeat;
    const pos = this.position;
    let lat = Number(this.latency());
    if (!Number.isFinite(lat)) lat = 0;                     // a bad reading must never lose the place
    let heard = pos - Math.max(0, Math.min(0.5, lat)) * this.tempo / 60;
    const w = this._wrap;                 // just after going round a loop you still hear its end for a moment
    if (w && pos >= w.to && heard < w.to) heard = w.from - (w.to - heard);
    else heard = Math.max(this._heardFloor || 0, heard);
    return Number.isFinite(heard) ? heard : pos;
  }

  _timeOf(beat) {
    return this._anchorTime + (beat - this._anchorBeat) * 60 / this.tempo;
  }

  // ---- control ----
  load(perf, keepPosition = true) {
    const pos = keepPosition ? this.position : 0;
    this.perf = perf;
    this._cut();
    this._seek(Math.min(pos, perf ? perf.total_beats : 0), this.playing ? this.now() + GAP : this.now());
  }

  /** The bars to loop, [start, end] beats (null = the whole performance). Takes effect at once while playing. */
  setRegion(region) {
    this.region = region && region[1] > region[0] ? [region[0], region[1]] : null;
  }

  _loopRegion() { return this.loop && this.region ? this.region : null; }

  play() {
    if (!this.perf || this.playing) return;
    const reg = this._loopRegion();
    if (reg && (this.position < reg[0] - 1e-6 || this.position >= reg[1] - 1e-6)) this._seek(reg[0], this.now());
    else if (this.position >= this.perf.total_beats - 1e-6) this._seek(0, this.now());
    this.finished = false;
    // a song just loaded or stopped still has its output shut for a moment: starting inside it cost the first
    // count-in click its attack (every first Play), so wait until it is open
    this._anchorTime = Math.max(this.now() + 0.05, this._openAt + 0.02);
    if (this.wakeClick && this._anchorBeat < 1e-6) {
      this.synth.cc(WAKE_CHAN, 7, this.faderCC(0.7), 0);
      this.synth.noteOn(WAKE_CHAN, 37, this.curves.velocity(60), this._anchorTime);
      this.synth.noteOff(WAKE_CHAN, 37, this._anchorTime + 0.2);
      this._anchorTime += WAKE_LEAD;
    }
    this.playing = true;
    this.tick();
  }

  pause() {
    if (!this.playing) return;
    const pos = this.position;
    this.playing = false;
    this._cut();
    this._seek(pos, this.now());
  }

  stop() {
    const was = this.playing;
    this.playing = false;
    if (was) this._cut();
    this._seek(0, this.now());
  }

  seek(beat) {
    if (this.playing) {
      this._cut();
      this._seek(beat, this.now() + GAP);
    } else {
      this._seek(beat, this.now());
    }
  }

  setTempo(bpm) {
    const pos = this.position;
    this.tempo = Math.max(20, Math.min(400, Number(bpm)));
    this._anchorBeat = pos;
    this._anchorTime = this.playing ? Math.max(this.now(), this._anchorTime) : this.now();   // not started yet: keep waiting
  }

  setMix(volumes, audible) {
    Object.assign(this.volumes, volumes || {});
    Object.assign(this.audible, audible || {});
    for (const t of TRACKS) {
      const v = this.audible[t] ? this.volumes[t] : 0;
      this.synth.cc(this.channels[t], 7, this.faderCC(v), 0);
      if (t === "drums" && this.cymbalChan !== null) this.synth.cc(this.cymbalChan, 7, this.faderCC(v * this.cymbals), 0);
    }
  }

  /** CC 7 for a fader level 0..1. */
  faderCC(v) { return this.curves.volume(127 * Math.pow(Math.max(0, Math.min(1, v)), 0.75)); }

  /** How loud the cymbals are within the drums: 1 = as played, 0 = silent. Ringing cymbals follow at once. */
  setCymbals(level) {
    this.cymbals = Math.max(0, Math.min(1, Number(level)));
    this.setMix();
  }

  /** Choose a sound for a track: {file, bank, preset, gain} as swingset_web.sound_settings returns. */
  setSound(track, s) {
    this.setChannelSound(this.channels[track], s);
    if (track !== "drums") return;
    if (this.cymbalChan !== null) this.setChannelSound(this.cymbalChan, s);
    this.setChannelSound(WAKE_CHAN, s);
  }

  setChannelSound(ch, s) {
    const drums = s.bank === 128;
    this.synth.drums(ch, drums);
    this.synth.cc(ch, 0, (drums ? 0 : s.bank) + (SOUNDFONTS[s.file] || 0), 0);
    this.synth.program(ch, s.preset, 0);
    this.synth.cc(ch, 11, this.curves.gain(s.gain), 0);
    this.synth.cc(ch, 91, 0, 0);     // dry, like the desktop (TinySoundFont has no reverb or chorus)
    this.synth.cc(ch, 93, 0, 0);
  }

  decayLevels(f = 0.85) {
    for (const t in this.levels) this.levels[t] *= f;
    return { ...this.levels };
  }

  /** Call often (every ~25 ms): lets the band decide upcoming bars and hands due notes to the synthesizer. */
  tick() {
    if (!this.playing || !this.perf) return;
    const until = this.now() + HORIZON;
    const reg = this._loopRegion();
    if (reg && this.position >= reg[1] + 1e-6) {     // past the loop (loop just switched on, a tap after it): go round
      this._cut();
      this._seek(reg[0], this.now() + GAP);
    }
    for (;;) {
      const horizonBeat = this._anchorBeat + (until - this._anchorTime) * this.tempo / 60;
      this._topUp(horizonBeat);
      const total = reg ? reg[1] : this.perf.total_beats;
      const end = Math.min(horizonBeat, total);
      this._dispatchUntil(end);
      if (horizonBeat < total) break;
      // the end of the performance falls inside the horizon
      const tEnd = this._timeOf(total);
      if (this.loop) {
        const back = reg ? reg[0] : this.perf.loop_start;
        this._dispatchUntil(total + 1e-6);
        this._allOff(tEnd);
        this._resetBand(back);
        this._anchorBeat = back;
        this._anchorTime = tEnd;
        this._heardFloor = 0;
        this._wrap = { from: total, to: back };
        continue;
      }
      this._dispatchUntil(Infinity);
      if (this.now() >= tEnd) {
        this.playing = false;
        this.finished = true;
        this._anchorBeat = total;
      }
      break;
    }
  }

  // ---- internals ----
  _cut() {
    // silence what's already queued in the synthesizer, then clear the keys once it has played out
    const t = this.now();
    this.gate(t, 0);
    this.synth.silence(t + GAP - 0.02);
    this.gate(t + GAP - 0.01, 1);
    this._openAt = t + GAP;
    this._sounding.clear();
  }

  _allOff(t) {
    for (const [key] of this._sounding) {
      const [ch, p] = key.split(":").map(Number);
      this.synth.noteOff(ch, p, t);
    }
    this._sounding.clear();
  }

  _seek(beat, startTime) {
    this._resetBand(Math.max(0, beat));
    this._anchorBeat = Math.max(0, beat);
    this._anchorTime = startTime;
    this._heardFloor = this._anchorBeat;     // after a jump the playhead waits there until the sound arrives
    this._wrap = null;
  }

  _resetBand(beat) {
    this._queue = [];
    this._bandReady = false;
    const perf = this.perf;
    if (!perf || !perf.starts.length) return;
    this._nextSlot = slotIndex(perf.starts, beat);
    this.band.start(this._nextSlot);
    this._bandReady = true;
    this._floor = beat - 0.06;     // humanised downbeats come a hair early; skip the rest of a bar we jumped into
  }

  _topUp(horizonBeat) {
    const perf = this.perf;
    if (!perf || !this._bandReady) return;
    const horizon = Math.max(horizonBeat, this.position) + LOOKAHEAD * perf.bpb + 0.5;
    let added = false;
    while (this._nextSlot < perf.starts.length && perf.starts[this._nextSlot] <= horizon) {
      for (const [start, dur, track, chan, pitch, vel] of this.band.bar(this._nextSlot, this.loop && !this.region)) {
        if (start < this._floor) continue;
        const ch = this.cymbalChan !== null && TRACKS[track] === "drums" && this.cymbalNotes.has(pitch) ? this.cymbalChan : chan;
        const seq = ++this._seq;
        this._queue.push([start, 1, seq, ch, pitch, vel, track]);
        this._queue.push([start + dur, 0, seq, ch, pitch, 0, track]);
      }
      this._nextSlot += 1;
      added = true;
    }
    if (added) this._queue.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  }

  _dispatchUntil(beat) {
    const q = this._queue;
    let i = 0;
    const tNow = this.now();
    for (; i < q.length && q[i][0] <= beat; i++) {
      const [b, on, seq, ch, pitch, vel, ti] = q[i];
      const t = Math.max(tNow, this._timeOf(b));
      const track = TRACKS[ti];
      const key = ch + ":" + pitch;
      if (on) {
        if (!this.audible[track]) continue;
        this.synth.noteOn(ch, pitch, this.curves.velocity(vel), t);
        this._sounding.set(key, seq);
        const lv = vel / 127 * this.volumes[track];
        if (lv > this.levels[track]) this.levels[track] = lv;
      } else if (this._sounding.get(key) === seq) {
        // only the note that currently owns this key releases it (a re-struck note keeps sounding)
        this.synth.noteOff(ch, pitch, t);
        this._sounding.delete(key);
      }
    }
    if (i) q.splice(0, i);
  }
}

export function slotIndex(starts, beat) {
  if (!starts.length || beat < starts[0]) return 0;
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= beat) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Which written bar (and the beat in it) the band plays at beat `pos` of the arrangement `perf` (the state's perf:
 *  starts, bars, count_in, pickup_beats ...): {bar, beat}, bar null when no bar is lit. The same rules as
 *  swingset_web.position, worked out here: asking Python 30 times a second lost the place for good on an iPad after
 *  a few minutes while the music played on. */
export function placeAt(perf, pos) {
  const none = { bar: null, beat: 0 };
  const starts = perf.starts, bpb = perf.bpb, pickup = perf.pickup_beats || 0;
  if (!starts.length || !(pos >= starts[0]) || pos >= perf.total_beats - bpb) return none;
  const i = slotIndex(starts, pos), b = pos - starts[i], bar = perf.bars[i];
  if (bar === perf.count_in) {
    const remaining = perf.loop_start - pos;
    return pickup && remaining <= pickup ? { bar: -1, beat: bpb - remaining } : none;
  }
  if (bar === -1) return { bar: -1, beat: b + bpb - pickup };
  return { bar, beat: b };
}

/** x of a beat inside a bar, interpolated between the written notes (engrave.BarGeom.x_at). */
export function xAt(g, beat, beats) {
  const pts = [[0, g.content_x], ...g.anchors.filter((a) => a[0] > 1e-6), [beats, g.x1]];
  if (g.anchors.length && g.anchors[0][0] <= 1e-6) pts[0] = [0, g.anchors[0][1]];
  for (let k = 0; k + 1 < pts.length; k++) {
    const [b0, xa] = pts[k], [b1, xb] = pts[k + 1];
    if (beat <= b1) {
      const f = b1 <= b0 ? 0 : (beat - b0) / (b1 - b0);
      return xa + f * (xb - xa);
    }
  }
  return g.x1;
}
