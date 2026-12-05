// PianoPlay - theory tasks you answer by playing: find keys, octaves, intervals, chords, key
// signatures, Roman numerals, harmonising melody notes. Works with MIDI, the on-screen keyboard and
// the computer keyboard; each answer is checked against the exact notes (or pitch classes) required.
import { ico, esc, $, $$ } from './ui.js';
import { isBlack, midiToName } from './music.js';
import { keyboardSvg } from './keyboard-svg.js';

const NAMES_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const NAMES_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const ROOT_NAMES = [['C', 0], ['D♭', 1], ['D', 2], ['E♭', 3], ['E', 4], ['F', 5], ['F♯', 6], ['G', 7], ['A♭', 8], ['A', 9], ['B♭', 10], ['B', 11]];
const nm = (m) => midiToName(m, false, true).replace('#', '♯');
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pcsName = (pcs, flats) => pcs.map((p) => (flats ? NAMES_FLAT : NAMES_SHARP)[p]).join(' – ');

const INTERVALS = [[2, 'major 2nd'], [3, 'minor 3rd'], [4, 'major 3rd'], [5, 'perfect 4th'], [7, 'perfect 5th'], [9, 'major 6th'], [10, 'minor 7th'], [11, 'major 7th'], [12, 'octave'], [1, 'minor 2nd'], [8, 'minor 6th'], [6, 'tritone']];
const QUAL = { major: [0, 4, 7], minor: [0, 3, 7], diminished: [0, 3, 6], augmented: [0, 4, 8], 'major 7th': [0, 4, 7, 11], 'dominant 7th': [0, 4, 7, 10], 'minor 7th': [0, 3, 7, 10] };
const KEYS_SHARP = [['G', 7, [6]], ['D', 2, [6, 1]], ['A', 9, [6, 1, 8]], ['E', 4, [6, 1, 8, 3]]];
const KEYS_FLAT = [['F', 5, [10]], ['B♭', 10, [10, 3]], ['E♭', 3, [10, 3, 8]], ['A♭', 8, [10, 3, 8, 1]]];
const DEG = [0, 2, 4, 5, 7, 9, 11];
const ROMAN = [['I', 0, 'major'], ['ii', 1, 'minor'], ['iii', 2, 'minor'], ['IV', 3, 'major'], ['V', 4, 'major'], ['vi', 5, 'minor']];

function chordTask(root, q) {
  const [rn, rp] = root; const flats = rn.includes('♭') || rn === 'F';
  const pcs = QUAL[q].map((i) => (rp + i) % 12);
  return { prompt: `Play a <b>${rn} ${q}</b> chord`, sub: 'Any octave, any inversion', expect: { type: 'pcs', pcs }, answer: pcsName(pcs, flats), around: 60 + rp - (rp > 6 ? 12 : 0) };
}

