// PianoPlay - the stage: a realistic piano keyboard with a falling-note visualisation, drawn on one
// canvas so lanes line up with the keys. Visual language: concert-visualiser style – a black stage,
// the full keyboard, luminous blue notes, a felt strip above the keys and soft light where notes
// land. Optional hollow-hand guide shows finger placement (see fingering.js).
import { isBlack, midiToName } from './music.js';
import { absWi } from './fingering.js';
import { HandRig, drawSilhouette, drawDetails } from './hands.js';
import { THEMES, themeFor, mix, rgb, csv } from './themes.js';

// right hand: ice blue, left hand: deep blue – one family, told apart by brightness
export const PALETTE = {
  R: { top: '#d3e7ff', mid: '#8fc0ff', bot: '#5b9cf5', glow: '120,180,255', edge: 'rgba(225,238,255,.9)', hue: 214 },
  L: { top: '#8fb0ff', mid: '#4f78f0', bot: '#2c4fd0', glow: '70,110,245', edge: 'rgba(170,195,255,.85)', hue: 226 },
  ok: '#5fd3a0', bad: '#ff6b7a', gold: '#9fc6ff', early: '#f1c76a', late: '#f0a061',
};
const T = { lane: 'rgba(255,255,255,.05)', lane2: 'rgba(255,255,255,.022)', bar: 'rgba(255,255,255,.07)', beat: 'rgba(255,255,255,.025)', miss: 'rgba(120,128,150,.55)', label: 'rgba(8,14,30,.75)' };
const BLACK_OFF = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 };
const HANDCOL = { R: '196,222,255', L: '122,154,255' };

