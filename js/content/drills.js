// PianoPlay - the drill library. Every drill is a parameterised generator that produces real note
// data (pitch, start, length, hand, finger) so it runs through the normal engine: falling notes,
// sheet music, guided/continuous modes, MIDI judging and analysis.
//
// A drill reference is {drill: id, params: {...}}; refKey() turns it into a stable string so the exact
// variant (e.g. "D major scale, hands together, 2 octaves, 80 bpm") can be saved to My Drills.
import { buildSong, nameToMidi, midiToName } from '../music.js';

export const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
export const MINOR_KEYS = ['A', 'E', 'B', 'F#', 'C#', 'G#', 'D', 'G', 'C', 'F', 'Bb', 'Eb'];
const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlackPc = (m) => BLACK.has(((m % 12) + 12) % 12);

// ---------------------------------------------------------------- fingering tables
// Right hand: [cycle of 7 fingers for degrees 1-7 (the tonic finger is also used at the bottom), top finger]
// Left hand:  [bottom finger, cycle of 7 for interior octaves, top finger]
// Sources: standard published scale fingerings (e.g. ABRSM / Hanon / Czerny tables). Keys whose
// fingering varies between editions are left without numbers rather than guessed.
const RH_MAJ = { C: ['1231234', 5], G: ['1231234', 5], D: ['1231234', 5], A: ['1231234', 5], E: ['1231234', 5], B: ['1231234', 5], F: ['1234123', 4], 'F#': ['2341231', 2], Db: ['2312341', 2], Ab: ['3412312', 3], Eb: ['3123412', 3], Bb: ['4123123', 4] };
const LH_MAJ = { C: [5, '1432132', 1], G: [5, '1432132', 1], D: [5, '1432132', 1], A: [5, '1432132', 1], E: [5, '1432132', 1], B: [4, '1321432', 1], F: [5, '1432132', 1], 'F#': [4, '4321321', 4], Db: [3, '3214321', 3], Ab: [3, '3214321', 3], Eb: [3, '3214321', 3], Bb: [3, '3214321', 3] };
const RH_MIN = { A: ['1231234', 5], E: ['1231234', 5], D: ['1231234', 5], G: ['1231234', 5], C: ['1231234', 5], B: ['1231234', 5], F: ['1234123', 4], 'F#': ['3412312', 3], 'C#': ['3412312', 3], 'G#': ['3412312', 3] };
const LH_MIN = { A: [5, '1432132', 1], E: [5, '1432132', 1], D: [5, '1432132', 1], G: [5, '1432132', 1], C: [5, '1432132', 1], B: [4, '1321432', 1], F: [5, '1432132', 1], 'F#': [4, '4321321', 4], 'C#': [3, '3214321', 3], 'G#': [3, '3214321', 3] };

export const SCALE_TYPES = {
  major: { name: 'Major', iv: [0, 2, 4, 5, 7, 9, 11] },
  natural: { name: 'Natural minor', iv: [0, 2, 3, 5, 7, 8, 10], minor: true },
  harmonic: { name: 'Harmonic minor', iv: [0, 2, 3, 5, 7, 8, 11], minor: true },
  melodic: { name: 'Melodic minor', iv: [0, 2, 3, 5, 7, 9, 11], down: [0, 2, 3, 5, 7, 8, 10], minor: true },
};

/** finger for note index i of an ascending scale of `len` notes (len = 7*oct + 1) */
export function scaleFinger(table, hand, i, len) {
  if (!table) return undefined;
  const top = len - 1;
  if (hand === 'R') { const [cyc, topF] = table; return i === top ? topF : +cyc[i % 7]; }
  const [bottom, cyc, topF] = table;
  return i === 0 ? bottom : i === top ? topF : +cyc[i % 7];
}
export function scaleFingering(root, type, hand) {
  const minor = SCALE_TYPES[type]?.minor;
  return (hand === 'R' ? (minor ? RH_MIN : RH_MAJ) : (minor ? LH_MIN : LH_MAJ))[root] || null;
}
const startOf = (root, hand) => { let s = 60 + PC[root]; if (s > 66) s -= 12; return hand === 'L' ? s - 12 : s; };

function scaleNotes({ root = 'C', type = 'major', hand = 'R', octaves = 1, rhythm = 'quarter' }) {
  const st = SCALE_TYPES[type];
  const dur = rhythm === 'eighth' ? 0.5 : rhythm === 'sixteenth' ? 0.25 : 1;
  const len = 7 * octaves + 1;
  const hands = hand === 'both' ? ['R', 'L'] : [hand];
  const notes = [];
  for (const h of hands) {
    const s = startOf(root, h); const fing = scaleFingering(root, type, h);
    const up = []; for (let o = 0; o < octaves; o++) for (const i of st.iv) up.push(s + o * 12 + i); up.push(s + octaves * 12);
    const downIv = st.down || st.iv;
    const down = []; for (let o = octaves - 1; o >= 0; o--) for (const i of [...downIv].reverse()) down.push(s + o * 12 + i);
    up.forEach((m, i) => notes.push({ t: i * dur, d: dur, m, h, f: scaleFinger(fing, h, i, len) }));
    down.forEach((m, k) => { const idx = len - 2 - k; notes.push({ t: (len + k) * dur, d: k === down.length - 1 ? Math.max(dur, 1) : dur, m, h, f: scaleFinger(fing, h, idx, len) }); });
  }
  return notes;
}
function chromaticNotes({ hand = 'R', octaves = 1, root = 'C' }) {
  const hands = hand === 'both' ? ['R', 'L'] : [hand];
  const notes = [];
  for (const h of hands) {
    const s = startOf(root, h); const n = 12 * octaves;
    const fing = (m, first) => { const pc = ((m % 12) + 12) % 12; if (isBlackPc(m)) return 3; if (first) return 1; if (h === 'R') return pc === 5 || pc === 0 ? 2 : 1; return pc === 4 || pc === 11 ? 2 : 1; };
    for (let i = 0; i <= n; i++) notes.push({ t: i * 0.5, d: 0.5, m: s + i, h, f: fing(s + i, i === 0) });
    for (let k = 1; k <= n; k++) notes.push({ t: (n + k) * 0.5, d: k === n ? 1 : 0.5, m: s + n - k, h, f: fing(s + n - k, k === n) });
  }
  return notes;
}

// ---------------------------------------------------------------- arpeggios
// Root position, white-key roots only (fingering for black-key roots differs per key).
const ARP_RH = { major: { C: 1, G: 1, F: 1, D: 1, A: 1, E: 1 }, minor: { A: 1, D: 1, E: 1, C: 1, G: 1 } };
function arpeggioNotes({ root = 'C', quality = 'major', hand = 'R', octaves = 2, rhythm = 'eighth' }) {
  const iv = quality === 'minor' ? [0, 3, 7] : [0, 4, 7];
  const dur = rhythm === 'sixteenth' ? 0.25 : rhythm === 'quarter' ? 1 : 0.5;
  const fingerOK = !!ARP_RH[quality]?.[root];
  const hands = hand === 'both' ? ['R', 'L'] : [hand];
  const notes = [];
  for (const h of hands) {
    const s = startOf(root, h);
    const up = []; for (let o = 0; o < octaves; o++) for (const i of iv) up.push(s + o * 12 + i); up.push(s + octaves * 12);
    const len = up.length;
    // RH 1-2-3 per octave, 5 on top (1 octave: 1-2-3-5); LH 5-4-2 bottom octave, 1-4-2 after, 1 on top
    const f = (i) => {
      if (!fingerOK) return undefined;
      if (h === 'R') return i === len - 1 ? 5 : [1, 2, 3][i % 3];
      if (i === len - 1) return 1;
      if (i === 0) return 5;
      return [1, 4, 2][i % 3];
    };
    up.forEach((m, i) => notes.push({ t: i * dur, d: dur, m, h, f: f(i) }));
    for (let k = 1; k < len; k++) { const idx = len - 1 - k; notes.push({ t: (len - 1 + k) * dur, d: k === len - 1 ? 1 : dur, m: up[idx], h, f: f(idx) }); }
  }
  return notes;
}

