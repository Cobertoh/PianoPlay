// PianoPlay - app shell: state, song catalogue, routing and the bridge between content and engine.
import { Store } from './store.js';
import { getAudio } from './audio.js';
import { InputManager } from './input.js';
import { buildLibrary } from './songs.js';
import { midiToSong } from './midi.js';
import { Player } from './player.js';
import { ico, $, $$, toast } from './ui.js';
import { allLessons, loadExtraCourses } from './content/curriculum.js';
import { drillSong, drillSkills } from './content/drills.js';
import { enrich, CATALOG } from './content/repertoire.js';
import { buildSong, nameToMidi } from './music.js';
import { DB } from './db.js';

const store = new Store();
const app = { store, toast, audio: getAudio(), library: [], dropIns: [], catalog: [], adminVideos: {}, attached: new Set() };
app.input = new InputManager(app);
window.app = app;                       // handy for debugging in the console

// ---------------------------------------------------------------- theme
app.applyTheme = () => {
  const t = store.settings.theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#f4f3f0' : '#0f1012');
};
app.applyTheme();

// ---------------------------------------------------------------- songs
// replaced by the full-length library versions
const HIDDEN = new Set(['fur-elise', 'moonlight-1', 'alla-turca', 'prelude-c']);
app.library = buildLibrary().filter((s) => !HIDDEN.has(s.id)).map(enrich);
app.hiddenLibrary = buildLibrary().filter((s) => HIDDEN.has(s.id)).map(enrich);
app.catalog = CATALOG.map((c) => enrich({ ...c, stub: true, catalog: true, needsScore: true, level: c.tier === 'Expert' ? 'Advanced' : c.tier, notes: [], bars: 0, cat: 'classical' }));
app.allSongs = () => [
  ...store.data.custom.map((s) => enrich({ ...s, custom: true })),
  ...app.library, ...app.dropIns,
  ...app.catalog.map((c) => (app.attached.has(c.id) ? { ...c, needsScore: false } : c)),
];
app.findSong = (id) => app.allSongs().find((s) => s.id === id) || app.hiddenLibrary.find((s) => s.id === id);
app.resolveSong = async (s) => {
  if (!s.stub) return s;
  let song;
  if (s.catalog) {
    const rec = await DB.getScore(s.id);
    if (!rec) throw new Error('No score attached yet – add a MIDI or MusicXML file on the song page.');
    const { scoreFileToSong } = await import('./musicxml.js');
    song = await scoreFileToSong(rec.data, rec.name);
  } else {
    const buf = await (await fetch(s.file)).arrayBuffer();
    song = /\.(musicxml|xml|mxl)$/i.test(s.file) ? await (await import('./musicxml.js')).scoreFileToSong(buf, s.file) : midiToSong(buf, s.title);
  }
  if (s.tempoScale) { song.tempo = Math.round(song.tempo * s.tempoScale); if (song.tempoMap) song.tempoMap = song.tempoMap.map((x) => ({ ...x, bpm: x.bpm * s.tempoScale })); }
  const { notes, ...meta } = s;
  const out = enrich({ ...song, ...meta, notes: song.notes, length: song.length, bars: song.bars, ts: song.ts, key: song.key || s.key, tempo: song.tempo, tempoMap: song.tempoMap, pedal: song.pedal, level: s.level || song.level, exact: true, stub: false, noteCount: song.notes.length });
  const i = app.dropIns.findIndex((d) => d.id === s.id); if (i >= 0) app.dropIns[i] = out;
  return out;
};
async function loadDropIns() {
  try {
    const r = await fetch('library/index.json', { cache: 'no-cache' }); if (!r.ok) return;
    const j = await r.json();
    const known = new Set(app.library.map((x) => x.id));
    app.dropIns = (j.songs || []).filter((s) => s.id && s.file && !known.has(s.id) && !s.catalog).map((s) => enrich({ ...s, stub: true, level: s.level || 'Intermediate', cat: s.cat || 'classical', composer: s.composer || 'Library', noteCount: s.notes, notes: [], bars: s.bars || 0 }));
    // library entries can fill a catalog placeholder: {"catalog": "cat-liebestraum-3", "file": ...}
    for (const s of j.songs || []) if (s.catalog) { const c = app.catalog.find((x) => x.id === s.catalog); if (c) Object.assign(c, { file: s.file, catalog: false, needsScore: false, noteCount: s.notes, bars: s.bars || 0, sec: s.sec, license: s.license }); }
    rerender();
  } catch { /* offline or no drop-ins */ }
}
async function loadAdminVideos() {
  try { const r = await fetch('library/videos.json', { cache: 'no-cache' }); if (r.ok) { app.adminVideos = (await r.json()).lessons || {}; } } catch { /* optional */ }
}
async function loadAttached() { try { app.attached = new Set(await DB.listScores()); rerender(); } catch { /* ignore */ } }
const rerender = () => { if (app.player || document.querySelector('.overlay, .player')) return; if (/^#\/(learn|song|lessons|lesson|play)/.test(location.hash)) route(); };

// ---------------------------------------------------------------- playing
app.play = async (song, ctx = {}) => {
  try { song = await app.resolveSong(song); } catch (e) { toast('Could not load that piece: ' + e.message); return null; }
  await app.audio.resume().catch(() => {});
  const back = ctx.onClose;
  return new Player(app, song, { ...ctx, onClose: (d) => { back?.(d); route(); } });
};
app.openDrill = (ref, ctx = {}) => {
  const song = drillSong(ref);
  return app.play(song, { mode: 'learn', kind: 'drill', skills: drillSkills(ref), ...ctx });
};
app.playQueue = (items, index = 0, base = {}) => {
  const it = items[index]; if (!it) { route(); return; }
  const song = it.song || drillSong(it.ref);
  app.play(song, { ...base, mode: it.mode || 'learn', hand: it.hand, kind: it.ref ? 'drill' : 'song', skills: it.ref ? drillSkills(it.ref) : undefined, sub: `${base.label || 'Practice'} · ${index + 1} of ${items.length}`, queue: items, index, onNext: () => app.playQueue(items, index + 1, base) });
};

// lessons
app.lessons = allLessons();
app.lessonById = (id) => app.lessons.find((l) => l.id === id);
app.nextLesson = (id) => { const i = app.lessons.findIndex((l) => l.id === id); return app.lessons[i + 1] || null; };
/** Build the song for a lesson exercise (drill / song / notes). */
app.exerciseSong = async (L) => {
  const e = L.exercise;
  if (e.type === 'drill') return drillSong(e.ref);
  if (e.type === 'song') { const s = app.findSong(e.songId); if (!s) throw new Error('Lesson piece missing: ' + e.songId); return app.resolveSong(s); }
  if (e.type === 'notes') {
    let t = 0; const notes = [];
    for (const [n, d, h = 'R', f] of e.notes) { if (n !== 'R') notes.push({ t, d, m: nameToMidi(n), h, f }); t += d; }
    return buildSong({ id: 'lesson:' + L.id, title: e.title || L.title, composer: 'Lesson', cat: 'study', level: 'Beginner', key: e.key || 'C', tempo: e.tempo || 80, ts: e.ts || [4, 4], notes, exact: true });
  }
  return null;
};
app.runExercise = async (L, { mode, demo = false } = {}) => {
  const e = L.exercise, next = app.nextLesson(L.id);
  const onNext = next ? () => { location.hash = '#/lesson/' + next.id; } : null;
  store.markSeen(L.id); store.skillEvidence(L.skills, 'seen');
  if (e.type === 'quiz') { const { runQuiz } = await import('./practice-view.js'); runQuiz(app, { ...e.quiz, lesson: L, onClose: route, onNext, onResult: (r) => store.skillEvidence(L.skills, 'attempt', { acc: r.acc, mode: 'learn' }) }); return; }
  if (e.type === 'tasks') { const { runTasks } = await import('./tasks.js'); runTasks(app, { set: e.set, n: e.n || 8, lesson: L, onClose: route, onNext }); return; }
  let song; try { song = await app.exerciseSong(L); } catch (x) { toast(x.message); return; }
  if (!song) return;
  const skills = [...new Set([...(L.skills || []), ...(song.drill?.skills || [])])];
  const loopBars = e.bars;
  app.play(song, { mode: demo ? 'watch' : (mode || e.mode || 'learn'), hand: e.hand, speed: demo ? 1 : (e.speed && (mode || e.mode) === 'play' ? e.speed : (mode || e.mode) === 'learn' ? 1 : e.speed || 1), metronome: e.metronome, loopBars, lesson: demo ? null : L, kind: 'lesson', itemId: 'lesson:' + L.id, recordAs: song.drill ? undefined : song.id, skills, sub: L.title, onNext: demo ? null : onNext });
};

// ---------------------------------------------------------------- router + shell
const TABS = [['lessons', 'Lessons', 'book'], ['learn', 'Learn', 'music'], ['play', 'Play', 'piano'], ['profile', 'Profile', 'user']];
const shell = document.getElementById('app');
shell.innerHTML = `<nav class="tabbar" aria-label="Main"><div class="brand" aria-hidden="true"><span class="brand-mark"></span>PianoPlay</div>${TABS.map(([k, t, i]) => `<button data-t="${k}" aria-label="${t}">${ico(i)}<span>${t}</span></button>`).join('')}</nav><main id="view-host"></main>`;
const host = $('#view-host');
$('.tabbar').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) location.hash = '#/' + b.dataset.t; });
const TAB_OF = { lessons: 'lessons', course: 'lessons', lesson: 'lessons', path: 'lessons', learn: 'learn', song: 'learn', drill: 'learn', routine: 'learn', play: 'play', recording: 'play', import: 'learn', profile: 'profile', settings: 'profile', devices: 'profile', history: 'profile', skills: 'profile' };
const loaders = {
  lessons: () => import('./views/lessons.js').then((m) => m.renderLessons),
  course: () => import('./views/lessons.js').then((m) => m.renderCourse),
  lesson: () => import('./views/lessons.js').then((m) => m.renderLesson),
  path: () => import('./views/lessons.js').then((m) => m.renderPath),
  learn: () => import('./views/learn.js').then((m) => m.renderLearn),
  song: () => import('./views/learn.js').then((m) => m.renderSong),
  drill: () => import('./views/drills.js').then((m) => m.renderDrill),
  routine: () => import('./views/drills.js').then((m) => m.renderRoutine),
  play: () => import('./views/play.js').then((m) => m.renderPlay),
  profile: () => import('./views/profile.js').then((m) => m.renderProfile),
  history: () => import('./views/profile.js').then((m) => m.renderHistory),
  skills: () => import('./views/profile.js').then((m) => m.renderSkills),
  settings: () => import('./views/profile.js').then((m) => m.renderSettings),
  devices: () => import('./views/devices.js').then((m) => m.renderDevices),
  import: () => import('./import-view.js').then((m) => (el) => m.renderImport(app, el)),
};
const scrolls = {};
let routeToken = 0;
app.parseHash = () => {
  const h = location.hash.replace(/^#\/?/, '') || 'lessons';
  const [path, q = ''] = h.split('?');
  const [name, ...rest] = path.split('/');
  return { name: loaders[name] ? name : 'lessons', arg: rest.map(decodeURIComponent).join('/'), query: Object.fromEntries(new URLSearchParams(q)) };
};
async function route() {
  const r = app.parseHash(); const tok = ++routeToken;
  const cur = host.querySelector('.view'); if (cur) scrolls[host.dataset.k] = cur.scrollTop;
  const key = r.name + '/' + r.arg + '?' + new URLSearchParams(r.query);
  const tab = TAB_OF[r.name] || 'lessons';
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  let render;
  try { render = await loaders[r.name](); } catch (e) { console.error(e); host.innerHTML = '<div class="view"><div class="wrap"><div class="empty">This page could not be loaded. Check your connection and try again.</div></div></div>'; return; }
  if (tok !== routeToken) return;
  host.dataset.k = key;
  host.innerHTML = '<div class="view"><div class="wrap"></div></div>';
  const wrap = $('.wrap', host);
  try { await render(wrap, app, r); } catch (e) { console.error(e); wrap.innerHTML = `<div class="empty">Something went wrong: ${e.message}</div>`; }
  const v = $('.view', host); if (scrolls[key]) v.scrollTop = scrolls[key];
}
// navigating (links, browser Back) closes whatever is open on top of the page
window.addEventListener('hashchange', () => {
  if (app.player) app.player.destroy();
  document.querySelectorAll('.overlay, .player.tasks').forEach((o) => o.remove());
  route();
});
app.route = route;
app.go = (h) => { if (location.hash === h) route(); else location.hash = h; };

// generic delegated actions used across views
host.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); app.go(g.dataset.go.startsWith('#') ? g.dataset.go : '#/' + g.dataset.go); }
});

// ---------------------------------------------------------------- boot
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
route();
loadDropIns(); loadAdminVideos(); loadAttached();
loadExtraCourses().then((n) => { if (n) { app.lessons = allLessons(); rerender(); } });
