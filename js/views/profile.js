// PianoPlay - PROFILE: progress & analytics, practice history, skills, settings and local profiles.
import { ico, esc, $, $$, toast, pct, fmtMin, ago, download, promptText } from '../ui.js';
import { Profiles, Store } from '../store.js';
import { SKILLS, AREAS, MASTERY, masteryOf } from '../skills.js';
import { lessonDone } from '../recommend.js';

// ---------------------------------------------------------------- tiny SVG charts (single series)
function barChart(data, { h = 120, unit = '', label = (d) => d.label } = {}) {
  const W = 600, pad = 24, n = data.length, max = Math.max(1, ...data.map((d) => d.v));
  const step = (W - pad) / n, bw = Math.max(3, Math.min(18, step - 2));
  const ticks = [0, Math.round(max / 2), max];
  return `<svg class="chart" viewBox="0 0 ${W} ${h + 18}" role="img" aria-label="Bar chart">
    ${ticks.map((t) => { const y = h - (t / max) * (h - 8); return `<line x1="${pad}" x2="${W}" y1="${y}" y2="${y}" class="grid"/><text x="0" y="${y + 3}" class="axis">${t}</text>`; }).join('')}
    ${data.map((d, i) => { const x = pad + i * step + (step - bw) / 2, bh = Math.max(d.v ? 2 : 0, (d.v / max) * (h - 8)); return `<g class="hit"><rect x="${pad + i * step}" y="0" width="${step}" height="${h}" fill="transparent"/><path class="cbar" d="M${x},${h} v${-Math.max(0, bh - 3)} q0,-3 3,-3 h${bw - 6} q3,0 3,3 v${Math.max(0, bh - 3)} z"/><title>${esc(label(d))}: ${d.v}${unit}</title></g>${d.tick ? `<text x="${x + bw / 2}" y="${h + 14}" class="axis mid">${esc(d.tick)}</text>` : ''}`; }).join('')}</svg>`;
}
function lineChart(points, { h = 120, label = (p) => '' } = {}) {
  if (points.length < 2) return '<div class="empty small">Play a few sessions in Continuous mode to see your trend.</div>';
  const W = 600, pad = 30, n = points.length;
  const x = (i) => pad + (i / (n - 1)) * (W - pad - 8), y = (v) => h - v * (h - 10);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h + 6}" role="img" aria-label="Line chart">
    ${[0, 0.5, 1].map((t) => `<line x1="${pad}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="0" y="${y(t) + 3}" class="axis">${t * 100}%</text>`).join('')}
    <path d="${path}" class="line"/>
    ${points.map((p, i) => `<g class="hit"><circle cx="${x(i)}" cy="${y(p.v)}" r="10" fill="transparent"/><circle cx="${x(i)}" cy="${y(p.v)}" r="3.5" class="dot"/><title>${esc(label(p))}</title></g>`).join('')}</svg>`;
}

function aggregates(st) {
  const d = st.data, ses = d.sessions;
  const cont = ses.filter((s) => s.mode === 'play' && s.notes?.total);
  const sum = (arr, f) => arr.reduce((a, s) => a + (f(s) || 0), 0);
  const recent = cont.slice(0, 30);
  return {
    totalSec: d.stats.total,
    lessons: Object.values(d.progress.lessons).filter((l) => l.done).length,
    songsLearned: Object.entries(d.progress.songs).filter(([id, s]) => !id.startsWith('drill:') && !id.startsWith('lesson:') && s.best >= 0.85).length,
    drillsDone: Object.values(d.progress.drills).filter((x) => x.done).length,
    notesCorrect: sum(ses, (s) => s.notes?.correct),
    missed: sum(ses, (s) => s.notes?.missed),
    noteAcc: recent.length ? sum(recent, (s) => s.notes.correct) / Math.max(1, sum(recent, (s) => s.notes.total + s.notes.extra)) : null,
    timing: recent.filter((s) => s.timing != null).length ? sum(recent, (s) => s.timing) / recent.filter((s) => s.timing != null).length : null,
  };
}

export function renderProfile(el, app) {
  const st = app.store, d = st.data, a = aggregates(st), reg = Profiles.list(), me = reg.list.find((p) => p.id === reg.current) || reg.list[0];
  const days = st.dailyMinutes(30);
  const trend = d.sessions.filter((s) => s.mode === 'play' && s.acc != null).slice(0, 30).reverse();
  const passages = Object.entries(d.passages).flatMap(([id, bars]) => Object.entries(bars).map(([b, c]) => ({ id, bar: +b, c }))).sort((x, y) => y.c - x.c).slice(0, 6);
  const levelSk = st.skillLevel();
  el.innerHTML = `<header class="head"><div class="row"><div class="avatar">${esc((me.name || 'M')[0].toUpperCase())}</div><div><div class="eyebrow">Profile</div><h1>${esc(me.name)}</h1><div class="sub">${levelSk} · ${st.streak()}-day streak</div></div></div><button class="btn ghost sm" data-a="profiles">${ico('user')} Switch</button></header>
    <div class="stat-grid big">
      <div><span>Practice time</span><b>${fmtMin(a.totalSec)}</b><small>all time</small></div>
      <div><span>Lessons completed</span><b>${a.lessons}<em>/${app.lessons.length}</em></b><small>${pct(a.lessons / app.lessons.length)} of the curriculum</small></div>
      <div><span>Songs learned</span><b>${a.songsLearned}</b><small>best run 85%+</small></div>
      <div><span>Drills completed</span><b>${a.drillsDone}</b><small>85%+ at least once</small></div>
      <div><span>Notes played correctly</span><b>${a.notesCorrect.toLocaleString()}</b><small>${a.missed.toLocaleString()} missed in total</small></div>
      <div><span>Note accuracy</span><b>${pct(a.noteAcc)}</b><small>last 30 continuous sessions</small></div>
      <div><span>Timing accuracy</span><b>${pct(a.timing)}</b><small>notes within the timing window</small></div>
      <div><span>Current level</span><b class="sm">${levelSk}</b><small><a href="#/skills">see all skills →</a></small></div>
    </div>
    <section class="block"><div class="block-h">${ico('progress')} Minutes practised · last 30 days</div>${barChart(days.map((x, i) => ({ v: x.min, label: x.k, tick: i % 5 === 4 || i === 29 ? String(x.date) : '' })), { unit: ' min' })}</section>
    <section class="block"><div class="block-h">${ico('progress')} Accuracy over time · continuous sessions</div>${lineChart(trend.map((s) => ({ v: s.acc, s })), { label: (p) => `${p.s.title} · ${pct(p.v)} · ${new Date(p.s.at).toLocaleDateString()}` })}</section>
    <div class="two-col">
      <section class="block"><div class="block-h">${ico('flag')} Most-missed passages</div>${passages.length ? `<div class="list">${passages.map((p) => { const s = app.findSong(p.id); return `<button class="mini-row" data-go="#/song/${encodeURIComponent(p.id)}"><span class="grow tl">${esc(s?.title || p.id)} <span class="muted">· m. ${p.bar + 1}</span></span><span class="badge warn">${p.c}×</span></button>`; }).join('')}</div>` : '<p class="small muted">Shows up after you play pieces in Continuous or Guided mode.</p>'}</section>
      <section class="block"><div class="block-h">${ico('book')} Recent activity</div>${d.sessions.length ? `<div class="history mini">${d.sessions.slice(0, 6).map((s) => `<div class="hrow"><span>${ago(s.at)}</span><span class="ell">${esc(s.title)}</span><b>${pct(s.acc)}</b><span></span></div>`).join('')}</div><a class="small" href="#/history">Full practice history →</a>` : '<p class="small muted">No sessions yet.</p>'}</section>
    </div>
    <div class="list nav-list">
      <button class="row-item" data-go="history"><div class="ico">${ico('progress')}</div><div class="grow tl"><h3>Practice history</h3><p>Every session with accuracy, timing and mistakes</p></div>${ico('chev')}</button>
      <button class="row-item" data-go="skills"><div class="ico">${ico('practice')}</div><div class="grow tl"><h3>Skills</h3><p>What you understand, play slowly, at speed, or have mastered</p></div>${ico('chev')}</button>
      <button class="row-item" data-go="devices"><div class="ico">${ico('piano')}</div><div class="grow tl"><h3>Connected devices</h3><p>MIDI keyboard, on-screen keys, microphone</p></div>${ico('chev')}</button>
      <button class="row-item" data-go="settings"><div class="ico">${ico('settings')}</div><div class="grow tl"><h3>Settings</h3><p>Appearance, practice, data</p></div>${ico('chev')}</button>
    </div>`;
  el.addEventListener('click', (e) => { if (e.target.closest('[data-a=profiles]')) openProfiles(app); });
}

function openProfiles(app) {
  const reg = Profiles.list();
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal"><h3>Profiles on this device</h3><p class="small muted">Each profile keeps its own progress, drills, routines and recordings.</p><div class="list">${reg.list.map((p) => `<div class="choice ${p.id === reg.current ? 'on' : ''}"><button class="grow tl" data-sw="${p.id}"><span class="radio"></span> <b>${esc(p.name)}</b></button><button class="iconbtn sm ghost" data-ren="${p.id}" aria-label="Rename">${ico('edit')}</button>${p.id !== 'default' ? `<button class="iconbtn sm ghost" data-del="${p.id}" aria-label="Delete profile">${ico('trash')}</button>` : ''}</div>`).join('')}</div>
    <div class="row end" style="margin-top:12px;gap:8px"><button class="btn ghost sm" data-add>${ico('plus')} Add profile</button><button class="btn sm" data-close>Done</button></div></div>`;
  document.body.appendChild(ov);
  const reload = () => { location.hash = '#/profile'; location.reload(); };
  ov.addEventListener('click', async (e) => {
    if (e.target === ov || e.target.closest('[data-close]')) { ov.remove(); return; }
    const sw = e.target.closest('[data-sw]'); if (sw) { Profiles.switchTo(sw.dataset.sw); reload(); return; }
    const rn = e.target.closest('[data-ren]'); if (rn) { const n = await promptText('Profile name', reg.list.find((p) => p.id === rn.dataset.ren).name); if (n) { Profiles.rename(rn.dataset.ren, n); ov.remove(); app.route(); } return; }
    const dl = e.target.closest('[data-del]'); if (dl && confirm('Delete this profile and all its progress?')) { Profiles.remove(dl.dataset.del); reload(); return; }
    if (e.target.closest('[data-add]')) { const n = await promptText('New profile', '', { placeholder: 'Name', ok: 'Create' }); if (n) { Profiles.add(n); reload(); } }
  });
}

