// PianoPlay - the skill graph and mastery model.
//
// Every lesson, drill and piece is tagged with skills. Mastery per skill is computed from real
// evidence recorded by the store (store.skillEvidence):
//   0  not started
//   1  understands        – opened/completed the explanation or tried an exercise
//   2  can play it slowly  – ≥85% accuracy in guided mode or at reduced speed
//   3  at normal speed     – ≥85% accuracy and ≥70% timing in continuous mode at ≥90% tempo
//   4  mastered            – normal-speed runs at ≥93% on 3 different days
export const MASTERY = ['Not started', 'Understands', 'Can play slowly', 'At normal speed', 'Mastered'];

export const SKILLS = {
  // foundations
  'keyboard-geography': { name: 'Keyboard geography', area: 'Foundations', pre: [] },
  'octave-concept': { name: 'Octaves', area: 'Foundations', pre: ['keyboard-geography'] },
  'finger-numbers': { name: 'Finger numbers', area: 'Foundations', pre: [] },
  posture: { name: 'Posture', area: 'Foundations', pre: [] },
  'hand-position': { name: 'Hand position', area: 'Foundations', pre: ['posture', 'finger-numbers'] },
  'note-reading-treble': { name: 'Reading treble clef', area: 'Reading', pre: ['keyboard-geography'] },
  'note-reading-bass': { name: 'Reading bass clef', area: 'Reading', pre: ['note-reading-treble'] },
  'sheet-reading': { name: 'Reading sheet music', area: 'Reading', pre: ['note-reading-treble', 'note-reading-bass', 'note-values'] },
  'note-values': { name: 'Note values & rests', area: 'Rhythm', pre: [] },
  'time-signatures': { name: 'Time signatures', area: 'Rhythm', pre: ['note-values'] },
  'rhythm-counting': { name: 'Counting rhythm', area: 'Rhythm', pre: ['note-values'] },
  metronome: { name: 'Playing with a metronome', area: 'Rhythm', pre: ['rhythm-counting'] },
  'sight-reading': { name: 'Sight-reading', area: 'Reading', pre: ['sheet-reading', 'rhythm-counting'] },
  // fingers
  'five-finger': { name: 'Five-finger patterns', area: 'Technique', pre: ['finger-numbers', 'hand-position'] },
  'finger-independence': { name: 'Finger independence', area: 'Technique', pre: ['five-finger'] },
  'finger-strength': { name: 'Finger strength & control', area: 'Technique', pre: ['five-finger'] },
  evenness: { name: 'Even, smooth playing', area: 'Technique', pre: ['finger-strength'] },
  'finger-crossing': { name: 'Finger crossing', area: 'Technique', pre: ['five-finger'] },
  // hands
  'hands-together': { name: 'Hands together', area: 'Coordination', pre: ['five-finger'] },
  'hand-independence': { name: 'Hand independence', area: 'Coordination', pre: ['hands-together'] },
  'rhythm-subdivision': { name: 'Subdividing the beat', area: 'Rhythm', pre: ['rhythm-counting'] },
  polyrhythm: { name: 'Polyrhythm (3 against 2)', area: 'Coordination', pre: ['hand-independence', 'rhythm-subdivision'] },
  'lh-accompaniment': { name: 'Left-hand accompaniment', area: 'Coordination', pre: ['hands-together', 'triads'] },
  alberti: { name: 'Alberti bass', area: 'Coordination', pre: ['lh-accompaniment'] },
  'melody-accompaniment': { name: 'Melody with accompaniment', area: 'Coordination', pre: ['lh-accompaniment', 'hand-independence'] },
  // scales
  'scales-major': { name: 'Major scales', area: 'Scales', pre: ['finger-crossing'] },
  'scales-minor': { name: 'Minor scales', area: 'Scales', pre: ['scales-major'] },
  'scales-chromatic': { name: 'Chromatic scale', area: 'Scales', pre: ['finger-crossing'] },
  'scales-two-octave': { name: 'Two-octave scales', area: 'Scales', pre: ['scales-major'] },
  // theory
  intervals: { name: 'Intervals', area: 'Theory', pre: ['keyboard-geography'] },
  triads: { name: 'Major & minor triads', area: 'Theory', pre: ['intervals'] },
  'triads-dim-aug': { name: 'Diminished & augmented', area: 'Theory', pre: ['triads'] },
  inversions: { name: 'Chord inversions', area: 'Theory', pre: ['triads'] },
  'seventh-chords': { name: 'Seventh chords', area: 'Theory', pre: ['triads', 'intervals'] },
  'broken-chords': { name: 'Broken chords', area: 'Theory', pre: ['triads'] },
  'key-signatures': { name: 'Key signatures', area: 'Theory', pre: ['scales-major'] },
  progressions: { name: 'Chord progressions', area: 'Theory', pre: ['triads', 'inversions'] },
  harmony: { name: 'Harmony', area: 'Theory', pre: ['progressions'] },
  'roman-numerals': { name: 'Roman numeral analysis', area: 'Theory', pre: ['progressions', 'key-signatures'] },
  'melody-harmony': { name: 'Melody & chords', area: 'Theory', pre: ['roman-numerals'] },
  // advanced
  arpeggios: { name: 'Arpeggios', area: 'Advanced', pre: ['triads', 'finger-crossing'] },
  'arpeggios-wide': { name: 'Wide-ranging arpeggios', area: 'Advanced', pre: ['arpeggios', 'large-leaps'] },
  octaves: { name: 'Octave technique', area: 'Advanced', pre: ['hand-position', 'scales-major'] },
  'repeated-notes': { name: 'Repeated notes', area: 'Advanced', pre: ['finger-independence'] },
  trills: { name: 'Trills', area: 'Advanced', pre: ['finger-independence'] },
  'grace-notes': { name: 'Grace notes', area: 'Advanced', pre: ['finger-independence'] },
  ornaments: { name: 'Ornaments', area: 'Advanced', pre: ['trills', 'grace-notes'] },
  'large-leaps': { name: 'Large hand movements', area: 'Advanced', pre: ['hand-position', 'octave-concept'] },
  pedaling: { name: 'Pedalling', area: 'Expression', pre: ['hands-together'] },
  dynamics: { name: 'Dynamics', area: 'Expression', pre: ['hands-together'] },
  articulation: { name: 'Legato & staccato', area: 'Expression', pre: ['five-finger'] },
  phrasing: { name: 'Phrasing', area: 'Expression', pre: ['dynamics', 'articulation'] },
  voicing: { name: 'Voicing', area: 'Expression', pre: ['melody-accompaniment', 'dynamics'] },
  expression: { name: 'Expressive playing', area: 'Expression', pre: ['phrasing', 'pedaling', 'voicing'] },
};
export const AREAS = ['Foundations', 'Reading', 'Rhythm', 'Technique', 'Coordination', 'Scales', 'Theory', 'Advanced', 'Expression'];

