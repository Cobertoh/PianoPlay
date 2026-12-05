// PianoPlay - LESSONS: courses, modules, lesson pages and the personalised learning path.
import { COURSES } from '../content/curriculum.js';
import { ico, esc, $, $$, rich, pct, levelBadge, toast } from '../ui.js';
import { recommendations, runAction, dismiss, nextLesson, prereqsMet, lessonDone, planForSong } from '../recommend.js';
import { renderLessonVideo } from '../video.js';
import { demoSvg } from '../keyboard-svg.js';
import { nameToMidi } from '../music.js';
import { refKey, drillTitle } from '../content/drills.js';
import { MASTERY } from '../skills.js';

const lessonState = (app, L) => { const p = app.store.data.progress.lessons[L.id]; return p?.done ? 'done' : prereqsMet(app, L) ? 'open' : 'later'; };
const courseStats = (app, c) => { const ls = c.modules.flatMap((m) => m.lessons); const done = ls.filter((l) => lessonDone(app, l.id)).length; return { done, total: ls.length }; };

function recList(app, recs) {
  if (!recs.length) return '<div class="empty small">Complete a lesson or exercise to get personal suggestions.</div>';
  return `<div class="list">${recs.map((r) => `<div class="row-item rec" data-rec="${esc(r.id)}"><div class="ico">${ico(r.icon)}</div><button class="grow tl" data-act='${esc(JSON.stringify(r.action))}'><h3>${esc(r.title)}</h3><p>${esc(r.why)}</p></button><button class="iconbtn sm ghost" data-dismiss="${esc(r.id)}" aria-label="Dismiss suggestion" title="Not now">${ico('close')}</button></div>`).join('')}</div>`;
}
function wireRecs(app, el) {
  el.addEventListener('click', (e) => {
    const d = e.target.closest('[data-dismiss]'); if (d) { dismiss(app, d.dataset.dismiss); d.closest('.row-item').remove(); toast('Suggestion hidden for a week'); return; }
    const a = e.target.closest('[data-act]'); if (a) runAction(app, JSON.parse(a.dataset.act));
  });
}

export function renderLessons(el, app) {
  const all = app.lessons, done = all.filter((l) => lessonDone(app, l.id)).length;
  const next = nextLesson(app);
  const recs = recommendations(app).filter((r) => !(next && r.id === 'next-' + next.id));
  el.innerHTML = `
    <header class="head"><div><div class="eyebrow">Curriculum</div><h1>Lessons</h1><div class="sub">${done} of ${all.length} lessons complete</div></div></header>
    ${next ? `<section class="hero">
      <div class="eyebrow">${done ? 'Continue' : 'Start here'} · ${esc(next.courseTitle)}</div>
      <h2>${esc(next.title)}</h2><p>${esc(next.summary)}</p>
      <div class="row wrapx"><button class="btn" data-go="#/lesson/${next.id}">${ico('play')} ${done ? 'Continue' : 'Start the first lesson'}</button><button class="btn ghost" data-go="path">${ico('path')} My learning path</button></div>
    </section>` : '<section class="hero"><h2>Curriculum complete</h2><p>Every lesson is done. Keep your skills sharp with drills and repertoire.</p></section>'}
    ${recs.length ? `<div class="section"><h2>Suggested for you</h2><a href="#/path">Learning path</a></div>${recList(app, recs)}` : ''}
    <div class="section"><h2>Courses</h2><span class="small muted">Follow in order, or pick any lesson</span></div>
    <div class="course-grid">${COURSES.map((c, i) => { const s = courseStats(app, c); return `<button class="course" data-go="#/course/${c.id}">
      <div class="course-num">${String(i + 1).padStart(2, '0')}</div><div class="grow tl"><div class="eyebrow">${esc(c.level)}</div><h3>${esc(c.title)}</h3><p>${esc(c.blurb)}</p>
      <div class="meter"><i style="width:${s.total ? s.done / s.total * 100 : 0}%"></i></div><span class="small muted">${s.done} / ${s.total} lessons · ${c.modules.length} module${c.modules.length > 1 ? 's' : ''}</span></div></button>`; }).join('')}</div>`;
  wireRecs(app, el);
}

