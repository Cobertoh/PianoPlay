// PianoPlay - personalised learning path. Uses the skill graph, the player's mastery evidence and
// recent results to suggest what to study next. Suggestions are never locks: every lesson, drill and
// piece stays open, and any suggestion can be dismissed.
import { SKILLS, masteryOf, gapsFor, weakSkills, MASTERY } from './skills.js';
import { DRILLS, drillTitle, defaults } from './content/drills.js';

/** Lessons and drills that train a skill. */
export function itemsForSkill(app, skill) {
  const lessons = app.lessons.filter((l) => l.skills.includes(skill));
  const drills = DRILLS.filter((d) => d.skills(defaults(d)).includes(skill)).map((d) => ({ ref: { drill: d.id, params: {} }, title: drillTitle({ drill: d.id, params: {} }), id: d.id }));
  return { lessons, drills };
}

export const lessonDone = (app, id) => !!app.store.data.progress.lessons[id]?.done;
export const prereqsMet = (app, L) => L.prereq.every((p) => lessonDone(app, p));

/** The next lesson in course order whose prerequisites are complete. */
export function nextLesson(app) {
  return app.lessons.find((l) => !lessonDone(app, l.id) && prereqsMet(app, l)) || app.lessons.find((l) => !lessonDone(app, l.id)) || null;
}

/** Plan for one goal (a song from the learning list): ordered skills that still need work + what trains them. */
export function planForSong(app, song) {
  const goal = song.techniques || [];
  const gaps = gapsFor(app.store, goal, 3).slice(0, 8);
  return gaps.map((g) => ({ ...g, ...itemsForSkill(app, g.id) }));
}

/** Recommendations for the home of Lessons: [{id, kind, title, why, action}] */
export function recommendations(app) {
  const st = app.store, d = st.data, out = [];
  const ignored = d.ignoredRecs || {};
  const push = (r) => { if (!ignored[r.id] || Date.now() - ignored[r.id] > 7 * 86400000) out.push(r); };

  // 1. struggling skills come first: more practice on them before harder material
  for (const w of weakSkills(st).slice(0, 2)) {
    const items = itemsForSkill(app, w.id);
    const drill = items.drills[0];
    if (drill) push({ id: 'weak-' + w.id, kind: 'drill', icon: 'refresh', title: drill.title, why: `${w.name}: your last ${w.n} attempts averaged ${Math.round(w.avg * 100)}%. A little extra practice here will make the next steps easier.`, action: { type: 'drill', ref: drill.ref } });
  }
  // 2. weaker hand
  const ha = d.progress.handAcc || {};
  if (ha.R?.n >= 3 && ha.L?.n >= 3) {
    const r = ha.R.sum / ha.R.n, l = ha.L.sum / ha.L.n;
    if (Math.abs(r - l) > 0.08) { const weak = r < l ? 'R' : 'L'; push({ id: 'hand-' + weak, kind: 'drill', icon: weak === 'R' ? 'hand-r' : 'hand-l', title: `${weak === 'R' ? 'Right' : 'Left'}-hand independence`, why: `Your ${weak === 'R' ? 'right' : 'left'} hand averages ${Math.round(Math.abs(r - l) * 100)} points lower when practised alone.`, action: { type: 'drill', ref: { drill: weak === 'L' ? 'lh-patterns' : 'held-notes', params: weak === 'L' ? {} : { hand: 'R' } } } }); }
  }
  // 3. next lesson
  const next = nextLesson(app);
  if (next) push({ id: 'next-' + next.id, kind: 'lesson', icon: 'book', title: next.title, why: `Next in ${next.courseTitle} · ${next.summary}`, action: { type: 'lesson', id: next.id } });
  // 4. goals from the learning list
  for (const id of d.learning.slice(0, 3)) {
    const s = app.findSong(id); if (!s) continue;
    const plan = planForSong(app, s);
    const g = plan.find((x) => x.lessons.length || x.drills.length);
    if (!g) { push({ id: 'song-' + id, kind: 'song', icon: 'music', title: s.title, why: 'You have the skills this piece needs – work on it section by section.', action: { type: 'song', id } }); continue; }
    const L = g.lessons.find((l) => !lessonDone(app, l.id));
    if (L) push({ id: 'goal-' + id + '-' + L.id, kind: 'lesson', icon: 'path', title: L.title, why: `For “${s.title}”: ${g.name} is ${MASTERY[g.level].toLowerCase()}.`, action: { type: 'lesson', id: L.id } });
    else if (g.drills[0]) push({ id: 'goal-' + id + '-' + g.drills[0].id, kind: 'drill', icon: 'path', title: g.drills[0].title, why: `For “${s.title}”: build ${g.name.toLowerCase()} to normal speed.`, action: { type: 'drill', ref: g.drills[0].ref } });
  }
  // 5. note reading trouble spots
  const errs = Object.entries(d.noteErrors || {}).sort((a, b) => b[1] - a[1]).filter(([, c]) => c >= 3).slice(0, 3);
  if (errs.length) push({ id: 'reading', kind: 'drill', icon: 'eye', title: 'Sight-reading practice', why: 'Some notes keep tripping you up – fresh reading exercises help.', action: { type: 'drill', ref: { drill: 'sight-reading', params: { level: errs.some(([m]) => +m < 60) ? 2 : 1, seed: Math.floor(Math.random() * 1000) } } } });
  // 6. skills ready to move from slow to normal speed
  const slowOnly = Object.keys(SKILLS).filter((k) => masteryOf(st, k) === 2).slice(0, 1);
  for (const k of slowOnly) { const it = itemsForSkill(app, k); if (it.drills[0]) push({ id: 'tempo-' + k, kind: 'drill', icon: 'metro', title: it.drills[0].title, why: `You can play ${SKILLS[k].name.toLowerCase()} slowly – try Continuous mode at 90–100% to reach normal speed.`, action: { type: 'drill', ref: it.drills[0].ref, mode: 'play' } }); }
  return out.slice(0, 6);
}

export function dismiss(app, id) { (app.store.data.ignoredRecs ||= {})[id] = Date.now(); app.store.save(); }

/** Run a recommendation action. */
export function runAction(app, a) {
  if (a.type === 'lesson') location.hash = '#/lesson/' + a.id;
  else if (a.type === 'drill') app.openDrill(a.ref, a.mode ? { mode: a.mode } : {});
  else if (a.type === 'song') location.hash = '#/song/' + encodeURIComponent(a.id);
}
