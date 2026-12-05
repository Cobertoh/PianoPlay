// PianoPlay - PLAY: a personal piano workspace. Live keyboard visualisation of everything you play,
// note/chord recognition, metronome, recording, playback, saving, MIDI export and analysis of
// recordings made against a piece.
import { Stage } from '../stage.js';
import { ico, esc, $, toast, download, ago, pct, fmtDur } from '../ui.js';
import { Recorder } from '../recorder.js';
import { DB } from '../db.js';
import { songToMidi } from '../midi.js';
import { midiToName } from '../music.js';
import { analyze } from '../analysis.js';
import { showReport } from '../report.js';
import { performanceClock } from '../perform.js';

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const CHORDS = [[[0, 4, 7], ''], [[0, 3, 7], 'm'], [[0, 3, 6], 'dim'], [[0, 4, 8], 'aug'], [[0, 2, 7], 'sus2'], [[0, 5, 7], 'sus4'], [[0, 4, 7, 11], 'maj7'], [[0, 4, 7, 10], '7'], [[0, 3, 7, 10], 'm7'], [[0, 3, 6, 10], 'm7♭5'], [[0, 3, 6, 9], 'dim7'], [[0, 4, 10], '7'], [[0, 4, 11], 'maj7'], [[0, 3, 10], 'm7'], [[0, 4, 7, 9], '6'], [[0, 3, 7, 9], 'm6']];
const IVS = ['unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'];
const QNAME = { '': 'major', m: 'minor', dim: 'diminished', aug: 'augmented', sus2: 'suspended 2nd', sus4: 'suspended 4th', maj7: 'major 7th', 7: 'dominant 7th', m7: 'minor 7th', 'm7♭5': 'half-diminished 7th', dim7: 'diminished 7th', 6: 'major 6th', m6: 'minor 6th' };

/** Name what is being held: a note, an interval or a chord (with inversion). */
export function describeNotes(midis) {
  const ms = [...new Set(midis)].sort((a, b) => a - b);
  if (!ms.length) return null;
  const nm = (m) => midiToName(m, false, true).replace('#', '♯');
  if (ms.length === 1) return { title: nm(ms[0]), sub: ms[0] === 60 ? 'middle C' : `${ms[0] < 60 ? 'below' : 'above'} middle C` };
  const pcs = [...new Set(ms.map((m) => m % 12))];
  if (ms.length === 2) { const iv = ms[1] - ms[0]; return { title: `${nm(ms[0])} – ${nm(ms[1])}`, sub: iv === 12 ? 'octave' : iv > 12 ? `compound ${IVS[iv % 12]}` : IVS[iv] }; }
  for (const [iv, sym] of CHORDS) {
    for (const r of pcs) {
      const set = new Set(pcs.map((p) => (p - r + 12) % 12));
      if (set.size === iv.length && iv.every((x) => set.has(x))) {
        const bass = ms[0] % 12, pos = (bass - r + 12) % 12;
        const inv = pos === 0 ? 'root position' : pos === iv[1] ? '1st inversion' : pos === iv[2] ? '2nd inversion' : '3rd inversion';
        return { title: NAMES[r] + sym, sub: `${NAMES[r]} ${QNAME[sym]} · ${inv}` };
      }
    }
  }
  return { title: ms.map((m) => NAMES[m % 12]).join(' '), sub: `${ms.length} notes` };
}

