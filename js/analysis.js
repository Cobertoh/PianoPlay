// PianoPlay - performance analysis. Pure functions, no DOM: compares what was played (MIDI / touch /
// mic events) with what the score expects and produces the numbers shown in reports and history.
// Nothing here is a made-up score: every metric is a count or a ratio of matched notes.
//
//   expected : song notes [{id, t, d, m, h}]           (t, d in beats)
//   played   : [{m, t, d?, v?}]                         (t, d in beats on the same timeline)
//   opts     : { toSec(beat) -> seconds, win (s), tol (s), barLen (beats), from, to }
//
// Definitions
//   matched   – a played note with the right pitch within ±win of an expected note (one-to-one)
//   wrong     – an unmatched played note that sits where an unmatched expected note was (wrong key)
//   missed    – an expected note nobody played (and that was not replaced by a wrong key)
//   extra     – any other played note
//   early/late– matched notes more than ±tol away from the written time
//   accuracy  – matched / (expected + extra)        (every extra key press counts against you)
//   timing    – share of matched notes within ±tol
//   chords    – onsets with ≥2 notes in one hand; correct only if every note matched and the
//               notes started within ±tol of each other

export const DEFAULTS = { win: 0.3, tol: 0.09 };

export function analyze(expected, played, opts = {}) {
  const o = { ...DEFAULTS, barLen: 4, toSec: (b) => b * 0.5, ...opts };
  const from = o.from ?? -Infinity, to = o.to ?? Infinity;
  const exp = expected.filter((n) => n.t >= from - 1e-6 && n.t < to - 1e-6).map((n, i) => ({ ...n, _i: i, sec: o.toSec(n.t) }));
  const win = o.win;
  const ply = played.filter((p) => p.t >= from - win * 4 && p.t < to + 1).map((p, j) => ({ ...p, _j: j, sec: o.toSec(p.t) }));

  // ---- 1. pitch matching: all candidate pairs, closest first (greedy is near-optimal here)
  const byPitch = new Map();
  for (const e of exp) { if (!byPitch.has(e.m)) byPitch.set(e.m, []); byPitch.get(e.m).push(e); }
  const pairs = [];
  for (const p of ply) for (const e of byPitch.get(p.m) || []) { const dt = p.sec - e.sec; if (Math.abs(dt) <= win) pairs.push([Math.abs(dt), e, p, dt]); }
  pairs.sort((a, b) => a[0] - b[0]);
  const eM = new Map(), pM = new Set();
  for (const [, e, p, dt] of pairs) { if (eM.has(e._i) || pM.has(p._j)) continue; eM.set(e._i, { p, dt }); pM.add(p._j); }

  // ---- 2. wrong keys: unmatched played notes paired with unmatched expected notes close in time
  const freeE = exp.filter((e) => !eM.has(e._i));
  const freeP = ply.filter((p) => !pM.has(p._j));
  const wrongPairs = [];
  const cand = [];
  for (const p of freeP) for (const e of freeE) { const dt = Math.abs(p.sec - e.sec); if (dt <= win) cand.push([dt + Math.abs(p.m - e.m) * 0.002, e, p]); }
  cand.sort((a, b) => a[0] - b[0]);
  const eW = new Set(), pW = new Set();
  for (const [, e, p] of cand) { if (eW.has(e._i) || pW.has(p._j)) continue; eW.add(e._i); pW.add(p._j); wrongPairs.push({ expected: e, played: p }); }

  const missed = freeE.filter((e) => !eW.has(e._i));
  const extra = freeP.filter((p) => !pW.has(p._j));

  // ---- 3. timing
  const errs = []; let early = 0, late = 0, onTime = 0, shortHolds = 0;
  const noteRes = new Map();      // note id -> 'hit'|'early'|'late'|'miss'|'wrong'
  for (const e of exp) {
    const m = eM.get(e._i);
    if (m) {
      const ms = m.dt * 1000; errs.push(ms);
      const kind = m.dt < -o.tol ? 'early' : m.dt > o.tol ? 'late' : 'hit';
      if (kind === 'early') early++; else if (kind === 'late') late++; else onTime++;
      noteRes.set(e.id, kind);
      // held for less than half of a note that is at least a beat long
      if (m.p.d != null && e.d >= 1 && m.p.d < e.d * 0.5) shortHolds++;
    } else noteRes.set(e.id, eW.has(e._i) ? 'wrong' : 'miss');
  }
  const matched = eM.size;
  const mean = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0;
  const sd = errs.length > 1 ? Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / (errs.length - 1)) : 0;
  const meanAbs = errs.length ? errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length : 0;

  // ---- 4. chords (per hand, ≥2 notes starting together)
  const groups = new Map();
  for (const e of exp) { const k = (e.h === 'L' ? 'L' : 'R') + ':' + Math.round(e.t * 480); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  let chords = 0, chordsOk = 0; const badChords = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    chords++;
    const ms = g.map((e) => eM.get(e._i));
    const all = ms.every(Boolean);
    const spread = all ? (Math.max(...ms.map((x) => x.p.sec)) - Math.min(...ms.map((x) => x.p.sec))) : Infinity;
    if (all && spread <= o.tol) chordsOk++; else badChords.push({ t: g[0].t, bar: Math.floor(g[0].t / o.barLen + 1e-6), notes: g.map((e) => e.m), played: ms.filter(Boolean).map((x) => x.p.m), spread: Number.isFinite(spread) ? Math.round(spread * 1000) : null });
  }

  // ---- 5. per bar + sections
  const bars = new Map();
  const bar = (t) => Math.max(0, Math.floor(t / o.barLen + 1e-6));
  const B = (b) => { if (!bars.has(b)) bars.set(b, { bar: b, expected: 0, matched: 0, onTime: 0, missed: 0, wrong: 0, extra: 0 }); return bars.get(b); };
  for (const e of exp) { const x = B(bar(e.t)); x.expected++; const r = noteRes.get(e.id); if (r === 'hit' || r === 'early' || r === 'late') { x.matched++; if (r === 'hit') x.onTime++; } else if (r === 'wrong') x.wrong++; else x.missed++; }
  for (const p of extra) B(bar(p.t)).extra++;
  const barList = [...bars.values()].sort((a, b) => a.bar - b.bar);
  const sections = sectionStats(barList);

  const total = exp.length;
  const accuracy = total + extra.length ? matched / (total + extra.length) : 0;
  const timing = matched ? onTime / matched : 0;
  return {
    total, matched, correct: matched, wrong: wrongPairs.length, missed: missed.length, extra: extra.length,
    early, late, onTime, shortHolds,
    accuracy, noteAccuracy: total ? matched / total : 0, timing,
    meanErrMs: Math.round(mean), meanAbsErrMs: Math.round(meanAbs), sdMs: Math.round(sd),
    rushing: mean < -25 && errs.length > 8, dragging: mean > 25 && errs.length > 8,
    chords, chordsOk, badChords: badChords.slice(0, 20),
    bars: barList, best: sections.best, worst: sections.worst,
    noteRes, wrongPairs: wrongPairs.map((w) => ({ t: w.expected.t, want: w.expected.m, got: w.played.m })),
    missedNotes: missed.map((e) => ({ t: e.t, m: e.m, h: e.h })), extraNotes: extra.map((p) => ({ t: p.t, m: p.m })),
  };
}

