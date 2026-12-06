// PianoPlay - live hollow hands for the hand guide.
//
// Each hand is drawn the way you see your own hands at the piano: fingers reaching up the keys from
// knuckles at the front edge, palm and wrist below. Fingers are tapered, jointed outlines with nails,
// built directly in screen space from the knuckle to the key each fingertip is on, so they always
// look like fingers (never stubs) and always land exactly on their key.
//
// Motion is continuous and driven by the score:
//  - the hand glides to where the coming notes are (never stretching past a real hand's reach),
//  - the finger that plays next moves over its key and lifts slightly, then drops into the key,
//  - a sounding key is held down; out-of-reach held notes are released (the pedal sustains them),
//  - the hand moves up the keys for black keys, lifts a little during leaps, and breathes while idle.
import { isBlack } from './music.js';
import { absWi } from './fingering.js';

// right-hand geometry in white-key widths (mirrored for the left hand)
// off: knuckle x from the middle knuckle; ky: knuckle y below the knuckle line; len: natural finger length
// w: widths at knuckle, middle joint, end joint, tip; depth: where the tip lands on a white key (fraction of key length)
const FING = {
  2: { off: -0.98, ky: 0.12, len: 2.75, w: [0.66, 0.6, 0.53, 0.47], depth: 0.7 },
  3: { off: 0, ky: 0, len: 3.0, w: [0.68, 0.62, 0.55, 0.48], depth: 0.64 },
  4: { off: 0.94, ky: 0.1, len: 2.85, w: [0.64, 0.58, 0.51, 0.45], depth: 0.67 },
  5: { off: 1.78, ky: 0.42, len: 2.25, w: [0.56, 0.5, 0.45, 0.4], depth: 0.76 },
};
const THUMB = { len: 2.7, w: [1.05, 0.82, 0.7, 0.58], depth: 0.84 };
const BLACK_DEPTH = 0.4;
const KNUCKLE = 0.62;   // knuckle line below the front edge of the keys
// natural fingertip spot of each finger relative to the hand centre (middle finger), toward the little finger = +
const NAT = { 1: -2.0, 2: -1.0, 3: 0, 4: 0.95, 5: 1.8 };
// how far each fingertip can move from its natural spot [toward thumb, toward little finger]
const REACH = { 1: [-1.2, 1.2], 2: [-1.1, 0.9], 3: [-0.9, 0.9], 4: [-0.8, 0.9], 5: [-0.7, 1.35] };

