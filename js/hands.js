// PianoPlay - live hollow hands for the hand guide.
//
// A small skeletal model of each hand, seen from above the keyboard: a palm, four fingers with
// three joints each and a thumb, all in 3D (x along the keys, y into the keys, z height) and
// projected with a slight tilt. Each finger is solved with a tiny IK (curl coupled between the
// joints the way real fingers bend), so a finger reaches *down* into the key from a curved,
// relaxed position instead of sliding over it.
//
// Motion is continuous and driven by the score:
//  - the hand glides to the next position ahead of time (springs, wrist trailing the knuckles),
//  - the finger that plays next moves over its key and lifts slightly, then drops into the key,
//  - a sounding key is held down; the finger rises back to a light hover when it's released,
//  - the hand moves forward when fingers need black keys, and leans toward the player's body,
//  - a slow breathing motion keeps it alive while paused or waiting.
import { isBlack } from './music.js';
import { absWi } from './fingering.js';

const TILT = 0.58;                        // how much height lifts a point up the screen
const ZK = 1.45;                           // knuckle height above the keys (white-key widths)
// right-hand finger geometry in white-key widths (mirrored for the left hand)
const FING = {
  2: { off: -1.0, mcpY: 0.14, len: [1.36, 0.86, 0.7], w: [0.6, 0.53, 0.47], reach: 0.75 },
  3: { off: 0, mcpY: 0, len: [1.5, 0.96, 0.76], w: [0.62, 0.55, 0.48], reach: 0.7 },
  4: { off: 0.95, mcpY: 0.12, len: [1.42, 0.9, 0.72], w: [0.58, 0.51, 0.45], reach: 0.73 },
  5: { off: 1.8, mcpY: 0.36, len: [1.16, 0.78, 0.66], w: [0.5, 0.45, 0.41], reach: 0.81 },
};
const THUMB = { len: [1.55, 1.12, 0.9], w: [0.86, 0.7, 0.6] };
const BLACK_REACH = 0.47;
// natural fingertip spot of each finger relative to the hand centre (middle finger), toward the little finger = +
const NAT = { 1: -2.0, 2: -1.0, 3: 0, 4: 0.95, 5: 1.8 };
// how far each fingertip can move from its natural spot [toward thumb, toward little finger]
// (a comfortable large hand: about an octave from thumb to little finger)
const REACH = { 1: [-1.2, 1.2], 2: [-1.1, 0.9], 3: [-0.9, 0.9], 4: [-0.8, 0.9], 5: [-0.7, 1.35] };

