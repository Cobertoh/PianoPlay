// PianoPlay - fingering, hand assignment and hand positions for the hand guide.
//
// Fingering: the score's own finger numbers (n.f) are always kept. Every other note gets a
// *suggested* finger (n.fa) from a dynamic-programming search over the whole passage (Viterbi),
// with a cost model based on Parncutt et al. (1997), "An ergonomic model of keyboard fingering":
// comfortable / relaxed / practical spans between each pair of fingers, a heavy penalty for using
// the same finger on different notes in a row, thumb-under and finger-over crossings, weak fingers,
// thumbs and little fingers on black keys, and 3-4-5 awkwardness. Chords take the cheapest
// in-order set of fingers. Long rests let the hand reposition freely.
//
// Hand assignment: MIDI files often put both hands on one track. splitHands() decides, chord by
// chord, which notes each hand plays from where the hands are, how far a hand can stretch and how
// many fingers it has, instead of cutting the keyboard at middle C.
const WI = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
/** absolute white-key index (black keys sit half-way between their neighbours) */
export const absWi = (m) => Math.floor(m / 12) * 7 + WI[((m % 12) + 12) % 12];
const isBlackM = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

// ---------------------------------------------------------------- span table (right hand, semitones)
// [MinPrac, MinComf, MinRel, MaxRel, MaxComf, MaxPrac] for finger pairs (lower finger, higher finger)
const SPAN = {
  '1-2': [-5, -3, 1, 5, 8, 10], '1-3': [-4, -2, 3, 7, 10, 12], '1-4': [-3, -1, 5, 9, 12, 14], '1-5': [-1, 1, 7, 10, 13, 15],
  '2-3': [1, 1, 1, 2, 3, 5], '2-4': [1, 1, 3, 4, 5, 7], '2-5': [2, 2, 5, 6, 8, 10],
  '3-4': [1, 1, 1, 2, 2, 4], '3-5': [1, 1, 3, 4, 5, 7], '4-5': [1, 1, 1, 2, 3, 5],
};
/** cost of moving between two notes a semitone distance d apart (in the right hand's direction) with fingers fa -> fb */
function pairCost(fa, fb, d, aBlack, bBlack) {
  // same finger: fine to repeat a note, bad for a step, normal for a leap (the hand jumps; bass jumps use 5 again)
  if (fa === fb) return d === 0 ? 0.3 : Math.abs(d) >= 9 ? 2.5 : 6 + Math.abs(d) * 0.8;
  let lo = fa, hi = fb, dd = d;
  if (fa > fb) { lo = fb; hi = fa; dd = -d; }
  const [minP, minC, minR, maxR, maxC, maxP] = SPAN[`${lo}-${hi}`];
  let c = 0;
  if (dd < minC) c += 2 * (minC - dd); if (dd > maxC) c += 2 * (dd - maxC);
  if (dd >= 0 && dd < minR) c += minR - dd; if (dd > maxR) c += (lo === 1 ? 1 : 2) * (dd - maxR);
  if (dd < 0) c += 2.6 + (hi === 2 ? 1.5 : 0);                 // crossings; 2 is too close to the thumb to cross well                                          // a crossing (thumb under / finger over) costs a little
  if (dd < minP || dd > maxP) c += 10;                          // beyond what a hand can do without moving
  // crossings: going up with a lower finger after a higher one is only natural with the thumb under
  if (dd < 0 && lo !== 1) c += 6;
  if ((fa === 3 && fb === 4) || (fa === 4 && fb === 3)) c += 0.4;  // 3-4 is the weakest pair
  if (fb === 1 && bBlack) c += aBlack ? 0.5 : 2;                 // thumb on a black key
  if (fb === 5 && bBlack && !aBlack) c += 1;
  return c;
}

