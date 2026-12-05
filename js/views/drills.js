// PianoPlay - DRILLS library, drill page, MY DRILLS and custom practice routines.
import { ico, esc, $, $$, toast, pct, ago, promptText } from '../ui.js';
import { DRILLS, DRILL_MAP, CATEGORIES, drillSong, drillTitle, refKey, parseRefKey, normalizeParams, drillSkills } from '../content/drills.js';
import { keyboardSvg } from '../keyboard-svg.js';
import { SKILLS } from '../skills.js';
import { fmtTime, tempoClock } from '../music.js';

const LEVEL = ['', 'Beginner', 'Elementary', 'Intermediate', 'Advanced'];
const drillProg = (app, key) => app.store.data.progress.drills[key];

export function renderDrillLibrary(el, app) {
  el.innerHTML = CATEGORIES.map((c) => { const ds = DRILLS.filter((d) => d.cat === c.id); return `<section class="drill-cat"><div class="section"><h2>${esc(c.title)}</h2><span class="small muted">${esc(c.blurb)}</span></div>
    <div class="drill-grid">${ds.map((d) => { const ref = { drill: d.id, params: {} }, key = refKey(ref), pr = drillProg(app, key); return `<button class="drill-card" data-go="#/drill/${encodeURIComponent(key)}"><div class="row"><span class="lvl l${d.level}">${LEVEL[d.level]}</span>${pr?.done ? `<span class="ok small">${ico('check')} done</span>` : ''}</div><h3>${esc(d.title(normalizeParams(d, {})))}</h3><p>${esc(d.desc)}</p>${Object.keys(d.params).filter((k) => k !== 'tempo').length ? `<span class="small faint">${Object.values(d.params).filter((v) => !v.bpm && !v.seed).map((v) => v.label).join(' · ')}</span>` : ''}</button>`; }).join('')}</div></section>`; }).join('');
}

function previewSvg(song) {
  // first notes of each hand with finger numbers (up to one octave-ish window)
  const marks = new Map();
  for (const h of ['R', 'L']) { const ns = song.notes.filter((n) => n.h === h).slice(0, 8); ns.forEach((n) => { if (!marks.has(n.m)) marks.set(n.m, { finger: n.f, hand: h }); }); }
  if (!marks.size) return '';
  const ms = [...marks.keys()]; let lo = Math.min(...ms) - 2, hi = Math.max(...ms) + 2; if (hi - lo < 14) hi = lo + 14;
  return keyboardSvg({ lo, hi, marks, maxW: 520 });
}

