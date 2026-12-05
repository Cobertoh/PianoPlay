// PianoPlay - input manager: Web MIDI (preferred), computer keyboard and microphone (fallback).
// Touch goes straight through the stage. Everything ends up as press(m, vel, source, time) on the
// attached target (a Session, a quiz, the free-play workspace…). Global listeners (onAny) see
// every event too, e.g. the live MIDI monitor in Profile → Devices.
import { MicDetector } from './pitch.js';
import { MidiInput } from './midi.js';

const LOWER = 'zsxdcvgbhnjm,l.;/', UPPER = 'q2w3er5t6y7ui9o0p';

export class InputManager {
  constructor(app) {
    this.app = app; this.target = null; this.mic = null; this.midi = null; this.kbBase = 48; this.down = new Map();
    this.level = 0; this.onLevel = null; this.status = ''; this.any = new Set(); this.pedal = false;
    window.addEventListener('keydown', (e) => this._key(e, true));
    window.addEventListener('keyup', (e) => this._key(e, false));
  }
  attach(t) { this.target = t; this.apply(); }
  detach() { this.target = null; }
  /** Listen to every input event regardless of target: f({type:'on'|'off'|'pedal', m, v, source, time}) */
  onAny(f) { this.any.add(f); return () => this.any.delete(f); }
  _emit(e) { this.any.forEach((f) => { try { f(e); } catch (x) { console.error(x); } }); }
  get mode() { return this.app.store.settings.input; }
  apply() {
    const t = this.target; if (!t) return;
    const s = this.app.store.settings;
    t.mic = (s.input === 'mic' && this.mic?.running) ? this.mic : null;
    t.accompaniment = s.accompaniment && s.input !== 'mic';
    t.userSound = s.sound;
    t.latency = s.input === 'mic' ? Math.max(0.1, s.latency || 0) : (s.latency || 0);
    t.window = ({ easy: 0.42, normal: 0.3, strict: 0.2 })[s.window] || 0.3;
    t.strictness = s.strictness || 'normal';
    if (this.mic) this.mic.setSensitivity(2 ** ((s.sensitivity - 0.5) * 2));
  }
  /** Connect MIDI without changing the chosen input (used by device pages and auto-detect). */
  async ensureMidi() {
    if (!MidiInput.supported) return [];
    if (!this.midi) {
      this.midi = new MidiInput();
      this.midi.on('on', (m, v, time) => {
        const s = this.app.store.settings;
        // a real keyboard was played while on-screen keys were selected: switch over automatically
        if (s.input === 'touch') { s.input = 'midi'; this.app.store.save(); this.apply(); this.app.toast('MIDI keyboard detected – using it for input'); this._emit({ type: 'input-changed', input: 'midi' }); }
        if (s.input === 'midi') this.target?.press(m, v, 'midi', time);
        this._emit({ type: 'on', m, v, source: 'midi', time });
      });
      this.midi.on('off', (m, time) => { if (this.app.store.settings.input === 'midi') this.target?.release(m, time); this._emit({ type: 'off', m, source: 'midi', time }); });
      this.midi.on('pedal', (down, time) => { this.pedal = down; this.target?.pedalChange?.(down, time); this._emit({ type: 'pedal', down, source: 'midi', time }); });
      this.midi.on('devices', (list) => this._emit({ type: 'devices', list }));
    }
    await this.midi.start(this.app.store.settings.midiDevice || 'all');
    return this.midi.devices;
  }
  selectMidiDevice(id) { this.app.store.set('settings.midiDevice', id); this.midi?.select(id); }
  /** Must be called from a user gesture. Returns the active mode ('touch'|'mic'|'midi'). */
  async enable() {
    const s = this.app.store.settings;
    await this.app.audio.resume();
    if (s.input === 'mic') {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access is not available here (it needs https and a modern browser).');
        if (!this.mic) {
          this.mic = new MicDetector(this.app.audio.ctx);
          this.mic.on('on', (m, sal) => { const time = this.mic.lastOnset && performance.now() - this.mic.lastOnset < 250 ? this.mic.lastOnset : performance.now(); if (this.target && this.target.mode !== 'watch') this.target.press(m, Math.min(1, 0.4 + sal / 20), 'mic', time); this._emit({ type: 'on', m, v: 0.7, source: 'mic', time }); });
          this.mic.on('off', (m) => { this.target?.release(m); this._emit({ type: 'off', m, source: 'mic', time: performance.now() }); });
          this.mic.on('level', (v) => { this.level = v; this.onLevel?.(v); });
        }
        if (!this.mic.running) { await this.mic.start(); if (!this.mic.noise) await this.mic.calibrate(900).catch(() => {}); }
        this.status = 'mic';
      } catch (e) {
        s.input = 'touch'; this.app.store.save(); this.status = 'touch';
        this.app.toast(e.name === 'NotAllowedError' ? 'Microphone permission was denied – using touch instead.' : (e.message || 'Microphone unavailable – using touch.'));
      }
    } else if (s.input === 'midi') {
      try {
        await this.ensureMidi(); this.status = 'midi';
        if (!this._midiToastShown) { this._midiToastShown = true; this.app.toast(this.midi.names.length ? `MIDI: ${this.midi.names.join(', ')}` : 'No MIDI keyboard found – plug one in (it will be picked up automatically).'); }
      } catch (e) { s.input = 'touch'; this.app.store.save(); this.status = 'touch'; this.app.toast(e.message); }
    } else this.status = 'touch';
    if (s.input !== 'mic' && this.mic?.running) this.mic.stop();
    this.apply();
    return s.input;
  }
  stopMic() { if (this.mic?.running) this.mic.stop(); this.level = 0; }
  _key(e, down) {
    const t = this.target; if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/input|select|textarea/i.test(e.target.tagName)) return;
    if (!t && !this.any.size) return;
    if (down && e.repeat) return;
    if (down && e.key === '-') { this.kbBase = Math.max(24, this.kbBase - 12); return; }
    if (down && e.key === '=') { this.kbBase = Math.min(84, this.kbBase + 12); return; }
    const k = e.key.toLowerCase();
    let i = LOWER.indexOf(k), off = 0;
    if (i < 0) { i = UPPER.indexOf(k); off = 12; }
    if (i < 0) return;
    const m = this.kbBase + off + i, time = performance.now();
    if (down) { if (this.down.has(k)) return; this.down.set(k, m); t?.press(m, 0.75, 'keys', time); this._emit({ type: 'on', m, v: 0.75, source: 'keys', time }); }
    else { const mm = this.down.get(k); this.down.delete(k); if (mm != null) { t?.release(mm, time); this._emit({ type: 'off', m: mm, source: 'keys', time }); } }
    e.preventDefault();
  }
}
