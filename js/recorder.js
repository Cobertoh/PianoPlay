// PianoPlay - performance recorder. Captures incoming notes (MIDI, touch, computer keys, mic) with
// their real timestamps and durations plus the sustain pedal, and turns them into a song that the
// visualiser can play back, export as MIDI, or compare against the original composition.
import { barLength, estimateDifficulty } from './music.js';

export class Recorder {
  /** opts: {bpm (for beat conversion), ts, onNote(e)} */
  constructor(opts = {}) {
    this.bpm = opts.bpm || 100; this.ts = opts.ts || [4, 4]; this.onNote = opts.onNote || (() => {});
    this.reset();
  }
  reset() { this.events = []; this.open = new Map(); this.pedal = []; this.pedalDown = null; this.t0 = null; this.running = false; this.endedAt = null; }
  start(t0 = performance.now()) { this.reset(); this.t0 = t0; this.running = true; }
  stop(now = performance.now()) {
    if (!this.running) return;
    for (const [m, o] of this.open) this.events.push({ m, v: o.v, s: o.s, e: Math.max(o.s + 0.05, (now - this.t0) / 1000), src: o.src });
    this.open.clear();
    if (this.pedalDown != null) { this.pedal.push([this.pedalDown, (now - this.t0) / 1000]); this.pedalDown = null; }
    this.running = false; this.endedAt = (now - this.t0) / 1000;
    this.events.sort((a, b) => a.s - b.s || a.m - b.m);
  }
  get elapsed() { return this.running ? (performance.now() - this.t0) / 1000 : this.endedAt || 0; }
  press(m, v = 0.75, src = 'touch', time = performance.now()) {
    if (!this.running) return;
    const s = Math.max(0, (time - this.t0) / 1000);
    if (this.open.has(m)) this.release(m, time);
    this.open.set(m, { s, v, src });
    this.onNote({ type: 'on', m, s });
  }
  release(m, time = performance.now()) {
    if (!this.running) return;
    const o = this.open.get(m); if (!o) return;
    this.open.delete(m);
    this.events.push({ m, v: o.v, s: o.s, e: Math.max(o.s + 0.03, (time - this.t0) / 1000), src: o.src });
  }
  pedalChange(down, time = performance.now()) {
    if (!this.running) return;
    const t = Math.max(0, (time - this.t0) / 1000);
    if (down && this.pedalDown == null) this.pedalDown = t;
    else if (!down && this.pedalDown != null) { this.pedal.push([this.pedalDown, t]); this.pedalDown = null; }
  }
  get count() { return this.events.length + this.open.size; }
  /** Recording -> song (seconds converted to beats at the recording tempo). Hands split at middle C unless a reference is given. */
  toSong({ title = 'Recording', id = 'rec-' + Date.now(), reference = null, offsetSec = 0 } = {}) {
    const spb = 60 / this.bpm;
    const evs = this.events.length ? this.events : [];
    const notes = evs.map((e, i) => ({ id: i, t: Math.max(0, (e.s - offsetSec) / spb), d: Math.max(0.05, (e.e - e.s) / spb), m: e.m, v: e.v, h: e.m < 60 ? 'L' : 'R' }));
    if (reference) assignHands(notes, reference);
    const len = notes.length ? Math.max(...notes.map((n) => n.t + n.d)) : 4;
    const song = { id, title, composer: 'My recording', tempo: Math.round(this.bpm), ts: this.ts, key: reference?.key || 'C', notes, length: len, bars: Math.ceil(len / barLength(this.ts)), custom: true, source: 'recording', exact: true, warnings: [] };
    if (this.pedal.length) song.pedal = this.pedal.map(([a, b]) => [(a - offsetSec) / spb, (b - offsetSec) / spb]);
    song.est = estimateDifficulty(song); song.level = song.est.label;
    return song;
  }
  toJSON() { return { bpm: this.bpm, ts: this.ts, events: this.events, pedal: this.pedal, duration: this.endedAt }; }
  static fromJSON(o) { const r = new Recorder({ bpm: o.bpm, ts: o.ts }); r.events = o.events || []; r.pedal = o.pedal || []; r.endedAt = o.duration; return r; }
}

/** Give each recorded note the hand of the nearest same-pitch note in the reference. */
export function assignHands(notes, reference) {
  const byM = new Map(); for (const n of reference.notes) { if (!byM.has(n.m)) byM.set(n.m, []); byM.get(n.m).push(n); }
  for (const n of notes) {
    const c = byM.get(n.m); if (!c) continue;
    let best = null, bd = 1e9; for (const r of c) { const d = Math.abs(r.t - n.t); if (d < bd) { bd = d; best = r; } }
    if (best && bd < 2) n.h = best.h === 'L' ? 'L' : 'R';
  }
}