// ---------------------------------------------------------------- steps
function stepsOf(notes) {
  const out = []; let cur = null;
  for (const n of notes) {
    if (cur && Math.abs(n.t - cur.t) < 0.07) cur.notes.push(n);   // performed MIDI: chords are rarely exact
    else { cur = { t: n.t, notes: [n] }; out.push(cur); }
  }
  for (const s of out) s.notes.sort((a, b) => a.m - b.m);
  return out;
}
/** all in-order ways to put k notes (low -> high) on fingers; right hand ascending, left hand descending */
const combos = (() => {
  const memo = {};
  return (k, h) => {
    const key = k + h; if (memo[key]) return memo[key];
    const res = [];
    const rec = (start, acc) => { if (acc.length === k) { res.push(h === 'R' ? [...acc] : acc.map((f) => 6 - f)); return; } for (let f = start; f <= 5; f++) rec(f + 1, [...acc, f]); };
    rec(1, []);
    return (memo[key] = res);
  };
})();

/**
 * Suggest fingering for one hand's notes with a Viterbi search. Notes with a given finger (n.f) are
 * fixed; the rest get n.fa.
 */
export function fingerHand(notes, h) {
  const steps = stepsOf([...notes].sort((a, b) => a.t - b.t || a.m - b.m));
  if (!steps.length) return;
  const dir = h === 'R' ? 1 : -1;
  // candidate finger sets per step
  const cands = steps.map((st) => {
    const k = Math.min(5, st.notes.length);
    const ns = st.notes.length > 5 ? pickFive(st.notes) : st.notes;
    st.play = ns;
    let cs = combos(k, h);
    const fixed = ns.map((n) => (n.f >= 1 && n.f <= 5 ? n.f : 0));
    if (fixed.some(Boolean)) { const ok = cs.filter((c) => c.every((f, i) => !fixed[i] || fixed[i] === f)); if (ok.length) cs = ok; }
    // chord shape cost
    return cs.map((c) => {
      let cost = 0;
      for (let i = 1; i < ns.length; i++) {
        cost += 0.5 * pairCost(c[i - 1], c[i], (ns[i].m - ns[i - 1].m) * dir, isBlackM(ns[i - 1].m), isBlackM(ns[i].m));
      }
      for (const f of c) if (f >= 4) cost += 0.08;                // gentle preference for strong fingers
      return { c, cost };
    });
  });
  // Viterbi
  const score = [cands[0].map((x) => x.cost)], back = [cands[0].map(() => -1)];
  for (let s = 1; s < steps.length; s++) {
    const prev = steps[s - 1], cur = steps[s];
    const gap = cur.t - (prev.t + Math.min(...prev.play.map((n) => n.d)));
    const w = gap > 1.5 ? 0.15 : gap > 0.75 ? 0.5 : 1;             // a rest lets the hand move freely
    const sc = [], bk = [];
    cands[s].forEach((cb) => {
      let best = Infinity, bi = 0;
      cands[s - 1].forEach((ca, ai) => {
        const v = score[s - 1][ai] + w * transCost(prev.play, ca.c, cur.play, cb.c, dir);
        if (v < best) { best = v; bi = ai; }
      });
      sc.push(best + cb.cost); bk.push(bi);
    });
    score.push(sc); back.push(bk);
  }
  let i = score[score.length - 1].indexOf(Math.min(...score[score.length - 1]));
  for (let s = steps.length - 1; s >= 0; s--) {
    const c = cands[s][i].c;
    steps[s].play.forEach((n, j) => { if (!(n.f >= 1 && n.f <= 5)) n.fa = c[j]; });
    // notes beyond five in one hand: share the nearest finger
    for (const n of steps[s].notes) if (!steps[s].play.includes(n) && !(n.f >= 1)) {
      let bj = 0; steps[s].play.forEach((p, j) => { if (Math.abs(p.m - n.m) < Math.abs(steps[s].play[bj].m - n.m)) bj = j; });
      n.fa = c[bj];
    }
    i = back[s][i];
  }
}
function pickFive(ns) { const s = [...ns]; while (s.length > 5) s.splice(Math.floor(s.length / 2), 1); return s; }
function transCost(pa, fa, pb, fb, dir) {
  let cost = 0;
  pb.forEach((b, j) => {
    // compare with the previous note on the same finger if there is one (repeating a finger), else the nearest
    let ai = fa.indexOf(fb[j]);
    if (ai < 0 || pa[ai].m === b.m) {
      if (ai < 0) { ai = 0; pa.forEach((a, k) => { if (Math.abs(a.m - b.m) < Math.abs(pa[ai].m - b.m)) ai = k; }); }
    }
    cost += pairCost(fa[ai], fb[j], (b.m - pa[ai].m) * dir, isBlackM(pa[ai].m), isBlackM(b.m));
  });
  return cost / Math.max(1, pb.length) * (pb.length > 1 ? 1.4 : 1);
}