const hslRgb = (h) => { const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.62 - 0.53 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return `${f(0)},${f(8)},${f(4)}`; };
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export class Stage {
  constructor(canvas, opts = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = Object.assign({ lookBeats: 5, minKeyW: 15, colorMode: 'hands', labels: 'c', showBeats: false, fingers: true, hide: { L: false, R: false }, handGuide: false, fullRange: true }, opts);
    this.notes = []; this.poses = null;
    this.beat = 0; this.playing = false; this.hand = 'both';
    this.lo = 21; this.hi = 108;
    this.pressed = new Map(); this.targets = new Map(); this.state = new Map(); this.flashes = new Map();
    this.parts = []; this.camPx = 0; this.focus = 60; this.ptrs = new Map(); this.cb = {};
    this.last = performance.now(); this.bps = 1.5;
    this.themeChoice = opts.theme || 'auto'; this.themeKey = 'ocean'; this.TH = THEMES.ocean;
    this._grain = this._makeGrain();
    this.hc = document.createElement('canvas'); this.hctx = this.hc.getContext('2d');
    this.hc2 = document.createElement('canvas'); this.hctx2 = this.hc2.getContext('2d');
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas.parentElement || canvas);
    this._bind();
    this.resize();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
    this.dirty = true;
  }
  // ------------------------------------------------------------ colour theme
  setTheme(choice) { this.themeChoice = choice || 'auto'; this._applyTheme(); }
  _applyTheme() { this.themeKey = themeFor(this.song, this.themeChoice); this.TH = THEMES[this.themeKey]; this._bg = null; this.dirty = true; }
  /** glow colour (csv) of a hand in the current theme */
  gc(hand) { return csv(this.TH[hand === 'L' ? 'L' : 'R'].near); }
  handCol(hand) { return csv(mix(this.TH[hand === 'L' ? 'L' : 'R'].far, [255, 255, 255], 0.45)); }
  _makeGrain() {
    // fine glitter: scattered light specks, tiled over the notes so they shimmer as they fall
    const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d');
    for (let i = 0; i < 260; i++) { const a = Math.random(); g.fillStyle = `rgba(255,255,255,${0.08 + a * a * 0.6})`; const r = Math.random() < 0.9 ? 0.6 : 1.2; g.beginPath(); g.arc(Math.random() * 96, Math.random() * 96, r, 0, 6.283); g.fill(); }
    try { return this.ctx.createPattern(c, 'repeat'); } catch { return null; }
  }
  destroy() { cancelAnimationFrame(this._raf); this._ro.disconnect(); }
  on(ev, fn) { this.cb[ev] = fn; }

  setSong(song) {
    this.song = song; this.notes = song.notes; this.bps = (song.tempo || 90) / 60; this._applyTheme();
    this.state.clear(); this.parts.length = 0;
    const ms = song.notes.map((n) => n.m);
    this.songLo = Math.min(...ms); this.songHi = Math.max(...ms);
    this.setRange(this.songLo, this.songHi);
    if (this.rigs) { this.rigs.R.setNotes(this.notes); this.rigs.L.setNotes(this.notes); }
    this.dirty = true;
  }
  setPoses(poses) {
    this.poses = poses;
    this.rigs = poses ? { R: new HandRig('R'), L: new HandRig('L') } : null;
    if (this.rigs) { this.rigs.R.setNotes(this.notes); this.rigs.L.setNotes(this.notes); }
    this.dirty = true;
  }
  setRange(lo, hi) {
    this.reqLo = lo; this.reqHi = hi;
    let L = lo - ((lo % 12) + 12) % 12; if (isBlack(L)) L -= 1;
    let Hh = hi - (((hi % 12) + 12) % 12) + 11;
    while (Hh - L < 35) { if (L > 36) L -= 12; if (Hh - L < 35 && Hh < 96) Hh += 12; if (L <= 36 && Hh >= 96) break; }
    // wide screens always show the whole piano, like a concert visualiser
    const full = this.opts.fullRange && this.W && this.W / 52 >= this.opts.minKeyW;
    this.lo = full ? 21 : Math.max(21, L); this.hi = full ? 108 : Math.min(108, Hh);
    this.layout();
  }
  setHand(h) { this.hand = h; this.dirty = true; }
  setBeat(b) {
    // measure how fast the score is moving (beats per second) so the hands can anticipate in real time
    const t = performance.now();
    if (this.playing && this._lb != null && t > this._lt) { const v = (b - this._lb) / ((t - this._lt) / 1000); if (v > 0.05 && v < 30) this.bps += (v - this.bps) * 0.15; }
    this._lb = b; this._lt = t;
    this.beat = b; this.dirty = true;
  }
  setPlaying(p) { this.playing = p; }
  setTargets(map) { this.targets = map || new Map(); this.dirty = true; }
  setLook(beats) { this.opts.lookBeats = beats; this.layout(); this.dirty = true; }
  setOpt(k, v) { this.opts[k] = v; this._bg = null; this.resize(); }
  setGhost(notes) { this.ghost = notes ? [...notes].sort((a, b) => a.t - b.t) : null; this.dirty = true; }
  setHidden(hand, hidden) { this.opts.hide = { ...this.opts.hide, [hand]: hidden }; this.dirty = true; }
  get T() { return T; }
  markNote(id, kind) { if (kind) this.state.set(id, kind); else this.state.delete(id); }
  clearMarks() { this.state.clear(); }
  press(m, user = true, hand = null, ok = null) { this.pressed.set(m, { since: performance.now(), user, hand, ok }); this.dirty = true; }
  release(m) { this.pressed.delete(m); this.dirty = true; }
  flash(m, kind) { this.flashes.set(m, { kind, t: performance.now() }); this.dirty = true; }
  burst(m, hand = 'R', n = 6) {
    const k = this.keyRect(m); if (!k) return;
    for (let i = 0; i < n; i++) this._spawn(k.x + k.w / 2, k.w, hand, 1.4);
    this.dirty = true;
  }
  _spawn(cx, w, hand, power = 1) {
    if (this.parts.length > (this.W > 900 ? 1000 : 420)) return;
    const P = this.TH[hand === 'L' ? 'L' : 'R'];
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.8, sp = (24 + Math.random() * 80) * power;
    this.parts.push({ x: cx + (Math.random() - 0.5) * w * 0.8, y: this.hitY - 3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, d: 0.9 + Math.random() * 1.8,
      s: 0.5 + Math.random() * 1.9, seed: Math.random() * 6.28, glint: Math.random() < 0.035, c1: this.TH.spark, c2: P.near });
  }
  _emit(cx, w, hand, dt) {
    let n = dt * 70; while (n > 0) { if (Math.random() < n) this._spawn(cx, w, hand); n -= 1; }
  }
  /** the glowing line along the top of the keys, with flares where notes land */
  _keyline(ctx, now, active) {
    const L = this.TH.line, y = this.hitY - 2, W = this.W;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, y - 26, 0, y + 10);
    g.addColorStop(0, rgb(L, 0)); g.addColorStop(0.68, rgb(L, 0.16)); g.addColorStop(0.9, rgb(L, 0.5)); g.addColorStop(0.97, rgb(L, 0.3)); g.addColorStop(1, rgb(L, 0));
    ctx.fillStyle = g; ctx.fillRect(0, y - 26, W, 36);
    ctx.fillStyle = rgb(mix(L, [255, 255, 255], 0.3), 0.95); ctx.fillRect(0, y - 1, W, 2);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(0, y - 0.5, W, 1);
    for (const [m, p] of active) {
      const k = this.keyRect(m); if (!k) continue;
      const col = p.ok === false ? '255,107,122' : this.gc(p.hand || (m < 60 ? 'L' : 'R'));
      const cx = k.x + k.w / 2, flick = 0.85 + 0.15 * Math.sin(now / 45 + m);
      // horizontal streak + white-hot core
      const sw = k.w * 9;
      const sg = ctx.createLinearGradient(cx - sw, 0, cx + sw, 0);
      sg.addColorStop(0, `rgba(${col},0)`); sg.addColorStop(0.5, `rgba(${col},${0.9 * flick})`); sg.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = sg; ctx.fillRect(cx - sw, y - 1.5, sw * 2, 3);
      const rg = ctx.createRadialGradient(cx, y, 0, cx, y, k.w * 1.6);
      rg.addColorStop(0, `rgba(255,255,255,${0.95 * flick})`); rg.addColorStop(0.35, `rgba(${col},${0.7 * flick})`); rg.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, y, k.w * 1.6, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }


  // ------------------------------------------------------------ geometry
  resize() {
    const p = this.cv.parentElement || this.cv;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(50, p.clientWidth), h = Math.max(50, p.clientHeight);
    this.W = w; this.H = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.hc.width = this.hc2.width = this.cv.width; this.hc.height = this.hc2.height = this.cv.height;
    if (this.reqLo != null) this.setRange(this.reqLo, this.reqHi); else this.layout();
    this._bg = null; this.dirty = true;
  }
  layout() {
    const whites = []; for (let m = this.lo; m <= this.hi; m++) if (!isBlack(m)) whites.push(m);
    this.whites = whites;
    const need = whites.length * this.opts.minKeyW;
    this.cam = need > this.W;
    this.keyW = this.cam ? this.opts.minKeyW : this.W / whites.length;
    this.totalW = whites.length * this.keyW;
    const H = this.H || 400;
    // keys keep piano proportions; the hand lane (when on) sits below them
    this.kh = this.opts.handGuide
      ? Math.max(64, Math.min(220, H * 0.24, Math.max(this.keyW * 6.2, H * 0.14)))
      : Math.max(64, Math.min(190, Math.max(this.keyW * 5.4, H * (this.cam ? 0.15 : 0.12))));
    this.laneH = this.opts.handGuide ? Math.max(50, Math.min(170, this.keyW * 4.4, H * 0.24)) : 0;
    this.hitY = H - this.kh - this.laneH;
    this.rects = new Map();
    const bw = this.keyW * 0.58, bh = this.kh * 0.63;
    let wi = -1;
    for (let m = this.lo; m <= this.hi; m++) {
      if (!isBlack(m)) { wi++; this.rects.set(m, { x: wi * this.keyW, w: this.keyW, black: false, h: this.kh }); }
      else this.rects.set(m, { x: (wi + 1) * this.keyW - bw / 2 + (BLACK_OFF[m % 12] || 0) * this.keyW, w: bw, black: true, h: bh });
    }
    this.wi0 = absWi(this.lo);
    this.pxPerBeat = (this.hitY - 6) / this.opts.lookBeats;
    this.dirty = true;
  }
  keyRect(m) { const r = this.rects.get(m); if (!r) return null; return { x: r.x - this.camPx, w: r.w, black: r.black, h: r.h }; }
  wiX(wi) { return (wi - this.wi0) * this.keyW + this.keyW / 2 - this.camPx; }
  keyAt(px, py) {
    const y = py - this.hitY; if (y < 0 || y > this.kh) return null;
    let found = null;
    for (const [m, r] of this.rects) { const x = r.x - this.camPx; if (px >= x && px <= x + r.w && y <= r.h) { if (r.black) return m; found = found ?? m; } }
    return found;
  }

  // ------------------------------------------------------------ input
  _bind() {
    const pos = (e) => { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    this.cv.addEventListener('pointerdown', (e) => {
      const [x, y] = pos(e); const m = this.keyAt(x, y);
      if (m == null) { this.cb.tapStage?.(x, y); return; }
      e.preventDefault(); this.cv.setPointerCapture?.(e.pointerId);
      const vel = Math.min(1, Math.max(0.35, 0.45 + (y - this.hitY) / this.kh * 0.6));
      this.ptrs.set(e.pointerId, m); this.cb.keyDown?.(m, vel);
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (!this.ptrs.has(e.pointerId) || (e.buttons === 0 && e.pointerType === 'mouse')) return;
      const [x, y] = pos(e); const m = this.keyAt(x, y); const cur = this.ptrs.get(e.pointerId);
      if (m != null && m !== cur) { this.cb.keyUp?.(cur); this.ptrs.set(e.pointerId, m); this.cb.keyDown?.(m, 0.7); }
    });
    const up = (e) => { const m = this.ptrs.get(e.pointerId); if (m != null) { this.ptrs.delete(e.pointerId); this.cb.keyUp?.(m); } };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up); this.cv.addEventListener('pointerleave', up);
    this.cv.style.touchAction = 'none';
  }

  // ------------------------------------------------------------ drawing
  _loop(now) {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const animating = (this.opts.handGuide && this.rigs) || this.playing || this.parts.length || this.pressed.size || this.flashes.size || this.targets.size;
    if (!animating && !this.dirty) return;
    this.dirty = false;
    this.draw(now, dt);
  }
  _updateCam(dt) {
    if (!this.cam) { this.camPx = 0; return; }
    let sum = 0, c = 0;
    for (const n of this.notes) { if (n.t >= this.beat - 0.5 && n.t < this.beat + 3) { sum += n.m; c++; } if (n.t > this.beat + 3) break; }
    if (c) this.focus += (sum / c - this.focus) * Math.min(1, dt * 2.5);
    const r = this.rects.get(Math.round(this.focus)) || this.rects.get(this.lo);
    const target = (r ? r.x : 0) - this.W / 2;
    const t = Math.max(0, Math.min(Math.max(0, this.totalW - this.W), target));
    this.camPx += (t - this.camPx) * Math.min(1, dt * 4);
  }
  _background(ctx) {
    if (!this._bg) {
      const c = document.createElement('canvas'); c.width = this.cv.width; c.height = this.cv.height;
      const g = c.getContext('2d'); g.scale(this.dpr, this.dpr);
      g.fillStyle = '#000'; g.fillRect(0, 0, this.W, this.H);
      // the faintest navy haze rising from the keyboard
      const rg = g.createLinearGradient(0, this.hitY - this.H * 0.5, 0, this.hitY);
      const hz = mix(this.TH.line, [0, 0, 0], 0.72); rg.addColorStop(0, rgb(hz, 0)); rg.addColorStop(1, rgb(hz, 0.22));
      g.fillStyle = rg; g.fillRect(0, 0, this.W, this.hitY);
      this._bg = c;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this._bg, 0, 0); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  noteColors(n) {
    const h = n.h === 'L' ? 'L' : 'R';
    if (this.opts.colorMode === 'rainbow') { const hue = (n.m % 12) * 30; return { top: hsl(hue, 90, 80), mid: hsl(hue, 85, 62), bot: hsl(hue + 14, 80, 50), glow: null, edge: 'rgba(255,255,255,.7)', hue }; }
    return PALETTE[h];
  }
  draw(now, dt) {
    const ctx = this.ctx, W = this.W, hitY = this.hitY, ppb = this.pxPerBeat;
    this._updateCam(dt);
    this._background(ctx);
    // octave lines at every C (very faint)
    for (const [m, r] of this.rects) {
      if (r.black || m % 12 !== 0) continue;
      const x = r.x - this.camPx; if (x < -1 || x > W) continue;
      ctx.fillStyle = T.lane; ctx.fillRect(Math.round(x), 0, 1, hitY);
    }
    if (this.song?.pedal) {
      ctx.fillStyle = 'rgba(120,160,255,.16)';
      for (const [a, b] of this.song.pedal) { const y1 = hitY - (a - this.beat) * ppb, y2 = hitY - (b - this.beat) * ppb; if (y1 < 0 || y2 > hitY) continue; ctx.fillRect(W - 4, Math.max(0, y2), 2, Math.min(hitY, y1) - Math.max(0, y2)); }
    }
    if (this.opts.showBeats && this.song) {
      const bl = (this.song.ts[0] * 4) / this.song.ts[1];
      for (let b = Math.ceil(this.beat / bl) * bl; b <= this.beat + this.opts.lookBeats; b += bl) { const y = hitY - (b - this.beat) * ppb; if (y > 0 && y < hitY) { ctx.fillStyle = T.bar; ctx.fillRect(0, y, W, 1); } }
    }

    const active = new Map();
    for (const [m, p] of this.pressed) active.set(m, p);
    for (const [m, hnd] of this._sounding()) if (!active.has(m)) active.set(m, { hand: hnd, user: false });

    // ghost notes (original score when comparing a recording)
    const top = this.beat + this.opts.lookBeats + 0.5;
    if (this.ghost) {
      ctx.save(); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,.4)';
      for (const n of this.ghost) {
        if (n.t > top) break; if (n.t + n.d < this.beat - 0.3) continue;
        const k = this.keyRect(n.m); if (!k || k.x + k.w < 0 || k.x > W) continue;
        const yb = Math.min(hitY, hitY - (n.t - this.beat) * ppb), yt = hitY - (n.t + n.d - this.beat) * ppb;
        if (yb - yt < 3) continue;
        rr(ctx, k.x + 1.5, yt, k.w - 3, yb - yt - 2, 3); ctx.stroke();
      }
      ctx.restore();
    }

    // falling notes
    for (const n of this.notes) {
      if (n.t > top) break;
      if (n.t + n.d < this.beat - 0.3) continue;
      if (this.opts.hide[n.h === 'L' ? 'L' : 'R']) continue;
      const k = this.keyRect(n.m); if (!k || k.x + k.w < 0 || k.x > W) continue;
      const dim = this.hand === 'R' ? n.h === 'L' : this.hand === 'L' ? n.h !== 'L' : false;
      const st = this.state.get(n.id);
      const yb = hitY - (n.t - this.beat) * ppb, yt = hitY - (n.t + n.d - this.beat) * ppb;
      const h = Math.max(8, yb - yt - 2);
      const inset = k.black ? 0.5 : Math.max(1, k.w * 0.08);
      const x = k.x + inset, w = k.w - inset * 2;
      const y = yb - h; let hh = h;
      if (y + hh > hitY) hh = hitY - y;
      if (hh < 2) continue;
      const hk = n.h === 'L' ? 'L' : 'R', PH = this.TH[hk];
      const fade = Math.max(0, Math.min(1, (top - n.t) / 1.0));
      let alpha = (dim ? 0.22 : 1) * (st === 'miss' ? 0.5 : 1) * fade;
      if (st === 'hit' || st === 'early' || st === 'late') alpha *= Math.max(0.25, 1 - (this.beat - (n.t + n.d)) * 1.5);
      if (alpha <= 0.01) continue;
      const isNow = n.t <= this.beat + 1e-6 && n.t + n.d > this.beat, on = isNow || st === 'hit';
      // colour follows the hand and shifts as the note falls: far colour high up, near colour at the keys, hot while sounding
      const prox = (yy) => Math.max(0, Math.min(1, 1 - (hitY - yy) / (hitY * 0.92)));
      let cTop, cBot;
      if (this.opts.colorMode === 'rainbow') { const c = hslRgb((n.m % 12) * 30).split(',').map(Number); cTop = mix(c, [255, 255, 255], 0.35); cBot = c; }
      else { cTop = mix(PH.far, PH.near, prox(y)); cBot = mix(PH.far, PH.near, prox(y + hh)); }
      if (on) { cTop = mix(cTop, PH.hot, 0.35); cBot = mix(cBot, PH.hot, 0.7); }
      ctx.save(); ctx.globalAlpha = alpha;
      const rad = Math.min(5, w / 2.2);
      if (st === 'miss' || st === 'early' || st === 'late') {
        ctx.fillStyle = st === 'miss' ? T.miss : st === 'early' ? PALETTE.early : PALETTE.late;
        rr(ctx, x, y, w, hh, rad); ctx.fill();
      } else {
        if (!dim) {
          // additive halo, brighter and wider while the note sounds
          const d = this.dpr || 1, gcol = csv(cBot);
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          ctx.shadowColor = `rgba(${gcol},${on ? 1 : 0.9})`; ctx.shadowBlur = (on ? 56 : 38) * d;
          ctx.fillStyle = `rgba(${gcol},${on ? 0.75 : 0.55})`; rr(ctx, x - 1, y - 1, w + 2, hh + 2, rad + 1); ctx.fill(); ctx.fill();
          ctx.shadowBlur = (on ? 14 : 7) * d; ctx.shadowColor = `rgba(${gcol},${on ? 0.9 : 0.5})`; ctx.fill();
          ctx.restore();
        }
        const g = ctx.createLinearGradient(0, y, 0, y + hh); g.addColorStop(0, rgb(cTop)); g.addColorStop(1, rgb(cBot));
        ctx.fillStyle = g; rr(ctx, x, y, w, hh, rad); ctx.fill();
        // luminous core down the middle of the note
        const cg = ctx.createLinearGradient(x, 0, x + w, 0);
        cg.addColorStop(0, 'rgba(255,255,255,0)'); cg.addColorStop(0.5, `rgba(255,255,255,${on ? 0.42 : 0.16})`); cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg; ctx.fill();
        // glitter that travels with the note
        if (this._grain && !dim && w > 5) {
          ctx.save(); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * (on ? 0.7 : 0.45);
          try { this._grain.setTransform(new DOMMatrix().translate(x, y)); } catch {}
          ctx.fillStyle = this._grain; ctx.fillRect(x, y, w, hh); ctx.restore();
        }
        ctx.strokeStyle = rgb(mix(cTop, [255, 255, 255], 0.55), 0.6); ctx.lineWidth = 1; rr(ctx, x + 0.5, y + 0.5, w - 1, hh - 1, rad); ctx.stroke();
      }
      if (n.st) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(x + 1, y + 1, w - 2, Math.min(2, hh)); }
      const fl = n.f || (this.opts.handGuide ? n.fa : 0);
      if (w >= 13 && hh >= 14 && !dim && this.opts.fingers !== false) {
        ctx.fillStyle = T.label; ctx.font = `600 ${Math.min(11, w * 0.48)}px -apple-system, system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText(fl ? String(fl) : midiToName(n.m, false, false), x + w / 2, y + hh - 5);
      }
      ctx.restore();
    }

    // light where sounding notes meet the keys, and embers rising from them
    for (const [m, p] of active) {
      const k = this.keyRect(m); if (!k) continue;
      const hand = p.hand || (m < 60 ? 'L' : 'R');
      const col = p.ok === false ? '255,107,122' : this.gc(hand);
      const cx = k.x + k.w / 2, r = Math.max(30, k.w * 3);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, hitY, 0, cx, hitY, r);
      g.addColorStop(0, `rgba(${col},.6)`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.fillRect(cx - r, hitY - r, r * 2, r);
      ctx.restore();
      if (this.playing || p.user) this._emit(cx, k.w, hand, dt);
    }
    this._keyboard(ctx, now, active);
    this._keyline(ctx, now, active);
    if (this.opts.handGuide && this.rigs) { this._active = active; this._hands(ctx, now, dt); }

    // embers and glints (additive)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const tnow = now / 1000;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt / p.d; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      // rising, swirling drift
      p.vx += Math.sin(p.y * 0.028 + tnow * 1.7 + p.seed) * 46 * dt;
      p.vy -= 22 * dt; p.vx *= 0.985; p.vy *= 0.992;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const a = Math.max(0, p.life), c = mix(p.c1, p.c2, 1 - a);
      if (p.glint) {
        const L = p.s * 5 * a;
        ctx.strokeStyle = rgb(c, a * 0.8); ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(p.x - L, p.y); ctx.lineTo(p.x + L, p.y); ctx.moveTo(p.x, p.y - L); ctx.lineTo(p.x, p.y + L); ctx.stroke();
        ctx.fillStyle = rgb([255, 255, 255], a); ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 0.7, 0, 6.283); ctx.fill();
      } else {
        ctx.fillStyle = rgb(c, a * 0.85); ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.4 + a * 0.6), 0, 6.283); ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    for (const [m, f] of this.flashes) if (now - f.t > 450) this.flashes.delete(m);
  }
  _sounding() {
    const out = new Map();
    if (!this.song || !this.showSounding) return out;
    for (const n of this.notes) {
      if (n.t > this.beat) break;
      if (n.t + n.d > this.beat) { const dim = this.hand === 'R' ? n.h === 'L' : this.hand === 'L' ? n.h !== 'L' : false; if (!dim) out.set(n.m, n.h === 'L' ? 'L' : 'R'); }
    }
    return out;
  }
  _keyboard(ctx, now, active) {
    const y0 = this.hitY, kh = this.kh, W = this.W;
    // felt strip + keybed
    ctx.fillStyle = '#05070c'; ctx.fillRect(0, y0, W, kh + 1);
    const felt = ctx.createLinearGradient(0, y0 - 5, 0, y0 + 1);
    felt.addColorStop(0, '#0b0d14'); felt.addColorStop(1, '#05060a');
    ctx.fillStyle = felt; ctx.fillRect(0, y0 - 5, W, 6);
    
    const whites = [], blacks = [];
    for (const [m, r] of this.rects) (r.black ? blacks : whites).push([m, r]);
    const colFor = (m, p) => { if (p.ok === false) return '255,107,122'; const hand = p.hand || (m < 60 ? 'L' : 'R'); return this.gc(hand); };
    for (const [m, r] of whites) {
      const x = r.x - this.camPx; if (x + r.w < 0 || x > W) continue;
      const p = active.get(m); const down = !!p; const off = down ? 2 : 0;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + kh);
      if (down) { g.addColorStop(0, '#c9cdd6'); g.addColorStop(1, '#eef1f6'); }
      else { g.addColorStop(0, '#d9dbe0'); g.addColorStop(0.08, '#f4f5f7'); g.addColorStop(0.92, '#fbfbfc'); g.addColorStop(1, '#dcdee3'); }
      ctx.fillStyle = g; rr(ctx, x + 0.6, y0 + off, r.w - 1.2, kh - off - 1, Math.min(4, r.w * 0.18)); ctx.fill();
      if (p) {
        const c = colFor(m, p);
        const tg = ctx.createLinearGradient(0, y0, 0, y0 + kh);
        tg.addColorStop(0, `rgba(${c},.95)`); tg.addColorStop(1, `rgba(${c},.55)`);
        ctx.fillStyle = tg; rr(ctx, x + 0.6, y0 + off, r.w - 1.2, kh - off - 1, Math.min(4, r.w * 0.18)); ctx.fill();
      }
      if (this.targets.has(m) && !p) {
        const pulse = 0.5 + 0.4 * Math.sin(now / 170), c = this.gc(this.targets.get(m));
        ctx.fillStyle = `rgba(${c},${0.32 * pulse})`; rr(ctx, x + 0.6, y0, r.w - 1.2, kh - 1, 4); ctx.fill();
        ctx.strokeStyle = `rgba(${c},${0.95 * pulse})`; ctx.lineWidth = 2; rr(ctx, x + 1.6, y0 + 1, r.w - 3.2, kh - 3, 4); ctx.stroke();
      }
      const fl = this.flashes.get(m);
      if (fl) { const a = 1 - (now - fl.t) / 450; ctx.fillStyle = (fl.kind === 'ok' ? 'rgba(95,211,160,' : 'rgba(255,107,122,') + 0.5 * a + ')'; rr(ctx, x + 0.6, y0, r.w - 1.2, kh - 1, 4); ctx.fill(); }
      if (this.opts.labels === 'all' && r.w >= 16) { ctx.fillStyle = '#8a8f9c'; ctx.font = `500 ${Math.min(10, r.w * 0.42)}px -apple-system, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(midiToName(m, false, false), x + r.w / 2, y0 + kh - 7); }
      else if (m % 12 === 0 && r.w >= 11 && this.opts.labels !== 'none') { ctx.fillStyle = '#9da3b0'; ctx.font = `500 ${Math.min(9.5, r.w * 0.4)}px -apple-system, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText('C' + (Math.floor(m / 12) - 1), x + r.w / 2, y0 + kh - 7); }
    }
    // shadow cast by the felt
    const sh = ctx.createLinearGradient(0, y0, 0, y0 + 10); sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh; ctx.fillRect(0, y0, W, 10);
    for (const [m, r] of blacks) {
      const x = r.x - this.camPx; if (x + r.w < 0 || x > W) continue;
      const p = active.get(m); const h = r.h - (p ? 2 : 0);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, x - 0.5, y0, r.w + 2.5, h + 3, 2.5); ctx.fill();   // shadow
      const gv = ctx.createLinearGradient(0, y0, 0, y0 + h);
      gv.addColorStop(0, '#1a1c22'); gv.addColorStop(0.85, '#0b0c10'); gv.addColorStop(1, '#2a2d35');
      ctx.fillStyle = gv; rr(ctx, x, y0, r.w, h, 2.5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(x + r.w * 0.18, y0 + 2, r.w * 0.64, h * 0.8);
      if (p) { const c = colFor(m, p); const tg = ctx.createLinearGradient(0, y0, 0, y0 + h); tg.addColorStop(0, `rgba(${c},.9)`); tg.addColorStop(1, `rgba(${c},.6)`); ctx.fillStyle = tg; rr(ctx, x, y0, r.w, h, 2.5); ctx.fill(); }
      if (this.targets.has(m) && !p) {
        const pulse = 0.5 + 0.4 * Math.sin(now / 170), c = this.gc(this.targets.get(m));
        ctx.fillStyle = `rgba(${c},${0.5 * pulse})`; rr(ctx, x, y0, r.w, h, 2.5); ctx.fill();
        ctx.strokeStyle = `rgba(${c},${pulse})`; ctx.lineWidth = 1.6; rr(ctx, x + 0.8, y0 + 0.8, r.w - 1.6, h - 1.6, 2.5); ctx.stroke();
      }
      const fl = this.flashes.get(m);
      if (fl) { const a = 1 - (now - fl.t) / 450; ctx.fillStyle = (fl.kind === 'ok' ? 'rgba(95,211,160,' : 'rgba(255,107,122,') + 0.7 * a + ')'; rr(ctx, x, y0, r.w, h, 2.5); ctx.fill(); }
    }
    if (this.laneH) { ctx.fillStyle = '#000'; ctx.fillRect(0, y0 + kh, W, this.laneH); }
  }

  // ------------------------------------------------------------ hand guide
  /** Interpolated pose of one hand at the current beat: {tipX[5], tipBlack[5], down:Set(f), target:Set(f)} */
  _pose(h) {
    const list = this.poses?.[h]; if (!list?.length) return null;
    const b = this.beat;
    let i = list.findIndex((p) => p.t > b + 0.02); if (i < 0) i = list.length;
    const cur = list[Math.max(0, i - 1)], nxt = list[i];
    const sounding = cur && b >= cur.t - 0.02 && b < cur.t + cur.d;
    // move toward the next position during the last part of the gap
    let mix = 0, base = cur || nxt;
    if (!cur) base = nxt;
    else if (nxt) { const gap = nxt.t - cur.t, lead = Math.min(0.6, gap * 0.45); mix = Math.max(0, Math.min(1, (b - (nxt.t - lead)) / lead)); if (!sounding && b > cur.t + cur.d && gap > 1.5) mix = Math.max(mix, Math.min(1, (b - cur.t - cur.d) / 0.5)); }
    const tipsOf = (p) => {
      const xs = [], bl = [];
      for (let s = 0; s < 5; s++) { const f = h === 'L' ? 5 - s : s + 1; const t = p.tips.find((q) => q.f === f); if (t) { xs[s] = absWi(t.m); bl[s] = isBlack(t.m); } else { xs[s] = null; bl[s] = false; } }
      // fill free fingers from the five-finger window, never crossing the assigned ones
      for (let s = 0; s < 5; s++) if (xs[s] == null) xs[s] = p.p + s * p.stretch;
      for (let s = 1; s < 5; s++) if (xs[s] < xs[s - 1] + 0.55) xs[s] = xs[s - 1] + 0.55;
      return { xs, bl };
    };
    const A = tipsOf(base), B = nxt && cur ? tipsOf(nxt) : A;
    const xs = A.xs.map((x, s) => x + (B.xs[s] - x) * mix), bl = A.bl.map((v, s) => (mix > 0.5 ? B.bl[s] : v));
    const pose = mix > 0.5 && nxt ? nxt : base;
    const target = new Set(), down = new Set();
    for (const t of pose.tips) { if (this._active?.has(t.m)) down.add(t.f); else target.add(t.f); }
    return { xs, bl, target, down };
  }
  _hands(ctx, now, dt) {
    const u = this.keyW, W = this.W, lane = this.laneH;
    const g = this.hctx, dpr = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.hc.width, this.hc.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const G = { u, y0: this.hitY, kh: this.kh, H: this.H, W: this.W, wiX: (wi) => this.wiX(wi), bodyX: this.wiX(absWi(60)), now };
    const draws = [];
    for (const h of ['L', 'R']) {
      if (this.opts.hide[h]) continue;
      const rig = this.rigs[h];
      const ok = rig.update({ beat: this.beat, bps: Math.max(0.2, this.bps), playing: this.playing, pose: this._pose(h), active: this._active, dt: Math.max(dt, 1 / 240), now });
      if (!ok) continue;
      const geo = rig.geometry(G); draws.push({ h, geo, dim: this.hand !== 'both' && this.hand !== h });
      (this._handDebug ||= {})[h] = Math.max(...geo.fingers.map((F) => F.miss));
    }
    if (!draws.length) return;
    // 1) one solid silhouette of both hands, so fills and shadows never double up where parts overlap
    const g2 = this.hctx2;
    g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalCompositeOperation = 'source-over'; g2.clearRect(0, 0, this.hc2.width, this.hc2.height); g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    g2.fillStyle = g2.strokeStyle = '#000';
    for (const d of draws) drawSilhouette(g2, d.geo, 0);
    // 2) soft shadow on the keys (image drawn off-canvas so only its shadow lands)
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const off = this.hc2.width + 50;
    ctx.shadowColor = 'rgba(0,0,12,.34)'; ctx.shadowBlur = u * 0.8 * dpr; ctx.shadowOffsetX = off + u * 0.3 * dpr; ctx.shadowOffsetY = u * 0.6 * dpr;
    ctx.drawImage(this.hc2, -off, 0);
    ctx.restore();
    // 3) smoked-glass tint so the hands read over white keys, still see-through
    g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalCompositeOperation = 'source-in'; g2.fillStyle = 'rgba(8,16,40,1)'; g2.fillRect(0, 0, this.hc2.width, this.hc2.height); g2.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.34; ctx.drawImage(this.hc2, 0, 0); ctx.restore();
    // 4) hollow outlines: a dark halo for contrast, then the light line (grown silhouette minus the silhouette)
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.hc.width, this.hc.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const line = Math.max(1.3, u * 0.06);
    for (const d of draws) {
      const col = this.handCol(d.h), a = d.dim ? 0.35 : 1;
      g.save();
      g.fillStyle = g.strokeStyle = `rgba(4,8,22,${0.55 * a})`; drawSilhouette(g, d.geo, line * 4.2);
      g.fillStyle = g.strokeStyle = `rgba(${col},${a})`; drawSilhouette(g, d.geo, line * 2);
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = '#000'; drawSilhouette(g, d.geo, 0);
      g.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.hc, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const d of draws) {
      const col = this.handCol(d.h), a = d.dim ? 0.35 : 1, glow = this.gc(d.h);
      drawDetails(ctx, d.geo, col, a, u);
      if (d.dim) continue;
      for (const F of d.geo.fingers) {
        const t = F.j[3];
        if (F.down) {
          // the playing finger lights up from the key it presses
          const gr = ctx.createRadialGradient(t[0], t[1], 0, t[0], t[1], u * 1.1);
          gr.addColorStop(0, `rgba(${glow},.55)`); gr.addColorStop(1, `rgba(${glow},0)`);
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(t[0], t[1], u * 1.1, 0, 6.283); ctx.fill();
          ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(${glow},.32)`;
          for (let i = 2; i < 3; i++) { ctx.lineWidth = F.w[i] * 0.86; ctx.beginPath(); ctx.moveTo(F.j[i][0], F.j[i][1]); ctx.lineTo(F.j[i + 1][0], F.j[i + 1][1]); ctx.stroke(); }
          ctx.restore();
        }
        if (F.next || F.down) {
          // finger number on the fingertip
          const r = Math.max(5.5, u * 0.26);
          ctx.beginPath(); ctx.arc(t[0], t[1], r, 0, 6.283);
          ctx.fillStyle = F.down ? `rgba(${glow},.95)` : 'rgba(6,10,22,.82)'; ctx.fill();
          ctx.strokeStyle = `rgba(${col},.95)`; ctx.lineWidth = 1.2; ctx.stroke();
          if (r >= 5) { ctx.fillStyle = F.down ? '#06102a' : '#fff'; ctx.font = `700 ${Math.max(8, Math.round(r * 1.1))}px -apple-system, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(F.f), t[0], t[1] + 0.5); ctx.textBaseline = 'alphabetic'; }
        }
      }
    }
    // fade the forearms into the bottom edge
    if (lane) { const fg = ctx.createLinearGradient(0, this.H - lane * 0.5, 0, this.H); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,.92)'); ctx.fillStyle = fg; ctx.fillRect(0, this.H - lane * 0.5, W, lane * 0.5); }
  }
}