/** Mastery level 0..4 for one skill from stored evidence. */
export function masteryOf(store, id) {
  const s = store.data.skills[id];
  if (!s) return 0;
  if (s.clean?.length >= 3) return 4;
  if (s.tempo >= 0.85) return 3;
  if (s.slow >= 0.85) return 2;
  return s.seen ? 1 : 0;
}
export function masteryMap(store) { const out = {}; for (const id of Object.keys(SKILLS)) out[id] = masteryOf(store, id); return out; }

/** All prerequisite skills (transitive) of a set of skills. */
export function prerequisites(ids) {
  const out = new Set();
  const walk = (id) => { for (const p of SKILLS[id]?.pre || []) if (!out.has(p)) { out.add(p); walk(p); } };
  ids.forEach(walk);
  return out;
}

/**
 * Skills that stand between the player and a goal (a song or lesson): the goal's own skills plus
 * their prerequisites, ordered so that foundations come first, filtered to those below `need`.
 */
export function gapsFor(store, goalSkills, need = 3) {
  const all = new Set([...prerequisites(goalSkills), ...goalSkills]);
  const m = masteryMap(store);
  const depth = (id, seen = new Set()) => { if (seen.has(id)) return 0; seen.add(id); const pre = SKILLS[id]?.pre || []; return pre.length ? 1 + Math.max(...pre.map((p) => depth(p, seen))) : 0; };
  return [...all].filter((id) => SKILLS[id] && m[id] < need).map((id) => ({ id, name: SKILLS[id].name, level: m[id], depth: depth(id), direct: goalSkills.includes(id) })).sort((a, b) => a.depth - b.depth || a.level - b.level);
}

/** Skills where the player struggles: low recent accuracy on items that train them. */
export function weakSkills(store, lessonsById, drillSkillsOf) {
  const recent = store.data.sessions.slice(0, 60);
  const agg = new Map();
  for (const s of recent) {
    const skills = s.skills || [];
    for (const k of skills) { const a = agg.get(k) || { sum: 0, n: 0 }; a.sum += s.acc || 0; a.n++; agg.set(k, a); }
  }
  return [...agg.entries()].filter(([, a]) => a.n >= 2 && a.sum / a.n < 0.75).map(([id, a]) => ({ id, name: SKILLS[id]?.name || id, avg: a.sum / a.n, n: a.n })).sort((a, b) => a.avg - b.avg);
}