export function renderDrill(el, app, { arg }) {
  const ref = parseRefKey(arg); const d = DRILL_MAP.get(ref.drill);
  if (!d) { el.innerHTML = '<div class="empty">Drill not found.</div>'; return; }
  const p = normalizeParams(d, ref.params);
  const key = refKey({ drill: d.id, params: p });
  const song = drillSong({ drill: d.id, params: p });
  const pr = drillProg(app, key); const saved = app.store.hasDrill(key);
  const note = d.note?.(p);
  const dur = tempoClock(song).sec(0, song.length);
  const recent = app.store.data.sessions.filter((s) => s.kind === 'drill' && s.id === key).slice(0, 4);
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="learn/drills" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">${esc(CATEGORIES.find((c) => c.id === d.cat).title)} · <span class="lvl l${d.level}">${LEVEL[d.level]}</span></div><h1>${esc(drillTitle({ drill: d.id, params: p }))}</h1></div></div></header>
    <div class="drill-layout">
      <div>
        <section class="block prose"><p>${esc(d.desc)}</p><div class="block-h small">How to practise it</div><ul class="points">${d.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>${note ? `<div class="note-box small">${esc(note)}</div>` : ''}</section>
        <section class="block"><div class="block-h">${ico('keys')} Fingering</div><div class="kbd-demo">${previewSvg(song)}</div><p class="small muted">Finger numbers for the first notes (1 = thumb). Every note in the exercise shows its finger on the falling notes.</p></section>
      </div>
      <aside>
        <section class="block"><div class="block-h">${ico('sliders')} Settings</div><div class="params">${Object.entries(d.params).map(([k, def]) => def.bpm ? `<label class="fsel"><span>Tempo</span><div class="stepper"><button data-tempo="-4" aria-label="Slower">−</button><b data-r="bpm">${p[k]} bpm</b><button data-tempo="4" aria-label="Faster">+</button></div></label>` : def.seed ? `<label class="fsel"><span>${def.label}</span><button class="btn ghost sm" data-newseed>${ico('refresh')} New exercise (#${p[k]})</button></label>` : `<label class="fsel"><span>${def.label}</span><select data-p="${k}">${def.options.map(([v, t]) => `<option value="${esc(v)}" ${String(p[k]) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`).join('')}</div>
          <p class="small muted">${song.bars} bars · ${fmtTime(dur)} at 100% · you can also change the speed (25–100%) in the player.</p></section>
        <section class="block"><div class="row wrapx"><button class="btn" data-mode="learn">${ico('play')} Guided</button><button class="btn ghost" data-mode="play">${ico('metro')} Continuous</button><button class="btn ghost" data-mode="record">${ico('rec')} Record</button><button class="btn ghost" data-mode="watch">${ico('eye')} Watch</button></div>
          <button class="btn ghost block" data-save style="margin-top:10px">${ico(saved ? 'bookmarked' : 'bookmark')} ${saved ? 'Saved in My Drills' : 'Save this exact drill to My Drills'}</button></section>
        <section class="block"><div class="block-h">${ico('progress')} Progress</div>${pr ? `<div class="stat-row"><div><b>${pr.plays}</b><span>sessions</span></div><div><b>${pct(pr.best)}</b><span>best</span></div><div><b>${pr.done ? 'Yes' : 'Not yet'}</b><span>completed (85%+)</span></div></div>` : '<p class="small muted">Not practised yet. Reach 85% to mark it completed.</p>'}
          ${recent.length ? `<div class="history mini">${recent.map((s) => `<div class="hrow"><span>${ago(s.at)}</span><span>${{ learn: 'Guided', play: 'Continuous' }[s.mode] || s.mode} · ${pct(s.speed)}</span><b>${pct(s.acc)}</b><span></span></div>`).join('')}</div>` : ''}
          <p class="small muted">Trains: ${drillSkills({ drill: d.id, params: p }).map((k) => esc(SKILLS[k]?.name || k)).join(', ')}</p></section>
      </aside>
    </div>`;
  const go = (np) => { location.hash = '#/drill/' + encodeURIComponent(refKey({ drill: d.id, params: np })); };
  $$('select[data-p]', el).forEach((s) => s.addEventListener('change', () => go({ ...p, [s.dataset.p]: s.value })));
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tempo]'); if (t) { go({ ...p, tempo: Math.max(30, Math.min(200, p.tempo + +t.dataset.tempo)) }); return; }
    if (e.target.closest('[data-newseed]')) { go({ ...p, seed: (p.seed || 1) + 1 }); return; }
    const m = e.target.closest('[data-mode]'); if (m) { app.openDrill({ drill: d.id, params: p }, { mode: m.dataset.mode }); return; }
    if (e.target.closest('[data-save]')) { if (saved) { location.hash = '#/learn/my'; return; } app.store.addDrill({ key, ref: { drill: d.id, params: p }, title: drillTitle({ drill: d.id, params: p }) }); toast('Saved to My Drills'); app.route(); }
  });
}

export function renderMyDrills(el, app) {
  const st = app.store, mine = st.data.myDrills, routines = st.data.routines;
  el.innerHTML = `<div class="section"><h2>Practice routines</h2><button class="btn ghost sm" data-new>${ico('plus')} New routine</button></div>
    ${routines.length ? `<div class="routine-grid">${routines.map((r) => { const items = r.items.map((k) => mine.find((d) => d.key === k)).filter(Boolean); const secs = items.reduce((a, it) => { try { const s = drillSong(it.ref); return a + tempoClock(s).sec(0, s.length); } catch { return a; } }, 0); return `<div class="routine"><div class="grow"><h3>${esc(r.name)}</h3><p class="small muted">${items.length} drill${items.length === 1 ? '' : 's'} · about ${Math.max(1, Math.round(secs * 2 / 60))} min with repeats</p><p class="small faint">${items.slice(0, 4).map((i) => esc(i.title)).join(' · ')}</p></div><div class="row"><button class="btn sm" data-run="${r.id}" ${items.length ? '' : 'disabled'}>${ico('play')} Start</button><button class="iconbtn sm ghost" data-go="#/routine/${r.id}" aria-label="Edit routine">${ico('edit')}</button></div></div>`; }).join('')}</div>` : '<div class="empty small">Combine saved drills into a routine you can run in one go – for example scales, an arpeggio and a coordination drill as a daily warm-up.</div>'}
    <div class="section"><h2>Saved drills</h2><span class="small muted">${mine.length} saved</span></div>
    ${mine.length ? `<div class="list">${mine.map((d) => { const pr = drillProg(app, d.key); return `<div class="row-item"><div class="ico">${ico('practice')}</div><button class="grow tl" data-go="#/drill/${encodeURIComponent(d.key)}"><h3>${esc(d.title)}</h3><p>${pr ? `${pr.plays} session${pr.plays === 1 ? '' : 's'} · best ${pct(pr.best)}${pr.done ? ' · completed' : ''}` : 'Not practised yet'}${d.from ? ` · from lesson “${esc(app.lessonById(d.from)?.title || '')}”` : ''}</p></button>
      <button class="btn sm ghost" data-play="${esc(d.key)}">${ico('play')}</button><button class="iconbtn sm ghost" data-del="${esc(d.key)}" aria-label="Remove from My Drills">${ico('trash')}</button></div>`; }).join('')}</div>`
      : '<div class="empty">Nothing saved yet. Use <b>Save to My Drills</b> in any lesson exercise or drill – the exact key, hand and tempo are kept, so you can come back without finding the lesson again.</div>'}`;
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new]')) { const name = await promptText('New routine', 'Daily warm-up', { ok: 'Create' }); if (!name) return; const r = st.addRoutine(name, mine.slice(0, 3).map((d) => d.key)); location.hash = '#/routine/' + r.id; return; }
    const run = e.target.closest('[data-run]'); if (run) { runRoutine(app, run.dataset.run); return; }
    const pl = e.target.closest('[data-play]'); if (pl) { const d = mine.find((x) => x.key === pl.dataset.play); if (d) app.openDrill(d.ref); return; }
    const del = e.target.closest('[data-del]'); if (del) { st.removeDrill(del.dataset.del); toast('Removed from My Drills'); app.route(); }
  });
}

