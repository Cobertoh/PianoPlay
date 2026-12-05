// Tests for the learning platform: analysis, drills & fingering, curriculum integrity, skills,
// repertoire, MusicXML import, recorder and the video endpoints of the worker.
import assert from 'node:assert/strict';
import { analyze, analyzeGuided, sectionStats, barsLabel } from '../js/analysis.js';
import { DRILLS, DRILL_MAP, drillSong, refKey, parseRefKey, scaleFingering, sightReading, MAJOR_KEYS } from '../js/content/drills.js';
import { COURSES, allLessons } from '../js/content/curriculum.js';
import { VIDEOS, ytId } from '../js/content/videos.js';
import { SKILLS, gapsFor, prerequisites } from '../js/skills.js';
import { enrich, CATALOG, TIERS } from '../js/content/repertoire.js';
import { musicXmlToSong, parseXml } from '../js/musicxml.js';
import { Recorder } from '../js/recorder.js';
import { buildLibrary } from '../js/songs.js';
import { handleApi } from '../worker.js';
import { readFileSync } from 'node:fs';

export async function run(t) {
  console.log('performance analysis');
  const exp = [{ id: 0, t: 0, d: 1, m: 60, h: 'R' }, { id: 1, t: 1, d: 1, m: 62, h: 'R' }, { id: 2, t: 2, d: 1, m: 64, h: 'R' }, { id: 3, t: 3, d: 1, m: 65, h: 'R' }];
  const toSec = (b) => b * 0.5;   // 120 bpm
  t('perfect performance scores 100%', () => { const r = analyze(exp, exp.map((n) => ({ m: n.m, t: n.t, d: n.d })), { toSec }); assert.equal(r.accuracy, 1); assert.equal(r.timing, 1); assert.equal(r.missed + r.extra + r.wrong, 0); });
  t('wrong key, missed note and extra note are told apart', () => {
    const r = analyze(exp, [{ m: 60, t: 0 }, { m: 63, t: 1 }, { m: 65, t: 3 }, { m: 72, t: 3.5 }], { toSec });
    assert.equal(r.matched, 2); assert.equal(r.wrong, 1); assert.equal(r.missed, 1); assert.equal(r.extra, 1);
    assert.equal(r.accuracy, 2 / 5);
  });
  t('early and late notes are classified with the tolerance', () => {
    const r = analyze(exp, [{ m: 60, t: -0.3 }, { m: 62, t: 1 }, { m: 64, t: 2.3 }, { m: 65, t: 3.1 }], { toSec, tol: 0.09 });
    assert.equal(r.early, 1); assert.equal(r.late, 1); assert.equal(r.onTime, 2); assert.equal(r.timing, 0.5);
  });
  t('rushing is detected from the mean signed error', () => {
    const many = Array.from({ length: 16 }, (_, i) => ({ id: i, t: i, d: 1, m: 60 + (i % 5), h: 'R' }));
    const r = analyze(many, many.map((n) => ({ m: n.m, t: n.t - 0.1 })), { toSec });
    assert.ok(r.rushing && !r.dragging); assert.equal(r.meanErrMs, -50);
  });
  t('chord with a missing note counts as an incorrect combination', () => {
    const ch = [{ id: 0, t: 0, d: 2, m: 60, h: 'R' }, { id: 1, t: 0, d: 2, m: 64, h: 'R' }, { id: 2, t: 0, d: 2, m: 67, h: 'R' }, { id: 3, t: 2, d: 2, m: 60, h: 'R' }, { id: 4, t: 2, d: 2, m: 65, h: 'R' }, { id: 5, t: 2, d: 2, m: 69, h: 'R' }];
    const r = analyze(ch, [{ m: 60, t: 0 }, { m: 64, t: 0 }, { m: 67, t: 0.02 }, { m: 60, t: 2 }, { m: 69, t: 2 }], { toSec });
    assert.equal(r.chords, 2); assert.equal(r.chordsOk, 1); assert.deepEqual(r.badChords[0].notes, [60, 65, 69]);
  });
  t('per-measure stats find the best and hardest section', () => {
    const notes = []; for (let b = 0; b < 16; b++) for (let i = 0; i < 4; i++) notes.push({ id: notes.length, t: b * 4 + i, d: 1, m: 60 + i, h: 'R' });
    const played = notes.filter((n) => !(n.t >= 32 && n.t < 48 && n.m === 62)).map((n) => ({ m: n.m, t: n.t }));
    const r = analyze(notes, played, { toSec, barLen: 4 });
    assert.equal(r.worst.from, 9); assert.equal(r.worst.to, 12); assert.equal(barsLabel(r.worst), 'Measures 9–12'); assert.equal(r.best.from, 1);
  });
  t('guided-mode analysis counts clean steps', () => { const g = analyzeGuided([{ t: 0, notes: [{}], done: true, mistakes: 0 }, { t: 1, notes: [{}, {}], done: true, mistakes: 2 }], 4); assert.equal(g.accuracy, 0.5); assert.equal(g.wrong, 2); assert.equal(g.chords, 1); });
  t('section stats ignore empty bars', () => assert.equal(sectionStats([]).best, null));

  console.log('drills & fingering');
  t('every drill builds a valid song with its default parameters', () => { for (const d of DRILLS) { const s = drillSong({ drill: d.id, params: {} }); assert.ok(s.notes.length > 4, d.id); assert.ok(s.notes.every((n) => n.m >= 21 && n.m <= 108 && n.d > 0 && n.t >= 0 && (n.h === 'R' || n.h === 'L')), d.id); assert.ok(s.drill.skills.every((k) => SKILLS[k]), d.id + ' skills ' + s.drill.skills); } });
  t('all 12 major scales build in both hands with fingering for every note', () => { for (const k of MAJOR_KEYS) { const s = drillSong({ drill: 'scale', params: { root: k, hand: 'both', octaves: 2 } }); assert.ok(s.notes.every((n) => n.f >= 1 && n.f <= 5), k); } });
  t('C major RH fingering is 123 1234 5 and LH 54321 321', () => {
    const r = drillSong({ drill: 'scale', params: { root: 'C', hand: 'R' } }).notes.slice(0, 8).map((n) => n.f).join('');
    const l = drillSong({ drill: 'scale', params: { root: 'C', hand: 'L' } }).notes.slice(0, 8).map((n) => n.f).join('');
    assert.equal(r, '12312345'); assert.equal(l, '54321321');
  });
  t('two-octave C major RH crosses on F and C, LH thumb on the middle C', () => {
    const r = drillSong({ drill: 'scale', params: { root: 'C', hand: 'R', octaves: 2 } }).notes.slice(0, 15).map((n) => n.f).join('');
    const l = drillSong({ drill: 'scale', params: { root: 'C', hand: 'L', octaves: 2 } }).notes.slice(0, 15).map((n) => n.f).join('');
    assert.equal(r, '123123412312345'); assert.equal(l, '543213214321321');
  });
  t('thumbs never land on black keys in major scales', () => { for (const k of MAJOR_KEYS) for (const h of ['R', 'L']) { const s = drillSong({ drill: 'scale', params: { root: k, hand: h, octaves: 2 } }); for (const n of s.notes) if (n.f === 1) assert.ok(![1, 3, 6, 8, 10].includes(n.m % 12), `${k} ${h} thumb on black key ${n.m}`); } });
  t('descending scale reuses the ascending fingers', () => { const s = drillSong({ drill: 'scale', params: { root: 'F', hand: 'R' } }).notes; assert.equal(s.map((n) => n.f).join(''), '123412343214321'); });
  t('melodic minor descends as natural minor', () => { const s = drillSong({ drill: 'scale', params: { root: 'A', type: 'melodic', hand: 'R' } }).notes.map((n) => n.m % 12); assert.ok(s.slice(0, 8).includes(6) && s.slice(0, 8).includes(8)); assert.ok(s.slice(8).includes(7) && s.slice(8).includes(5)); });
  t('keys with edition-dependent fingering show no numbers instead of guesses', () => { assert.equal(scaleFingering('Eb', 'harmonic', 'R'), null); assert.ok(drillSong({ drill: 'scale', params: { root: 'Eb', type: 'harmonic' } }).notes.every((n) => n.f == null)); });
  t('ref keys round-trip and are stable', () => { const ref = { drill: 'scale', params: { root: 'D', hand: 'both', octaves: 2 } }; const k = refKey(ref); assert.equal(refKey(parseRefKey(k)), k); assert.equal(k, refKey({ drill: 'scale', params: { octaves: '2', hand: 'both', root: 'D' } })); });
  t('sight-reading exercises are reproducible per seed and differ between seeds', () => { const a = JSON.stringify(sightReading(3, 5).notes), b = JSON.stringify(sightReading(3, 5).notes), c = JSON.stringify(sightReading(3, 6).notes); assert.equal(a, b); assert.notEqual(a, c); });
  t('3-against-2 drill places three right-hand notes against two left-hand notes', () => { const s = drillSong({ drill: 'three-two', params: {} }); const r = s.notes.filter((n) => n.h === 'R' && n.t < 2), l = s.notes.filter((n) => n.h === 'L' && n.t < 2); assert.equal(r.length, 3); assert.equal(l.length, 2); });

  console.log('curriculum');
  const lessons = allLessons(); const ids = new Set(lessons.map((l) => l.id)); const lib = buildLibrary();
  const libIds = new Set([...lib.map((s) => s.id), ...JSON.parse(readFileSync(new URL('../library/index.json', import.meta.url))).songs.map((s) => s.id)]);
  t('has the six courses and 60+ lessons', () => { assert.equal(COURSES.length, 6); assert.ok(lessons.length >= 60, 'lessons: ' + lessons.length); });
  t('lesson ids are unique', () => assert.equal(ids.size, lessons.length));
  t('every lesson has an explanation, key points and an exercise', () => { for (const l of lessons) { assert.ok(l.body?.length && l.points?.length && l.exercise, l.id); assert.ok(l.search, l.id + ' search'); } });
  t('prerequisites refer to existing lessons and contain no cycles', () => {
    for (const l of lessons) for (const p of l.prereq) assert.ok(ids.has(p), `${l.id} -> ${p}`);
    const map = new Map(lessons.map((l) => [l.id, l])); const seen = new Set(), stack = new Set();
    const dfs = (id) => { if (stack.has(id)) throw new Error('cycle at ' + id); if (seen.has(id)) return; stack.add(id); for (const p of map.get(id).prereq) dfs(p); stack.delete(id); seen.add(id); };
    lessons.forEach((l) => dfs(l.id));
  });
  t('video keys exist and every curated video id is well-formed', () => { for (const l of lessons) for (const v of [].concat(l.video || [])) assert.ok(VIDEOS[v], `${l.id}: ${v}`); for (const [k, v] of Object.entries(VIDEOS)) assert.ok(/^[\w-]{11}$/.test(v.id) && v.title, k); });
  t('skills used by lessons exist', () => { for (const l of lessons) for (const s of l.skills) assert.ok(SKILLS[s], `${l.id}: ${s}`); });
  t('exercises reference existing drills and songs', () => { for (const l of lessons) { const e = l.exercise; if (e.type === 'drill') { assert.ok(DRILL_MAP.has(e.ref.drill), l.id); drillSong(e.ref); } if (e.type === 'song') assert.ok(libIds.has(e.songId), `${l.id}: ${e.songId}`); } });
  t('the spec topics are all covered', () => { const titles = lessons.map((l) => l.title.toLowerCase()).join('|'); for (const w of ['88 keys', 'octaves', 'finger numbering', 'posture', 'treble', 'bass', 'sheet music', 'note values', 'time signatures', 'metronome', 'finger independence', 'finger strength', 'five-finger', 'finger coordination', 'hand positioning', 'finger crossing', 'smoothly and evenly', 'accuracy and consistency', 'simultaneously', 'holding notes', 'different rhythms', 'eighth notes against quarter', 'sixteenth notes', 'left-hand accompaniment', 'melody with left-hand', 'c major', 'g major', 'd major', 'a major', 'e major', 'f major', 'b-flat major', 'all remaining major', 'natural minor', 'harmonic minor', 'melodic minor', 'scale fingering', 'two-octave', 'scale speed', 'major triads', 'minor triads', 'diminished and augmented', 'inversions', 'seventh chords', 'broken chords', 'chord progressions', 'intervals', 'key signatures', 'harmony', 'roman numeral', 'melodies relate to chords', 'arpeggios', 'wide-ranging', 'octaves', 'repeated notes', 'trills', 'grace notes', 'large hand movements', 'pedalling', 'dynamics', 'legato and staccato', 'phrasing', 'voicing', 'expressive', 'advanced sight-reading']) assert.ok(titles.includes(w), 'missing topic: ' + w); });
  t('ytId parses all common link forms', () => { for (const u of ['https://youtu.be/MBOa-2b4uQQ?is=x', 'https://www.youtube.com/watch?v=MBOa-2b4uQQ&t=3', 'https://m.youtube.com/watch?pp=x&v=MBOa-2b4uQQ', 'https://www.youtube.com/shorts/MBOa-2b4uQQ', 'MBOa-2b4uQQ']) assert.equal(ytId(u), 'MBOa-2b4uQQ'); assert.equal(ytId('https://example.com'), null); });

  console.log('skills & repertoire');
  t('skill prerequisites exist', () => { for (const [id, s] of Object.entries(SKILLS)) for (const p of s.pre) assert.ok(SKILLS[p], `${id} -> ${p}`); });
  t('Liebestraum recommendations include arpeggios, inversions, scales, leaps, hand rhythms and expression', () => {
    const lieb = CATALOG.find((c) => c.id === 'cat-liebestraum-3');
    const store = { data: { skills: {} } };
    const gaps = gapsFor(store, lieb.techniques).map((g) => g.id);
    for (const k of ['arpeggios-wide', 'arpeggios', 'inversions', 'scales-major', 'large-leaps', 'polyrhythm', 'expression']) assert.ok(gaps.includes(k), k);
    assert.ok(prerequisites(['polyrhythm']).has('hand-independence'));
  });
  t('every library piece gets a tier, techniques that exist and prerequisite lessons that exist', () => { for (const s of [...lib, ...JSON.parse(readFileSync(new URL('../library/index.json', import.meta.url))).songs]) { const e = enrich(s); assert.ok(TIERS.includes(e.tier), s.id + ' ' + e.tier); for (const k of e.techniques) assert.ok(SKILLS[k], `${s.id}: ${k}`); for (const p of e.prereqLessons) assert.ok(ids.has(p), `${s.id}: ${p}`); } });
  t('catalog entries reference existing skills and lessons', () => { for (const c of CATALOG) { for (const k of c.techniques) assert.ok(SKILLS[k], c.id + k); for (const p of c.prereq) assert.ok(ids.has(p), c.id + p); } });

  console.log('musicxml & recorder');
  const xml = `<?xml version="1.0"?><!DOCTYPE score-partwise><score-partwise version="3.1"><work><work-title>Test &amp; Tune</work-title></work><identification><creator type="composer">Anon</creator></identification>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
  <direction><sound tempo="80"/></direction>
  <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff><notations><technical><fingering>3</fingering></technical></notations></note>
  <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><staff>1</staff><tie type="start"/></note>
  <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff><chord/></note>
  <note><rest/><duration>2</duration><staff>1</staff></note>
  <backup><duration>6</duration></backup>
  <note><pitch><step>G</step><octave>2</octave></pitch><duration>6</duration><staff>2</staff></note></measure>
  <measure number="2"><note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><staff>1</staff><tie type="stop"/></note><note><rest/><duration>4</duration></note></measure></part></score-partwise>`;
  const xs = musicXmlToSong(xml);
  t('MusicXML: title, key, time signature and tempo', () => { assert.equal(xs.title, 'Test & Tune'); assert.equal(xs.key, 'G'); assert.deepEqual(xs.ts, [3, 4]); assert.equal(xs.tempo, 80); });
  t('MusicXML: chords, ties, backup and staves → hands', () => {
    const g4 = xs.notes.find((n) => n.m === 67); assert.equal(g4.f, 3); assert.equal(g4.h, 'R');
    const fs = xs.notes.find((n) => n.m === 66); assert.equal(fs.d, 2);            // tied across the bar line
    const a4 = xs.notes.find((n) => n.m === 69); assert.equal(a4.t, fs.t);         // chord note
    const g2 = xs.notes.find((n) => n.m === 43); assert.equal(g2.h, 'L'); assert.equal(g2.t, 0); assert.equal(g2.d, 3);
  });
  t('XML parser handles comments, CDATA and entities', () => { const d = parseXml('<a x="1"><!-- c --><b>&lt;hi&gt;</b><c><![CDATA[<raw>]]></c></a>'); assert.equal(d.children[0].children[0].text, '<hi>'); assert.equal(d.children[0].children[1].text, '<raw>'); });
  t('recorder turns key presses into a song in beats', () => {
    const r = new Recorder({ bpm: 120 }); r.start(1000); r.press(60, 0.8, 'midi', 1000); r.release(60, 1500); r.press(64, 0.8, 'midi', 1500); r.pedalChange(true, 1600); r.stop(2500);
    const s = r.toSong(); assert.equal(s.notes.length, 2); assert.equal(s.notes[0].d, 1); assert.equal(s.notes[1].t, 1); assert.equal(s.notes[1].d, 2); assert.equal(s.pedal.length, 1);
  });

  console.log('worker api (lesson videos)');
  const fake = async (u) => {
    const url = String(u);
    if (url.startsWith('https://www.youtube.com/oembed')) { if (url.includes('NoEmbed0000')) return new Response('Unauthorized', { status: 401 }); if (url.includes('Missing0000')) return new Response('Not Found', { status: 404 }); return Response.json({ title: 'Real video', author_name: 'Pianote', author_url: 'https://www.youtube.com/@pianote' }); }
    if (url.startsWith('https://www.googleapis.com/youtube/v3/search')) return Response.json({ items: [{ id: { videoId: 'aaaaaaaaaaa' } }, { id: { videoId: 'bbbbbbbbbbb' } }, { id: { videoId: 'ccccccccccc' } }] });
    if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) return Response.json({ items: [
      { id: 'aaaaaaaaaaa', snippet: { title: 'Random channel', channelTitle: 'Someone' }, contentDetails: { duration: 'PT8M3S' }, status: { embeddable: true, privacyStatus: 'public' }, statistics: { viewCount: '10' } },
      { id: 'bbbbbbbbbbb', snippet: { title: 'From Pianote', channelTitle: 'Pianote' }, contentDetails: { duration: 'PT12M' }, status: { embeddable: true, privacyStatus: 'public' }, statistics: { viewCount: '99' } },
      { id: 'ccccccccccc', snippet: { title: 'Not embeddable', channelTitle: 'X' }, contentDetails: { duration: 'PT5M' }, status: { embeddable: false, privacyStatus: 'public' } }] });
    throw new Error('unexpected ' + url);
  };
  const call = async (path, env = {}) => (await handleApi(new Request('https://x.example' + path), fake, env)).json();
  const ok = await call('/api/oembed?id=dQw4w9WgXcQ'), noEmb = await call('/api/oembed?id=NoEmbed0000'), missing = await call('/api/oembed?id=Missing0000');
  t('oEmbed verification accepts real videos and reports non-embeddable or missing ones', () => { assert.equal(ok.ok, true); assert.equal(ok.instructor, 'Pianote'); assert.equal(noEmb.ok, false); assert.match(noEmb.error, /embedded/); assert.equal(missing.ok, false); });
  const bad = await handleApi(new Request('https://x.example/api/oembed?id=not-an-id!'), fake);
  t('oEmbed rejects malformed ids', () => assert.equal(bad.status, 400));
  const nokey = await call('/api/videos?q=scales');
  t('video search says when it is not configured instead of inventing results', () => { assert.equal(nokey.configured, false); assert.equal(nokey.videos.length, 0); });
  const vs = await call('/api/videos?q=scales', { YOUTUBE_API_KEY: 'k' });
  t('video search returns only embeddable videos, preferred channels first, with durations', () => { assert.deepEqual(vs.videos.map((v) => v.id), ['bbbbbbbbbbb', 'aaaaaaaaaaa']); assert.equal(vs.videos[0].duration, 720); assert.equal(vs.videos[1].duration, 483); });
}
