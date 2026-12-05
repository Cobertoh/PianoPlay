// PianoPlay - the stage: a realistic canvas piano keyboard with a falling-note visualisation.
// Everything (notes, hit line, key lights, particles) is drawn on one canvas so the lanes line up
// perfectly with the keys.
import { isBlack, midiToName } from './music.js';

// Restrained palette: cool blue for the right hand, warm amber for the left.
export const PALETTE = {
  R: { top: '#b3d3f3', mid: '#78ade6', bot: '#4a86cf', glow: '120,173,230', hue: 211 },
  L: { top: '#f2d3a1', mid: '#e0aa62', bot: '#c38536', glow: '224,170,98', hue: 34 },
  ok: '#6ccf93', bad: '#e66a6a', gold: '#e3c278', early: '#e3c278', late: '#d99a5b',
};
const THEMES = {
  dark: { bg0: '#0f1012', bg1: '#141518', lane: 'rgba(255,255,255,.055)', lane2: 'rgba(255,255,255,.025)', bar: 'rgba(255,255,255,.11)', beat: 'rgba(255,255,255,.035)', bed: '#08090a', label: 'rgba(12,13,16,.82)', miss: '#4d5058', hit: 'rgba(227,194,120,.55)' },
  light: { bg0: '#f4f3f0', bg1: '#ebe9e4', lane: 'rgba(0,0,0,.07)', lane2: 'rgba(0,0,0,.035)', bar: 'rgba(0,0,0,.14)', beat: 'rgba(0,0,0,.05)', bed: '#2a2b2e', label: 'rgba(255,255,255,.92)', miss: '#b7b4ad', hit: 'rgba(176,130,40,.55)' },
};
const BLACK_OFF = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 };