export function renderHistory(el, app) {
  const ses = app.store.data.sessions;
  const modeName = (s) => (s.mode === 'tasks' ? 'Theory' : s.mode === 'learn' ? 'Guided' : s.recorded ? 'Recorded' : 'Continuous');
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="profile" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">Profile</div><h1>Practice history</h1></div></div><button class="btn ghost sm" data-csv>${ico('download')} CSV</button></header>
    ${ses.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>When</th><th>What</th><th>Mode</th><th>Speed</th><th>Accuracy</th><th>Timing</th><th>Correct</th><th>Wrong</th><th>Missed</th><th>Extra</th><th>Early / late</th><th>Hardest</th></tr></thead><tbody>
      ${ses.map((s) => `<tr><td>${ago(s.at)}</td><td class="ell">${esc(s.title)}</td><td>${modeName(s)}</td><td>${s.speed ? pct(s.speed) : ''}</td><td><b>${pct(s.acc)}</b></td><td>${s.timing != null ? pct(s.timing) : '–'}</td><td>${s.notes?.correct ?? ''}</td><td>${s.notes?.wrong ?? ''}</td><td>${s.notes?.missed ?? ''}</td><td>${s.notes?.extra ?? ''}</td><td>${s.notes?.early != null ? `${s.notes.early} / ${s.notes.late}` : '–'}</td><td>${s.worst ? `m. ${s.worst.from}–${s.worst.to}` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No sessions yet. Every lesson exercise, drill and piece you play is recorded here.</div>'}`;
  el.addEventListener('click', (e) => {
    if (!e.target.closest('[data-csv]')) return;
    const rows = [['date', 'title', 'kind', 'mode', 'speed', 'accuracy', 'timing', 'correct', 'wrong', 'missed', 'extra', 'early', 'late', 'seconds'], ...ses.map((s) => [new Date(s.at).toISOString(), s.title, s.kind, modeName(s), s.speed ?? '', s.acc?.toFixed(3), s.timing?.toFixed(3) ?? '', s.notes?.correct ?? '', s.notes?.wrong ?? '', s.notes?.missed ?? '', s.notes?.extra ?? '', s.notes?.early ?? '', s.notes?.late ?? '', s.dur ?? ''])];
    download('pianoplay-history.csv', rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  });
}

export function renderSkills(el, app) {
  const st = app.store;
  const by = AREAS.map((area) => ({ area, skills: Object.entries(SKILLS).filter(([, s]) => s.area === area).map(([id, s]) => ({ id, ...s, lv: masteryOf(st, id) })) }));
  const counts = [0, 0, 0, 0, 0]; by.forEach((g) => g.skills.forEach((s) => counts[s.lv]++));
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="profile" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">Profile</div><h1>Skills</h1></div></div></header>
    <p class="lead">Mastery comes from what you actually play: opening a lesson shows you <b>understand</b>; 85% in Guided mode or at reduced speed means you can play it <b>slowly</b>; 85% in Continuous mode at 90%+ speed with good timing is <b>normal speed</b>; three such runs at 93%+ on different days is <b>mastered</b>.</p>
    <div class="legend-row">${MASTERY.map((m, i) => `<span><span class="mastery m${i}">${[1, 2, 3, 4].map((k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</span> ${m} · ${counts[i]}</span>`).join('')}</div>
    ${by.map((g) => `<section class="block"><div class="block-h">${esc(g.area)}</div><div class="skill-list">${g.skills.map((s) => { const L = app.lessons.find((l) => l.skills.includes(s.id)); return `<div class="skill-line"><span class="grow">${esc(s.name)}${L ? ` <a class="small faint" href="#/lesson/${L.id}">${lessonDone(app, L.id) ? 'review' : 'learn'} →</a>` : ''}</span><span class="small muted">${MASTERY[s.lv]}</span><span class="mastery m${s.lv}">${[1, 2, 3, 4].map((k) => `<i class="${k <= s.lv ? 'on' : ''}"></i>`).join('')}</span></div>`; }).join('')}</div></section>`).join('')}`;
}

export function renderSettings(el, app) {
  const s = app.store.settings;
  const sw = (k, on) => `<button class="switch ${on ? 'on' : ''}" data-sw="${k}" role="switch" aria-checked="${!!on}"></button>`;
  const seg = (k, opts, cur) => `<div class="seg" data-seg="${k}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="profile" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">Profile</div><h1>Settings</h1></div></div></header>
    <section class="block"><div class="block-h">Appearance</div><label class="l">Theme</label>${seg('theme', [['dark', `${ico('moon')} Dark`], ['light', `${ico('sun')} Light`]], s.theme)}</section>
    <section class="block"><div class="block-h">Practice</div>
      <div class="setrow"><div><b>Piano sound for my keys</b><span class="d">Turn off if your keyboard has its own speakers</span></div>${sw('sound', s.sound)}</div>
      <div class="setrow"><div><b>Play the other hand</b><span class="d">When practising one hand, PianoPlay plays the other</span></div>${sw('accompaniment', s.accompaniment)}</div>
      <div class="setrow"><div><b>Metronome by default</b></div>${sw('metronome', s.metronome)}</div>
      <div class="setrow"><div><b>Finger numbers on falling notes</b></div>${sw('fingers', s.fingers !== false)}</div>
      <label class="l">Guided mode – note detection</label>${seg('strictness', [['lenient', 'Lenient'], ['normal', 'Normal'], ['strict', 'Strict']], s.strictness || 'normal')}
      <label class="l">Continuous mode – timing window</label>${seg('window', [['easy', 'Easy ±120 ms'], ['normal', 'Normal ±90 ms'], ['strict', 'Strict ±60 ms']], s.window)}
      <label class="l">Key labels</label>${seg('labels', [['c', 'C only'], ['all', 'All notes']], s.labels)}
      <label class="l">Note colours</label>${seg('colors', [['hands', 'By hand'], ['rainbow', 'By pitch']], s.colors || 'hands')}</section>
    <section class="block"><div class="block-h">Input</div><button class="row-item" data-go="devices"><div class="ico">${ico('piano')}</div><div class="grow tl"><h3>Connected devices</h3><p>${{ midi: 'MIDI keyboard', mic: 'Microphone', touch: 'On-screen & computer keys' }[s.input]}</p></div>${ico('chev')}</button></section>
    <section class="block"><div class="block-h">Install</div><p class="small muted">On iPhone/iPad: open in Safari → Share → Add to Home Screen. On a computer: use the install icon in Chrome or Edge's address bar. PianoPlay then works offline (videos need a connection).</p></section>
    <section class="block"><div class="block-h">Your data</div><div class="row wrapx"><button class="btn sm ghost" data-a="exp">${ico('download')} Export backup</button><label class="btn sm ghost">${ico('upload')} Import backup<input type="file" data-a="imp" accept=".json,application/json" hidden></label><button class="btn sm ghost danger" data-a="rst">Reset this profile</button></div>
      <p class="small muted">Progress is stored on this device, per profile. Export a backup to move it to another device. Recordings and attached scores stay in this browser's storage.</p></section>
    <section class="block small muted prose"><div class="block-h">About</div><p>Sheet music for full-length pieces: Mutopia Project (public domain / Creative Commons). Piano sound: Salamander Grand Piano by Alexander Holm (CC BY 3.0). Audio transcription: Spotify Basic Pitch (Apache 2.0). Lesson videos are played from YouTube and belong to their creators.</p></section>`;
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-sw]'); if (t) { const k = t.dataset.sw; const cur = k === 'fingers' ? s.fingers !== false : s[k]; app.store.set('settings.' + k, !cur); t.classList.toggle('on', !cur); app.input.apply(); return; }
    const g = e.target.closest('[data-seg] button'); if (g) { const k = g.parentElement.dataset.seg; app.store.set('settings.' + k, g.dataset.v); $$('button', g.parentElement).forEach((b) => b.classList.toggle('on', b === g)); if (k === 'theme') app.applyTheme(); app.input.apply(); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'exp') download(`pianoplay-backup-${new Date().toISOString().slice(0, 10)}.json`, app.store.exportJson(), 'application/json');
    if (a === 'rst' && confirm('Reset all progress, drills, routines and settings of this profile?')) { app.store.reset(); app.applyTheme(); toast('Profile reset'); app.route(); }
  });
  $('[data-a=imp]', el).addEventListener('change', async (e) => { try { app.store.importJson(await e.target.files[0].text()); app.applyTheme(); toast('Backup restored'); app.route(); } catch (x) { toast(x.message); } });
}