/** Best and hardest stretch of 4 bars (2 for short pieces). Score = accuracy*0.7 + timing*0.3. */
export function sectionStats(barList) {
  const withNotes = barList.filter((b) => b.expected > 0);
  if (!withNotes.length) return { best: null, worst: null };
  const size = withNotes.length >= 12 ? 4 : withNotes.length >= 4 ? 2 : 1;
  const first = withNotes[0].bar, last = withNotes[withNotes.length - 1].bar;
  const map = new Map(barList.map((b) => [b.bar, b]));
  const wins = [];
  for (let s = first; s + size - 1 <= last; s += size) {
    let ex = 0, ma = 0, ot = 0, xt = 0;
    for (let b = s; b < s + size; b++) { const x = map.get(b); if (!x) continue; ex += x.expected; ma += x.matched; ot += x.onTime; xt += x.extra; }
    if (ex < 2) continue;
    const acc = ma / (ex + xt), tim = ma ? ot / ma : 0;
    wins.push({ from: s + 1, to: s + size, acc, timing: tim, score: acc * 0.7 + tim * 0.3, notes: ex });
  }
  if (!wins.length) return { best: null, worst: null };
  const best = wins.reduce((a, b) => (b.score > a.score ? b : a));
  const worst = wins.reduce((a, b) => (b.score < a.score ? b : a));
  // no 'hardest' section when every stretch scored the same
  return { best, worst: worst.score < best.score - 0.001 ? worst : null };
}

/** Guided ("wait") mode has no timing, so it is judged per step: did the right keys come without mistakes? */
export function analyzeGuided(steps, barLen = 4) {
  const bars = new Map();
  let clean = 0, wrong = 0, notes = 0, chords = 0, chordsOk = 0;
  for (const s of steps) {
    if (!s.done) continue;
    const b = Math.floor(s.t / barLen + 1e-6);
    if (!bars.has(b)) bars.set(b, { bar: b, expected: 0, matched: 0, onTime: 0, missed: 0, wrong: 0, extra: 0 });
    const x = bars.get(b);
    x.expected += s.notes.length; notes += s.notes.length;
    if (s.mistakes === 0) { clean++; x.matched += s.notes.length; x.onTime += s.notes.length; }
    else { x.wrong += s.mistakes; x.matched += Math.max(0, s.notes.length - 1); }
    wrong += s.mistakes;
    if (s.notes.length >= 2) { chords++; if (s.mistakes === 0) chordsOk++; }
  }
  const done = steps.filter((s) => s.done).length;
  const barList = [...bars.values()].sort((a, b) => a.bar - b.bar);
  const sec = sectionStats(barList);
  return { steps: steps.length, done, clean, accuracy: done ? clean / done : 0, wrong, notes, chords, chordsOk, bars: barList, best: sec.best, worst: sec.worst };
}

/** Stars from accuracy (shared by all modes). */
export const starsFor = (acc) => (acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : acc >= 0.55 ? 1 : 0);

/** Human-readable range "Measures 9–12" */
export const barsLabel = (s) => (!s ? '–' : s.from === s.to ? `Measure ${s.from}` : `Measures ${s.from}–${s.to}`);