export function runRoutine(app, id) {
  const r = app.store.data.routines.find((x) => x.id === id); if (!r) return;
  const items = r.items.map((k) => app.store.data.myDrills.find((d) => d.key === k)).filter(Boolean).map((d) => ({ ref: d.ref, title: d.title, mode: 'learn' }));
  if (!items.length) { toast('This routine has no drills yet'); return; }
  app.playQueue(items, 0, { label: r.name });
}

export function renderRoutine(el, app, { arg }) {
  const st = app.store, r = st.data.routines.find((x) => x.id === arg);
  if (!r) { el.innerHTML = '<div class="empty">Routine not found.</div>'; return; }
  const mine = st.data.myDrills;
  const items = r.items.map((k) => mine.find((d) => d.key === k)).filter(Boolean);
  const rest = mine.filter((d) => !r.items.includes(d.key));
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="learn/my" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">Practice routine</div><h1>${esc(r.name)}</h1></div></div><button class="btn ghost sm" data-rename>${ico('edit')} Rename</button></header>
    <div class="section"><h2>In this routine</h2><button class="btn sm" data-start ${items.length ? '' : 'disabled'}>${ico('play')} Start routine</button></div>
    ${items.length ? `<div class="list">${items.map((d, i) => `<div class="row-item"><span class="num">${i + 1}</span><div class="grow"><h3>${esc(d.title)}</h3></div><button class="iconbtn sm ghost" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>${ico('up')}</button><button class="iconbtn sm ghost" data-down="${i}" aria-label="Move down" ${i < items.length - 1 ? '' : 'disabled'}>${ico('down')}</button><button class="iconbtn sm ghost" data-rm="${esc(d.key)}" aria-label="Remove from routine">${ico('close')}</button></div>`).join('')}</div>` : '<div class="empty small">Add drills from your saved list below.</div>'}
    <div class="section"><h2>Add from My Drills</h2></div>
    ${rest.length ? `<div class="list">${rest.map((d) => `<button class="row-item" data-add="${esc(d.key)}"><div class="ico">${ico('plus')}</div><div class="grow tl"><h3>${esc(d.title)}</h3></div></button>`).join('')}</div>` : `<div class="empty small">${mine.length ? 'All your saved drills are in this routine.' : 'Save drills first (Learn → Drills).'} <a href="#/learn/drills">Browse drills</a></div>`}
    <div class="row end" style="margin-top:20px"><button class="btn ghost sm danger" data-delete>${ico('trash')} Delete routine</button></div>`;
  el.addEventListener('click', async (e) => {
    const set = (items2) => { st.updateRoutine(r.id, { items: items2 }); app.route(); };
    const keys = [...r.items].filter((k) => mine.some((d) => d.key === k));
    if (e.target.closest('[data-start]')) return runRoutine(app, r.id);
    const up = e.target.closest('[data-up]'); if (up) { const i = +up.dataset.up; [keys[i - 1], keys[i]] = [keys[i], keys[i - 1]]; return set(keys); }
    const dn = e.target.closest('[data-down]'); if (dn) { const i = +dn.dataset.down; [keys[i + 1], keys[i]] = [keys[i], keys[i + 1]]; return set(keys); }
    const rm = e.target.closest('[data-rm]'); if (rm) return set(keys.filter((k) => k !== rm.dataset.rm));
    const add = e.target.closest('[data-add]'); if (add) return set([...keys, add.dataset.add]);
    if (e.target.closest('[data-rename]')) { const n = await promptText('Rename routine', r.name); if (n) { st.updateRoutine(r.id, { name: n }); app.route(); } return; }
    if (e.target.closest('[data-delete]') && confirm('Delete this routine? Your saved drills stay in My Drills.')) { st.removeRoutine(r.id); location.hash = '#/learn/my'; }
  });
}