// exact critically damped spring step
function spring(s, target, w, dt) {
  if (!Number.isFinite(s.x)) { s.x = target; s.v = 0; return; }
  const x = s.x - target, e = Math.exp(-w * dt);
  s.x = target + (x + (s.v + w * x) * dt) * e;
  s.v = (s.v - w * (s.v + w * x) * dt) * e;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** planar 3-segment finger IK: base at (0,0), tip target (D, Z). Curl of the 2nd joint = c x 1st. */
function solveFinger(L, c, D, Z, st) {
  const fk = (a, b) => { let x = 0, y = 0, th = a; for (let i = 0; i < L.length; i++) { x += L[i] * Math.cos(th); y -= L[i] * Math.sin(th); th += i === 0 ? b : b * c; } return [x, y]; };
  let a = st.a, b = st.b;
  for (let it = 0; it < 8; it++) {
    const [x, y] = fk(a, b), ex = D - x, ey = Z - y;
    if (ex * ex + ey * ey < 1e-5) break;
    const h = 1e-3, [xa, ya] = fk(a + h, b), [xb, yb] = fk(a, b + h);
    const j11 = (xa - x) / h, j21 = (ya - y) / h, j12 = (xb - x) / h, j22 = (yb - y) / h;
    // damped least squares
    const lam = 0.02, A = j11 * j11 + j21 * j21 + lam, B = j11 * j12 + j21 * j22, C = j12 * j12 + j22 * j22 + lam;
    const g1 = j11 * ex + j21 * ey, g2 = j12 * ex + j22 * ey, det = A * C - B * B;
    if (Math.abs(det) < 1e-9) break;
    a = clamp(a + (C * g1 - B * g2) / det, -0.7, 1.45);
    b = clamp(b + (A * g2 - B * g1) / det, 0.04, 1.75);
  }
  st.a = a; st.b = b;
  const pts = [[0, 0]]; let x = 0, y = 0, th = a;
  for (let i = 0; i < L.length; i++) { x += L[i] * Math.cos(th); y -= L[i] * Math.sin(th); pts.push([x, y]); th += i === 0 ? b : b * c; }
  return pts;
}

/** make sure a solved chain ends exactly on its target: spread any remaining error along the joints */
function land(j, tx, ty) {
  const ex = tx - j[3][0], ey = ty - j[3][1];
  if (Math.abs(ex) + Math.abs(ey) < 0.5) return j;
  return j.map((p, i) => { const w = Math.pow(i / 3, 1.4); return [p[0] + ex * w, p[1] + ey * w, p[2]]; });
}

export class HandRig {
  constructor(side) {
    this.side = side; this.sgn = side === 'R' ? 1 : -1;
    this.fing = {};
    for (let f = 1; f <= 5; f++) this.fing[f] = { x: { x: NaN, v: 0 }, z: { x: 0.3, v: 0 }, bk: { x: 0, v: 0 }, ik: { a: 0.6, b: 0.7 }, ev: [] };
    this.hx = { x: NaN, v: 0 }; this.hy = { x: 0, v: 0 }; this.wx = { x: NaN, v: 0 };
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
  slotOf(f) { return this.side === 'R' ? f - 1 : 5 - f; }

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
        const w = 2.2 * Math.max(0.08, 1 - age / 0.35);
        wSum += w; xSum += w * want(cur);
        if (age < 0.12 && mustT > -1) { must = { f, e: cur }; mustT = -1; }
      }
      if (nxt) {
        const toS = (nxt.t - beat) / bps;
        if (toS < 1.2) {
          const w = 2 / (1 + toS * 5);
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
    spring(this.hx, this.hxT, 14, dt);
    if (Number.isFinite(this.hx.x)) spring(this.wx, this.hx.x, 6, dt);
    // the hand rises a little while it travels (a leap is an arc, not a slide)
    spring(this.lift ||= { x: 0, v: 0 }, clamp(Math.abs(this.hx.v) * 0.06, 0, 0.6), 18, dt);
    const hx = this.hx.x;
    // 2) each finger: play, prepare, or rest - always within reach of where the hand actually is
    let fwd = 0, fwdN = 0;
    for (let f = 1; f <= 5; f++) {
      const F = this.fing[f], { cur, nxt } = info[f];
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
      // follow the hand tightly so fingers never trail behind a moving hand
      F.tx = tx; F.tbk = bk; F.tz = tz;
      spring(F.x, tx, engaged ? 34 : 26, dt);
      spring(F.z, tz, tz < F.z.x ? 60 : 24, dt);
      spring(F.bk, bk, 26, dt);
      if (f > 1 && engaged) { fwd += bk; fwdN++; }
    }
    // move the hand in toward the fallboard exactly as far as the engaged fingers need (black keys, wide reaches)
    const khu = this._khu || 5.4; let need = 0;
    for (let f = 2; f <= 5; f++) {
      const F = this.fing[f]; if (!S.down.has(f) && !S.next.has(f)) continue;
      const D0 = FING[f], sum = (D0.len[0] + D0.len[1] + D0.len[2]) * 0.93;
      const dx = F.tx - (this.hxT + sgn * D0.off), dz = ZK + this.lift.x + 0.26;
      const tipRel = khu * (D0.reach + (BLACK_REACH - D0.reach) * F.tbk);
      const room = sum * sum - dz * dz - dx * dx;
      const dyMax = room > 0 ? Math.sqrt(room) : 0;
      need = Math.max(need, khu + 0.75 + D0.mcpY - tipRel - dyMax);
    }
    { // thumb
      const F = this.fing[1];
      if (S.down.has(1) || S.next.has(1)) {
        const sum = (THUMB.len[0] + THUMB.len[1] + THUMB.len[2]) * 0.93, dx = F.tx - (this.hxT - sgn * 0.95), dz = 1.05 + this.lift.x + 0.26;
        const room = sum * sum - dz * dz - dx * dx, dyMax = room > 0 ? Math.sqrt(room) : 0;
        need = Math.max(need, khu + 0.75 + 1.55 - khu * (0.8 + (0.55 - 0.8) * F.tbk) - dyMax);
      }
    }
    spring(this.hy, clamp(Math.max(need, fwdN ? (fwd / fwdN) * 0.5 : 0), 0, 2.4), 20, dt);
    return Number.isFinite(this.hx.x);
  }

  /** Build the projected geometry. G: {u, y0, kh, H, wiX(wi), bodyX, now} */
  geometry(G) {
    const u = G.u, sgn = this.sgn, y0 = G.y0, kh = G.kh; this._khu = kh / u;
    const breathe = Math.sin(G.now / 1100 + this.phase);
    const hxPx = G.wiX(this.hx.x), wxPx = G.wiX(this.wx.x) + (G.bodyX - G.wiX(this.wx.x)) * 0.1;
    const mcpY = y0 + kh + 0.75 * u - this.hy.x * u + breathe * 0.04 * u;
    const zK = (ZK + breathe * 0.03 + (this.lift?.x || 0)) * u;
    const P = (x, y, z) => [x, y - z * TILT, z];
    const fingers = [];
    for (let f = 2; f <= 5; f++) {
      const D0 = FING[f], F = this.fing[f];
      const mx = hxPx + sgn * D0.off * u, my = mcpY + D0.mcpY * u;
      const tipZ = F.z.x * u, tipX = G.wiX(F.x.x);
      // a lifted finger rises from the knuckle: the tip comes up and slightly back, so on screen it stays over its key
      const tipY = y0 + kh * (D0.reach + (BLACK_REACH - D0.reach) * F.bk.x) + Math.max(0, tipZ) * TILT * 0.9;
      const dx = tipX - mx, dy = tipY - my, Dp = Math.hypot(dx, dy) || 1, ux = dx / Dp, uy = dy / Dp;
      let L = D0.len.map((l) => l * u); const sum = L[0] + L[1] + L[2], dist = Math.hypot(Dp, tipZ - zK);
      if (dist > sum * 0.97) L = L.map((l) => l * Math.min(1.08, dist / (sum * 0.97)));
      const pts = solveFinger(L, 0.72, Dp, tipZ - zK, F.ik);
      const j0 = pts.map(([s, h]) => P(mx + ux * s, my + uy * s, zK + h));
      const miss = Math.hypot(j0[3][0] - tipX, j0[3][1] - (tipY - tipZ * TILT)) / u;
      const j = land(j0, tipX, tipY - tipZ * TILT);
      fingers.push({ f, miss, j, w: D0.w.map((w) => w * u), tip: [tipX, tipY], down: this.state.down.has(f), next: this.state.next.has(f), dir: [ux, uy] });
    }
    // thumb from the base of the palm, bowing outward
    {
      const F = this.fing[1];
      const cx = hxPx - sgn * 0.95 * u, cy = mcpY + 1.55 * u, cz = (1.05 + (this.lift?.x || 0)) * u;
      const tipZ = F.z.x * u, tipX = G.wiX(F.x.x), tipY = y0 + kh * (0.8 + (0.55 - 0.8) * F.bk.x) + Math.max(0, tipZ) * TILT * 0.9;
      const dx = tipX - cx, dy = tipY - cy, Dp = Math.hypot(dx, dy) || 1, ux = dx / Dp, uy = dy / Dp;
      let L = THUMB.len.map((l) => l * u); const sum = L[0] + L[1] + L[2], dist = Math.hypot(Dp, tipZ - cz);
      if (dist > sum * 0.97) L = L.map((l) => l * Math.min(1.08, dist / (sum * 0.97)));
      const pts = solveFinger(L, 0.55, Dp, tipZ - cz, F.ik);
      const S = pts[pts.length - 1][0] || 1;
      const j0 = pts.map(([s, h]) => { const b = -sgn * 0.5 * u * Math.sin(Math.PI * Math.min(1, s / S)); return P(cx + ux * s - uy * b, cy + uy * s + ux * b, cz + h); });
      const miss = Math.hypot(j0[3][0] - tipX, j0[3][1] - (tipY - tipZ * TILT)) / u;
      const j = land(j0, tipX, tipY - tipZ * TILT);
      fingers.unshift({ f: 1, miss, j, w: THUMB.w.map((w) => w * u), tip: [tipX, tipY], down: this.state.down.has(1), next: this.state.next.has(1), dir: [ux, uy] });
    }
    // palm outline (screen space), knuckles to wrist
    const k = (f) => fingers.find((x) => x.f === f).j[0];
    const k2 = k(2), k3 = k(3), k4 = k(4), k5 = k(5), th = fingers[0].j;
    const wY = mcpY + 3.0 * u, wz = 1.25 * u;
    const wo = P(wxPx + sgn * 1.12 * u, wY, wz), wi = P(wxPx - sgn * 1.02 * u, wY, wz);
    const palm = [
      [k2[0] - sgn * 0.36 * u, k2[1] + 0.12 * u],
      [k2[0], k2[1] - 0.2 * u], [k3[0], k3[1] - 0.24 * u], [k4[0], k4[1] - 0.2 * u], [k5[0] + sgn * 0.06 * u, k5[1] - 0.16 * u],
      [k5[0] + sgn * 0.32 * u, k5[1] + 0.22 * u],
      [k5[0] + sgn * 0.3 * u + (wo[0] - k5[0]) * 0.5, k5[1] + (wo[1] - k5[1]) * 0.5],
      [wo[0], wo[1]], [wo[0], wo[1] + 0.3 * u], [wi[0], wi[1] + 0.3 * u], [wi[0], wi[1]],
      [th[1][0] - sgn * 0.3 * u, th[1][1] + 0.55 * u],
      [th[1][0] + sgn * 0.2 * u, th[1][1] - 0.3 * u],
    ];
    // forearm toward the player's body, overlapping the heel of the hand so there is no seam
    const fx = wxPx + (G.bodyX - wxPx) * 0.18, top = wY - 0.9 * u;
    const fore = [[wxPx + sgn * 1.05 * u, top], [fx + sgn * 1.25 * u, G.H + 30], [fx - sgn * 1.15 * u, G.H + 30], [wxPx - sgn * 0.98 * u, top]];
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
/** solid silhouette of a hand, grown by `grow` px */
export function drawSilhouette(g, geo, grow) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); geo.fore.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill();
  if (grow) { g.lineWidth = grow; g.stroke(); }
  smoothPath(g, geo.palm); g.fill(); if (grow) { g.lineWidth = grow; g.stroke(); }
  for (const F of geo.fingers) {
    for (let i = 0; i < 3; i++) {
      const a = F.j[i], b = F.j[i + 1];
      g.lineWidth = F.w[i] + grow; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
  }
}
/** anatomy lines drawn inside the outline: knuckles, joint creases, nails */
export function drawDetails(ctx, geo, col, a, u) {
  ctx.save(); ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(${col},${0.28 * a})`; ctx.lineWidth = Math.max(0.8, u * 0.045);
  // knuckle bumps
  for (const k of geo.knuckles) { ctx.beginPath(); ctx.arc(k[0], k[1] + u * 0.12, u * 0.2, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  // each finger's own contour, faint, so fingers that touch still read separately
  ctx.strokeStyle = `rgba(${col},${0.2 * a})`;
  for (const F of geo.fingers) {
    if (F.f === 1) continue;
    const j = F.j;
    for (const side of [1, -1]) {
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const a0 = j[Math.max(0, i - 1)], b0 = j[Math.min(3, i + 1)], dx = b0[0] - a0[0], dy = b0[1] - a0[1], L = Math.hypot(dx, dy) || 1;
        const hw = F.w[Math.min(2, i)] / 2 * (i === 0 ? 0.92 : 1);
        const x = j[i][0] - dy / L * hw * side, y = j[i][1] + dx / L * hw * side;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.strokeStyle = `rgba(${col},${0.28 * a})`;
  for (const F of geo.fingers) {
    const j = F.j;
    // joint creases across the finger
    for (const i of [1, 2]) {
      const a0 = j[i - 1], b0 = j[i + 1] || j[i], dx = b0[0] - a0[0], dy = b0[1] - a0[1], L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L, hw = F.w[i] * 0.28;
      ctx.beginPath(); ctx.moveTo(j[i][0] - nx * hw, j[i][1] - ny * hw); ctx.quadraticCurveTo(j[i][0] + dx / L * hw * 0.5, j[i][1] + dy / L * hw * 0.5, j[i][0] + nx * hw, j[i][1] + ny * hw); ctx.stroke();
    }
    // nail on the last segment
    const p = j[2], q = j[3], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    if (L > u * 0.25) {
      const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, w = F.w[2] * 0.27;
      const s0 = 0.42, s1 = 0.9;
      const ax = p[0] + dx * s0, ay = p[1] + dy * s0, bx = p[0] + dx * s1, by = p[1] + dy * s1;
      ctx.beginPath();
      ctx.moveTo(ax + nx * w, ay + ny * w); ctx.lineTo(bx + nx * w, by + ny * w);
      ctx.quadraticCurveTo(bx + ux * w * 1.1, by + uy * w * 1.1, bx - nx * w, by - ny * w);
      ctx.lineTo(ax - nx * w, ay - ny * w);
      ctx.strokeStyle = `rgba(${col},${0.22 * a})`; ctx.stroke();
      ctx.strokeStyle = `rgba(${col},${0.28 * a})`;
    }
  }
  ctx.restore();
}