const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export class Stage {
  constructor(canvas, opts = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = Object.assign({ lookBeats: 5, minKeyW: 15, keyboardRatio: 0.24, colorMode: 'hands', labels: 'c', showBeats: true, theme: 'dark', fingers: true, hide: { L: false, R: false } }, opts);
    this.notes = [];
    this.beat = 0;
    this.playing = false;
    this.hand = 'both';
    this.lo = 48; this.hi = 84;
    this.pressed = new Map();      // midi -> {color, since, user}
    this.targets = new Map();      // midi -> hand (expected now)
    this.state = new Map();        // note id -> 'hit' | 'miss'
    this.flashes = new Map();      // midi -> {kind, t}
    this.parts = [];
    this.camPx = 0; this.focus = 60;
    this.ptrs = new Map();
    this.cb = {};
    this.last = performance.now();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas.parentElement || canvas);
    this._bind();
    this.resize();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
    this.dirty = true;
  }
  destroy() { cancelAnimationFrame(this._raf); this._ro.disconnect(); }
  on(ev, fn) { this.cb[ev] = fn; }

  setSong(song) {
    this.song = song;
    this.notes = song.notes;
    this.state.clear(); this.parts.length = 0;
    const ms = song.notes.map((n) => n.m);
    const lo = Math.min(...ms), hi = Math.max(...ms);
    this.setRange(lo, hi);
    this.dirty = true;
  }
  setRange(lo, hi) {
    // pad to full octaves-ish and make sure there are at least ~3 octaves
    let L = lo - ((lo % 12) + 12) % 12 - 0;                // C at/below lo
    if (isBlack(L)) L -= 1;
    let Hh = hi - (((hi % 12) + 12) % 12) + 11;           // B at/above hi
    while (Hh - L < 35) { if (L > 36) L -= 12; if (Hh - L < 35 && Hh < 96) Hh += 12; if (L <= 36 && Hh >= 96) break; }
    this.lo = Math.max(21, L); this.hi = Math.min(108, Hh);
    this.layout();
  }
  setHand(h) { this.hand = h; this.dirty = true; }
  setBeat(b) { this.beat = b; this.dirty = true; }
  setPlaying(p) { this.playing = p; }
  setTargets(map) { this.targets = map || new Map(); this.dirty = true; }
  setLook(beats) { this.opts.lookBeats = beats; this.dirty = true; }
  setOpt(k, v) { this.opts[k] = v; if (k === 'theme') this._bg = null; this.layout(); this.dirty = true; }
  setGhost(notes) { this.ghost = notes ? [...notes].sort((a, b) => a.t - b.t) : null; this.dirty = true; }
  setHidden(hand, hidden) { this.opts.hide = { ...this.opts.hide, [hand]: hidden }; this.dirty = true; }
  get T() { return THEMES[this.opts.theme] || THEMES.dark; }
  markNote(id, kind) { if (kind) this.state.set(id, kind); else this.state.delete(id); }
  clearMarks() { this.state.clear(); }

  press(m, user = true, hand = null, ok = null) { this.pressed.set(m, { since: performance.now(), user, hand, ok }); this.dirty = true; }
  release(m) { this.pressed.delete(m); this.dirty = true; }
  flash(m, kind) { this.flashes.set(m, { kind, t: performance.now() }); this.dirty = true; }
  burst(m, hand = 'R', n = 10) {
    const k = this.keyRect(m); if (!k) return;
    const col = this.opts.colorMode === 'rainbow' ? hsl((m % 12) * 30, 90, 62) : `rgb(${PALETTE[hand].glow})`;
    for (let i = 0; i < n && this.parts.length < 220; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.8, sp = 40 + Math.random() * 120;
      this.parts.push({ x: k.x + k.w / 2, y: this.hitY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, d: 0.9 + Math.random() * 0.8, s: 1 + Math.random() * 2.2, c: col });
    }
    this.dirty = true;
  }

  // ------------------------------------------------------------ geometry
  resize() {
    const p = this.cv.parentElement || this.cv;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(50, p.clientWidth), h = Math.max(50, p.clientHeight);
    this.W = w; this.H = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.dirty = true;
    this.kh = Math.max(70, Math.min(170, h * this.opts.keyboardRatio));
    this.hitY = h - this.kh;
    this.layout();
    this._bg = null;
  }
  layout() {
    const whites = [];
    for (let m = this.lo; m <= this.hi; m++) if (!isBlack(m)) whites.push(m);
    this.whites = whites;
    const need = whites.length * this.opts.minKeyW;
    this.cam = need > this.W;
    this.keyW = this.cam ? this.opts.minKeyW : this.W / whites.length;
    this.totalW = whites.length * this.keyW;
    this.rects = new Map();
    const bw = this.keyW * 0.6, bh = this.kh * 0.62;
    let wi = -1;
    for (let m = this.lo; m <= this.hi; m++) {
      if (!isBlack(m)) { wi++; this.rects.set(m, { x: wi * this.keyW, w: this.keyW, black: false, h: this.kh }); }
      else this.rects.set(m, { x: (wi + 1) * this.keyW - bw / 2 + (BLACK_OFF[m % 12] || 0) * this.keyW, w: bw, black: true, h: bh });
    }
    if (this.hitY == null) this.hitY = this.H - this.kh;
    this.pxPerBeat = this.hitY / this.opts.lookBeats;
  }
  keyRect(m) {
    const r = this.rects.get(m); if (!r) return null;
    return { x: r.x - this.camPx, w: r.w, black: r.black, h: r.h };
  }
  keyAt(px, py) {
    const y = py - this.hitY; if (y < 0) return null;
    let found = null;
    for (const [m, r] of this.rects) {
      const x = r.x - this.camPx;
      if (px >= x && px <= x + r.w && y <= r.h) { if (r.black) return m; found = found ?? m; }
    }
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
      if (!this.ptrs.has(e.pointerId) || e.buttons === 0 && e.pointerType === 'mouse') return;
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
    const animating = this.playing || this.parts.length || this.pressed.size || this.flashes.size || this.targets.size;
    if (!animating && !this.dirty) return;
    this.dirty = false;
    this.draw(now, dt);
  }
  _updateCam(dt) {
    if (!this.cam) { this.camPx = 0; return; }
    // follow the pitch of what is about to be played
    let sum = 0, c = 0;
    for (const n of this.notes) { if (n.t >= this.beat - 0.5 && n.t < this.beat + 3) { sum += n.m; c++; } if (n.t > this.beat + 3) break; }
    if (c) this.focus += (sum / c - this.focus) * Math.min(1, dt * 2.5);
    const r = this.rects.get(Math.round(this.focus)) || this.rects.get(this.lo);
    const target = (r ? r.x : 0) - this.W / 2;
    const max = Math.max(0, this.totalW - this.W);
    const t = Math.max(0, Math.min(max, target));
    this.camPx += (t - this.camPx) * Math.min(1, dt * 4);
  }
  _background(ctx) {
    if (!this._bg) {
      const c = document.createElement('canvas'); c.width = this.cv.width; c.height = this.cv.height;
      const g = c.getContext('2d'); g.scale(this.dpr, this.dpr);
      const T = this.T;
      const lg = g.createLinearGradient(0, 0, 0, this.H);
      lg.addColorStop(0, T.bg0); lg.addColorStop(1, T.bg1);
      g.fillStyle = lg; g.fillRect(0, 0, this.W, this.H);
      const rg = g.createLinearGradient(0, this.hitY - this.H * 0.35, 0, this.hitY);
      rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(1, this.opts.theme === 'light' ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.03)');
      g.fillStyle = rg; g.fillRect(0, 0, this.W, this.hitY);
      this._bg = c;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this._bg, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  noteColors(n) {
    const h = n.h === 'L' ? 'L' : 'R';
    if (this.opts.colorMode === 'rainbow') {
      const hue = (n.m % 12) * 30 + (h === 'L' ? 8 : 0);
      return { top: hsl(hue, 95, 78), mid: hsl(hue, 90, 60), bot: hsl(hue + 18, 85, 48), glow: null, hue };
    }
    return PALETTE[h];
  }
  draw(now, dt) {
    const ctx = this.ctx, W = this.W, H = this.H, hitY = this.hitY, ppb = this.pxPerBeat;
    this._updateCam(dt);
    this._background(ctx);
    // lanes: faint vertical separators at every C and F, octave shading
    ctx.save();
    ctx.globalAlpha = 1;
    for (const [m, r] of this.rects) {
      if (r.black) continue;
      const x = r.x - this.camPx;
      if (x + r.w < 0 || x > W) continue;
      if (m % 12 === 0 || m % 12 === 5) { ctx.fillStyle = m % 12 === 0 ? this.T.lane : this.T.lane2; ctx.fillRect(x - 0.5, 0, 1, hitY); }
    }
    // sustain pedal lane (right edge): where the score asks for pedal
    if (this.song?.pedal) {
      ctx.fillStyle = this.opts.theme === 'light' ? 'rgba(80,80,90,.18)' : 'rgba(255,255,255,.10)';
      for (const [a, b] of this.song.pedal) { const y1 = hitY - (a - this.beat) * ppb, y2 = hitY - (b - this.beat) * ppb; if (y1 < 0 || y2 > hitY) continue; ctx.fillRect(W - 5, Math.max(0, y2), 3, Math.min(hitY, y1) - Math.max(0, y2)); }
    }
    // beat grid scrolling with the music
    if (this.opts.showBeats && this.song) {
      const bl = (this.song.ts[0] * 4) / this.song.ts[1];
      const first = Math.floor(this.beat), last = Math.ceil(this.beat + this.opts.lookBeats);
      for (let b = first; b <= last; b++) {
        const y = hitY - (b - this.beat) * ppb;
        if (y < 0 || y > hitY) continue;
        const bar = Math.abs(b / bl - Math.round(b / bl)) < 1e-6;
        ctx.fillStyle = bar ? this.T.bar : this.T.beat;
        ctx.fillRect(0, y, W, bar ? 1.5 : 1);
      }
    }
    ctx.restore();

    // ---- key light beams (under notes)
    const activeKeys = new Map();
    for (const [m, p] of this.pressed) activeKeys.set(m, p);
    const sounding = this._sounding();
    for (const [m, hnd] of sounding) if (!activeKeys.has(m)) activeKeys.set(m, { hand: hnd, user: false });
    for (const [m, p] of activeKeys) {
      const k = this.keyRect(m); if (!k) continue;
      const hand = p.hand || (m < 60 ? 'L' : 'R');
      const g = ctx.createLinearGradient(0, hitY, 0, hitY - this.kh * 1.6);
      const col = p.ok === false ? '230,106,106' : p.ok === true ? '108,207,147' : (this.opts.colorMode === 'rainbow' ? null : PALETTE[hand].glow) || '120,173,230';
      g.addColorStop(0, `rgba(${col},.32)`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.fillRect(k.x, hitY - this.kh * 1.6, k.w, this.kh * 1.6);
    }

    // ---- ghost notes: the original score drawn as outlines when comparing a recording
    const top = this.beat + this.opts.lookBeats + 0.5;
    if (this.ghost) {
      ctx.save(); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2; ctx.strokeStyle = this.opts.theme === 'light' ? 'rgba(40,40,50,.45)' : 'rgba(255,255,255,.42)';
      for (const n of this.ghost) {
        if (n.t > top) break; if (n.t + n.d < this.beat - 0.3) continue;
        const k = this.keyRect(n.m); if (!k || k.x + k.w < 0 || k.x > W) continue;
        const yb = Math.min(hitY, hitY - (n.t - this.beat) * ppb), yt = hitY - (n.t + n.d - this.beat) * ppb;
        if (yb - yt < 3) continue;
        rr(ctx, k.x + 1.5, yt, k.w - 3, yb - yt - 2, 4); ctx.stroke();
      }
      ctx.restore();
    }
    // ---- falling notes
    const notes = this.notes;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.t > top) break;
      if (n.t + n.d < this.beat - 0.3) continue;
      const k = this.keyRect(n.m); if (!k) continue;
      if (k.x + k.w < 0 || k.x > W) continue;
      if (this.opts.hide[n.h === 'L' ? 'L' : 'R']) continue;
      const dim = this.hand === 'R' ? n.h === 'L' : this.hand === 'L' ? n.h !== 'L' : false;
      const st = this.state.get(n.id);
      const yb = hitY - (n.t - this.beat) * ppb, yt = hitY - (n.t + n.d - this.beat) * ppb;
      const h = Math.max(12, yb - yt - 3);       // 3px gap so repeated notes stay distinct
      const inset = k.black ? 1 : 2;
      const x = k.x + inset, w = k.w - inset * 2;
      let y = yb - h; let hh = h;
      if (y + hh > hitY) { hh = hitY - y; }         // clip at keyboard
      if (hh < 3) continue;
      const col = this.noteColors(n);
      const fade = Math.max(0.0, Math.min(1, (top - n.t) / 1.2));
      let alpha = (dim ? 0.28 : 1) * (st === 'miss' ? 0.35 : 1) * (0.5 + 0.5 * fade);
      if (st === 'hit' || st === 'early' || st === 'late') alpha *= Math.max(0, 1 - (this.beat - (n.t + n.d)) * 1.5);
      if (alpha <= 0.01) continue;
      const isNow = n.t <= this.beat + 1e-6 && n.t + n.d > this.beat;
      ctx.save();
      ctx.globalAlpha = alpha;
      const g = ctx.createLinearGradient(0, y, 0, y + hh);
      g.addColorStop(0, col.top); g.addColorStop(0.5, col.mid); g.addColorStop(1, col.bot);
      if (isNow && !dim) { ctx.shadowColor = col.glow ? `rgba(${col.glow},.55)` : hsl(col.hue, 70, 60); ctx.shadowBlur = 10; }
      ctx.fillStyle = st === 'miss' ? this.T.miss : st === 'hit' ? PALETTE.ok : st === 'early' ? PALETTE.early : st === 'late' ? PALETTE.late : g;
      rr(ctx, x, y, w, hh, Math.min(5, w / 2.6)); ctx.fill();
      ctx.shadowBlur = 0;
      // subtle edge highlight
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x + 1.5, y + 1.5, Math.max(1, w * 0.18), Math.max(0, hh - 3));
      if (n.st) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x, y, w, Math.min(3, hh)); }
      // label: finger number (when known and enabled) or note name
      if (w >= 14 && hh >= 15 && !dim) {
        ctx.fillStyle = this.T.label; ctx.font = `600 ${Math.min(12, w * 0.5)}px -apple-system, system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        const label = n.f && this.opts.fingers ? String(n.f) : midiToName(n.m, false, false);
        ctx.fillText(label, x + w / 2, y + hh - 5);
      }
      ctx.restore();
    }

    // ---- hit line
    ctx.fillStyle = this.T.hit; ctx.fillRect(0, hitY - 1, W, 2);

    // ---- keyboard
    this._keyboard(ctx, now, activeKeys);

    // ---- particles
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt / p.d; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += 180 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s * p.life + 0.4, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const [m, f] of this.flashes) if (now - f.t > 450) this.flashes.delete(m);
  }
  /** notes the song is playing right now: Map midi -> hand */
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
    const y0 = this.hitY, kh = this.kh;
    // base shadow / body
    ctx.fillStyle = this.T.bed; ctx.fillRect(0, y0, this.W, kh + 2);
    const whites = [], blacks = [];
    for (const [m, r] of this.rects) (r.black ? blacks : whites).push([m, r]);
    for (const [m, r] of whites) {
      const x = r.x - this.camPx; if (x + r.w < 0 || x > this.W) continue;
      const on = active.get(m) || this.targets.has(m) && 'target';
      const down = this.pressed.has(m) || (active.has(m));
      const off = down ? 3 : 0;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + kh);
      if (down) { g.addColorStop(0, '#d9d8d4'); g.addColorStop(0.6, '#ecebe7'); g.addColorStop(1, '#f6f5f2'); }
      else { g.addColorStop(0, '#efeeea'); g.addColorStop(0.75, '#fbfaf8'); g.addColorStop(1, '#e4e2dd'); }
      ctx.fillStyle = g;
      rr(ctx, x + 0.8, y0 + off - 6, r.w - 1.6, kh - off + 6, 5); ctx.fill();
      // tint when active
      const p = active.get(m);
      if (p) {
        const hand = p.hand || (m < 60 ? 'L' : 'R');
        const col = p.ok === false ? '230,106,106' : p.ok === true ? '108,207,147' : (PALETTE[hand].glow);
        const tg = ctx.createLinearGradient(0, y0, 0, y0 + kh);
        tg.addColorStop(0, `rgba(${col},.85)`); tg.addColorStop(1, `rgba(${col},.25)`);
        ctx.fillStyle = tg; rr(ctx, x + 0.8, y0 + off - 6, r.w - 1.6, kh - off + 6, 5); ctx.fill();
      }
      // target hint (what to play now)
      if (this.targets.has(m) && !p) {
        const pulse = 0.55 + 0.35 * Math.sin(now / 160);
        const col = PALETTE[this.targets.get(m) === 'L' ? 'L' : 'R'].glow;
        ctx.fillStyle = `rgba(${col},${0.35 * pulse})`; rr(ctx, x + 0.8, y0 - 6, r.w - 1.6, kh + 6, 5); ctx.fill();
        ctx.strokeStyle = `rgba(${col},${0.9 * pulse})`; ctx.lineWidth = 2; rr(ctx, x + 1.5, y0 - 5, r.w - 3, kh + 4, 5); ctx.stroke();
      }
      const fl = this.flashes.get(m);
      if (fl) { const a = 1 - (now - fl.t) / 450; ctx.fillStyle = (fl.kind === 'ok' ? 'rgba(108,207,147,' : 'rgba(230,106,106,') + 0.55 * a + ')'; rr(ctx, x + 0.8, y0 - 6, r.w - 1.6, kh + 6, 5); ctx.fill(); }
      // edge shading
      ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(x + r.w - 1.6, y0, 1, kh);
      // labels
      const showAll = this.opts.labels === 'all';
      if (m % 12 === 0 || (showAll && r.w >= 16)) {
        ctx.fillStyle = m % 12 === 0 ? '#6b6a66' : '#9a9893';
        ctx.font = `600 ${Math.min(11, r.w * 0.5)}px ui-rounded, -apple-system, system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText(m % 12 === 0 ? 'C' + (Math.floor(m / 12) - 1) : midiToName(m, false, false), x + r.w / 2, y0 + kh - 8);
      }
    }
    for (const [m, r] of blacks) {
      const x = r.x - this.camPx; if (x + r.w < 0 || x > this.W) continue;
      const p = active.get(m);
      const down = !!p;
      const h = r.h - (down ? 3 : 0);
      const g = ctx.createLinearGradient(x, 0, x + r.w, 0);
      g.addColorStop(0, '#0d0d0f'); g.addColorStop(0.5, '#2a2b2f'); g.addColorStop(1, '#0d0d0f');
      ctx.fillStyle = '#000'; rr(ctx, x - 1, y0 - 7, r.w + 2, h + 8, 4); ctx.fill();
      const gv = ctx.createLinearGradient(0, y0, 0, y0 + h);
      gv.addColorStop(0, '#2c2d31'); gv.addColorStop(0.75, '#161719'); gv.addColorStop(1, '#060607');
      ctx.fillStyle = gv; rr(ctx, x, y0 - 6, r.w, h + 6, 4); ctx.fill();
      // gloss
      const gl = ctx.createLinearGradient(x, 0, x + r.w, 0); gl.addColorStop(0, 'rgba(255,255,255,.14)'); gl.addColorStop(0.4, 'rgba(255,255,255,.03)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; rr(ctx, x + 1.5, y0 - 5, r.w - 3, h * 0.82, 3); ctx.fill();
      if (p) {
        const hand = p.hand || (m < 60 ? 'L' : 'R');
        const col = p.ok === false ? '230,106,106' : p.ok === true ? '108,207,147' : PALETTE[hand].glow;
        ctx.fillStyle = `rgba(${col},.75)`; rr(ctx, x, y0 - 6, r.w, h + 6, 4); ctx.fill();
      }
      if (this.targets.has(m) && !p) {
        const pulse = 0.55 + 0.35 * Math.sin(now / 160); const col = PALETTE[this.targets.get(m) === 'L' ? 'L' : 'R'].glow;
        ctx.fillStyle = `rgba(${col},${0.55 * pulse})`; rr(ctx, x, y0 - 6, r.w, h + 6, 4); ctx.fill();
        ctx.strokeStyle = `rgba(${col},${0.95 * pulse})`; ctx.lineWidth = 2; rr(ctx, x + 1, y0 - 5, r.w - 2, h + 4, 4); ctx.stroke();
      }
      const fl = this.flashes.get(m);
      if (fl) { const a = 1 - (now - fl.t) / 450; ctx.fillStyle = (fl.kind === 'ok' ? 'rgba(108,207,147,' : 'rgba(230,106,106,') + 0.7 * a + ')'; rr(ctx, x, y0 - 6, r.w, h + 6, 4); ctx.fill(); }
    }
    // keybed lip
    const lip = ctx.createLinearGradient(0, y0 - 8, 0, y0 + 2);
    lip.addColorStop(0, 'rgba(0,0,0,0)'); lip.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = lip; ctx.fillRect(0, y0 - 8, this.W, 10);
  }
}