// ---------------------------------------------------------------- hand assignment
/** true when the hands look like a plain cut at middle C (what a single-track MIDI import does) */
export function isPitchSplit(notes) {
  if (!notes.length) return false;
  return notes.every((n) => (n.h === 'L') === (n.m < 60));
}
/**
 * Decide which hand plays each note. Works chord by chord: tries every split of the notes starting
 * at that moment (sorted by pitch, low ones to the left hand), scoring how far each hand would move,
 * how wide each hand would stretch (including keys it is still holding) and whether a hand gets more
 * than five notes. Hand positions follow the music. Mutates n.h.
 */
export function splitHands(notes) {
  const sorted = [...notes].sort((a, b) => a.t - b.t || a.m - b.m);
  const ps = sorted.map((n) => n.m).sort((a, b) => a - b);
  let L = ps[Math.floor(ps.length * 0.2)] ?? 48, R = ps[Math.floor(ps.length * 0.8)] ?? 72;   // running hand centres
  if (R - L < 9) { const c = (L + R) / 2; L = c - 4.5; R = c + 4.5; }
  const held = { L: [], R: [] }, last = { L: null, R: null };
  for (const st of stepsOf(sorted)) {
    for (const h of ['L', 'R']) held[h] = held[h].filter((n) => n.t + n.d > st.t + 0.05);
    const ns = st.notes; let best = null;
    for (let k = 0; k <= ns.length; k++) {
      const lo = ns.slice(0, k), hi = ns.slice(k);
      const cost = handCost(lo, held.L, L, 'L', last.L, st.t) + handCost(hi, held.R, R, 'R', last.R, st.t)
        + (lo.length && hi.length && lo[lo.length - 1].m > hi[0].m ? 50 : 0);
      if (!best || cost < best.cost) best = { k, cost };
    }
    const lo = ns.slice(0, best.k), hi = ns.slice(best.k);
    lo.forEach((n) => (n.h = 'L')); hi.forEach((n) => (n.h = 'R'));
    if (lo.length) { L += (avg(lo) - L) * 0.6; held.L.push(...lo); last.L = { ns: lo, t: st.t }; }
    if (hi.length) { R += (avg(hi) - R) * 0.6; held.R.push(...hi); last.R = { ns: hi, t: st.t }; }
    if (R - L < 7) { const c = (L + R) / 2; L = c - 3.5; R = c + 3.5; }
  }
  return notes;
}
const avg = (ns) => ns.reduce((s, n) => s + n.m, 0) / ns.length;
function handCost(ns, held, centre, h, last, t) {
  if (!ns.length) return 0;
  const all = [...ns, ...held.filter((x) => !ns.includes(x))];
  const ms = all.map((n) => n.m), span = Math.max(...ms) - Math.min(...ms);
  let c = ns.reduce((a, n) => a + Math.abs(n.m - centre), 0) * 0.15;   // stay near where the hand is
  if (last) {
    // continue the line this hand was just playing: distance to its latest notes, more so when recent
    const near = ns.reduce((a, n) => a + Math.min(...last.ns.map((p) => Math.abs(p.m - n.m))), 0);
    c += near * (t - last.t < 1.5 ? 0.3 : 0.12);
  }
  if (span > 12) c += (span - 12) * 4;                            // beyond an octave: very hard
  if (span > 14) c += 40;
  if (ns.length > 5) c += 60;
  // keep the hands on their own side of the keyboard when it is ambiguous
  c += h === 'L' ? Math.max(0, avg(ns) - 64) * 0.08 : Math.max(0, 56 - avg(ns)) * 0.08;
  return c;
}