// exact critically damped spring step
function spring(s, target, w, dt) {
  if (!Number.isFinite(s.x)) { s.x = target; s.v = 0; return; }
  const x = s.x - target, e = Math.exp(-w * dt);
  s.x = target + (x + (s.v + w * x) * dt) * e;
  s.v = (s.v - w * (s.v + w * x) * dt) * e;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class HandRig {
  constructor(side) {
    this.side = side; this.sgn = side === 'R' ? 1 : -1;
    this.fing = {};
    for (let f = 1; f <= 5; f++) this.fing[f] = { x: { x: NaN, v: 0 }, z: { x: 0.3, v: 0 }, bk: { x: 0, v: 0 }, ev: [] };
    this.hx = { x: NaN, v: 0 }; this.hy = { x: 0, v: 0 }; this.wx = { x: NaN, v: 0 }; this.lift = { x: 0, v: 0 };
    this.phase = side === 'R' ? 0.7 : 2.3;
    this.state = {};
  }
  /** per-finger note events (score fingering, or the suggested one) */
  setNotes(notes) {
    for (let f = 1; f <= 5; f++) this.fing[f].ev = [];
    for (const n of notes) {
      if ((n.h === 'L' ? 'L' : 'R') !== this.side) continue;
      const f = n.f >= 1 && n.f <= 5 ? n.f : n.fa;
      if (f >= 1 && f <= 5) this.fing[f].ev.push({ t: n.t, d: n.d, m: n.m });
    }
    for (let f = 1; f <= 5; f++) this.fing[f].ev.sort((a, b) => a.t - b.t);
  }

  /**
   * Advance the rig. st: {beat, bps, playing, active:Set, dt, now}
   * Positions are kept in white-key-index space so the camera can pan freely.
   *
   * The hand goes to the notes; fingers never stretch beyond what a real hand can reach. A held
   * note whose key is out of reach after the hand moves on is released (the pedal keeps it sounding),
   * which is what pianists do in wide arpeggios like Liebestraum.
   */
  update(st) {
    const { beat, bps, dt } = st, sgn = this.sgn;
    const S = this.state; S.down = new Set(); S.next = new Set();
    // 1) where does the hand need to be? weighted by how soon each note comes
    let wSum = 0, xSum = 0, must = null, mustT = Infinity;
    const info = {};
    for (let f = 1; f <= 5; f++) {
      const ev = this.fing[f].ev;
      let lo = 0, hi = ev.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (ev[mid].t <= beat + 1e-3) lo = mid + 1; else hi = mid; }
      const cur = ev[lo - 1], nxt = ev[lo];
      info[f] = { cur, nxt };
      const want = (e) => absWi(e.m) - sgn * NAT[f];          // hand centre that puts finger f on its natural spot
      if (cur && beat < cur.t + Math.max(0.05, cur.d * 0.94)) {
        const age = (beat - cur.t) / bps;                     // a note matters while it is being struck, then less
        const w = 2.6 * Math.max(0.05, 1 - age / 0.25);
        wSum += w; xSum += w * want(cur);
        if (age < 0.12 && mustT > -1) { must = { f, e: cur }; mustT = -1; }
      }
      if (nxt) {
        const toS = (nxt.t - beat) / bps;
        if (toS < 0.5) {
          const w = 2 / (1 + toS * 12);
          wSum += w; xSum += w * want(nxt);
          if (toS < mustT) { must = { f, e: nxt }; mustT = toS; }
        }
      }
    }
    if (wSum) {
      let hx = xSum / wSum;
      // the soonest note must be reachable: clamp the hand into that finger's reach
      if (must) {
        const k = absWi(must.e.m), [r0, r1] = REACH[must.f];
        const lo = k - sgn * (NAT[must.f] + r0), hi = k - sgn * (NAT[must.f] + r1);
        hx = clamp(hx, Math.min(lo, hi), Math.max(lo, hi));
      }
      this.hxT = hx;
    }
    if (this.hxT == null) return false;
    spring(this.hx, this.hxT, Math.abs(this.hxT - this.hx.x) > 3 ? 30 : 22, dt);
    if (Number.isFinite(this.hx.x)) { spring(this.wx, this.hx.x, 16, dt); this.wx.x = clamp(this.wx.x, this.hx.x - 0.7, this.hx.x + 0.7); }
    // the hand rises a little while it travels (a leap is an arc, not a slide)
    spring(this.lift, clamp(Math.abs(this.hx.v) * 0.06, 0, 0.6), 18, dt);
    const hx = this.hx.x;
    // 2) each finger: play, prepare, or rest - always within reach of where the hand actually is
    let fwd = 0, fwdN = 0; const T = {};
    for (let f = 1; f <= 5; f++) {
      const { cur, nxt } = info[f];
      const nat = hx + sgn * NAT[f], [r0, r1] = REACH[f];
      const e0 = hx + sgn * (NAT[f] + r0), e1 = hx + sgn * (NAT[f] + r1), lo = Math.min(e0, e1), hi = Math.max(e0, e1);
      const reach = (k) => clamp(k, lo, hi);
      const inReach = (k) => k >= lo - 0.25 && k <= hi + 0.25;
      let tx = nat, bk = 0, tz = 0.32, engaged = false;
      const sounding = cur && beat < cur.t + Math.max(0.05, cur.d * 0.94);
      if (sounding && inReach(absWi(cur.m))) {
        tx = reach(absWi(cur.m)); bk = isBlack(cur.m) ? 1 : 0; engaged = true;
        const keyDown = st.active?.has(cur.m) || (st.playing && beat > cur.t - 0.01);
        tz = keyDown ? -0.26 : 0.04;
        if (keyDown) S.down.add(f); else S.next.add(f);
      } else if (nxt) {
        const toS = (nxt.t - beat) / bps;
        const freeFrom = cur ? cur.t + cur.d : nxt.t - 4;
        const lead = clamp(((nxt.t - Math.min(freeFrom, nxt.t)) / bps) * 0.85, 0.09, 0.5);
        if (toS < lead) {
          tx = reach(absWi(nxt.m)); bk = isBlack(nxt.m) ? 1 : 0; S.next.add(f); engaged = true;
          const k = 1 - toS / lead;
          const lift = 0.62 * Math.min(1, lead / 0.3);
          tz = k < 0.62 ? 0.32 + lift * Math.sin((k / 0.62) * Math.PI / 2) : (0.32 + lift) * Math.pow(1 - (k - 0.62) / 0.38, 1.6);
        }
      }
      if (!S.down.has(f)) tz += 0.05 * Math.sin(st.now / 640 + this.phase + f * 1.7) + this.lift.x * 0.6;
      T[f] = { tx, bk, tz, engaged };
    }
    // fingers keep their natural order (only the thumb passes under); free fingers make room
    const loc = (f) => (T[f].tx - hx) * sgn;
    for (let f = 3; f <= 5; f++) if (loc(f) < loc(f - 1) + 0.62) { if (!T[f].engaged) T[f].tx = hx + sgn * (loc(f - 1) + 0.62); else if (!T[f - 1].engaged) T[f - 1].tx = hx + sgn * (loc(f) - 0.62); }
    for (let f = 4; f >= 2; f--) if (loc(f) > loc(f + 1) - 0.62 && !T[f].engaged) T[f].tx = hx + sgn * (loc(f + 1) - 0.62);
    if (!T[1].engaged && loc(1) > loc(2) - 0.7) T[1].tx = hx + sgn * (loc(2) - 0.9);
    for (let f = 1; f <= 5; f++) {
      const F = this.fing[f], { tx, bk, tz, engaged } = T[f];
      F.tx = tx; F.tbk = bk; F.tz = tz;
      spring(F.x, tx, engaged ? 34 : 22, dt);
      spring(F.z, tz, tz < F.z.x ? 60 : 24, dt);
      spring(F.bk, bk, 26, dt);
      if (f > 1 && engaged) { fwd += bk; fwdN++; }
    }
    // move the hand up the keys as far as the engaged fingers need (black keys, long reaches)
    const khu = this._khu || 6; let need = 0;
    for (let f = 1; f <= 5; f++) {
      const F = this.fing[f]; if (!S.down.has(f) && !S.next.has(f)) continue;
      const D0 = f === 1 ? THUMB : FING[f];
      const baseX = f === 1 ? this.hxT - sgn * 1.25 : this.hxT + sgn * D0.off, baseY = f === 1 ? KNUCKLE + 1.75 : KNUCKLE + D0.ky;
      const dx = F.tx - baseX, maxL = D0.len * 1.06;
      const tipFromFront = khu * (1 - (D0.depth + (BLACK_DEPTH - D0.depth) * F.tbk));
      const dyMax = Math.sqrt(Math.max(0, maxL * maxL - dx * dx));
      need = Math.max(need, tipFromFront + baseY - dyMax);
    }
    spring(this.hy, clamp(Math.max(need, fwdN ? (fwd / fwdN) * 0.4 : 0), 0, 3), 20, dt);
    return Number.isFinite(this.hx.x);
  }

  /** Build the hand outline in screen space. G: {u, y0, kh, H, wiX(wi), bodyX, now} */
  geometry(G) {
    const u = G.u, sgn = this.sgn, y0 = G.y0, kh = G.kh; this._khu = kh / u;
    const breathe = Math.sin(G.now / 1100 + this.phase), lift = this.lift.x;
    const hxPx = G.wiX(this.hx.x), wxPx = G.wiX(this.wx.x) + (G.bodyX - G.wiX(this.wx.x)) * 0.1;
    const kY = y0 + kh + (KNUCKLE - this.hy.x - lift * 0.35 + breathe * 0.03) * u;   // knuckle line
    const sc = 1 + lift * 0.05;                                                       // a lifted hand is a touch closer
    const fingers = [];
    const build = (f, D0, bx, by, bow) => {
      const F = this.fing[f], z = F.z.x;
      const depth = D0.depth + (BLACK_DEPTH - D0.depth) * F.bk.x;
      // lifted fingertips rise up the keys a little; pressed ones sink toward you
      let tx = G.wiX(F.x.x), ty = y0 + kh * depth - Math.max(0, z) * 0.55 * u + Math.max(0, -z) * 0.5 * u;
      // a finger that isn't playing rests relaxed at its natural length instead of curling up to a fixed spot
      if (!this.state.down.has(f) && !this.state.next.has(f)) {
        const dx0 = tx - bx, rest = D0.len * (f === 1 ? 0.72 : 0.88) * u;
        ty = by - Math.sqrt(Math.max(rest * rest - dx0 * dx0, (rest * 0.5) ** 2)) - Math.max(0, z) * 0.3 * u;
      }
      let vx = tx - bx, vy = ty - by, d = Math.hypot(vx, vy) || 1;
      const Lmax = D0.len * 1.12 * u, miss = Math.max(0, d - Lmax) / u;
      if (d > Lmax) { tx = bx + vx / d * Lmax; ty = by + vy / d * Lmax; vx = tx - bx; vy = ty - by; d = Lmax; }
      const ux = vx / d, uy = vy / d, nx = -uy, ny = ux;
      // a shorter finger is a more curled one: the end segments foreshorten
      const curl = clamp(1 - d / (D0.len * u), 0, 0.6);
      const fr = [0, 0.5 + curl * 0.18, 0.8 + curl * 0.1, 1];
      const pts = fr.map((t, i) => { const b = Math.sin(Math.PI * t) * bow * u; return [bx + vx * t + nx * b, by + vy * t + ny * b]; });
      const ws = D0.w.map((w, i) => w * 1.12 * u * sc * (i === 3 ? 1 + Math.max(0, z) * 0.12 : 1));
      fingers.push({ f, miss, j: pts, w: ws, dir: [ux, uy], n: [nx, ny], down: this.state.down.has(f), next: this.state.next.has(f), tip: [tx, ty] });
    };
    for (let f = 2; f <= 5; f++) {
      const D0 = FING[f];
      build(f, D0, hxPx + sgn * D0.off * u * sc, kY + D0.ky * u, f === 2 ? 0.05 * sgn : f === 5 ? -0.06 * sgn : 0);
    }
    // thumb: from the base of the palm, bowing outward
    const tb = [hxPx - sgn * 1.25 * u * sc, kY + 1.75 * u];
    build(1, THUMB, tb[0], tb[1], -0.35 * sgn);
    const th = fingers.pop(); fingers.unshift(th);
    // palm
    const K = (f) => fingers.find((x) => x.f === f).j[0];
    const k2 = K(2), k3 = K(3), k4 = K(4), k5 = K(5);
    const wY = kY + 3.0 * u;
    const wo = [wxPx + sgn * 1.12 * u, wY], wi = [wxPx - sgn * 1.0 * u, wY];
    const tj = th.j[1];
    const palm = [
      [k2[0] - sgn * 0.34 * u, k2[1] + 0.1 * u],
      [k2[0], k2[1] - 0.6 * u], [k3[0], k3[1] - 0.66 * u], [k4[0], k4[1] - 0.6 * u], [k5[0], k5[1] - 0.5 * u],
      [k5[0] + sgn * 0.3 * u, k5[1] + 0.12 * u],
      [k5[0] + sgn * 0.36 * u + (wo[0] - k5[0]) * 0.4, k5[1] + (wo[1] - k5[1]) * 0.45],
      wo, [wo[0], wo[1] + 0.6 * u], [wi[0], wi[1] + 0.6 * u], wi,
      [tb[0] - sgn * 0.42 * u, tb[1] + 0.5 * u],
      [tj[0] - sgn * 0.2 * u, tj[1] + 0.25 * u],
      [tj[0] + sgn * 0.3 * u, tj[1] - 0.2 * u],
    ];
    const fx = wxPx + (G.bodyX - wxPx) * 0.16, top = wY - 0.8 * u;
    const fore = [[wo[0] - sgn * 0.04 * u, top], [fx + sgn * 1.22 * u, G.H + 30], [fx - sgn * 1.12 * u, G.H + 30], [wi[0] + sgn * 0.04 * u, top]];
    return { fingers, palm, fore, knuckles: [k2, k3, k4, k5] };
  }
}

