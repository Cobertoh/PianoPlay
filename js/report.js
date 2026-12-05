// PianoPlay - performance report shown after a session (guided, continuous or recorded).
// All figures come from analysis.js (actual input vs. the score) – nothing is estimated.
import { ico, esc, pct } from './ui.js';
import { barsLabel } from './analysis.js';
import { midiToName } from './music.js';

const nm = (m) => midiToName(m, false, true).replace('#', '♯');

function barStrip(bars) {
  const list = bars.filter((b) => b.expected > 0);
  if (list.length < 2) return '';
  const max = Math.max(...list.map((b) => b.bar)), min = Math.min(...list.map((b) => b.bar));
  const map = new Map(list.map((b) => [b.bar, b]));
  const cells = [];
  for (let i = min; i <= max; i++) {
    const b = map.get(i); const acc = b ? b.matched / (b.expected + b.extra) : null;
    const cls = acc == null ? 'none' : acc >= 0.95 ? 'a4' : acc >= 0.85 ? 'a3' : acc >= 0.7 ? 'a2' : acc >= 0.5 ? 'a1' : 'a0';
    cells.push(`<i class="${cls}" title="Measure ${i + 1}: ${acc == null ? 'no notes' : pct(acc)}" data-bar="${i}"></i>`);
  }
  return `<div class="barstrip-wrap"><div class="barstrip">${cells.join('')}</div><div class="barstrip-legend"><span>m. ${min + 1}</span><span>accuracy per measure – tap a measure to loop it</span><span>m. ${max + 1}</span></div></div>`;
}

/**
 * opts: {title, mode, analysis (continuous) | guided, passed, lesson, minAcc, lessonDone, hasNext, pedal,
 *        velocity, recorded, onAgain, onNext, onDone, onLoop(fromBar,toBar), onSave, onPlayback, onSaveDrill}
 */
