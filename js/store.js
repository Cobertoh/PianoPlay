// PianoPlay - local progress store (localStorage, versioned, resilient to private-mode failures).
// One store per local profile; recordings (large) live in IndexedDB (see db.js).
const BASE = 'pianoplay.v1';
const REG = 'pianoplay.profiles';
const defaults = () => ({
  v: 1,
  settings: {
    input: 'touch', sound: true, labels: 'c', latency: 0, sensitivity: 0.5, window: 'normal', metronome: false, accompaniment: true,
    theme: 'dark', strictness: 'normal', midiDevice: 'all', colors: 'hands', fingers: true, lookBeats: 5,
  },
  progress: { songs: {}, lessons: {}, drills: {}, handAcc: {} },
  stats: { days: {}, xp: 0, total: 0 },
  noteErrors: {},
  quiz: { best: {}, level: 0 },
  custom: [],
  myDrills: [],          // [{key, ref:{drill, params}, title, addedAt}]
  routines: [],          // [{id, name, items:[key], createdAt}]
  learning: [],          // song ids on the personal learning list
  sessions: [],          // practice history (newest first, capped)
  passages: {},          // songId -> {bar: misses}
  skills: {},            // skillId -> evidence {seen, slow, tempo, clean:[day...]}
  videos: {},            // lessonId -> user-chosen video {id,title,instructor,duration}
  seen: {},              // lessonId -> time the explanation was opened
  ignoredRecs: {},       // recommendation id -> time dismissed
});
const mem = new Map();
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem.get(k) ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem.set(k, v); } },
  del(k) { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
};
const merge = (a, b) => { for (const k in b) a[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ? merge(a[k], b[k]) : b[k]; return a; };
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MAX_SESSIONS = 400;

/** Local profiles ("accounts" on this device). */
export const Profiles = {
  list() { try { const r = JSON.parse(ls.get(REG) || 'null'); if (r?.list?.length) return r; } catch { /* ignore */ } return { current: 'default', list: [{ id: 'default', name: 'Me' }] }; },
  save(r) { ls.set(REG, JSON.stringify(r)); },
  key(id) { return id === 'default' ? BASE : `pianoplay.p.${id}`; },
  add(name) { const r = this.list(); const id = 'p' + Date.now().toString(36); r.list.push({ id, name: String(name).slice(0, 40) || 'Player' }); r.current = id; this.save(r); return id; },
  switchTo(id) { const r = this.list(); if (r.list.some((p) => p.id === id)) { r.current = id; this.save(r); } },
  rename(id, name) { const r = this.list(); const p = r.list.find((x) => x.id === id); if (p) { p.name = String(name).slice(0, 40); this.save(r); } },
  remove(id) { const r = this.list(); if (id === 'default' || r.list.length < 2) return; r.list = r.list.filter((p) => p.id !== id); if (r.current === id) r.current = 'default'; ls.del(this.key(id)); this.save(r); },
};

export class Store {
  constructor(profileId = Profiles.list().current) {
    this.profile = profileId; this.key = Profiles.key(profileId);
    this.data = defaults(); this.listeners = new Set();
    try { const raw = ls.get(this.key); if (raw) merge(this.data, JSON.parse(raw)); } catch { /* corrupt: start fresh */ }
    if (this.data.settings.theme === 'aurora') this.data.settings.theme = 'dark';      // pre-redesign value
  }
  save() { ls.set(this.key, JSON.stringify(this.data)); this.listeners.forEach((f) => f(this.data)); }
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  todayKey() { return dayKey(); }
  dayNumber() { return Math.floor(Date.now() / 86400000); }
  set(path, v) { const p = path.split('.'); let o = this.data; while (p.length > 1) o = o[p.shift()]; o[p[0]] = v; this.save(); }
  get settings() { return this.data.settings; }

  // ------------------------------------------------------------ time & xp
  addTime(sec) {
    if (!(sec > 0)) return;
    const k = this.todayKey(); const d = (this.data.stats.days[k] ||= { sec: 0, xp: 0, plays: 0 });
    d.sec += sec; this.data.stats.total += sec; this.save();
  }
  addXp(n) { const d = (this.data.stats.days[this.todayKey()] ||= { sec: 0, xp: 0, plays: 0 }); d.xp += n; this.data.stats.xp += n; }
  streak() {
    let n = 0; const d = new Date();
    const has = (dt) => (this.data.stats.days[dayKey(dt)]?.sec || 0) >= 60;
    if (!has(d)) d.setDate(d.getDate() - 1);
    while (has(d)) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  /** minutes per day for the last `n` days (oldest first) */
  dailyMinutes(n = 7) { const out = []; const d = new Date(); d.setDate(d.getDate() - (n - 1)); for (let i = 0; i < n; i++) { out.push({ k: dayKey(d), dow: d.getDay(), date: d.getDate(), min: Math.round((this.data.stats.days[dayKey(d)]?.sec || 0) / 60) }); d.setDate(d.getDate() + 1); } return out; }
  weekMinutes() { return this.dailyMinutes(7); }
  level() { const xp = this.data.stats.xp; let l = 1, need = 100, left = xp; while (left >= need) { left -= need; l++; need = Math.round(need * 1.35); } return { level: l, into: left, need }; }

  // ------------------------------------------------------------ results
  /** Called when a song/drill session ends. result: {acc, stars, hand, mistakes:{midi:count}} */
  recordSong(song, result) {
    const p = (this.data.progress.songs[song.id] ||= { plays: 0, best: 0, stars: 0, level: song.level, title: song.title });
    p.plays++; p.lastPlayed = Date.now(); p.level = song.level; p.title = song.title;
    p.best = Math.max(p.best, result.acc); p.stars = Math.max(p.stars, result.stars);
    const d = (this.data.stats.days[this.todayKey()] ||= { sec: 0, xp: 0, plays: 0 }); d.plays++;
    if (result.hand === 'R' || result.hand === 'L') { const h = (this.data.progress.handAcc[result.hand] ||= { sum: 0, n: 0 }); h.sum += result.acc; h.n++; }
    for (const [m, c] of Object.entries(result.mistakes || {})) this.data.noteErrors[m] = (this.data.noteErrors[m] || 0) + c;
    this.addXp(Math.round(10 + result.acc * 30 + result.stars * 10)); this.save();
  }
  /** Detailed session history entry (from analysis.js). Also feeds passage statistics. */
  addSession(entry) {
    const e = { at: Date.now(), ...entry };
    this.data.sessions.unshift(e);
    if (this.data.sessions.length > MAX_SESSIONS) this.data.sessions.length = MAX_SESSIONS;
    if (e.kind === 'song' && e.bars) {
      const ps = (this.data.passages[e.id] ||= {});
      for (const b of e.bars) if (b.missed + b.wrong > 0) ps[b.bar] = (ps[b.bar] || 0) + b.missed + b.wrong;
    }
    if (e.kind === 'drill') { const dr = (this.data.progress.drills[e.id] ||= { plays: 0, best: 0, title: e.title }); dr.plays++; dr.best = Math.max(dr.best, e.acc || 0); dr.last = Date.now(); if ((e.acc || 0) >= 0.85) dr.done = true; }
    this.save();
    return e;
  }
  completeLesson(id, acc, stars) {
    const l = (this.data.progress.lessons[id] ||= { done: false, best: 0, stars: 0 });
    const first = !l.done; l.done = true; l.best = Math.max(l.best, acc); l.stars = Math.max(l.stars, stars); l.at = Date.now();
    if (first) this.addXp(50); this.save(); return first;
  }
  markSeen(lessonId) { if (!this.data.seen[lessonId]) { this.data.seen[lessonId] = Date.now(); this.save(); } }
  recordQuiz(level, score) { const b = (this.data.quiz.best[level] ||= 0); this.data.quiz.best[level] = Math.max(b, score); this.addXp(score * 3); this.save(); }
  noteWrong(m) { this.data.noteErrors[m] = (this.data.noteErrors[m] || 0) + 1; }
  noteRight(m) { if (this.data.noteErrors[m] > 0) this.data.noteErrors[m] -= 0.5; }

  /** Skill evidence. kind: 'seen' | 'attempt'; for attempts pass {acc, timing, speed, mode} */
  skillEvidence(skillIds, kind, r = {}) {
    for (const id of skillIds || []) {
      const s = (this.data.skills[id] ||= { seen: 0, slow: 0, tempo: 0, clean: [] });
      if (kind === 'seen') { s.seen = s.seen || Date.now(); continue; }
      s.seen = s.seen || Date.now();
      const acc = r.acc || 0, timing = r.timing ?? 1, speed = r.speed || 1;
      if (acc >= 0.85) s.slow = Math.max(s.slow, acc);
      // "normal speed" needs flow mode at >= 90% tempo with decent timing
      if (r.mode === 'play' && speed >= 0.9 && acc >= 0.85 && timing >= 0.7) {
        s.tempo = Math.max(s.tempo, acc);
        if (acc >= 0.93) { const d = this.todayKey(); if (!s.clean.includes(d)) s.clean.push(d); if (s.clean.length > 10) s.clean.shift(); }
      }
    }
    this.save();
  }

  // ------------------------------------------------------------ my drills, routines, learning list
  hasDrill(key) { return this.data.myDrills.some((d) => d.key === key); }
  addDrill(item) { if (this.hasDrill(item.key)) return false; this.data.myDrills.unshift({ ...item, addedAt: Date.now() }); this.save(); return true; }
  removeDrill(key) { this.data.myDrills = this.data.myDrills.filter((d) => d.key !== key); for (const r of this.data.routines) r.items = r.items.filter((k) => k !== key); this.save(); }
  addRoutine(name, items = []) { const r = { id: 'r' + Date.now().toString(36), name: String(name).slice(0, 60) || 'My routine', items, createdAt: Date.now() }; this.data.routines.unshift(r); this.save(); return r; }
  updateRoutine(id, patch) { const r = this.data.routines.find((x) => x.id === id); if (r) { Object.assign(r, patch); this.save(); } return r; }
  removeRoutine(id) { this.data.routines = this.data.routines.filter((r) => r.id !== id); this.save(); }
  inLearning(id) { return this.data.learning.includes(id); }
  toggleLearning(id) { const i = this.data.learning.indexOf(id); if (i >= 0) this.data.learning.splice(i, 1); else this.data.learning.unshift(id); this.save(); return i < 0; }

  // ------------------------------------------------------------ custom (imported) songs
  addCustom(song) { const i = this.data.custom.findIndex((s) => s.id === song.id); const slim = JSON.parse(JSON.stringify(song)); if (i >= 0) this.data.custom[i] = slim; else this.data.custom.unshift(slim); this.save(); }
  removeCustom(id) { this.data.custom = this.data.custom.filter((s) => s.id !== id); this.save(); }

  exportJson() { return JSON.stringify(this.data); }
  importJson(txt) { const o = JSON.parse(txt); if (!o || o.v !== 1) throw new Error('Not a PianoPlay backup'); this.data = merge(defaults(), o); this.save(); }
  reset() { this.data = defaults(); this.save(); }

  /** Rough overall level, used for warm-ups and suggestions. */
  skillLevel() {
    const done = Object.values(this.data.progress.lessons).filter((l) => l.done).length;
    const stars = Object.values(this.data.progress.songs);
    const adv = stars.filter((s) => s.stars >= 2 && (s.level === 'Advanced' || s.level === 'Expert')).length;
    const inter = stars.filter((s) => s.stars >= 2 && s.level === 'Intermediate').length;
    if (adv >= 2 || inter >= 6 || done >= 55) return 'Advanced';
    if (done >= 18 || inter >= 1) return 'Intermediate';
    return 'Beginner';
  }
}