// ---------------------------------------------------------------- drawing helpers
function smoothPath(g, pts) {
  const n = pts.length;
  g.beginPath();
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let m = mid(pts[n - 1], pts[0]); g.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) { const p = pts[i], q = mid(p, pts[(i + 1) % n]); g.quadraticCurveTo(p[0], p[1], q[0], q[1]); }
  g.closePath();
}
/** outline of one finger: tapered, with slight bulges at the joints and a rounded tip */
function fingerPath(g, F, grow = 0) {
  const j = F.j, [nx, ny] = F.n, [ux, uy] = F.dir;
  const half = F.w.map((w, i) => (w * (i === 1 || i === 2 ? 1.04 : 1) + grow) / 2);
  const L = j.map((p, i) => [p[0] + nx * half[i], p[1] + ny * half[i]]);
  const R = j.map((p, i) => [p[0] - nx * half[i], p[1] - ny * half[i]]);
  const tip = j[3], r = half[3];
  g.beginPath();
  g.moveTo(R[0][0], R[0][1]);
  g.quadraticCurveTo(R[1][0], R[1][1], (R[1][0] + R[2][0]) / 2, (R[1][1] + R[2][1]) / 2);
  g.quadraticCurveTo(R[2][0], R[2][1], R[3][0], R[3][1]);
  // rounded fingertip
  g.bezierCurveTo(R[3][0] + ux * r * 1.35, R[3][1] + uy * r * 1.35, L[3][0] + ux * r * 1.35, L[3][1] + uy * r * 1.35, L[3][0], L[3][1]);
  g.quadraticCurveTo(L[2][0], L[2][1], (L[2][0] + L[1][0]) / 2, (L[2][1] + L[1][1]) / 2);
  g.quadraticCurveTo(L[1][0], L[1][1], L[0][0], L[0][1]);
  g.closePath();
}
/** solid silhouette of a hand, grown by `grow` px */
export function drawSilhouette(g, geo, grow) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); geo.fore.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill();
  if (grow) { g.lineWidth = grow; g.stroke(); }
  smoothPath(g, geo.palm); g.fill(); if (grow) { g.lineWidth = grow; g.stroke(); }
  for (const F of geo.fingers) { fingerPath(g, F, grow); g.fill(); }
}
/** anatomy lines inside the outline: each finger's contour, knuckles, joint creases, nails */
export function drawDetails(ctx, geo, col, a, u) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(0.8, u * 0.045);
  // each finger's own outline, so fingers that touch the palm or each other still read separately
  ctx.strokeStyle = `rgba(${col},${0.2 * a})`;
  for (const F of geo.fingers) { if (F.f === 1) continue; fingerPath(ctx, F, 0); ctx.stroke(); }
  ctx.strokeStyle = `rgba(${col},${0.24 * a})`;
  // knuckles
  for (const k of geo.knuckles) { ctx.beginPath(); ctx.arc(k[0], k[1] + u * 0.14, u * 0.2, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  for (const F of geo.fingers) {
    const j = F.j, [nx, ny] = F.n, [ux, uy] = F.dir;
    // joint creases
    for (const i of [1, 2]) {
      const hw = F.w[i] * 0.3;
      ctx.beginPath(); ctx.moveTo(j[i][0] - nx * hw, j[i][1] - ny * hw); ctx.quadraticCurveTo(j[i][0] + ux * hw * 0.4, j[i][1] + uy * hw * 0.4, j[i][0] + nx * hw, j[i][1] + ny * hw); ctx.stroke();
    }
    // nail near the tip
    const p = j[2], q = j[3], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    if (L > u * 0.3) {
      const w = F.w[3] * 0.3, ax = p[0] + dx * 0.4, ay = p[1] + dy * 0.4, bx = q[0] + ux * F.w[3] * 0.18, by = q[1] + uy * F.w[3] * 0.18;
      ctx.beginPath();
      ctx.moveTo(ax + nx * w, ay + ny * w); ctx.lineTo(bx + nx * w, by + ny * w);
      ctx.quadraticCurveTo(bx + ux * w * 1.2, by + uy * w * 1.2, bx - nx * w, by - ny * w);
      ctx.lineTo(ax - nx * w, ay - ny * w); ctx.closePath();
      ctx.strokeStyle = `rgba(${col},${0.3 * a})`; ctx.stroke(); ctx.strokeStyle = `rgba(${col},${0.24 * a})`;
    }
  }
  ctx.restore();
}