export function showReport(opts) {
  const a = opts.analysis, g = opts.guided;
  const acc = a ? a.accuracy : g.accuracy;
  const head = opts.passed === false ? 'Not quite yet' : acc >= 0.95 ? 'Excellent' : acc >= 0.85 ? 'Great playing' : acc >= 0.7 ? 'Good progress' : 'Keep practising';
  const stats = a ? [
    ['Accuracy', pct(a.accuracy), `${a.matched} of ${a.total} notes${a.extra ? ` · ${a.extra} extra` : ''}`],
    ['Timing', pct(a.timing), a.matched ? `avg ${a.meanAbsErrMs} ms off · ±${a.sdMs} ms spread` : 'no matched notes'],
    ['Missed', a.missed, 'notes not played'],
    ['Wrong keys', a.wrong, 'played instead of the right note'],
    ['Early / late', `${a.early} / ${a.late}`, `more than ±${Math.round((opts.tol || 0.09) * 1000)} ms`],
    ['Chords', a.chords ? `${a.chordsOk}/${a.chords}` : '–', a.chords ? 'played complete and together' : 'no chords in this piece'],
  ] : [
    ['Accuracy', pct(g.accuracy), `${g.clean} of ${g.done} steps without a mistake`],
    ['Wrong keys', g.wrong, 'pressed while waiting'],
    ['Notes', g.notes, 'played in guided mode'],
    ['Chords', g.chords ? `${g.chordsOk}/${g.chords}` : '–', g.chords ? 'played without mistakes' : 'no chords in this piece'],
  ];
  const best = a ? a.best : g.best, worst = a ? a.worst : g.worst;
  const tips = [];
  if (a) {
    if (a.rushing) tips.push(`You tend to <b>rush</b> (on average ${-a.meanErrMs} ms ahead of the beat). Try the metronome and relax into each beat.`);
    if (a.dragging) tips.push(`You tend to <b>drag</b> (on average ${a.meanErrMs} ms behind). Look ahead in the music so you are ready for the next notes.`);
    if (a.chords && a.chordsOk / a.chords < 0.8) tips.push('Several chords were incomplete or not played together. Practise the chords as blocks in Guided mode with <b>Strict</b> detection.');
    if (a.shortHolds > 2) tips.push(`${a.shortHolds} long notes were released too early. Watch the length of the falling bars.`);
    if (a.wrong > a.total * 0.1) tips.push('Many wrong keys: slow down to 60–75% and use Guided mode until the notes are secure.');
  }
  if (worst && (!best || worst.from !== best.from)) tips.push(`Your hardest passage was <b>${barsLabel(worst)}</b> (${pct(worst.acc)}). Loop it slowly until it is clean three times in a row.`);
  if (opts.pedal) tips.push(`Pedal: ${opts.pedal.ok} of ${opts.pedal.total} pedal changes caught${opts.pedal.ok < opts.pedal.total ? ' – change the pedal just after each new harmony.' : '.'}`);
  if (opts.velocity) tips.push(`Dynamics: your loudest note had velocity ${opts.velocity.max}, your softest ${opts.velocity.min} (out of 127)${opts.velocity.max - opts.velocity.min < 25 ? ' – try for more contrast.' : '.'}`);

  const misses = a ? [...a.missedNotes.slice(0, 6).map((n) => `<span class="chip sm bad">${nm(n.m)} · m.${Math.floor(n.t / (opts.barLen || 4)) + 1}</span>`), ...a.wrongPairs.slice(0, 4).map((w) => `<span class="chip sm warn">${nm(w.got)} for ${nm(w.want)}</span>`)] : [];
  const lessonLine = opts.lesson ? `<p class="lesson-line ${opts.passed ? 'ok' : ''}">${opts.lessonDone ? `${ico('check')} Lesson complete` : opts.passed ? `${ico('check')} Passed` : `Reach ${pct(opts.minAcc)} to complete this lesson`}</p>` : '';

  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal report" role="dialog" aria-label="Performance report">
    <div class="report-head"><div><div class="eyebrow">${esc(opts.modeLabel || '')} · ${esc(opts.speedLabel || '')}</div><h2>${head}</h2><div class="muted small">${esc(opts.title)}</div></div><div class="ring" style="--p:${Math.round(acc * 100)}"><b>${pct(acc)}</b></div></div>
    ${lessonLine}
    <div class="stat-grid">${stats.map(([k, v, d]) => `<div><span>${k}</span><b>${v}</b><small>${d}</small></div>`).join('')}</div>
    <div class="sections"><div><span>Best section</span><b>${barsLabel(best)}</b>${best ? `<small>${pct(best.acc)} accuracy</small>` : ''}</div><div><span>Most difficult</span><b>${barsLabel(worst)}</b>${worst ? `<small>${pct(worst.acc)} accuracy</small>` : ''}</div></div>
    ${barStrip((a || g).bars)}
    ${misses.length ? `<div class="miss-list"><span class="eyebrow">Notes to check</span><div class="chips wrapx">${misses.join('')}</div></div>` : ''}
    ${tips.length ? `<ul class="tips">${tips.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
    <div class="report-actions">
      ${worst ? `<button class="btn ghost sm" data-o="loop">${ico('loop')} Practise ${esc(barsLabel(worst).replace('Measures', 'm.').replace('Measure', 'm.'))}</button>` : ''}
      ${opts.recorded ? `<button class="btn ghost sm" data-o="playback">${ico('play')} Play back</button><button class="btn ghost sm" data-o="save">${ico('download')} Save recording</button>` : ''}
      ${opts.onSaveDrill ? `<button class="btn ghost sm" data-o="drill">${ico('bookmark')} Save to My Drills</button>` : ''}
    </div>
    <div class="row end" style="margin-top:14px;gap:10px"><button class="btn ghost" data-o="again">${ico('refresh')} Again</button>${opts.hasNext && opts.passed !== false ? `<button class="btn" data-o="next">Next ${ico('chev')}</button>` : '<button class="btn" data-o="done">Done</button>'}</div>
  </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (ev) => {
    const cell = ev.target.closest('[data-bar]');
    if (cell) { ov.remove(); opts.onLoop?.(+cell.dataset.bar, +cell.dataset.bar); return; }
    const o = ev.target.closest('[data-o]')?.dataset.o; if (!o) return;
    if (o === 'save') { opts.onSave?.(ev.target.closest('button')); return; }
    if (o === 'drill') { opts.onSaveDrill?.(ev.target.closest('button')); return; }
    ov.remove();
    if (o === 'again') opts.onAgain?.();
    else if (o === 'next') opts.onNext?.();
    else if (o === 'loop') opts.onLoop?.(worst.from - 1, worst.to - 1);
    else if (o === 'playback') opts.onPlayback?.();
    else opts.onDone?.();
  });
  return ov;
}

/** Pedal check: expected pedal-down points (start of each interval) vs. pedal-down events. */
export function analyzePedal(expected, events, toSec, win = 0.6) {
  if (!expected?.length) return null;
  const downs = events.filter((e) => e.down).map((e) => toSec(e.t));
  let ok = 0; const used = new Set();
  for (const [a] of expected) { const s = toSec(a); const i = downs.findIndex((d, j) => !used.has(j) && d >= s - 0.15 && d <= s + win); if (i >= 0) { ok++; used.add(i); } }
  return { ok, total: expected.length };
}