export async function renderPlay(el, app) {
  el.innerHTML = `<header class="head"><div><div class="eyebrow">Workspace</div><h1>Play</h1></div><button class="chipbtn" data-a="input"><i class="led" data-r="led"></i><span data-r="inp"></span></button></header>
    <section class="play-stage"><canvas></canvas><div class="play-hud"><div class="now-playing" data-r="now"><b>Play anything</b><small>Notes, intervals and chords are recognised as you play</small></div><div class="pill rec" data-r="rec" style="display:none">${ico('rec')} <span data-r="rectime">0:00</span></div></div></section>
    <div class="play-bar">
      <button class="rec-btn" data-a="rec" aria-label="Record">${ico('rec')}<span>Record</span></button>
      <div class="metro-ctl"><button class="tbtn" data-a="metro" aria-label="Metronome">${ico('metro')}</button><div class="stepper"><button data-bpm="-5" aria-label="Slower">−</button><b data-r="bpm">${app.store.data.settings.freeBpm || 90}</b><button data-bpm="5" aria-label="Faster">+</button></div><span class="small muted">bpm</span></div>
      <div class="row grow end wrapx take-actions" data-r="take" style="display:none"><button class="btn ghost sm" data-a="playback">${ico('play')} Play back</button><button class="btn ghost sm" data-a="save">${ico('check')} Save</button><button class="btn ghost sm" data-a="midi">${ico('download')} MIDI</button><button class="iconbtn sm ghost" data-a="discard" aria-label="Discard take">${ico('trash')}</button></div>
    </div>
    <div class="stat-row compact" data-r="stats"></div>
    <div class="section"><h2>Practise with music</h2></div>
    <div class="row wrapx"><button class="btn ghost sm" data-go="learn/songs">${ico('music')} Pick a piece</button><button class="btn ghost sm" data-go="learn/drills">${ico('practice')} Drills</button><button class="btn ghost sm" data-go="learn/my">${ico('bookmark')} My Drills</button><button class="btn ghost sm" data-go="import">${ico('upload')} Import MIDI / MusicXML</button></div>
    <p class="small muted">In any piece or drill choose <b>Record</b> to capture a take that follows the score – it can then be compared note by note with the original.</p>
    <div class="section"><h2>My recordings</h2></div><div data-r="recs"><div class="small muted">Loading…</div></div>`;

  const st = app.store.data.settings;
  const stage = new Stage($('canvas', el), { labels: st.labels === 'all' ? 'all' : 'c', theme: st.theme === 'light' ? 'light' : 'dark', showBeats: false, lookBeats: 4, keyboardRatio: 0.3, fingers: false });
  stage.setSong({ notes: [{ id: 0, t: -99, d: 0.01, m: 60, h: 'R' }], ts: [4, 4], length: 0 });
  const fit = () => { if (stage.W >= 1100) stage.setRange(21, 108); else if (stage.W >= 700) stage.setRange(36, 96); else stage.setRange(48, 84); };
  fit(); stage.setPlaying(true);
  const t0 = performance.now(); const live = []; const held = new Map(); let nid = 1;
  const stats = { notes: 0, lo: null, hi: null, vel: [], start: null };
  let rec = null, take = null, recTimer = null, metro = null;
  const bpmEl = $('[data-r=bpm]', el);
  const bpm = () => +bpmEl.textContent;

  // rising notes: bottom = release time, top = press time (seconds as "beats")
  let raf = 0;
  let cleaned = false;
  const cleanup = () => { if (cleaned) return; cleaned = true; cancelAnimationFrame(raf); stopMetro(); clearInterval(recTimer); offAny(); stage.destroy(); if (app.input.target === target) app.input.detach(); for (const v of held.values()) v?.release?.(); };
  const frame = () => {
    if (!el.isConnected) { cleanup(); return; }
    const now = (performance.now() - t0) / 1000;
    stage.beat = -now;
    for (let i = live.length - 1; i >= 0; i--) if (live[i].e != null && now - live[i].e > 6) live.splice(i, 1);
    stage.notes = live.map((n) => { const e = n.e ?? now; return { id: n.id, m: n.m, h: n.h, t: -e, d: Math.max(0.03, e - n.s) }; }).sort((a, b) => a.t - b.t);
    stage.dirty = true;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  const showNow = () => { const d = describeNotes([...held.keys()]); const box = $('[data-r=now]', el); if (!box) return; if (d) box.innerHTML = `<b>${esc(d.title)}</b><small>${esc(d.sub)}</small>`; };
  const drawStats = () => {
    const s = $('[data-r=stats]', el); if (!s || !stats.notes) return;
    const v = stats.vel.length ? Math.round(stats.vel.reduce((a, b) => a + b, 0) / stats.vel.length * 127) : null;
    s.innerHTML = `<div><b>${stats.notes}</b><span>notes this session</span></div><div><b>${midiToName(stats.lo, false, true)}–${midiToName(stats.hi, false, true)}</b><span>range</span></div><div><b>${v ?? '–'}</b><span>avg. velocity</span></div><div><b>${fmtDur((performance.now() - stats.start) / 1000)}</b><span>playing time</span></div>`;
  };
  const target = {
    mode: 'free',
    press(m, v = 0.75, src = 'touch', time = performance.now()) {
      if (src !== 'mic' && app.store.settings.sound) held.set(m, app.audio.noteOn(m, v)); else held.set(m, null);
      const s = (time - t0) / 1000; const n = { id: nid++, m, h: m < 60 ? 'L' : 'R', s, e: null }; live.push(n); n.key = m;
      stage.press(m, true, n.h); rec?.press(m, v, src, time);
      stats.notes++; stats.lo = stats.lo == null ? m : Math.min(stats.lo, m); stats.hi = stats.hi == null ? m : Math.max(stats.hi, m); stats.start ??= performance.now(); if (src === 'midi') stats.vel.push(v);
      showNow(); drawStats();
    },
    release(m, time = performance.now()) {
      const voice = held.get(m); voice?.release?.(); held.delete(m);
      for (let i = live.length - 1; i >= 0; i--) if (live[i].m === m && live[i].e == null) { live[i].e = (time - t0) / 1000; break; }
      stage.release(m); rec?.release(m, time); showNow();
    },
    pedalChange(down, time) { rec?.pedalChange(down, time); },
  };
  stage.on('keyDown', (m, v) => { app.audio.resume(); target.press(m, v, 'touch'); });
  stage.on('keyUp', (m) => target.release(m));
  app.input.attach(target);
  const syncInput = () => {
    const s = app.store.settings, midi = app.input.midi;
    $('[data-r=inp]', el).textContent = s.input === 'midi' ? (midi?.names?.[0] || 'MIDI · not found') : s.input === 'mic' ? 'Microphone' : 'On-screen keys';
    $('[data-r=led]', el).className = 'led ' + (s.input === 'midi' && midi?.names?.length ? 'on' : s.input === 'mic' ? 'warn' : '');
  };
  syncInput();
  const offAny = app.input.onAny((e) => { if (e.type === 'devices' || e.type === 'input-changed') syncInput(); });
  app.input.ensureMidi().then(syncInput).catch(() => {});
  if (app.store.settings.input === 'mic') app.input.enable().catch(() => {});

  const setRec = (on) => {
    const b = $('[data-a=rec]', el); b.classList.toggle('on', on); b.querySelector('span').textContent = on ? 'Stop' : 'Record';
    $('[data-r=rec]', el).style.display = on ? '' : 'none';
  };
  const startMetro = () => {
    stopMetro(); let next = app.audio.now + 0.1, beat = 0;
    metro = setInterval(() => { while (next < app.audio.now + 0.25) { app.audio.click(next, beat % 4 === 0); next += 60 / bpm(); beat++; } }, 50);
    $('[data-a=metro]', el).classList.add('on');
  };
  const stopMetro = () => { clearInterval(metro); metro = null; $('[data-a=metro]', el)?.classList.remove('on'); };

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bpm]'); if (b) { const v = Math.max(30, Math.min(240, bpm() + +b.dataset.bpm)); bpmEl.textContent = v; app.store.data.settings.freeBpm = v; app.store.save(); if (metro) startMetro(); return; }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'input') { const { openInputSheet } = await import('./devices.js'); openInputSheet(app, syncInput); }
    else if (a === 'metro') { await app.audio.resume(); metro ? stopMetro() : startMetro(); }
    else if (a === 'rec') {
      await app.audio.resume();
      if (rec?.running) {
        rec.stop(); clearInterval(recTimer); setRec(false);
        if (!rec.count) { toast('Nothing was played'); rec = null; return; }
        take = rec.toSong({ title: `Free play ${new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` });
        $('[data-r=take]', el).style.display = '';
        toast(`Recorded ${take.notes.length} notes`);
      } else {
        rec = new Recorder({ bpm: bpm(), ts: [4, 4] }); rec.start(); setRec(true); take = null; $('[data-r=take]', el).style.display = 'none';
        recTimer = setInterval(() => { const t = $('[data-r=rectime]', el); if (t) t.textContent = fmtDur(rec.elapsed); }, 250);
      }
    } else if (a === 'playback' && take) app.play(take, { mode: 'watch', isRecording: true, sub: 'Free play recording' });
    else if (a === 'midi' && take) download(take.title.replace(/[^\w-]+/g, '_') + '.mid', songToMidi(take), 'audio/midi');
    else if (a === 'save' && take) { await DB.putRecording({ id: take.id, profile: app.store.profile, at: Date.now(), title: take.title, song: take, reference: null, summary: null }); toast('Saved to My recordings'); take = null; $('[data-r=take]', el).style.display = 'none'; drawRecs(); }
    else if (a === 'discard') { take = null; $('[data-r=take]', el).style.display = 'none'; }
  });

  const drawRecs = async () => {
    const box = $('[data-r=recs]', el); if (!box) return;
    const list = await DB.listRecordings(app.store.profile);
    box.innerHTML = list.length ? `<div class="list">${list.map((r) => `<div class="row-item"><div class="ico">${ico('rec')}</div><div class="grow"><h3>${esc(r.title)}</h3><p>${ago(r.at)} · ${r.song.notes.length} notes${r.reference ? ` · recorded with the score${r.summary ? ` · ${pct(r.summary.acc)} accuracy` : ''}` : ' · free play'}${r.speed && r.speed !== 1 ? ` · ${pct(r.speed)} speed` : ''}</p></div>
      <button class="btn ghost sm" data-r-play="${r.id}">${ico('play')}</button>${r.reference ? `<button class="btn ghost sm" data-r-an="${r.id}">Compare</button>` : ''}<button class="iconbtn sm ghost" data-r-midi="${r.id}" aria-label="Export MIDI">${ico('download')}</button><button class="iconbtn sm ghost" data-r-del="${r.id}" aria-label="Delete recording">${ico('trash')}</button></div>`).join('')}</div>`
      : '<div class="empty small">No recordings yet. Press Record above, or use Record mode inside a piece or drill.</div>';
  };
  drawRecs();
  $('[data-r=recs]', el).addEventListener('click', async (e) => {
    const get = async (k) => DB.getRecording(e.target.closest(`[${k}]`).getAttribute(k));
    if (e.target.closest('[data-r-play]')) { const r = await get('data-r-play'); const ref = r.reference && app.findSong(r.reference.id); let ghost = null; if (ref) { try { ghost = (await app.resolveSong(ref)).notes; } catch { /* ignore */ } } app.play(r.song, { mode: 'watch', isRecording: true, ghost, sub: ghost ? 'Dashed outlines show the original score' : 'Recording' }); }
    else if (e.target.closest('[data-r-midi]')) { const r = await get('data-r-midi'); download(r.title.replace(/[^\w-]+/g, '_') + '.mid', songToMidi(r.song), 'audio/midi'); }
    else if (e.target.closest('[data-r-del]')) { if (!confirm('Delete this recording?')) return; await DB.deleteRecording(e.target.closest('[data-r-del]').dataset.rDel); drawRecs(); }
    else if (e.target.closest('[data-r-an]')) {
      const r = await get('data-r-an'); const meta = app.findSong(r.reference.id); if (!meta) { toast('The original piece is no longer in your library'); return; }
      const ref = await app.resolveSong(meta); const clock = performanceClock(ref); const speed = r.speed || 1;
      const bl = (ref.ts[0] * 4) / ref.ts[1];
      const a = analyze(ref.notes, r.song.notes.map((n) => ({ m: n.m, t: n.t, d: n.d, v: n.v })), { toSec: (b) => clock.sec(0, b) / speed, barLen: bl });
      showReport({ title: r.title, modeLabel: 'Recording', speedLabel: `${Math.round(speed * 100)}% speed`, analysis: a, barLen: bl, onDone() {}, onAgain: () => app.play(meta, { mode: 'record' }), onLoop: (x, y) => app.play(meta, { mode: 'learn', loopBars: [x + 1, y + 1] }) });
    }
  });
  window.addEventListener('hashchange', () => { cleanup(); app.input.stopMic(); }, { once: true });
}