export const TASK_SETS = {
  keys88: () => shuffle([
    { prompt: 'Play <b>middle C</b> (C4)', sub: 'Left of the two black keys, near the middle', expect: { type: 'exact', midis: [60] }, answer: 'C4' },
    { prompt: 'Play <b>A4</b> – the tuning A (440 Hz)', sub: 'The A just above middle C', expect: { type: 'exact', midis: [69] }, answer: 'A4' },
    { prompt: 'Play <b>C3</b> – one octave below middle C', sub: '', expect: { type: 'exact', midis: [48] }, answer: 'C3' },
    { prompt: 'Play <b>C5</b> – one octave above middle C', sub: '', expect: { type: 'exact', midis: [72] }, answer: 'C5' },
    { prompt: 'Play <b>A0</b> – the lowest key on an 88-key piano', sub: 'All the way to the left', expect: { type: 'exact', midis: [21] }, answer: 'A0' },
    { prompt: 'Play <b>C8</b> – the highest key', sub: 'All the way to the right', expect: { type: 'exact', midis: [108] }, answer: 'C8' },
    { prompt: 'Play <b>F3</b>', sub: 'Left of the three black keys, below middle C', expect: { type: 'exact', midis: [53] }, answer: 'F3' },
    { prompt: 'Play any <b>F♯</b>', sub: 'Any octave', expect: { type: 'pcs', pcs: [6] }, answer: 'F♯ / G♭' },
    { prompt: 'Play any <b>B♭</b>', sub: 'Any octave', expect: { type: 'pcs', pcs: [10] }, answer: 'B♭ / A♯' },
  ]),
  octaves: () => shuffle([[0, 4], [7, 3], [4, 4], [9, 3], [2, 5], [5, 4], [11, 3]]).map(([pc, o]) => { const m = 12 * (o + 1) + pc; return { prompt: `Play <b>${nm(m)}</b> and the ${NAMES_SHARP[pc]} <b>one octave higher</b>`, sub: 'Both keys, together or one after the other', expect: { type: 'exact', midis: [m, m + 12] }, answer: `${nm(m)} + ${nm(m + 12)}`, around: m + 6 }; }),
  intervals: (n) => Array.from({ length: n }, (_, i) => { const [iv, name] = INTERVALS[Math.floor(Math.random() * Math.min(INTERVALS.length, 6 + i))]; const root = pick([60, 62, 64, 65, 67, 57, 59]); return { prompt: `Play <b>${nm(root)}</b> and the note a <b>${name}</b> above it`, sub: `${iv} half step${iv > 1 ? 's' : ''} apart`, expect: { type: 'exact', midis: [root, root + iv] }, answer: `${nm(root)} + ${nm(root + iv)}`, around: root + 4 }; }),
  'major-triads': (n) => shuffle(ROOT_NAMES).slice(0, n).map((r) => chordTask(r, 'major')),
  'minor-triads': (n) => shuffle(ROOT_NAMES).slice(0, n).map((r) => chordTask(r, 'minor')),
  'dim-aug': (n) => Array.from({ length: n }, () => chordTask(pick(ROOT_NAMES.filter((r) => !r[0].includes('♭'))), pick(['diminished', 'augmented']))),
  sevenths: (n) => Array.from({ length: n }, () => chordTask(pick(ROOT_NAMES.filter((r) => [0, 2, 5, 7, 9].includes(r[1]))), pick(['major 7th', 'dominant 7th', 'minor 7th']))),
  keysig: () => shuffle([...KEYS_SHARP, ...KEYS_FLAT]).map(([k, , acc]) => { const flat = KEYS_FLAT.some((x) => x[0] === k); return { prompt: `Play the <b>${flat ? 'flats' : 'sharps'}</b> in the key of <b>${k} major</b>`, sub: `${acc.length} ${flat ? 'flat' : 'sharp'}${acc.length > 1 ? 's' : ''} – any octave`, expect: { type: 'pcs', pcs: acc }, answer: pcsName(acc, flat) }; }),
  roman: (n) => Array.from({ length: n }, () => { const [kn, kp] = pick([['C', 0], ['G', 7], ['F', 5], ['D', 2]]); const [num, d, q] = pick(ROMAN); const root = (kp + DEG[d]) % 12; const pcs = QUAL[q].map((i) => (root + i) % 12); const flats = kn === 'F'; const rn = (flats ? NAMES_FLAT : NAMES_SHARP)[root]; return { prompt: `In <b>${kn} major</b>, play the <b>${num}</b> chord`, sub: 'Upper case = major, lower case = minor', expect: { type: 'pcs', pcs }, answer: `${rn}${q === 'minor' ? 'm' : ''}: ${pcsName(pcs, flats)}`, around: 60 + root - (root > 6 ? 12 : 0) }; }),
  'melody-harmony': (n) => Array.from({ length: n }, () => { const [note, pc, chord, name] = pick([['E', 4, [0, 4, 7], 'I (C major)'], ['A', 9, [5, 9, 0], 'IV (F major)'], ['B', 11, [7, 11, 2], 'V (G major)'], ['D', 2, [7, 11, 2], 'V (G major)'], ['F', 5, [5, 9, 0], 'IV (F major)']]); return { prompt: `Melody note: <b>${note}</b>. Play the chord – <b>I, IV or V in C major</b> – that contains it`, sub: 'I = C–E–G · IV = F–A–C · V = G–B–D', expect: { type: 'pcs', pcs: chord }, answer: name, melody: pc }; }),
};