/**
 * Scores often write a passage on one staff that is really played with both hands (cadenzas, runs
 * across the keyboard). Wherever one hand is silent for a while and the other hand's notes cover more
 * than one hand can reach, share those notes out with splitHands(). Returns how many notes moved.
 */
export function rebalanceHands(notes) {
  const sorted = [...notes].sort((a, b) => a.t - b.t);
  let moved = 0;
  for (const h of ['R', 'L']) {
    const o = h === 'R' ? 'L' : 'R';
    const other = sorted.filter((n) => (n.h === 'L' ? 'L' : 'R') === o);
    const mine = sorted.filter((n) => (n.h === 'L' ? 'L' : 'R') === h);
    if (!mine.length) continue;
    // silent stretches of the other hand
    const gaps = []; let free = -Infinity;
    for (const n of other) { if (n.t - free >= 1) gaps.push([free, n.t]); free = Math.max(free, n.t + n.d); }
    gaps.push([free, Infinity]);
    for (const [a, b] of gaps) {
      const seg = mine.filter((n) => n.t >= a - 0.01 && n.t < b);
      if (seg.length < 6) continue;
      // does any short window need more than one hand?
      const all = seg.map((n) => n.m); let wide = Math.max(...all) - Math.min(...all) > 24;
      for (let i = 0, j = 0; i < seg.length && !wide; i++) {
        while (seg[j].t < seg[i].t - 2) j++;
        let lo = Infinity, hi = -Infinity; for (let k = j; k <= i; k++) { lo = Math.min(lo, seg[k].m); hi = Math.max(hi, seg[k].m); }
        if (hi - lo > 15) wide = true;
      }
      if (!wide) continue;
      const before = seg.map((n) => n.h);
      // sweeping passages: the lower half of the register goes to the left hand, the upper half to the
      // right, with the hand that is already playing keeping the notes near the middle (no flip-flopping)
      // (the middle is taken locally, over the surrounding two beats, so each sweep is shared)
      const ord = [...seg].sort((x, y) => x.t - y.t || x.m - y.m);
      let cur = h;
      for (const n of ord) {
        const near = ord.filter((x) => Math.abs(x.t - n.t) <= 2).map((x) => x.m).sort((x, y) => x - y);
        const span = near[near.length - 1] - near[0], mid = near[Math.floor(near.length / 2)];
        if (span > 14) { if (n.m <= mid - 2) cur = 'L'; else if (n.m >= mid + 2) cur = 'R'; } else cur = h;
        n.h = cur;
      }
      seg.forEach((n, i) => { if (n.h !== before[i]) moved++; });
    }
  }
  return moved;
}

// ---------------------------------------------------------------- poses (kept for the stage API)
const fToSlot = (h, f) => (h === 'L' ? 5 - f : f - 1);
/**
 * Suggest fingering for both hands (n.fa) and return the hand positions for every onset:
 * {R: [pose], L: [pose]} where pose = {t, d, p, stretch, tips: [{m, f}], given}
 */
export function computeHandPoses(notes) {
  const out = { R: [], L: [] };
  for (const h of ['R', 'L']) {
    const mine = notes.filter((n) => (n.h === 'L' ? 'L' : 'R') === h);
    fingerHand(mine, h);
    for (const st of stepsOf(mine.sort((a, b) => a.t - b.t || a.m - b.m))) {
      const tips = st.notes.map((n) => ({ m: n.m, f: n.f >= 1 && n.f <= 5 ? n.f : n.fa }));
      const ps = tips.map((t) => absWi(t.m) - fToSlot(h, t.f));
      const p = ps.reduce((a, b) => a + b, 0) / ps.length;
      out[h].push({ t: st.t, d: Math.max(...st.notes.map((n) => n.d)), p, stretch: 1, tips, given: st.notes.every((n) => n.f >= 1 && n.f <= 5) });
    }
  }
  return out;
}