// ---------------------------------------------------------------- chords
const TRIAD = { major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8] };
const SEVENTH = { maj7: [0, 4, 7, 11], dom7: [0, 4, 7, 10], min7: [0, 3, 7, 10], half: [0, 3, 6, 10], dim7: [0, 3, 6, 9] };
const QUAL_NAME = { major: 'major', minor: 'minor', dim: 'diminished', aug: 'augmented', maj7: 'major 7th', dom7: 'dominant 7th', min7: 'minor 7th', half: 'half-diminished 7th', dim7: 'diminished 7th' };
function inversionsOf(iv, base) { const out = [iv.map((i) => base + i)]; for (let k = 1; k < iv.length; k++) { const p = out[k - 1]; out.push([...p.slice(1), p[0] + 12]); } return out; }
// triad fingerings: RH root 1-3-5, 1st inv 1-2-5, 2nd inv 1-3-5 · LH root 5-3-1, 1st inv 5-3-1, 2nd inv 5-2-1
const TRI_F = { R: [[1, 3, 5], [1, 2, 5], [1, 3, 5]], L: [[5, 3, 1], [5, 3, 1], [5, 2, 1]] };
const SEV_F = { R: [[1, 2, 3, 5], [1, 2, 3, 5], [1, 2, 4, 5], [1, 2, 4, 5]], L: [[5, 3, 2, 1], [5, 4, 2, 1], [5, 3, 2, 1], [5, 4, 2, 1]] };
function inversionNotes({ root = 'C', quality = 'major', hand = 'R', style = 'block' }) {
  const iv = TRIAD[quality] || SEVENTH[quality];
  const four = iv.length === 4;
  const hands = hand === 'both' ? ['R', 'L'] : [hand];
  const notes = [];
  for (const h of hands) {
    const base = startOf(root, h);
    const inv = inversionsOf(iv, base);
    const top = inversionsOf(iv, base + 12)[0];
    const seq = [...inv.map((c, k) => [c, k]), [top, 0], ...inv.slice(1).reverse().map((c, k) => [c, inv.length - 1 - k])];
    const F = (four ? SEV_F : TRI_F)[h];
    const step = style === 'broken' ? iv.length * 0.5 + 1 : 2;
    seq.forEach(([ch, k], i) => {
      const t = i * step;
      if (style === 'broken') ch.forEach((m, j) => notes.push({ t: t + j * 0.5, d: 0.5, m, h, f: F[k][j] }));
      else ch.forEach((m, j) => notes.push({ t, d: 2, m, h, f: F[k][j] }));
    });
  }
  return notes;
}
const DEG = [0, 2, 4, 5, 7, 9, 11];
export const PROGRESSIONS = {
  'I–IV–V–I': [[1, 'major'], [4, 'major'], [5, 'major'], [1, 'major']],
  'I–V–vi–IV': [[1, 'major'], [5, 'major'], [6, 'minor'], [4, 'major']],
  'I–vi–IV–V': [[1, 'major'], [6, 'minor'], [4, 'major'], [5, 'major']],
  'ii–V–I': [[2, 'min7'], [5, 'dom7'], [1, 'maj7']],
  'I–IV–ii–V–I': [[1, 'major'], [4, 'major'], [2, 'minor'], [5, 'dom7'], [1, 'major']],
};
function progressionNotes({ root = 'C', prog = 'I–IV–V–I', style = 'block' }) {
  const P = PROGRESSIONS[prog];
  let prev = null; const notes = [];
  P.forEach(([deg, q], i) => {
    const rpc = (PC[root] + DEG[deg - 1]) % 12;
    const iv = TRIAD[q] || SEVENTH[q];
    const cands = []; for (const base of [48 + rpc, 60 + rpc]) for (const ch of inversionsOf(iv, base)) cands.push(ch);
    const centre = prev ? prev.reduce((a, b) => a + b, 0) / prev.length : 67;
    cands.sort((a, b) => Math.abs(a.reduce((x, y) => x + y, 0) / a.length - centre) - Math.abs(b.reduce((x, y) => x + y, 0) / b.length - centre));
    const ch = cands.find((c) => c[0] >= 58 && c[c.length - 1] <= 81) || cands[0];
    prev = ch;
    const t = i * 4, bass = 36 + rpc + (rpc < 4 ? 12 : 0);
    if (style === 'broken') { for (let r = 0; r < 2; r++) ch.forEach((m, j) => notes.push({ t: t + r * 2 + j * (2 / ch.length), d: 2 / ch.length, m, h: 'R' })); }
    else ch.forEach((m) => notes.push({ t, d: 4, m, h: 'R' }));
    notes.push({ t, d: 4, m: bass, h: 'L', f: 5 });
  });
  return { notes, pedal: P.map((_, i) => [i * 4 + 0.15, i * 4 + 3.9]) };
}

// ---------------------------------------------------------------- helpers for patterned drills
const N = (seq, h, dur = 1, t0 = 0) => seq.map(([n, f], i) => ({ t: t0 + i * dur, d: dur, m: typeof n === 'number' ? n : nameToMidi(n), h, f }));
function seeded(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; }; }
const transpose = (notes, k) => notes.map((n) => ({ ...n, m: n.m + k }));

// ---------------------------------------------------------------- the catalog
export const CATEGORIES = [
  { id: 'scales', title: 'Scales', blurb: 'Major, minor and chromatic, with standard fingering.' },
  { id: 'arpeggios', title: 'Arpeggios', blurb: 'Broken triads across the keyboard.' },
  { id: 'chords', title: 'Chords', blurb: 'Inversions, broken chords and progressions.' },
  { id: 'fingers', title: 'Finger technique', blurb: 'Independence, strength and evenness.' },
  { id: 'hands', title: 'Hand coordination', blurb: 'Different rhythms and roles in each hand.' },
  { id: 'rhythm', title: 'Rhythm', blurb: 'Note values, dotted rhythms and syncopation.' },
  { id: 'reading', title: 'Sight-reading', blurb: 'Fresh exercises you have never seen.' },
  { id: 'advanced', title: 'Advanced technique', blurb: 'Trills, octaves, leaps, ornaments, pedal.' },
];
const keyOpts = (keys) => keys.map((k) => [k, k]);
const HAND3 = [['R', 'Right'], ['L', 'Left'], ['both', 'Both']];