export function runTasks(app, o) {
  const st = app.store;
  const tasks = (TASK_SETS[o.set] || TASK_SETS.intervals)(o.n || 8).slice(0, o.n || 8);
  const n = tasks.length;
  let i = 0, score = 0, cur = null, got = new Set(), wrong = 0, locked = false;
  const root = document.createElement('div'); root.className = 'player tasks';
  root.innerHTML = `<div class="p-top"><button class="iconbtn" data-a="back" aria-label="Close">${ico('back')}</button><div class="p-title"><b>${esc(o.lesson?.title || 'Theory practice')}</b><span>Answer by playing the keys</span></div><span class="small muted" data-r="score"></span></div>
    <div class="task-wrap"><div class="progressbar"><i data-r="bar"></i></div><div class="task-card"><div class="task-prompt" data-r="prompt"></div><div class="small muted" data-r="sub"></div><div class="task-got" data-r="got"></div><div class="task-fb" data-r="fb"></div></div>
    <div class="row center" style="gap:8px"><button class="btn ghost sm" data-a="clear">Clear</button><button class="btn ghost sm" data-a="show">Show answer</button></div></div>
    <div class="task-kbd" data-r="kbd"></div>`;
  document.body.appendChild(root);
  const kbd = $('[data-r=kbd]', root);
  kbd.innerHTML = `<div class="kbd-scroll">${keyboardSvg({ lo: 21, hi: 108, maxW: 52 * 26 })}</div>`;
  const scroller = $('.kbd-scroll', kbd);
  const keyEl = (m) => kbd.querySelector(`[data-m="${m}"]`);
  const scrollTo = (m) => { const el = keyEl(m); if (!el) return; const r = el.getBBox ? el.getBBox() : { x: 0 }; scroller.scrollLeft = Math.max(0, r.x - scroller.clientWidth / 2); };
  const paint = () => {
    $$('.on, .ok, .bad', kbd).forEach((e) => e.classList.remove('on', 'ok', 'bad', 'r', 'l'));
    for (const m of got) keyEl(m)?.classList.add('on', 'r');
    $('[data-r=got]', root).innerHTML = [...got].sort((a, b) => a - b).map((m) => `<span class="chip sm">${nm(m)}</span>`).join('') || '<span class="small faint">Play your answer…</span>';
  };
  const show = () => {
    cur = tasks[i]; got = new Set(); wrong = 0; locked = false;
    $('[data-r=prompt]', root).innerHTML = cur.prompt; $('[data-r=sub]', root).textContent = cur.sub || '';
    $('[data-r=fb]', root).innerHTML = ''; $('[data-r=score]', root).textContent = `${score} / ${i}`;
    $('[data-r=bar]', root).style.width = (i / n * 100) + '%';
    paint(); scrollTo(cur.around ?? cur.expect.midis?.[0] ?? 60);
    if (cur.melody != null) app.audio.play(72 + cur.melody, 0.8, 0.7);
  };
  const done = (ok, reveal = false) => {
    locked = true; if (ok) score++;
    const fb = $('[data-r=fb]', root);
    fb.innerHTML = ok ? `<span class="ok">${ico('check')} Correct</span>` : `<span class="bad">Answer: ${esc(cur.answer)}</span>`;
    if (reveal || !ok) { const ms = cur.expect.midis || cur.expect.pcs.map((p) => { let m = (cur.around ?? 60) - 5; while (((m % 12) + 12) % 12 !== p) m++; return m; }); ms.forEach((m) => keyEl(m)?.classList.add('ok')); }
    $('[data-r=score]', root).textContent = `${score} / ${i + 1}`;
    setTimeout(() => { i++; if (i >= n) end(); else show(); }, ok ? 800 : 1800);
  };
  const press = (m) => {
    if (locked || !cur) return;
    app.audio.play(m, 0.6, 0.7);
    const e = cur.expect;
    const fits = e.type === 'exact' ? e.midis.includes(m) : e.pcs.includes(((m % 12) + 12) % 12);
    if (!fits) { wrong++; keyEl(m)?.classList.add('bad'); setTimeout(() => keyEl(m)?.classList.remove('bad'), 400); $('[data-r=fb]', root).innerHTML = `<span class="bad">${nm(m)} isn't part of the answer</span>`; if (wrong >= 3) done(false, true); return; }
    got.add(m); paint();
    const complete = e.type === 'exact' ? e.midis.every((x) => got.has(x)) : e.pcs.every((p) => [...got].some((g) => ((g % 12) + 12) % 12 === p));
    if (complete) done(wrong === 0);
  };
  const end = () => {
    const acc = score / n, stars = acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : acc >= 0.55 ? 1 : 0;
    let first = false, passed = acc >= 0.7;
    if (o.lesson && passed) first = st.completeLesson(o.lesson.id, acc, stars);
    if (o.lesson) st.skillEvidence(o.lesson.skills, 'attempt', { acc, mode: 'learn' });
    st.addSession({ kind: 'lesson', id: 'lesson:' + (o.lesson?.id || o.set), title: o.lesson?.title || 'Theory tasks', mode: 'tasks', acc, skills: o.lesson?.skills || [], notes: { total: n, correct: score, wrong: n - score, missed: 0, extra: 0 } });
    const ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = `<div class="modal report"><div class="report-head"><div><h2>${acc >= 0.9 ? 'Excellent' : acc >= 0.7 ? 'Well done' : 'Keep practising'}</h2><div class="muted small">${score} of ${n} answered correctly first time</div></div><div class="ring" style="--p:${Math.round(acc * 100)}"><b>${Math.round(acc * 100)}%</b></div></div>
      ${o.lesson ? `<p class="lesson-line ${passed ? 'ok' : ''}">${first ? `${ico('check')} Lesson complete` : passed ? `${ico('check')} Passed` : 'Get 70% to complete this lesson'}</p>` : ''}
      <div class="row end" style="gap:10px;margin-top:14px"><button class="btn ghost" data-o="again">${ico('refresh')} Again</button>${passed && o.onNext ? `<button class="btn" data-o="next">Next ${ico('chev')}</button>` : '<button class="btn" data-o="done">Done</button>'}</div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', (e) => { const a = e.target.closest('[data-o]')?.dataset.o; if (!a) return; ov.remove(); if (a === 'again') { close(false); runTasks(app, o); } else if (a === 'next') { close(false); o.onNext(); } else close(true); });
  };
  const close = (cb = true) => { app.input.detach(); root.remove(); document.querySelectorAll('.overlay').forEach((x) => x.remove()); if (cb) o.onClose?.(); };
  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') close(true); else if (a === 'clear') { got.clear(); wrong = 0; paint(); $('[data-r=fb]', root).innerHTML = ''; } else if (a === 'show' && !locked) done(false, true);
  });
  // tap keys (click, so sideways scrolling doesn't count as a press)
  kbd.addEventListener('click', (e) => { const k = e.target.closest('[data-m]'); if (k) { app.audio.resume(); press(+k.dataset.m); } });
  app.input.attach({ mode: 'quiz', press: (m) => press(m), release() {} });
  if (app.store.settings.input === 'midi') app.input.ensureMidi().catch(() => {});
  show();
}