export function renderCourse(el, app, { arg }) {
  const c = COURSES.find((x) => x.id === arg); if (!c) { el.innerHTML = '<div class="empty">Course not found.</div>'; return; }
  const s = courseStats(app, c); const next = nextLesson(app);
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="lessons" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">${esc(c.level)} · ${s.done}/${s.total} complete</div><h1>${esc(c.title)}</h1></div></div></header>
    <p class="lead">${esc(c.blurb)}</p><div class="meter big"><i style="width:${s.total ? s.done / s.total * 100 : 0}%"></i></div>
    ${c.modules.map((m, mi) => `<section class="module"><div class="section"><h2><span class="muted">${mi + 1}.</span> ${esc(m.title)}</h2><span class="small muted">${m.lessons.filter((l) => lessonDone(app, l.id)).length}/${m.lessons.length}</span></div>
      <div class="lesson-list">${m.lessons.map((L) => { const stt = lessonState(app, L); const p = app.store.data.progress.lessons[L.id]; const isNext = next?.id === L.id; return `<button class="lesson-row ${stt} ${isNext ? 'next' : ''} ${L.milestone ? 'milestone' : ''}" data-go="#/lesson/${L.id}">
        <span class="lstate">${stt === 'done' ? ico('check') : L.milestone ? ico('flag') : isNext ? ico('play') : ''}</span>
        <span class="grow tl"><b>${esc(L.title)}</b><small>${esc(L.summary)}</small></span>
        <span class="lmeta">${p?.done ? `<span class="small muted">${pct(p.best)}</span>` : isNext ? '<span class="badge next">Next</span>' : stt === 'later' ? '<span class="small faint">recommended later</span>' : ''}${L.video ? `<span class="faint" title="Has video">${ico('video')}</span>` : ''}</span></button>`; }).join('')}</div></section>`).join('')}`;
}

function exerciseDesc(app, L) {
  const e = L.exercise;
  const modeName = { learn: 'Guided mode – the music waits for you', play: 'Continuous mode – keep going, judged on timing', watch: 'Watch' }[e.mode] || '';
  const pass = e.type === 'quiz' || e.type === 'tasks' ? 'Pass: 70% correct' : `Pass: ${pct(e.minAcc ?? 0.75)} accuracy${e.mode === 'play' ? ` in Continuous mode at ${pct(e.speed || 1)} speed` : ''}`;
  if (e.type === 'drill') return { title: drillTitle(e.ref), detail: `${modeName}. ${pass}.`, canSave: true };
  if (e.type === 'song') { const s = app.findSong(e.songId); return { title: (s?.title || 'Piece') + (e.bars ? ` · measures ${e.bars[0]}–${e.bars[1]}` : '') + (e.hand && e.hand !== 'both' ? (e.hand === 'R' ? ' · right hand' : ' · left hand') : ''), detail: `${modeName}. ${pass}.` }; }
  if (e.type === 'notes') return { title: e.title || 'Exercise', detail: `${modeName}. ${pass}.` };
  if (e.type === 'quiz') return { title: { find: 'Find the keys', name: 'Name the keys', staff: 'Read the notes' }[e.quiz.kind] + ` · ${e.quiz.n} questions`, detail: `Answer on the keyboard. ${pass}.` };
  return { title: 'Play the answers', detail: `${e.n || 8} questions answered by playing the keys. ${pass}.` };
}

export function renderLesson(el, app, { arg }) {
  const L = app.lessonById(arg); if (!L) { el.innerHTML = '<div class="empty">Lesson not found.</div>'; return; }
  app.store.markSeen(L.id); app.store.skillEvidence(L.skills, 'seen');
  const p = app.store.data.progress.lessons[L.id];
  const idx = app.lessons.findIndex((x) => x.id === L.id), prev = app.lessons[idx - 1], next = app.lessons[idx + 1];
  const missing = L.prereq.filter((id) => !lessonDone(app, id)).map((id) => app.lessonById(id)).filter(Boolean);
  const ex = exerciseDesc(app, L), e = L.exercise;
  const playable = ['drill', 'song', 'notes'].includes(e.type);
  const saved = e.type === 'drill' && app.store.hasDrill(refKey(e.ref));
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="#/course/${L.course}" aria-label="Back to course">${ico('back')}</button><div><div class="eyebrow">${esc(L.courseTitle)} · ${esc(L.moduleTitle)}</div><h1 class="lesson-title">${esc(L.title)}</h1></div></div></header>
    <div class="lesson-status">${p?.done ? `<span class="pill ok">${ico('check')} Completed · best ${pct(p.best)}</span>` : '<span class="pill">Not completed yet</span>'}${L.milestone ? '<span class="pill">Milestone</span>' : ''}<span class="small muted">${esc(L.summary)}</span></div>
    ${missing.length ? `<div class="note-box">Recommended first: ${missing.map((m) => `<a href="#/lesson/${m.id}">${esc(m.title)}</a>`).join(', ')}. You can still go ahead.</div>` : ''}
    <div class="lesson-grid">
      <div class="lesson-main">
        <section class="block"><div class="block-h">${ico('video')} Video lesson</div><div data-r="video"></div></section>
        <section class="block prose"><div class="block-h">${ico('book')} What you'll learn</div>${L.body.map((b) => `<p>${rich(b)}</p>`).join('')}
          <ul class="points">${L.points.map((x) => `<li>${rich(x)}</li>`).join('')}</ul></section>
      </div>
      <aside class="lesson-side">
        ${L.demo ? `<section class="block"><div class="block-h">${ico('keys')} Visual demonstration</div><div class="kbd-demo" data-r="demo">${demoSvg(L.demo, 460)}</div><p class="small muted">${esc(L.demo.caption || '')}</p>
          <div class="row wrapx"><button class="btn ghost sm" data-a="hear">${ico('vol')} Hear it</button>${playable ? `<button class="btn ghost sm" data-a="watch">${ico('eye')} Watch on falling notes</button>` : ''}</div></section>`
          : playable ? `<section class="block"><div class="block-h">${ico('keys')} Visual demonstration</div><p class="small muted">See and hear the exercise played on the falling-note keyboard before you try it.</p><button class="btn ghost sm" data-a="watch">${ico('eye')} Watch demonstration</button></section>` : ''}
        <section class="block exercise"><div class="block-h">${ico('practice')} Guided exercise</div><h3>${esc(ex.title)}</h3><p class="small muted">${esc(ex.detail)}</p>
          <button class="btn block" data-a="start">${ico('play')} ${p?.done ? 'Practise again' : 'Start exercise'}</button>
          ${playable ? `<div class="row wrapx" style="margin-top:8px"><button class="btn ghost sm" data-a="mode" data-m="learn">Guided</button><button class="btn ghost sm" data-a="mode" data-m="play">Continuous</button><button class="btn ghost sm" data-a="mode" data-m="record">Record</button></div>` : ''}
          ${ex.canSave ? `<button class="btn ghost sm block" data-a="save" style="margin-top:8px">${ico(saved ? 'bookmarked' : 'bookmark')} ${saved ? 'In My Drills' : 'Save to My Drills'}</button>` : ''}
          ${e.type === 'drill' ? `<button class="linkbtn small" data-go="#/drill/${encodeURIComponent(refKey(e.ref))}">Open in the drill library (change key, hand, tempo) →</button>` : ''}
        </section>
      </aside>
    </div>
    <nav class="lesson-nav">${prev ? `<button class="btn ghost" data-go="#/lesson/${prev.id}">${ico('back')} ${esc(prev.title)}</button>` : '<span></span>'}${next ? `<button class="btn ghost" data-go="#/lesson/${next.id}">${esc(next.title)} ${ico('chev')}</button>` : ''}</nav>`;
  renderLessonVideo(app, L, $('[data-r=video]', el));
  const demoKeys = L.demo ? L.demo.keys.map((k) => nameToMidi(k)) : [];
  el.addEventListener('click', async (ev) => {
    const k = ev.target.closest('.kbd-demo [data-m]'); if (k) { await app.audio.resume(); app.audio.play(+k.dataset.m, 0.7, 0.7); return; }
    const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'hear') { await app.audio.resume(); const now = app.audio.now + 0.05; if (L.demo.mode === 'chord') demoKeys.forEach((m) => app.audio.play(m, 1.6, 0.6, now)); else demoKeys.forEach((m, i) => app.audio.play(m, 0.5, 0.65, now + i * 0.42)); }
    else if (a === 'watch') app.runExercise(L, { demo: true });
    else if (a === 'start') app.runExercise(L);
    else if (a === 'mode') app.runExercise(L, { mode: ev.target.closest('[data-m]').dataset.m });
    else if (a === 'save') { const key = refKey(e.ref); if (app.store.hasDrill(key)) { location.hash = '#/learn/my'; return; } app.store.addDrill({ key, ref: e.ref, title: drillTitle(e.ref), from: L.id }); toast('Saved to My Drills'); route(); }
  });
  function route() { app.route(); }
}

