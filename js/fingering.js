// PianoPlay - fingering & hand positions for the hand guide.
//
// Uses the score's own finger numbers (n.f) wherever they exist. Notes without fingering get a
// *suggested* finger (n.fa) from a simple five-finger-position model: the hand covers five
// neighbouring white keys, stays put while the notes fit, shifts by the smallest amount when
// they don't, and stretches for chords wider than five keys. Every onset produces a "pose"
// (where each finger is), which the stage animates as the hollow hands.
const WI = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
/** absolute white-key index (black keys sit half-way between their neighbours) */
export const absWi = (m) => Math.floor(m / 12) * 7 + WI[((m % 12) + 12) % 12];
const isBlackM = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
// slot 0 = leftmost finger: RH thumb, LH little finger
const slotToF = (h, s) => (h === 'L' ? 5 - s : s + 1);
const fToSlot = (h, f) => (h === 'L' ? 5 - f : f - 1);

function stepsOfHand(notes, h) {
  const out = []; let cur = null;
  for (const n of notes) {
    if ((n.h === 'L' ? 'L' : 'R') !== h) continue;
    if (cur && Math.abs(n.t - cur.t) < 0.03) cur.notes.push(n);
    else { cur = { t: n.t, notes: [n] }; out.push(cur); }
  }
  for (const s of out) s.notes.sort((a, b) => a.m - b.m);
  return out;
}

/**
 * Compute poses for both hands. Adds `fa` (suggested finger) to notes without `f`.
 * Returns {R: [pose], L: [pose]} where pose = {t, d, p, stretch, tips: [{m, f}], given}
 */
export function computeHandPoses(notes) {
  const sorted = [...notes].sort((a, b) => a.t - b.t || a.m - b.m);
  const out = { R: [], L: [] };
  for (const h of ['R', 'L']) {
    const steps = stepsOfHand(sorted, h);
    if (!steps.length) continue;
    let p = absWi(steps[0].notes[0].m) - (h === 'R' ? 0 : 4);   // start with the first note under the outer finger
    for (const st of steps) {
      const xs = st.notes.map((n) => absWi(n.m));
      const lo = Math.min(...xs), hi = Math.max(...xs), span = hi - lo;
      const given = st.notes.filter((n) => n.f >= 1 && n.f <= 5);
      let stretch = 1;
      if (given.length) {
        // anchor the five-finger window on the score's fingering
        const n0 = given[0]; p = absWi(n0.m) - fToSlot(h, n0.f);
        if (given.length > 1) {
          const a = given[0], b = given[given.length - 1]; const ds = fToSlot(h, b.f) - fToSlot(h, a.f);
          if (ds) stretch = Math.max(0.7, Math.min(2.2, (absWi(b.m) - absWi(a.m)) / ds));
          p = absWi(a.m) - fToSlot(h, a.f) * stretch;
        }
      } else if (span > 4.5) {
        stretch = span / 4; p = lo;
      } else {
        // smallest move that keeps every note under a finger
        const minP = hi - 4, maxP = lo;
        p = Math.max(minP, Math.min(maxP, p));
        // avoid putting the thumb on a black key when the window can move
        const thumbSlot = h === 'R' ? 0 : 4;
        const onThumb = st.notes.find((n) => Math.round(absWi(n.m) - p) === thumbSlot && isBlackM(n.m));
        if (onThumb) { const alt = h === 'R' ? p - 1 : p + 1; if (alt >= minP && alt <= maxP) p = alt; }
      }
      // fingers for this step
      const used = new Set(); const tips = [];
      for (const n of st.notes) {
        let f = n.f;
        if (!(f >= 1 && f <= 5)) {
          let s = Math.round((absWi(n.m) - p) / stretch);
          s = Math.max(0, Math.min(4, s));
          while (used.has(slotToF(h, s)) && s < 4) s++;
          while (used.has(slotToF(h, s)) && s > 0) s--;
          f = slotToF(h, s); n.fa = f;
        }
        used.add(f); tips.push({ m: n.m, f });
      }
      const d = Math.max(...st.notes.map((n) => n.d));
      out[h].push({ t: st.t, d, p, stretch, tips, given: given.length === st.notes.length });
    }
  }
  return out;
}
