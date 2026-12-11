// The synthesizer in the page: SpessaSynth in an AudioWorklet, fed by the Engine (engine.js).
// Safari only starts audio from a tap, so the synthesizer is created on the first Play; the SoundFonts download
// (and are cached for offline use by the service worker) as soon as the app opens.
import { WorkletSynthesizer } from "./vendor/spessasynth.js";
import { SOUNDFONTS } from "./engine.js";

const banks = {};          // file name -> Promise<ArrayBuffer>

/** Start downloading the SoundFonts; `progress(fraction, mb)` reports the combined download. */
export function prefetchSounds(progress) {
  const files = Object.keys(SOUNDFONTS);
  const got = {}, total = {};
  const report = () => {
    const t = files.reduce((a, f) => a + (total[f] || 0), 0);
    const g = files.reduce((a, f) => a + (got[f] || 0), 0);
    if (t) progress(g / t, g / 1048576, t / 1048576);
  };
  for (const f of files) {
    banks[f] = (async () => {
      const r = await fetch(`sounds/${f}`);
      if (!r.ok) throw new Error(`Couldn't download ${f} (${r.status})`);
      total[f] = Number(r.headers.get("content-length")) || 0;
      if (!r.body || !total[f]) return r.arrayBuffer();
      const reader = r.body.getReader();
      const parts = [];
      got[f] = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got[f] += value.length;
        report();
      }
      const buf = new Uint8Array(got[f]);
      let o = 0;
      for (const p of parts) { buf.set(p, o); o += p.length; }
      return buf.buffer;
    })();
  }
  return Promise.all(Object.values(banks));
}

export class Audio {
  /** Create on a tap. outputGain: the level match with the desktop (web_levels.json). */
  static async create(outputGain) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC({ latencyHint: "playback", sampleRate: 44100 });
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* older Safari */ }
    const resumed = ctx.resume();           // must start inside the tap
    await ctx.audioWorklet.addModule(new URL("./vendor/spessasynth_processor.min.js", import.meta.url).href);
    // decoded samples are capped so a phone doesn't run out of memory (MuseScore General is compressed .sf3)
    const synth = new WorkletSynthesizer(ctx, { decodedSampleBudget: 320 * 1048576 });
    const a = new Audio(ctx, synth, outputGain);
    for (const [f, off] of Object.entries(SOUNDFONTS)) {
      const buf = await banks[f];
      await synth.soundBankManager.addSoundBank(buf.slice(0), f, off);
    }
    await synth.isReady;
    await resumed;
    return a;
  }

  constructor(ctx, synth, outputGain) {
    this.ctx = ctx;
    this.synth = synth;
    this.outputGain = outputGain;
    this.gateNode = ctx.createGain();       // stop / jump fades
    this.master = ctx.createGain();         // master fader
    synth.connect(this.gateNode);
    this.gateNode.connect(this.master);
    this.master.connect(ctx.destination);
    this.setMaster(0.85);
  }

  setMaster(v) { this.master.gain.setTargetAtTime(Math.max(0, v) * this.outputGain, this.ctx.currentTime, 0.02); }

  gate(t, gain) {
    const g = this.gateNode.gain;
    const when = Math.max(t, this.ctx.currentTime);
    g.cancelScheduledValues(when);
    g.setTargetAtTime(gain, when, 0.008);
  }

  /** The sink the Engine plays into. */
  sink() {
    const s = this.synth;
    const at = (t) => (t > 0 ? { time: t } : undefined);
    return {
      noteOn: (c, p, v, t) => s.noteOn(c, p, v, at(t)),
      noteOff: (c, p, t) => s.noteOff(c, p, at(t)),
      cc: (c, n, v, t) => s.controllerChange(c, n, v, at(t)),
      program: (c, p, t) => s.programChange(c, p, at(t)),
      drums: (c, on) => s.midiChannels[c].setDrums(on),
      silence: (t) => { for (let c = 0; c < 16; c++) s.controllerChange(c, 120, 0, at(t)); },
    };
  }

  now() { return this.ctx.currentTime; }

  /** Seconds from scheduling a sound at now() to hearing it: the output latency the browser reports (larger on
   *  an iPad, and much larger over Bluetooth), else what its output timestamp implies. Smoothed, as it is noisy. */
  latency() {
    const c = this.ctx;
    let l = null;
    if (typeof c.outputLatency === "number" && c.outputLatency > 0) l = c.outputLatency + (c.baseLatency || 0);
    else if (c.getOutputTimestamp) {
      const ts = c.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
        l = c.currentTime - (ts.contextTime + (performance.now() - ts.performanceTime) / 1000);
      }
    }
    if (l === null || !isFinite(l)) l = c.baseLatency || 0;
    l = Math.max(0, Math.min(0.5, l));
    if (!Number.isFinite(this._lat)) this._lat = l;
    else this._lat += 0.05 * (l - this._lat);
    return Number.isFinite(this._lat) ? this._lat : 0;
  }

  async resume() { if (this.ctx.state !== "running") await this.ctx.resume(); }
}