export function renderPath(el, app) {
  const next = nextLesson(app), recs = recommendations(app);
  const goals = app.store.data.learning.map((id) => app.findSong(id)).filter(Boolean);
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="lessons" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">Personalised</div><h1>Learning path</h1></div></div></header>
    <p class="lead">Suggestions are based on your lessons, your results and the pieces on your learning list. Nothing is locked – ignore any suggestion and choose your own way.</p>
    ${next ? `<div class="section"><h2>Next lesson</h2></div><button class="row-item" data-go="#/lesson/${next.id}"><div class="ico">${ico('book')}</div><div class="grow tl"><h3>${esc(next.title)}</h3><p>${esc(next.courseTitle)} · ${esc(next.summary)}</p></div>${ico('chev')}</button>` : ''}
    <div class="section"><h2>Suggested practice</h2></div>${recList(app, recs)}
    <div class="section"><h2>Your goals</h2><a href="#/learn/songs">Add pieces</a></div>
    ${goals.length ? goals.map((s) => { const plan = planForSong(app, s); return `<div class="card goal"><div class="row"><div class="grow"><div class="eyebrow">${levelBadge(s.tier)} ${esc(s.composerFull || s.composer)}</div><h3>${esc(s.title)}</h3></div><button class="btn sm ghost" data-go="#/song/${encodeURIComponent(s.id)}">Open</button></div>
      ${plan.length ? `<p class="small muted">Skills to build first, foundations first:</p><div class="skill-plan">${plan.map((g) => `<div class="skill-step"><div class="row"><b class="grow">${esc(g.name)}</b><span class="mastery m${g.level}" title="${MASTERY[g.level]}">${[1, 2, 3, 4].map((i) => `<i class="${i <= g.level ? 'on' : ''}"></i>`).join('')}</span></div><div class="small muted">${MASTERY[g.level]}${g.direct ? ' · used directly in this piece' : ' · prerequisite'}</div>
        <div class="chips wrapx">${g.lessons.slice(0, 2).map((l) => `<button class="chip sm ${lessonDone(app, l.id) ? 'done' : ''}" data-go="#/lesson/${l.id}">${ico('book')} ${esc(l.title)}</button>`).join('')}${g.drills.slice(0, 2).map((d) => `<button class="chip sm" data-go="#/drill/${encodeURIComponent(refKey(d.ref))}">${ico('practice')} ${esc(d.title)}</button>`).join('')}</div></div>`).join('')}</div>` : '<p class="small muted">You have the skills this piece needs at normal speed. Learn it section by section.</p>'}</div>`; }).join('') : '<div class="empty small">Add a piece to your learning list (Learn → Songs → ★) and PianoPlay will plan the skills it needs.</div>'}`;
  wireRecs(app, el);
}
