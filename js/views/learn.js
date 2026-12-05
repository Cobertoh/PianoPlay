// PianoPlay - LEARN: the song library (Songs), the drill library (Drills) and MY DRILLS.
import { ico, esc, $, $$, toast, pct, levelBadge, ago } from '../ui.js';
import { TIERS } from '../content/repertoire.js';
import { SKILLS, masteryOf, MASTERY } from '../skills.js';
import { lessonDone } from '../recommend.js';
import { SheetView } from '../sheet.js';
import { DB } from '../db.js';
import { renderDrillLibrary, renderMyDrills } from './drills.js';

const TABS = [['songs', 'Songs'], ['drills', 'Drills'], ['my', 'My Drills']];
export async function renderLearn(el, app, r) {
  const sub = TABS.some(([k]) => k === r.arg) ? r.arg : 'songs';
  el.innerHTML = `<header class="head"><div><div class="eyebrow">Repertoire & practice</div><h1>Learn</h1></div>${sub === 'songs' ? `<button class="btn ghost sm" data-go="import">${ico('upload')} Import</button>` : ''}</header>
    <div class="seg tabs" role="tablist">${TABS.map(([k, t]) => `<button role="tab" class="${k === sub ? 'on' : ''}" data-go="#/learn/${k}">${t}${k === 'my' && app.store.data.myDrills.length ? ` <span class="count">${app.store.data.myDrills.length}</span>` : ''}</button>`).join('')}</div>
    <div data-r="body"></div>`;
  const body = $('[data-r=body]', el);
  if (sub === 'songs') renderSongs(body, app);
  else if (sub === 'drills') renderDrillLibrary(body, app);
  else renderMyDrills(body, app);
}