export const DRILLS = [
  // ----- scales
  { id: 'scale', cat: 'scales', level: 1, title: (p) => `${p.root} ${SCALE_TYPES[p.type].name.toLowerCase()} scale`, skills: (p) => ['scales-major', ...(p.type !== 'major' ? ['scales-minor'] : []), 'finger-crossing', ...(p.octaves > 1 ? ['scales-two-octave'] : [])],
    desc: 'Up and down with the standard fingering. The thumb passes under (going up in the right hand) and the 3rd or 4th finger crosses over (coming down).',
    how: ['Keep the wrist level and let the thumb travel under the palm early, before it is needed.', 'Aim for even volume – no bump when the thumb plays.', 'Start at 50–60% speed in Guided mode, then move to Continuous at full tempo.'],
    params: { root: { label: 'Key', options: keyOpts(MAJOR_KEYS), def: 'C' }, type: { label: 'Scale', options: Object.entries(SCALE_TYPES).map(([k, v]) => [k, v.name]), def: 'major' }, hand: { label: 'Hand', options: HAND3, def: 'R' }, octaves: { label: 'Octaves', options: [[1, '1'], [2, '2']], def: 1 }, rhythm: { label: 'Notes', options: [['quarter', 'Quarters'], ['eighth', 'Eighths'], ['sixteenth', 'Sixteenths']], def: 'quarter' }, tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: (p) => ({ notes: scaleNotes(p), key: SCALE_TYPES[p.type].minor ? p.root + 'm' : p.root }),
    note: (p) => (scaleFingering(p.root, p.type, 'R') ? '' : `Fingering for ${p.root} ${SCALE_TYPES[p.type].name.toLowerCase()} varies between editions, so finger numbers are not shown – ask your teacher or use your edition's fingering.`) },
  { id: 'chromatic', cat: 'scales', level: 2, title: () => 'Chromatic scale', skills: () => ['scales-chromatic', 'finger-crossing'],
    desc: 'Every key, white and black. Finger 3 on all black keys, the thumb on white keys, and finger 2 where two white keys sit next to each other.',
    how: ['Keep the hand close to the black keys so the thumb doesn\'t have far to travel.', 'Listen for perfectly even half steps.'],
    params: { root: { label: 'Start', options: keyOpts(['C', 'D', 'E', 'F', 'G', 'A']), def: 'C' }, hand: { label: 'Hand', options: HAND3, def: 'R' }, octaves: { label: 'Octaves', options: [[1, '1'], [2, '2']], def: 1 }, tempo: { label: 'Tempo', bpm: true, def: 70 } },
    make: (p) => ({ notes: chromaticNotes(p), key: 'C' }) },
  // ----- arpeggios
  { id: 'arpeggio', cat: 'arpeggios', level: 2, title: (p) => `${p.root} ${p.quality} arpeggio`, skills: (p) => ['arpeggios', ...(p.octaves > 1 ? ['arpeggios-wide'] : [])],
    desc: 'The notes of the triad, one after another, travelling up and down. The thumb passes under on every octave.',
    how: ['Let the elbow lead the hand sideways – don\'t stretch the fingers.', 'Use a slight wrist rotation toward the direction of travel.', 'Practise the thumb-pass alone: 3 → 1 → 3 slowly before the full arpeggio.'],
    params: { root: { label: 'Root', options: keyOpts(['C', 'G', 'D', 'A', 'E', 'F']), def: 'C' }, quality: { label: 'Chord', options: [['major', 'Major'], ['minor', 'Minor']], def: 'major' }, hand: { label: 'Hand', options: HAND3, def: 'R' }, octaves: { label: 'Octaves', options: [[1, '1'], [2, '2']], def: 2 }, rhythm: { label: 'Notes', options: [['quarter', 'Quarters'], ['eighth', 'Eighths'], ['sixteenth', 'Sixteenths']], def: 'eighth' }, tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: (p) => ({ notes: arpeggioNotes(p), key: p.quality === 'minor' ? p.root + 'm' : p.root }),
    note: (p) => (ARP_RH[p.quality]?.[p.root] ? '' : `Finger numbers are only shown for white-key roots with a standard fingering; ${p.root} ${p.quality} is played without them here.`) },
  { id: 'wide-arp', cat: 'arpeggios', level: 4, title: () => 'Wide left-hand arpeggios', skills: () => ['arpeggios-wide', 'large-leaps', 'pedaling'],
    desc: 'Spread left-hand accompaniment over two octaves under a held melody, as in Romantic pieces like Liebestraum No. 3 or the Chopin Nocturnes.',
    how: ['Move the whole arm in an arc, keeping the hand relaxed and close to the keys.', 'Change the pedal with every new harmony (just after the bass note).', 'Keep the melody singing above the accompaniment.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 60 } },
    make: () => {
      const bars = [['Ab1', 'Eb2', 'C3', 'Ab3', 'Eb3', 'C3'], ['Db2', 'Ab2', 'F3', 'Db4', 'Ab3', 'F3'], ['Eb2', 'Bb2', 'G3', 'Db4', 'Bb3', 'G3'], ['Ab1', 'Eb2', 'C3', 'Ab3', 'Eb3', 'C3']];
      const mel = [['C5', 'Db5'], ['F5', 'Eb5'], ['Db5', 'Bb4'], ['C5', 'Ab4']];
      const notes = [];
      bars.forEach((b, i) => { b.forEach((n, j) => notes.push({ t: i * 3 + j * 0.5, d: 0.5, m: nameToMidi(n), h: 'L' })); mel[i].forEach((n, j) => notes.push({ t: i * 3 + j * 1.5, d: 1.5, m: nameToMidi(n), h: 'R' })); });
      return { notes, key: 'Ab', ts: [3, 4], pedal: bars.map((_, i) => [i * 3 + 0.1, i * 3 + 2.9]) };
    } },
  // ----- chords
  { id: 'inversions', cat: 'chords', level: 1, title: (p) => `${p.root} ${QUAL_NAME[p.quality]} – inversions`, skills: (p) => [(p.quality === 'major' || p.quality === 'minor') ? 'triads' : TRIAD[p.quality] ? 'triads-dim-aug' : 'seventh-chords', 'inversions', ...(p.style === 'broken' ? ['broken-chords'] : [])],
    desc: 'Root position, then each inversion, up to the octave and back. The same three (or four) notes – only the bottom note changes.',
    how: ['Look at the shape before you play: in 1st inversion the gap (a 4th) is at the top, in 2nd inversion it is at the bottom.', 'Move from the arm; keep the fingers shaped over the next chord before you land.'],
    params: { root: { label: 'Root', options: keyOpts(MAJOR_KEYS), def: 'C' }, quality: { label: 'Chord', options: Object.entries(QUAL_NAME).map(([k, v]) => [k, v[0].toUpperCase() + v.slice(1)]), def: 'major' }, hand: { label: 'Hand', options: HAND3, def: 'R' }, style: { label: 'Style', options: [['block', 'Block'], ['broken', 'Broken']], def: 'block' }, tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: (p) => ({ notes: inversionNotes(p), key: ['minor', 'dim', 'min7', 'half', 'dim7'].includes(p.quality) ? p.root + 'm' : p.root }) },
  { id: 'progression', cat: 'chords', level: 2, title: (p) => `${p.root} major: ${p.prog}`, skills: () => ['progressions', 'roman-numerals', 'inversions'],
    desc: 'A common chord progression with smooth voice-leading: the right hand moves to the nearest inversion, the left hand plays the root.',
    how: ['Say the Roman numerals out loud as you play.', 'Keep common notes in the same fingers when the chord changes.'],
    params: { root: { label: 'Key', options: keyOpts(['C', 'G', 'D', 'A', 'F', 'Bb', 'Eb']), def: 'C' }, prog: { label: 'Progression', options: Object.keys(PROGRESSIONS).map((k) => [k, k]), def: 'I–IV–V–I' }, style: { label: 'Right hand', options: [['block', 'Block'], ['broken', 'Broken']], def: 'block' }, tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: (p) => ({ ...progressionNotes(p), key: p.root }) },
  { id: 'broken-chords', cat: 'chords', level: 2, title: (p) => `Broken chords in ${p.root}`, skills: () => ['broken-chords', 'triads'],
    desc: 'Each triad of the I–IV–V–I progression split into a rising and falling pattern (1-3-5-3), right hand over left-hand roots.',
    how: ['Keep the hand in one position per chord – no reaching.', 'Play evenly; the top note should not be louder.'],
    params: { root: { label: 'Key', options: keyOpts(['C', 'G', 'F', 'D']), def: 'C' }, tempo: { label: 'Tempo', bpm: true, def: 76 } },
    make: (p) => {
      const notes = []; const base = startOf(p.root, 'R');
      [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]].forEach((iv, b) => {
        [0, 1, 2, 1, 0, 1, 2, 1].forEach((k, i) => notes.push({ t: b * 4 + i * 0.5, d: 0.5, m: base + iv[k], h: 'R', f: [1, 3, 5][k] }));
        notes.push({ t: b * 4, d: 4, m: base - 12 + iv[0], h: 'L', f: 5 });
      });
      return { notes, key: p.root };
    } },
  // ----- finger technique
  { id: 'five-finger', cat: 'fingers', level: 1, title: (p) => `Five-finger patterns (${p.hand === 'L' ? 'left' : p.hand === 'R' ? 'right' : 'both'} hand${p.hand === 'both' ? 's' : ''})`, skills: () => ['finger-numbers', 'five-finger', 'hand-position'],
    desc: 'One finger per key on C-D-E-F-G in different orders. The foundation of control and evenness.',
    how: ['Rest all five fingers on their keys before you start.', 'Curve the fingers as if holding a ball; play on the fingertips.', 'Only the playing finger moves – the others stay relaxed on the keys.'],
    params: { hand: { label: 'Hand', options: HAND3, def: 'R' }, tempo: { label: 'Tempo', bpm: true, def: 76 } },
    make: (p) => {
      const pat = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [0, 1, 0, 2, 0, 3, 0, 4], [4, 3, 2, 1, 0, 1, 2, 3]].flat().concat([0]);
      const notes = [];
      for (const h of p.hand === 'both' ? ['R', 'L'] : [p.hand]) { const base = h === 'L' ? 48 : 60; const sc = [0, 2, 4, 5, 7]; pat.forEach((k, i) => notes.push({ t: i, d: i === pat.length - 1 ? 2 : 1, m: base + sc[k], h, f: h === 'L' ? 5 - k : k + 1 })); }
      return { notes, key: 'C' };
    } },
  { id: 'held-notes', cat: 'fingers', level: 2, title: () => 'Hold one finger, move the others', skills: () => ['finger-independence'],
    desc: 'One finger holds its key down while the other fingers play. Trains each finger to move on its own.',
    how: ['Keep the held key all the way down without pressing hard.', 'If the hand tenses, stop, shake it out and slow down.'],
    params: { hand: { label: 'Hand', options: [['R', 'Right'], ['L', 'Left']], def: 'R' }, tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: (p) => {
      const h = p.hand, base = h === 'L' ? 48 : 60, sc = [0, 2, 4, 5, 7], fn = (k) => (h === 'L' ? 5 - k : k + 1);
      const plan = [[0, [1, 2, 3, 4]], [4, [3, 2, 1, 0]], [2, [1, 3, 0, 4]], [0, [2, 1, 3, 4]], [4, [2, 3, 1, 0]]];
      const notes = []; plan.forEach(([hold, mv], b) => { notes.push({ t: b * 4, d: 4, m: base + sc[hold], h, f: fn(hold) }); mv.forEach((k, i) => notes.push({ t: b * 4 + i, d: 1, m: base + sc[k], h, f: fn(k) })); });
      return { notes, key: 'C' };
    } },
  { id: 'finger-pairs', cat: 'fingers', level: 2, title: () => 'Finger pairs (1-2, 2-3, 3-4, 4-5)', skills: () => ['finger-independence', 'finger-strength', 'trills'],
    desc: 'Alternate two neighbouring fingers. The 3-4 and 4-5 pairs are the weakest – give them extra time.',
    how: ['Small, quick finger movements from the knuckle.', 'Play as quietly as you can while staying even – it is harder than loud.'],
    params: { hand: { label: 'Hand', options: HAND3, def: 'R' }, tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: (p) => {
      const notes = [];
      for (const h of p.hand === 'both' ? ['R', 'L'] : [p.hand]) { const base = h === 'L' ? 48 : 60, sc = [0, 2, 4, 5, 7]; let t = 0; for (let a = 0; a < 4; a++) { for (let r = 0; r < 8; r++) { const k = r % 2 ? a + 1 : a; notes.push({ t, d: 0.5, m: base + sc[k], h, f: h === 'L' ? 5 - k : k + 1 }); t += 0.5; } } }
      return { notes, key: 'C' };
    } },
  { id: 'hanon', cat: 'fingers', level: 2, title: () => 'Hanon No. 1', skills: () => ['finger-strength', 'evenness', 'hands-together'],
    desc: 'The classic finger builder: 1-2-3-4-5-4-3-2 (left hand 5-4-3-2-1-2-3-4) stepping up the C major scale, hands an octave apart.',
    how: ['Lift each finger slightly and play with an even, firm tone.', 'Use the metronome; increase by 4 bpm only when it is perfectly even.'],
    params: { hand: { label: 'Hand', options: HAND3, def: 'both' }, tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: (p) => {
      const sc = [0, 2, 4, 5, 7, 9, 11]; const deg = (d) => Math.floor(d / 7) * 12 + sc[((d % 7) + 7) % 7];
      const offs = [0, 2, 3, 4, 5, 4, 3, 2], rf = [1, 2, 3, 4, 5, 4, 3, 2], lf = [5, 4, 3, 2, 1, 2, 3, 4];
      const notes = []; let t = 0;
      for (let s = 0; s < 7; s++) offs.forEach((o, i) => { const m = 60 + deg(s + o); if (p.hand !== 'L') notes.push({ t, d: 0.5, m, h: 'R', f: rf[i] }); if (p.hand !== 'R') notes.push({ t, d: 0.5, m: m - 24, h: 'L', f: lf[i] }); t += 0.5; });
      if (p.hand !== 'L') notes.push({ t, d: 2, m: 72, h: 'R', f: 1 }); if (p.hand !== 'R') notes.push({ t, d: 2, m: 48, h: 'L', f: 5 });
      return { notes, key: 'C' };
    } },
  { id: 'thirds', cat: 'fingers', level: 2, title: () => 'Broken thirds', skills: () => ['finger-independence', 'evenness'],
    desc: 'Skip a key each time: 1-3, 2-4, 3-5 and back. Builds control of non-adjacent fingers.',
    how: ['Keep the hand still – only the fingers move.'],
    params: { hand: { label: 'Hand', options: [['R', 'Right'], ['L', 'Left']], def: 'R' }, tempo: { label: 'Tempo', bpm: true, def: 80 } },
    make: (p) => {
      const h = p.hand, base = h === 'L' ? 48 : 60, sc = [0, 2, 4, 5, 7], fn = (k) => (h === 'L' ? 5 - k : k + 1);
      const seq = [0, 2, 1, 3, 2, 4, 3, 1, 2, 0, 1, 3, 2, 4, 0];
      return { notes: seq.map((k, i) => ({ t: i * 0.5, d: i === seq.length - 1 ? 1.5 : 0.5, m: base + sc[k], h, f: fn(k) })), key: 'C' };
    } },
  // ----- hand coordination
  { id: 'hold-and-move', cat: 'hands', level: 1, title: () => 'Left hand holds, right hand moves', skills: () => ['hands-together', 'hand-independence'],
    desc: 'The left hand holds long notes while the right hand plays a moving line. Then they swap.',
    how: ['Count out loud. Keep the long notes held for their full length.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: () => {
      const notes = [];
      const lh = ['C3', 'G2', 'A2', 'F2'], rh = [['E4', 'D4', 'C4', 'D4'], ['D4', 'B3', 'C4', 'D4'], ['C4', 'E4', 'A4', 'G4'], ['F4', 'E4', 'D4', 'C4']];
      lh.forEach((n, b) => { notes.push({ t: b * 4, d: 4, m: nameToMidi(n), h: 'L' }); rh[b].forEach((x, i) => notes.push({ t: b * 4 + i, d: 1, m: nameToMidi(x), h: 'R' })); });
      const rh2 = ['C5', 'B4', 'A4', 'G4'], lh2 = [['C3', 'E3', 'G3', 'E3'], ['G2', 'B2', 'D3', 'B2'], ['A2', 'C3', 'E3', 'C3'], ['G2', 'B2', 'D3', 'G2']];
      rh2.forEach((n, b) => { notes.push({ t: 16 + b * 4, d: 4, m: nameToMidi(n), h: 'R' }); lh2[b].forEach((x, i) => notes.push({ t: 16 + b * 4 + i, d: 1, m: nameToMidi(x), h: 'L' })); });
      return { notes, key: 'C' };
    } },
  { id: 'two-against-one', cat: 'hands', level: 2, title: () => 'Eighths against quarters', skills: () => ['hand-independence', 'rhythm-subdivision'],
    desc: 'One hand plays steady quarter notes, the other plays two eighth notes per beat. Then the roles swap.',
    how: ['Count "1 and 2 and": quarters land on the numbers, eighths on every syllable.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: () => {
      const notes = [];
      ['C5', 'D5', 'E5', 'F5', 'G5', 'F5', 'E5', 'D5'].forEach((n, i) => notes.push({ t: i, d: 1, m: nameToMidi(n), h: 'R' }));
      for (let i = 0; i < 16; i++) notes.push({ t: i * 0.5, d: 0.5, m: nameToMidi(i % 2 ? 'G3' : 'C3'), h: 'L' });
      for (let i = 0; i < 16; i++) notes.push({ t: 8 + i * 0.5, d: 0.5, m: nameToMidi(['E4', 'G4', 'E4', 'G4', 'F4', 'A4', 'F4', 'A4', 'E4', 'G4', 'D4', 'G4', 'C4', 'E4', 'G4', 'E4'][i]), h: 'R' });
      ['C3', 'F2', 'G2', 'C3', 'C3', 'G2', 'C3', 'C3'].forEach((n, i) => notes.push({ t: 8 + i, d: 1, m: nameToMidi(n), h: 'L' }));
      return { notes, key: 'C' };
    } },
  { id: 'sixteenths', cat: 'hands', level: 3, title: () => 'Sixteenths over slow notes', skills: () => ['hand-independence', 'rhythm-subdivision', 'evenness'],
    desc: 'The right hand runs in sixteenth notes (four per beat) while the left hand plays quarter and half notes.',
    how: ['Practise the right hand alone with accents on every beat first.', 'Lock the left hand to the metronome; let the right hand fit inside.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 60 } },
    make: () => {
      const notes = [], sc = [0, 2, 4, 5, 7, 9, 11, 12];
      const run = [0, 1, 2, 3, 4, 3, 2, 1, 2, 3, 4, 5, 6, 5, 4, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0, 1, 2, 1, 0, 0];
      const fing = [1, 2, 3, 1, 2, 1, 3, 2, 3, 1, 2, 3, 4, 3, 2, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 2, 1, 1];
      run.forEach((k, i) => notes.push({ t: i * 0.25, d: 0.25, m: 60 + sc[k], h: 'R', f: fing[i] }));
      [['C3', 1], ['E3', 1], ['F3', 1], ['G3', 1], ['A3', 2], ['G3', 2]].reduce((t, [n, d]) => { notes.push({ t, d, m: nameToMidi(n), h: 'L' }); return t + d; }, 0);
      return { notes, key: 'C' };
    } },
  { id: 'three-two', cat: 'hands', level: 3, title: () => 'Three against two', skills: () => ['polyrhythm', 'hand-independence'],
    desc: 'Right hand plays three evenly spaced notes while the left hand plays two in the same time – the polyrhythm in Chopin, Debussy and Liszt.',
    how: ['Say "nice cup of tea": nice (both), cup (RH), of (LH), tea (RH).', 'Start in Guided mode – the falling notes show exactly where each note goes.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 50 } },
    make: () => {
      const notes = [], rh = ['E5', 'D5', 'C5', 'G4', 'A4', 'B4', 'C5', 'E5', 'D5', 'C5', 'B4', 'C5'], lh = ['C3', 'G3', 'F3', 'A3', 'G3', 'B3', 'C3', 'G3'];
      for (let g = 0; g < 4; g++) { for (let i = 0; i < 3; i++) notes.push({ t: g * 2 + i * 2 / 3, d: 2 / 3, m: nameToMidi(rh[g * 3 + i]), h: 'R' }); for (let i = 0; i < 2; i++) notes.push({ t: g * 2 + i, d: 1, m: nameToMidi(lh[g * 2 + i]), h: 'L' }); }
      return { notes, key: 'C', ts: [2, 4] };
    } },
  { id: 'lh-patterns', cat: 'hands', level: 2, title: (p) => ({ alberti: 'Alberti bass', waltz: 'Waltz bass', broken: 'Broken-chord bass', octave: 'Octave bass' })[p.pattern] + ' (left hand)', skills: (p) => ['lh-accompaniment', ...(p.pattern === 'alberti' ? ['alberti'] : [])],
    desc: 'The accompaniment patterns you will meet in almost every Classical and Romantic piece, over C – F – G7 – C.',
    how: ['Keep the hand over the whole chord – rock the wrist slightly instead of stretching.', 'The bottom note of each pattern is the bass line: let it be a little stronger.'],
    params: { pattern: { label: 'Pattern', options: [['alberti', 'Alberti'], ['waltz', 'Waltz'], ['broken', 'Broken chord'], ['octave', 'Octaves']], def: 'alberti' }, tempo: { label: 'Tempo', bpm: true, def: 76 } },
    make: (p) => {
      const ch = [['C3', 'E3', 'G3'], ['C3', 'F3', 'A3'], ['B2', 'F3', 'G3'], ['C3', 'E3', 'G3']].map((c) => c.map(nameToMidi));
      const roots = ['C2', 'F2', 'G2', 'C2'].map(nameToMidi);
      const notes = []; const ts = p.pattern === 'waltz' ? [3, 4] : [4, 4]; const bl = ts[0];
      ch.forEach((c, b) => {
        const t0 = b * bl;
        if (p.pattern === 'alberti') [0, 2, 1, 2, 0, 2, 1, 2].forEach((k, i) => notes.push({ t: t0 + i * 0.5, d: 0.5, m: c[k], h: 'L', f: [5, 1, 3][k] }));
        else if (p.pattern === 'waltz') { notes.push({ t: t0, d: 1, m: roots[b] + 12, h: 'L', f: 5 }); for (const i of [1, 2]) c.slice(1).forEach((m) => notes.push({ t: t0 + i, d: 0.8, m, h: 'L' })); }
        else if (p.pattern === 'broken') [0, 1, 2, 1, 0, 1, 2, 1].forEach((k, i) => notes.push({ t: t0 + i * 0.5, d: 0.5, m: c[k], h: 'L', f: [5, 3, 1][k] }));
        else for (let i = 0; i < 4; i++) { notes.push({ t: t0 + i, d: 1, m: roots[b], h: 'L', f: 5 }); notes.push({ t: t0 + i, d: 1, m: roots[b] + 12, h: 'L', f: 1 }); }
      });
      return { notes, key: 'C', ts };
    } },
  { id: 'melody-accomp', cat: 'hands', level: 2, title: () => 'Melody over Alberti bass', skills: () => ['melody-accompaniment', 'alberti', 'voicing'],
    desc: 'A singing right-hand melody over a left-hand Alberti bass, in the style of Mozart\'s Sonata facile.',
    how: ['Play the left hand softer than the melody.', 'Practise hands separately until both feel automatic.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: () => {
      const mel = [['C5', 2], ['E5', 1], ['G5', 1], ['B4', 1.5], ['C5', 0.25], ['D5', 0.25], ['C5', 1], ['R', 1], ['A5', 2], ['G5', 1], ['C6', 1], ['G5', 1], ['F5', 0.5], ['E5', 0.5], ['F5', 1], ['R', 1]];
      const notes = []; let t = 0; for (const [n, d] of mel) { if (n !== 'R') notes.push({ t, d, m: nameToMidi(n), h: 'R' }); t += d; }
      const ch = [['C4', 'E4', 'G4'], ['B3', 'D4', 'G4'], ['C4', 'F4', 'A4'], ['C4', 'E4', 'G4']].map((c) => c.map(nameToMidi));
      ch.forEach((c, b) => [0, 2, 1, 2, 0, 2, 1, 2].forEach((k, i) => notes.push({ t: b * 4 + i * 0.5, d: 0.5, m: c[k] - 12, h: 'L', f: [5, 1, 3][k] })));
      return { notes, key: 'C' };
    } },
  { id: 'legato-staccato', cat: 'hands', level: 2, title: () => 'Legato in one hand, staccato in the other', skills: () => ['articulation', 'hand-independence'],
    desc: 'The right hand plays smoothly connected notes while the left hand plays short, detached ones – then swap.',
    how: ['Legato: release each key exactly as the next one goes down.', 'Staccato: bounce off the key from the wrist, half the written length.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: () => {
      const notes = [];
      ['C4', 'D4', 'E4', 'F4', 'G4', 'F4', 'E4', 'D4'].forEach((n, i) => notes.push({ t: i, d: 1, m: nameToMidi(n), h: 'R' }));
      ['C3', 'G3', 'C3', 'G3', 'B2', 'G3', 'B2', 'G3'].forEach((n, i) => notes.push({ t: i, d: 0.4, m: nameToMidi(n), h: 'L', st: 1 }));
      ['E4', 'G4', 'E4', 'G4', 'D4', 'G4', 'C4', 'C4'].forEach((n, i) => notes.push({ t: 8 + i, d: 0.4, m: nameToMidi(n), h: 'R', st: 1 }));
      ['C3', 'D3', 'E3', 'F3', 'G3', 'F3', 'E3', 'C3'].forEach((n, i) => notes.push({ t: 8 + i, d: 1, m: nameToMidi(n), h: 'L' }));
      return { notes, key: 'C' };
    } },
  { id: 'contrary', cat: 'hands', level: 1, title: () => 'Contrary motion', skills: () => ['hands-together'],
    desc: 'Both hands start on the same note and move away from each other in a mirror image, then come back.',
    how: ['Both thumbs start together; matching fingers move at the same time.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 70 } },
    make: () => {
      const r = [[60, 1], [62, 2], [64, 3], [65, 1], [67, 2], [69, 3], [71, 4], [72, 5]], l = [[60, 1], [59, 2], [57, 3], [55, 1], [53, 2], [52, 3], [50, 4], [48, 5]];
      const up = (a) => [...a, ...a.slice(0, -1).reverse()];
      return { notes: [...N(up(r), 'R'), ...N(up(l), 'L')], key: 'C' };
    } },
  // ----- rhythm
  { id: 'note-values', cat: 'rhythm', level: 1, title: () => 'Note values', skills: () => ['note-values', 'rhythm-counting'],
    desc: 'Whole, half, quarter and eighth notes on one key, with rests. Hold each note for its full value.',
    how: ['Count out loud: "1 2 3 4" (add "and" for eighth notes).', 'Release exactly when the bar ends – the visualiser shows how long to hold.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: () => {
      const seq = [[4], [2, 2], [1, 1, 1, 1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [2, -1, 1], [1, -1, 1, -1], [3, 1], [-2, 2]];
      const notes = []; let t = 0; for (const bar of seq) for (const d of bar) { if (d > 0) notes.push({ t, d, m: 67, h: 'R', f: 5 }); t += Math.abs(d); }
      return { notes, key: 'C' };
    } },
  { id: 'dotted', cat: 'rhythm', level: 2, title: () => 'Dotted rhythms', skills: () => ['rhythm-counting', 'note-values'],
    desc: 'Dotted quarter + eighth and dotted eighth + sixteenth: long-short patterns that need careful counting.',
    how: ['A dot adds half the note\'s value. Feel the short note leaning into the next beat.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: () => {
      const mel = [['C4', 1.5], ['D4', 0.5], ['E4', 1.5], ['F4', 0.5], ['G4', 1.5], ['A4', 0.5], ['G4', 2], ['E4', 0.75], ['F4', 0.25], ['G4', 0.75], ['E4', 0.25], ['D4', 0.75], ['C4', 0.25], ['D4', 1], ['C4', 4]];
      const notes = []; let t = 0; for (const [n, d] of mel) { notes.push({ t, d, m: nameToMidi(n), h: 'R' }); t += d; }
      for (let b = 0; b < 4; b++) notes.push({ t: b * 4, d: 4, m: nameToMidi(['C3', 'G2', 'G2', 'C3'][b]), h: 'L' });
      return { notes, key: 'C' };
    } },
  { id: 'syncopation', cat: 'rhythm', level: 3, title: () => 'Syncopation', skills: () => ['rhythm-counting', 'hand-independence'],
    desc: 'Right-hand accents between the beats over a steady left hand – the basis of ragtime (Joplin) and much more.',
    how: ['Keep the left hand rock steady; the right hand "pushes" just before the beat.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 72 } },
    make: () => {
      const notes = [];
      const rh = [[0, 'E5', 0.5], [0.5, 'G5', 1], [1.5, 'E5', 0.5], [2, 'C5', 1], [3.5, 'D5', 0.5], [4, 'E5', 0.5], [4.5, 'F5', 1], [5.5, 'E5', 0.5], [6, 'D5', 2]];
      for (const rep of [0, 8]) rh.forEach(([t, n, d]) => notes.push({ t: t + rep, d, m: nameToMidi(n), h: 'R' }));
      const lh = ['C3', 'G3', 'E3', 'G3', 'G2', 'G3', 'D3', 'G3'];
      for (const rep of [0, 8]) lh.forEach((n, i) => notes.push({ t: rep + i, d: 0.5, m: nameToMidi(n), h: 'L' }));
      return { notes, key: 'C' };
    } },
  // ----- sight reading
  { id: 'sight-reading', cat: 'reading', level: 1, title: (p) => `Sight-reading · level ${p.level}`, skills: (p) => ['note-reading-treble', ...(p.level >= 2 ? ['note-reading-bass'] : []), 'sight-reading'],
    desc: 'A brand-new short piece every time. Look at the key, time signature and the first bar before you start, then play without stopping.',
    how: ['Keep going even if you make a mistake – keeping the pulse matters more than every note.', 'Read ahead: your eyes should be on the next note while you play this one.', 'Use Continuous mode at a slow speed; Guided mode makes reading too easy.'],
    params: { level: { label: 'Level', options: [[1, '1 · Treble, C position'], [2, '2 · Both hands'], [3, '3 · Eighths, G position'], [4, '4 · Keys & leaps']], def: 1 }, seed: { label: 'Exercise', seed: true, def: 1 }, tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: (p) => sightReading(+p.level, +p.seed) },
  // ----- advanced
  { id: 'trills', cat: 'advanced', level: 3, title: () => 'Measured trills', skills: () => ['trills', 'finger-independence'],
    desc: 'A trill alternates two neighbouring notes as fast as possible. Build it up in exact rhythms: eighths, triplets, sixteenths.',
    how: ['Use the arm\'s weight with a slight forearm rotation instead of lifting the fingers high.', 'Try fingers 2-3 first, then 1-3 and 3-4.'],
    params: { fingers: { label: 'Fingers', options: [['23', '2-3'], ['13', '1-3'], ['34', '3-4']], def: '23' }, hand: { label: 'Hand', options: [['R', 'Right'], ['L', 'Left']], def: 'R' }, tempo: { label: 'Tempo', bpm: true, def: 60 } },
    make: (p) => {
      const h = p.hand, [a, b] = p.fingers.split('').map(Number);
      const low = h === 'R' ? 64 : 52, high = low + 1, fa = h === 'R' ? a : b, fb = h === 'R' ? b : a;
      const notes = []; let t = 0;
      for (const div of [2, 3, 4, 6]) { for (let i = 0; i < div * 2; i++) { notes.push({ t, d: 1 / div, m: i % 2 ? high : low, h, f: i % 2 ? fb : fa }); t += 1 / div; } notes.push({ t, d: 1, m: low, h, f: fa }); t += 2; }
      return { notes, key: 'C' };
    } },
  { id: 'octaves', cat: 'advanced', level: 3, title: (p) => `Octave scale in ${p.root}`, skills: () => ['octaves', 'large-leaps'],
    desc: 'The scale in octaves: thumb and 5th finger (4th finger on black keys for larger hands).',
    how: ['Play from a loose wrist – a small "bounce" for each octave.', 'Keep the hand shape fixed; let the arm carry it along the keyboard.', 'Stop immediately if the forearm tires; octaves need short, frequent practice.'],
    params: { root: { label: 'Key', options: keyOpts(['C', 'G', 'D', 'F']), def: 'C' }, hand: { label: 'Hand', options: HAND3, def: 'R' }, tempo: { label: 'Tempo', bpm: true, def: 60 } },
    make: (p) => {
      const sc = [0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0];
      const notes = [];
      for (const h of p.hand === 'both' ? ['R', 'L'] : [p.hand]) { const s = startOf(p.root, h); sc.forEach((k, i) => { const lo = s + k, hi = lo + 12, d = i === sc.length - 1 ? 2 : 1; const blk = isBlackPc(h === 'R' ? hi : lo); notes.push({ t: i, d, m: lo, h, f: h === 'R' ? 1 : (blk ? 4 : 5) }); notes.push({ t: i, d, m: hi, h, f: h === 'R' ? (blk ? 4 : 5) : 1 }); }); }
      return { notes, key: p.root };
    } },
  { id: 'repeated', cat: 'advanced', level: 3, title: () => 'Repeated notes', skills: () => ['repeated-notes', 'finger-independence'],
    desc: 'Fast repeated notes are played with changing fingers (3-2-1) so each finger has time to let the key rise.',
    how: ['Let the key come up only half-way between notes.', 'Each finger "scratches" toward you slightly as it plays.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 60 } },
    make: () => {
      const notes = []; let t = 0;
      for (const n of ['E4', 'G4', 'C5', 'G4', 'E4', 'D4', 'G4', 'C4']) { const m = nameToMidi(n); for (const f of [3, 2, 1, 3]) { notes.push({ t, d: 0.25, m, h: 'R', f }); t += 0.25; } }
      return { notes, key: 'C' };
    } },
  { id: 'grace-notes', cat: 'advanced', level: 3, title: () => 'Grace notes', skills: () => ['grace-notes', 'ornaments'],
    desc: 'A grace note (acciaccatura) is crushed in just before the main note, which still lands on the beat.',
    how: ['Play the grace note and the main note almost together, as one gesture.', 'The main note carries the accent – the grace note is light.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: () => {
      const main = ['E5', 'D5', 'C5', 'B4', 'C5', 'E5', 'G5', 'C6'], grace = ['F5', 'E5', 'D5', 'C5', 'B4', 'D#5', 'F#5', 'B5'];
      const notes = [];
      main.forEach((n, i) => { notes.push({ t: i - 0.12, d: 0.12, m: nameToMidi(grace[i]), h: 'R', gr: 1 }); notes.push({ t: i, d: 1, m: nameToMidi(n), h: 'R' }); });
      for (let b = 0; b < 2; b++) notes.push({ t: b * 4, d: 4, m: nameToMidi(b ? 'G3' : 'C3'), h: 'L' });
      return { notes: notes.map((n) => ({ ...n, t: n.t + 1 })), key: 'C' };
    } },
  { id: 'leaps', cat: 'advanced', level: 3, title: () => 'Large hand movements (stride)', skills: () => ['large-leaps', 'lh-accompaniment'],
    desc: 'The left hand jumps between a low bass note and a chord more than an octave higher – the "stride" and waltz-leap technique.',
    how: ['Look ahead to where the hand is going, not where it is.', 'Move early and close to the keys; land softly and in shape.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: () => {
      const bars = [['C2', ['E3', 'G3', 'C4']], ['F2', ['F3', 'A3', 'C4']], ['G1', ['F3', 'G3', 'B3']], ['C2', ['E3', 'G3', 'C4']]];
      const notes = [];
      bars.forEach(([b, ch], i) => { for (const half of [0, 2]) { notes.push({ t: i * 4 + half, d: 1, m: nameToMidi(b) + (half ? 7 : 0), h: 'L', f: 5 }); ch.forEach((n) => notes.push({ t: i * 4 + half + 1, d: 1, m: nameToMidi(n), h: 'L' })); } });
      ['E5', 'F5', 'D5', 'C5'].forEach((n, i) => notes.push({ t: i * 4, d: 4, m: nameToMidi(n), h: 'R' }));
      return { notes, key: 'C' };
    } },
  { id: 'pedal', cat: 'advanced', level: 2, title: () => 'Legato pedalling', skills: () => ['pedaling'],
    desc: 'Change the sustain pedal with each new chord: lift it as the new chord goes down, then press it again just after.',
    how: ['Hands down → foot up → foot down. The foot comes slightly after the hands.', 'Listen: no gap between chords, and no blur of old and new harmony.', 'With a MIDI keyboard and pedal, PianoPlay checks each pedal change.'],
    params: { root: { label: 'Key', options: keyOpts(['C', 'G', 'F', 'D']), def: 'C' }, tempo: { label: 'Tempo', bpm: true, def: 60 } },
    make: (p) => ({ ...progressionNotes({ root: p.root, prog: 'I–vi–IV–V', style: 'block' }), key: p.root }) },
  { id: 'dynamics', cat: 'advanced', level: 2, title: () => 'Dynamics and phrasing', skills: () => ['dynamics', 'phrasing'],
    desc: 'A four-bar phrase shaped from soft to loud and back. With a velocity-sensitive MIDI keyboard the report shows how loud each note was.',
    how: ['Crescendo to the high point of the phrase (bar 3), then relax.', 'Breathe at the end of the phrase: a tiny lift before the next one.'],
    params: { tempo: { label: 'Tempo', bpm: true, def: 66 } },
    make: () => {
      const mel = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G4', 'C5'];
      const vel = mel.map((_, i) => 0.35 + 0.5 * Math.sin(Math.PI * Math.min(i, 10) / 20));
      const notes = mel.map((n, i) => ({ t: i, d: 1, m: nameToMidi(n), h: 'R', v: vel[i] }));
      ['C3', 'F3', 'G3', 'C3'].forEach((n, b) => notes.push({ t: b * 4, d: 4, m: nameToMidi(n), h: 'L' }));
      return { notes, key: 'C' };
    } },
];
export const DRILL_MAP = new Map(DRILLS.map((d) => [d.id, d]));

// ---------------------------------------------------------------- sight-reading generator
export function sightReading(level = 1, seed = 1) {
  const rnd = seeded(seed * 7919 + level * 104729);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const keys = level >= 4 ? ['C', 'G', 'F', 'D', 'Bb'] : level === 3 ? ['G', 'C'] : ['C'];
  const key = pick(keys);
  const sc = [0, 2, 4, 5, 7, 9, 11];
  const tonic = 60 + PC[key] - (PC[key] > 6 ? 12 : 0);
  const deg = (d) => tonic + Math.floor(d / 7) * 12 + sc[((d % 7) + 7) % 7];
  const ts = level >= 3 && rnd() < 0.35 ? [3, 4] : [4, 4];
  const bl = ts[0];
  const rhythms = level === 1 ? [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2]] : level === 2 ? [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2], [3, 1]] : [[1, 1, 1, 1], [0.5, 0.5, 1, 1, 1], [1, 0.5, 0.5, 2], [1.5, 0.5, 1, 1], [2, 0.5, 0.5, 1]];
  const fit = (r) => { const s = r.reduce((a, b) => a + b, 0); if (s === bl) return r; if (bl === 3) return s > 3 ? (r[0] === 2 ? [2, 1] : [1, 1, 1]) : r; return r; };
  const notes = []; let d = 0; const range = level >= 4 ? [-3, 9] : level === 3 ? [-1, 6] : [0, 4];
  const bars = 8;
  for (let b = 0; b < bars; b++) {
    let r = fit(pick(rhythms)); if (b === bars - 1) r = [bl];
    let t = b * bl;
    for (const len of r) {
      const step = level >= 4 && rnd() < 0.25 ? pick([-4, -3, 3, 4, 5]) : pick([-2, -1, -1, 1, 1, 2, 0]);
      d = Math.max(range[0], Math.min(range[1], d + step));
      if (b === bars - 1) d = 0;
      notes.push({ t, d: len, m: deg(d), h: 'R' }); t += len;
    }
  }
  if (level >= 2) {
    const chords = [0, 3, 4, 0, 5, 3, 4, 0];
    for (let b = 0; b < bars; b++) { const root = deg(chords[b]) - 24 + (chords[b] > 4 ? 0 : 12); if (level === 2) notes.push({ t: b * bl, d: bl, m: root, h: 'L' }); else { notes.push({ t: b * bl, d: 1, m: root, h: 'L' }); for (let i = 1; i < bl; i++) notes.push({ t: b * bl + i, d: 1, m: root + (i % 2 ? 7 : 4), h: 'L' }); } }
  }
  return { notes: level === 1 ? transpose(notes, 0) : notes, key, ts };
}

// ---------------------------------------------------------------- refs → songs
export function defaults(drill) { const p = {}; for (const [k, v] of Object.entries(drill.params || {})) p[k] = v.def; return p; }
export function normalizeParams(drill, params = {}) {
  const p = { ...defaults(drill) };
  for (const [k, v] of Object.entries(params || {})) if (k in p) p[k] = typeof p[k] === 'number' ? +v : v;
  return p;
}
export function refKey(ref) { const d = DRILL_MAP.get(ref.drill); const p = d ? normalizeParams(d, ref.params) : ref.params || {}; return ref.drill + '?' + Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join('&'); }
export function parseRefKey(key) { const [drill, q = ''] = key.split('?'); const params = {}; for (const kv of q.split('&').filter(Boolean)) { const [k, v] = kv.split('='); params[k] = decodeURIComponent(v); } return { drill, params }; }
export function drillTitle(ref) { const d = DRILL_MAP.get(ref.drill); if (!d) return 'Drill'; const p = normalizeParams(d, ref.params); const t = d.title(p); const hand = p.hand && d.params.hand && d.id !== 'five-finger' ? (p.hand === 'both' ? ' · hands together' : p.hand === 'L' ? ' · left hand' : ' · right hand') : ''; const oct = p.octaves > 1 ? ` · ${p.octaves} octaves` : ''; return t + hand + oct; }
export function drillSkills(ref) { const d = DRILL_MAP.get(ref.drill); return d ? d.skills(normalizeParams(d, ref.params)) : []; }

/** Build the playable song for a drill reference. */
export function drillSong(ref) {
  const d = DRILL_MAP.get(ref.drill); if (!d) throw new Error('Unknown drill ' + ref.drill);
  const p = normalizeParams(d, ref.params);
  const g = d.make(p);
  const hands = new Set(g.notes.map((n) => n.h));
  const song = buildSong({
    id: 'drill:' + refKey({ drill: d.id, params: p }), title: drillTitle({ drill: d.id, params: p }), composer: 'Drill', cat: 'study', era: 'Practice',
    level: ['Beginner', 'Beginner', 'Intermediate', 'Advanced', 'Advanced'][d.level] || 'Beginner',
    key: g.key || 'C', tempo: +p.tempo || 72, ts: g.ts || [4, 4], notes: g.notes.map((n) => ({ ...n, t: Math.max(0, n.t) })), exact: true, desc: d.desc,
    drillHand: hands.size > 1 ? 'both' : [...hands][0], ...(g.pedal ? { pedal: g.pedal } : {}),
  });
  song.drill = { id: d.id, params: p, key: refKey({ drill: d.id, params: p }), skills: d.skills(p) };
  return song;
}
export const midiName = (m) => midiToName(m, false, true);