// ---------------------------------------------------------------- songs
const lib = { q: '', tier: 'All', composer: 'All', period: 'All', genre: 'All', tech: 'All', time: 'All', mine: false, sort: 'level' };
const songProgress = (app, id) => app.store.data.progress.songs[id];
function renderSongs(el, app) {
  const all = app.allSongs().filter((s) => s.cat !== 'study');
  const uniq = (f) => [...new Set(all.map(f).filter(Boolean))].sort();
  const composers = uniq((s) => s.composerFull || s.composer), periods = uniq((s) => s.period), genres = uniq((s) => s.genre);
  const techs = [...new Set(all.flatMap((s) => s.techniques))].filter((k) => SKILLS[k]).sort((a, b) => SKILLS[a].name.localeCompare(SKILLS[b].name));
  const sel = (k, label, opts) => `<label class="fsel"><span>${label}</span><select data-f="${k}"><option value="All">All</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${lib[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  el.innerHTML = `<div class="searchbox">${ico('search')}<input class="search" type="search" placeholder="Search pieces, composers, techniques" value="${esc(lib.q)}" autocomplete="off" aria-label="Search songs"></div>
    <div class="chips" data-f="tier">${['All', ...TIERS].map((l) => `<button class="chip ${lib.tier === l ? 'on' : ''}" data-v="${l}">${l === 'All' ? 'All levels' : l}</button>`).join('')}<button class="chip ${lib.mine ? 'on' : ''}" data-mine>${ico('star')} My list</button></div>
    <div class="filters">${sel('composer', 'Composer', composers.map((c) => [c, c]))}${sel('period', 'Period', periods.map((p) => [p, p]))}${sel('genre', 'Genre', genres.map((g) => [g, g]))}${sel('tech', 'Technique', techs.map((k) => [k, SKILLS[k].name]))}${sel('time', 'Learning time', [['short', 'Under 2 hours'], ['mid', '2–10 hours'], ['long', 'Over 10 hours']])}
      <label class="fsel"><span>Sort</span><select data-sort><option value="level" ${lib.sort === 'level' ? 'selected' : ''}>Difficulty</option><option value="title" ${lib.sort === 'title' ? 'selected' : ''}>Title</option><option value="composer" ${lib.sort === 'composer' ? 'selected' : ''}>Composer</option><option value="time" ${lib.sort === 'time' ? 'selected' : ''}>Learning time</option></select></label></div>
    <div data-r="count" class="small muted" style="margin:6px 2px 8px"></div><div data-r="list" class="song-list"></div>`;
  const list = $('[data-r=list]', el);
  const draw = () => {
    const q = lib.q.trim().toLowerCase();
    const rows = all.filter((s) => (lib.tier === 'All' || s.tier === lib.tier) && (lib.composer === 'All' || (s.composerFull || s.composer) === lib.composer) && (lib.period === 'All' || s.period === lib.period) && (lib.genre === 'All' || s.genre === lib.genre)
      && (lib.tech === 'All' || s.techniques.includes(lib.tech)) && (lib.time === 'All' || (lib.time === 'short' ? s.hours < 2 : lib.time === 'mid' ? s.hours >= 2 && s.hours <= 10 : s.hours > 10))
      && (!lib.mine || app.store.inLearning(s.id))
      && (!q || [s.title, s.composer, s.composerFull, s.genre, s.period, ...s.techniques.map((k) => SKILLS[k]?.name)].join(' ').toLowerCase().includes(q)));
    const ord = (t) => TIERS.indexOf(t);
    rows.sort((a, b) => (lib.sort === 'title' ? a.title.localeCompare(b.title) : lib.sort === 'composer' ? (a.composerFull || '').localeCompare(b.composerFull || '') || a.title.localeCompare(b.title) : lib.sort === 'time' ? a.hours - b.hours : ord(a.tier) - ord(b.tier) || (a.custom ? -1 : 0) - (b.custom ? -1 : 0) || a.title.localeCompare(b.title)));
    $('[data-r=count]', el).textContent = `${rows.length} piece${rows.length === 1 ? '' : 's'}`;
    list.innerHTML = rows.map((s) => { const p = songProgress(app, s.id); const on = app.store.inLearning(s.id); return `<div class="song-row" data-id="${esc(s.id)}" role="button" tabindex="0">
      <span class="tier-bar t-${s.tier}"></span>
      <div class="grow"><h3>${esc(s.title)}</h3><p>${esc(s.composerFull || s.composer)} · ${esc(s.period)} · ${esc(s.genre)}${s.needsScore ? ' · <span class="warn">score not added yet</span>' : ''}</p></div>
      <div class="song-meta"><span class="badge ${s.tier}">${s.tier}</span><span class="small muted">~${s.hours} h</span>${p?.plays ? `<span class="small muted">best ${pct(p.best)}</span>` : ''}</div>
      <button class="iconbtn sm ghost star ${on ? 'on' : ''}" data-star="${esc(s.id)}" aria-label="${on ? 'Remove from' : 'Add to'} my learning list">${ico('star')}</button></div>`; }).join('') || '<div class="empty">No pieces match these filters.</div>';
  };
  draw();
  $('.search', el).addEventListener('input', (e) => { lib.q = e.target.value; draw(); });
  $$('select[data-f]', el).forEach((s) => s.addEventListener('change', () => { lib[s.dataset.f] = s.value; draw(); }));
  $('select[data-sort]', el).addEventListener('change', (e) => { lib.sort = e.target.value; draw(); });
  el.addEventListener('click', (e) => {
    const c = e.target.closest('.chips[data-f] .chip[data-v]'); if (c) { lib.tier = c.dataset.v; $$('.chips[data-f] .chip[data-v]', el).forEach((x) => x.classList.toggle('on', x === c)); draw(); return; }
    if (e.target.closest('[data-mine]')) { lib.mine = !lib.mine; e.target.closest('[data-mine]').classList.toggle('on', lib.mine); draw(); return; }
    const st = e.target.closest('[data-star]'); if (st) { e.stopPropagation(); const on = app.store.toggleLearning(st.dataset.star); st.classList.toggle('on', on); toast(on ? 'Added to your learning list' : 'Removed from your learning list'); return; }
    const row = e.target.closest('.song-row'); if (row) location.hash = '#/song/' + encodeURIComponent(row.dataset.id);
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const row = e.target.closest('.song-row'); if (row) location.hash = '#/song/' + encodeURIComponent(row.dataset.id); } });
}

// ---------------------------------------------------------------- song page
export async function renderSong(el, app, { arg }) {
  const meta = app.findSong(arg);
  if (!meta) { el.innerHTML = '<div class="empty">Piece not found.</div>'; return; }
  const p = songProgress(app, meta.id) || {};
  const sessions = app.store.data.sessions.filter((s) => s.kind === 'song' && s.id === meta.id);
  const passages = Object.entries(app.store.data.passages[meta.id] || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const on = app.store.inLearning(meta.id);
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="learn/songs" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">${esc(meta.composerFull || meta.composer)}</div><h1>${esc(meta.title)}</h1></div></div>
      <button class="btn ghost sm star ${on ? 'on' : ''}" data-a="star">${ico('star')} ${on ? 'On my list' : 'Add to my list'}</button></header>
    <div class="facts"><span class="badge ${meta.tier}">${meta.tier}</span><span>${esc(meta.period)}</span>${meta.genre && meta.genre !== meta.period ? `<span>${esc(meta.genre)}</span>` : ''}<span>~${meta.hours} h to learn <span class="faint" title="Estimate from length and difficulty">(est.)</span></span>${meta.bars ? `<span>${meta.bars} bars</span>` : ''}${meta.sec ? `<span>${Math.round(meta.sec / 60)} min</span>` : ''}${meta.exact === false ? '<span>simplified arrangement</span>' : ''}</div>
    ${meta.desc ? `<p class="lead">${esc(meta.desc)}</p>` : ''}
    ${meta.needsScore ? `<div class="note-box"><b>The score for this piece isn't bundled yet.</b> Add a MIDI or MusicXML file (for example from IMSLP or MuseScore, public-domain editions) and it becomes fully playable: falling notes, sheet music, guided practice and analysis. Your file stays on this device.
      <div class="row wrapx" style="margin-top:10px"><label class="btn sm">${ico('upload')} Attach score<input type="file" accept=".mid,.midi,.musicxml,.xml,.mxl" hidden data-r="attach"></label></div></div>` : ''}
    <div class="song-actions">${meta.needsScore ? '' : `<button class="btn" data-mode="learn">${ico('play')} Guided</button><button class="btn ghost" data-mode="play">${ico('metro')} Continuous</button><button class="btn ghost" data-mode="record">${ico('rec')} Record</button><button class="btn ghost" data-mode="watch">${ico('eye')} Watch & listen</button>`}</div>
    ${meta.needsScore ? '' : `<section class="block"><div class="block-h">${ico('music')} Sheet music <span class="small muted">· drag to scroll · the player shows it in sync with the falling notes</span></div><div class="sheet-preview" data-r="sheet"><div class="row"><div class="spin"></div><span class="small muted">Loading score…</span></div></div></section>`}
    <div class="two-col">
      <section class="block"><div class="block-h">${ico('practice')} Required skills</div>${meta.techniques.length ? `<div class="skill-list">${meta.techniques.map((k) => { const lv = masteryOf(app.store, k); return `<div class="skill-line"><span class="grow">${esc(SKILLS[k]?.name || k)}</span><span class="mastery m${lv}" title="${MASTERY[lv]}">${[1, 2, 3, 4].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</span></div>`; }).join('')}</div><p class="small muted">Bars: understands · slow · normal speed · mastered</p>` : '<p class="small muted">No specific techniques listed.</p>'}</section>
      <section class="block"><div class="block-h">${ico('book')} Recommended lessons first</div>${meta.prereqLessons.length ? `<div class="list">${meta.prereqLessons.map((id) => app.lessonById(id)).filter(Boolean).map((L) => `<button class="mini-row" data-go="#/lesson/${L.id}"><span class="lstate sm ${lessonDone(app, L.id) ? 'done' : ''}">${lessonDone(app, L.id) ? ico('check') : ''}</span><span class="grow tl">${esc(L.title)}</span>${ico('chev')}</button>`).join('')}</div>` : '<p class="small muted">No prerequisites – go ahead.</p>'}</section>
    </div>
    ${meta.needsScore ? '' : `<section class="block"><div class="block-h">${ico('grid')} Learn it section by section</div><div data-r="sections" class="sections-grid"><div class="small muted">Loading…</div></div></section>`}
    <section class="block"><div class="block-h">${ico('progress')} Your progress</div>
      <div class="stat-row"><div><b>${p.plays || 0}</b><span>sessions</span></div><div><b>${p.best ? pct(p.best) : '–'}</b><span>best accuracy</span></div><div><b>${sessions.find((s) => s.timing != null) ? pct(sessions.find((s) => s.timing != null).timing) : '–'}</b><span>last timing</span></div><div><b>${p.lastPlayed ? ago(p.lastPlayed) : '–'}</b><span>last practised</span></div></div>
      ${passages.length ? `<p class="small muted" style="margin-top:12px">Most-missed measures: ${passages.map(([b, c]) => `<button class="chip sm warn" data-loopbar="${b}">m. ${+b + 1} · ${c}×</button>`).join(' ')}</p>` : ''}
      ${sessions.length ? `<div class="history mini">${sessions.slice(0, 5).map((s) => `<div class="hrow"><span>${ago(s.at)}</span><span>${{ learn: 'Guided', play: s.recorded ? 'Recorded' : 'Continuous' }[s.mode] || s.mode} · ${pct(s.speed)}</span><b>${pct(s.acc)}</b>${s.timing != null ? `<span class="muted">timing ${pct(s.timing)}</span>` : '<span></span>'}</div>`).join('')}</div>` : ''}
    </section>
    ${meta.license ? `<p class="small faint">Score: Mutopia Project · ${esc(meta.license)}</p>` : ''}`;

  const start = (mode, extra = {}) => app.play(meta, { mode, kind: 'song', skills: meta.techniques, ...extra });
  el.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-mode]'); if (m) { start(m.dataset.mode); return; }
    const sec = e.target.closest('[data-sec]'); if (sec) { const [a, b] = sec.dataset.sec.split('-').map(Number); start(sec.dataset.m || 'learn', { loopBars: [a, b], speed: sec.dataset.m === 'play' ? 0.75 : 1 }); return; }
    const lb = e.target.closest('[data-loopbar]'); if (lb) { const b = +lb.dataset.loopbar + 1; start('learn', { loopBars: [b, b] }); return; }
    if (e.target.closest('[data-a=star]')) { const now = app.store.toggleLearning(meta.id); toast(now ? 'Added to your learning list – see Lessons → Learning path' : 'Removed from your learning list'); app.route(); }
  });
  $('[data-r=attach]', el)?.addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      const { scoreFileToSong } = await import('../musicxml.js');
      const s = await scoreFileToSong(buf, f.name);
      await DB.putScore({ id: meta.id, name: f.name, data: buf, at: Date.now(), notes: s.notes.length });
      app.attached.add(meta.id); toast(`Score attached: ${s.notes.length} notes, ${s.bars} bars`); app.route();
    } catch (x) { toast('Could not read that file: ' + x.message); }
  });
  if (meta.needsScore) return;
  // load the full song for the sheet preview and sections
  let song;
  try { song = await app.resolveSong(meta); } catch (x) { $('[data-r=sheet]', el).innerHTML = `<div class="small muted">Could not load the score (${esc(x.message)}).</div>`; return; }
  if (!el.isConnected) return;
  const sheetEl = $('[data-r=sheet]', el); sheetEl.innerHTML = '';
  const sv = new SheetView(sheetEl, { onTap: (beat, bar) => { start('learn', { loopBars: [bar + 1, Math.min(song.bars, bar + 4)] }); } });
  sv.setSong(song, { hand: 'both' }); sv.setBeat(0, { force: true }); setTimeout(() => sv.resize(), 30);
  const size = song.bars > 64 ? 8 : 4, secs = [];
  for (let a = 1; a <= song.bars; a += size) secs.push([a, Math.min(song.bars, a + size - 1)]);
  const misses = app.store.data.passages[meta.id] || {};
  $('[data-r=sections]', el).innerHTML = secs.map(([a, b]) => { let mi = 0; for (let i = a - 1; i < b; i++) mi += misses[i] || 0; return `<div class="section-cell ${mi ? 'trouble' : ''}"><b>m. ${a}–${b}</b><span class="small muted">${mi ? `${mi} misses so far` : ' '}</span><div class="row"><button class="btn sm ghost" data-sec="${a}-${b}" data-m="learn">Guided</button><button class="btn sm ghost" data-sec="${a}-${b}" data-m="play">75%</button></div></div>`; }).join('');
}
