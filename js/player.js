// PianoPlay - the player: sheet music + falling-note visualiser + controls, wired to a Session.
// Modes: Watch (demo) · Guided (waits for you) · Continuous (keeps going, judged live) · Record.
import { Stage } from './stage.js';
import { SheetView } from './sheet.js';
import { Session } from './session.js';
import { levelBadge, ico, esc, $, $$, toast } from './ui.js';
import { fmtTime, tempoClock } from './music.js';
import { MidiInput } from './midi.js';
import { analyze, analyzeGuided, starsFor } from './analysis.js';
import { showReport, analyzePedal } from './report.js';
import { DB } from './db.js';
import { songToMidi } from './midi.js';
import { computeHandPoses, isPitchSplit, splitHands, rebalanceHands } from './fingering.js';
import { THEMES, THEME_KEYS, themeFor, rgb } from './themes.js';

export const SPEEDS = [25, 50, 60, 75, 90, 100];
const MODE_LABEL = { watch: 'Watch', learn: 'Guided', play: 'Continuous', record: 'Practice & record' };
const TOL = { easy: 0.12, normal: 0.09, strict: 0.06 };

export class Player {
  /** ctx: {mode, hand, speed, metronome, loopBars:[a,b], lesson, kind, itemId, skills, recordAs, ghost, isRecording, queue, index, sub, onClose, onNext, saveDrill} */
  constructor(app, song, ctx = {}) {
    // imports that were cut at middle C get a proper hand assignment (both hands share the work)
    if (song.custom && song.notes?.length > 8 && isPitchSplit(song.notes) && song.notes.some((n) => n.h === 'L') && song.notes.some((n) => n.h !== 'L')) splitHands(song.notes);
    else if (song.notes?.length > 8) rebalanceHands(song.notes);   // one-staff passages played by both hands
    this.app = app; this.song = song; this.ctx = ctx; this.dead = false; app.player = this;
    const st = app.store.settings;
    const root = this.root = document.createElement('div');
    root.className = 'player';
    const modes = ctx.isRecording ? [['watch', 'Playback']] : [['watch', 'Watch'], ['learn', 'Guided'], ['play', 'Continuous'], ['record', 'Record']];
    root.innerHTML = `
      <div class="p-top">
        <button class="iconbtn ghost" data-a="back" aria-label="Close">${ico('back')}</button>
        <div class="p-title"><b>${esc(song.title)}</b><span data-r="level"></span></div>
        <button class="chipbtn" data-a="input" aria-label="Input device"><i class="led" data-r="led"></i><span data-r="inp"></span></button>
        <button class="iconbtn ghost" data-a="fs" aria-label="Full screen">${ico('expand')}</button>
      </div>
      <div class="p-sheet" id="p-sheet"></div>
      <div class="p-stage"><canvas></canvas>
        <div class="hud"><span class="pill" data-r="step" style="opacity:0"></span><span class="pill" data-r="live" style="opacity:0"></span><span class="pill rec" data-r="rec" style="display:none">${ico('rec')} <span>REC</span></span><span class="pill" data-r="pedal" style="display:none">Pedal</span></div>
        <div class="timing-pop" data-r="tpop"></div>
        <div class="hint" data-r="hint"></div>
      </div>
      <div class="p-controls">
        <button class="ctl" data-a="restart" aria-label="Restart" title="Restart">${ico('restart')}</button>
        <button class="ctl pick" data-pick="mode" aria-label="Practice mode"><span data-r="modelbl"></span>${ico('chev')}</button>
        <button class="ctl pick" data-pick="hand" aria-label="Hands"><span data-r="handlbl"></span>${ico('chev')}</button>
        <button class="play-btn" data-a="play" aria-label="Play"><svg viewBox="0 0 24 24" data-r="playico"><path d="M7 4.5v15l13-7.5z"/></svg></button>
        <button class="ctl pick" data-pick="speed" aria-label="Speed"><span data-r="speedlbl"></span>${ico('chev')}</button>
        <button class="ctl" data-a="guide" aria-label="Hand guide" title="Hand guide">${ico('hand')}</button>
        <button class="ctl" data-a="more" aria-label="More" title="More">${ico('more')}</button>
        <div class="p-foot"><span class="loopchip" data-r="loopchip" style="display:none"></span><span data-r="time"></span></div>
        <div class="popover" data-r="pop" hidden></div>
      </div>`;
    this.modes = modes;
    document.body.appendChild(root);
    if (st.sheet === false) root.classList.add('no-sheet');
    this.q = (s) => root.querySelector(s);
    $('[data-r=level]', root).innerHTML = levelBadge(song.tier || song.level || 'Beginner') + (song.exact === false ? ' <span class="badge approx">simplified</span>' : '') + ' <span class="small muted">' + esc(ctx.sub || song.composer || '') + '</span>';
    this.stage = new Stage($('canvas', root), { labels: st.labels === 'all' ? 'all' : 'c', colorMode: st.colors || 'hands', fingers: st.fingers !== false, lookBeats: st.lookBeats || 5, handGuide: st.handGuide !== false && !ctx.isRecording, theme: (st.themes || {})[song.id] || st.theme || 'auto' });
    this.stage.setPoses(computeHandPoses(song.notes));
    this.sheet = new SheetView($('#p-sheet', root), { onTap: (b, bar) => this.onSheetTap(b, bar), onPan: () => {} });
    this.stage.setSong(song);
    if (ctx.ghost) this.stage.setGhost(ctx.ghost);
    this.sheet.setSong(song, { hand: 'both' });
    this.session = new Session({ song, audio: app.audio, stage: this.stage, sheet: this.sheet, onEvent: (e) => this.onEvent(e) });
    this.stage.on('keyDown', (m, v) => { app.audio.resume(); this.target.press(m, v, 'touch', performance.now()); });
    this.stage.on('keyUp', (m) => this.target.release(m, performance.now()));
    this.stage.on('tapStage', () => {});
    // input target: the session, plus the recorder log in record mode (session.log already records every press)
    this.target = { mode: 'learn', press: (m, v, src, t) => this.session.press(m, v, src, t), release: (m, t) => this.session.release(m, t), pedalChange: (d, t) => this.session.pedalChange(d, t) };
    Object.defineProperty(this.target, 'mode', { get: () => this.session.mode });
    for (const k of ['mic', 'accompaniment', 'userSound', 'latency', 'window', 'strictness']) Object.defineProperty(this.target, k, { set: (v) => { this.session[k] = v; }, get: () => this.session[k] });
    this.mode = ctx.mode || 'learn'; this.hand = ctx.hand || (song.drillHand && song.drillHand !== 'both' ? song.drillHand : 'both');
    this.applyMode(); this.session.setHand(this.hand);
    this.session.setSpeed(ctx.speed || 1);
    this.session.metronome = ctx.metronome ?? !!st.metronome;
    this.session.tol = TOL[st.window] || 0.09;
    app.input.attach(this.target);
    app.input.onLevel = null;
    if (ctx.loopBars) { const [a, b] = ctx.loopBars; this.session.setLoop((a - 1) * this.session.bl, Math.min(song.length, b * this.session.bl)); this.session.seek((a - 1) * this.session.bl); }
    this.syncUI();
    this.bind();
    this.timeTimer = setInterval(() => { if (this.session.running && this.mode !== 'watch') app.store.addTime(1); }, 1000);
    this.onResize = () => { this.stage.resize(); this.sheet.resize(); };
    window.addEventListener('resize', this.onResize);
    this._fsh = () => { this.q('[data-a=fs]').innerHTML = ico(document.fullscreenElement ? 'shrink' : 'expand'); setTimeout(this.onResize, 60); };
    document.addEventListener('fullscreenchange', this._fsh);
    this.offInput = app.input.onAny((e) => { if (e.type === 'input-changed' || e.type === 'devices') this.syncUI(); if (e.type === 'pedal') this.showPedal(e.down); });
    setTimeout(() => { this.stage.resize(); this.sheet.resize(); }, 30);
    this.showHint();
    // MIDI keyboards are picked up automatically where the browser allows it
    if (MidiInput.supported && st.input !== 'mic') app.input.ensureMidi().then(() => this.syncUI()).catch(() => {});
  }

  applyMode() {
    const m = this.mode === 'record' ? 'play' : this.mode;
    this.session.setMode(m);
    this.recording = this.mode === 'record';
    this.q('[data-r=rec]').style.display = this.recording ? '' : 'none';
    // when recording you usually want to hear only yourself
    if (this.recording) this.session.accompaniment = false; else this.app.input.apply();
  }
  syncUI() {
    if (this.dead) return;
    const st = this.app.store.settings, s = this.session;
    const sp = Math.round(s.speed * 100);
    this.q('[data-r=modelbl]').textContent = (this.modes.find((m) => m[0] === this.mode) || this.modes[0])[1];
    this.q('[data-r=handlbl]').textContent = { L: 'Left hand', R: 'Right hand', both: 'Both hands' }[this.hand];
    this.q('[data-r=speedlbl]').textContent = sp + '%';
    this.q('[data-a=guide]').classList.toggle('on', !!this.stage.opts.handGuide);
    const midi = this.app.input.midi, inp = st.input;
    const label = inp === 'midi' ? (midi?.names?.length ? midi.names[0].replace(/\s*(MIDI|USB).*$/i, '').slice(0, 18) || 'MIDI' : 'No MIDI device') : inp === 'mic' ? 'Microphone' : 'Touch';
    this.q('[data-r=inp]').textContent = label;
    this.q('[data-r=led]').className = 'led ' + (inp === 'midi' && midi?.names?.length ? 'on' : inp === 'mic' ? 'warn' : '');
    const chip = this.q('[data-r=loopchip]');
    if (s.loop) { const bl = s.bl; chip.style.display = ''; chip.innerHTML = `${ico('loop')} m. ${Math.round(s.loop.a / bl) + 1}–${Math.round(s.loop.b / bl)} <span class="x">✕</span>`; }
    else chip.style.display = 'none';
    const dur = tempoClock(this.song).sec(0, this.song.length) / s.speed;
    this.q('[data-r=time]').textContent = `${this.song.bars} bars · ${Math.round(this.song.tempo * s.speed)} bpm · ${fmtTime(dur)}`;
  }
  openPop(kind, anchor) {
    const pop = this.q('[data-r=pop]'), s = this.session;
    if (!pop.hidden && pop.dataset.kind === kind) { pop.hidden = true; return; }
    const item = (v, t, on, sub = '') => `<button data-pv="${v}" class="${on ? 'on' : ''}"><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
    let html = '';
    if (kind === 'mode') html = this.modes.map(([v, t]) => item(v, t, v === this.mode, { watch: 'See and hear it played', learn: 'Waits for you at every note', play: 'Keeps going, judged live', record: 'Captures your performance' }[v] || '')).join('');
    if (kind === 'hand') html = [['L', 'Left hand'], ['both', 'Both hands'], ['R', 'Right hand']].map(([v, t]) => item(v, t, v === this.hand)).join('')
      + `<div class="pop-sep"></div><div class="pop-row"><span>Show notes</span><button class="mini ${this.stage.opts.hide.L ? '' : 'on'}" data-hide="L">Left</button><button class="mini ${this.stage.opts.hide.R ? '' : 'on'}" data-hide="R">Right</button></div>`;
    if (kind === 'speed') html = SPEEDS.map((v) => item(v, v + '%', Math.round(s.speed * 100) === v)).join('');
    if (kind === 'theme') {
      const sw = (k) => { const T = THEMES[k]; return `<i class="swatch" style="background:linear-gradient(90deg,${rgb(T.L.near)},${rgb(T.R.far)})"></i>`; };
      const cur = this.stage.themeChoice;
      html = `<button data-pv="auto" class="${cur === 'auto' ? 'on' : ''}"><span class="sw-row">${sw(themeFor(this.song, 'auto'))}Auto</span><small>Chosen for this piece</small></button>`
        + THEME_KEYS.map((k) => `<button data-pv="${k}" class="${cur === k ? 'on' : ''}"><span class="sw-row">${sw(k)}${THEMES[k].name}</span></button>`).join('');
    }
    if (kind === 'more') html = [
      this.mode === 'learn' ? `<button data-m="repeat">${ico('repeat1')}<span>Repeat previous note</span></button>` : '',
      `<button data-m="loop" class="${s.loop || this.picking ? 'on' : ''}">${ico('loop')}<span>${s.loop ? 'Stop looping' : 'Loop measures'}</span></button>`,
      `<button data-m="metro" class="${s.metronome ? 'on' : ''}">${ico('metro')}<span>Metronome</span></button>`,
      `<button data-pick="theme">${ico('sparkle')}<span>Colours · ${THEMES[this.stage.themeKey].name}</span></button>`,
      `<button data-m="sheet" class="${this.root.classList.contains('no-sheet') ? '' : 'on'}">${ico('music')}<span>Sheet music</span></button>`,
      this.mode !== 'watch' ? `<button data-m="finish">${ico('flag')}<span>End &amp; show report</span></button>` : '',
      `<button data-m="settings">${ico('sliders')}<span>Practice settings</span></button>`,
    ].join('');
    pop.innerHTML = html; pop.dataset.kind = kind; pop.hidden = false; pop.className = 'popover ' + (kind === 'more' ? 'menu' : '');
    const r = anchor.getBoundingClientRect(), pr = this.q('.p-controls').getBoundingClientRect();
    const w = Math.min(260, pr.width - 16);
    pop.style.width = w + 'px';
    pop.style.left = Math.max(8, Math.min(pr.width - w - 8, r.left - pr.left + r.width / 2 - w / 2)) + 'px';
  }
  showHint() {
    const h = this.q('[data-r=hint]'), s = this.session;
    if (s.running || s.finished) { h.classList.remove('show', 'count'); return; }
    const inp = this.app.store.settings.input;
    const play = inp === 'mic' ? 'play them on your piano' : inp === 'midi' ? 'play them on your keyboard' : 'tap the keys';
    const t = this.mode === 'watch' ? (this.ctx.isRecording ? 'Press play to hear your recording' : 'Press play to watch and listen') : this.mode === 'learn'
      ? `Guided: the music waits for you.<br><small>Press play, then ${play} when they light up.</small>`
      : this.mode === 'record' ? `Practice &amp; record: play along – every note you play is recorded.<br><small>Press play to start.</small>`
        : `Continuous: the music keeps going.<br><small>Mistakes are marked live; you get a full report at the end.</small>`;
    h.classList.remove('count'); h.innerHTML = t; h.classList.add('show');
  }
  showPedal(down) { const p = this.q('[data-r=pedal]'); p.style.display = down ? '' : 'none'; }

  bind() {
    const r = this.root, s = this.session, app = this.app;
    r.addEventListener('click', async (e) => {
      if (e.target.closest('[data-r=loopchip]')) { s.setLoop(null); this.syncUI(); return; }
      const pop = this.q('[data-r=pop]');
      const pk = e.target.closest('[data-pick]'); if (pk) { const inPop = !!pk.closest('.popover'); if (inPop) pop.hidden = true; this.openPop(pk.dataset.pick, inPop ? this.q('[data-a=more]') : pk); return; }
      const pv = e.target.closest('[data-pv]');
      if (pv) {
        const kind = pop.dataset.kind, v = pv.dataset.pv; pop.hidden = true;
        if (kind === 'mode' && v !== this.mode) { this.mode = v; s.pause(); this.applyMode(); }
        else if (kind === 'hand') { this.hand = v; s.setHand(v); }
        else if (kind === 'speed') s.setSpeed(+v / 100);
        else if (kind === 'theme') { this.stage.setTheme(v); const st = this.app.store.settings; this.app.store.set('settings.themes', { ...(st.themes || {}), [this.song.id]: v }); }
        this.syncUI(); this.showHint(); return;
      }
      const hd = e.target.closest('[data-hide]'); if (hd) { const h = hd.dataset.hide; this.stage.setHidden(h, !this.stage.opts.hide[h]); hd.classList.toggle('on', !this.stage.opts.hide[h]); return; }
      const mm = e.target.closest('[data-m]');
      if (mm) {
        pop.hidden = true; const m = mm.dataset.m;
        if (m === 'repeat') { s.repeatStep(); toast('Play that again'); }
        else if (m === 'loop') {
          if (s.loop) { s.setLoop(null); this.picking = false; }
          else { this.picking = true; this.pickA = null; toast('Tap the first and last measure on the sheet music'); }
        } else if (m === 'metro') s.metronome = !s.metronome;
        else if (m === 'sheet') { this.root.classList.toggle('no-sheet'); this.app.store.set('settings.sheet', !this.root.classList.contains('no-sheet')); setTimeout(this.onResize, 30); }
        else if (m === 'finish') { if (s._started && !s.finished) s._finish(); else toast('Play something first'); }
        else if (m === 'settings') this.openSettings();
        this.syncUI(); return;
      }
      if (!e.target.closest('.popover')) pop.hidden = true;
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'back') this.close();
      else if (a === 'play') await this.togglePlay();
      else if (a === 'restart') { s.pause(); s.reset(); this.setPlayIcon(false); this.showHint(); this.live(); }
      else if (a === 'guide') { const on = !this.stage.opts.handGuide; this.stage.setOpt('handGuide', on); this.app.store.set('settings.handGuide', on); toast(on ? 'Hand guide on – follow the outlined hands' : 'Hand guide off'); this.syncUI(); }
      else if (a === 'fs') this.toggleFullscreen();
      else if (a === 'more') this.openPop('more', b);
      else if (a === 'input') this.openInput();
    });
    this._keyh = (e) => { if (/input|select|textarea/i.test(e.target.tagName)) return; if (e.code === 'Space' && !/button/i.test(e.target.tagName)) { e.preventDefault(); this.togglePlay(); } else if (e.key === 'Escape' && !document.fullscreenElement && !document.querySelector('.overlay')) this.close(); };
    window.addEventListener('keydown', this._keyh);
  }
  toggleFullscreen() {
    const el = this.root;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => this.root.classList.toggle('pseudo-fs'));
    else { this.root.classList.toggle('pseudo-fs'); setTimeout(this.onResize, 60); }
  }
  openSettings() {
    const st = this.app.store.settings, s = this.session;
    const seg = (k, opts, cur) => `<div class="seg" data-k="${k}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = `<div class="modal"><h3>Practice settings</h3>
      <label class="l">Guided mode – note detection</label>${seg('strictness', [['lenient', 'Lenient'], ['normal', 'Normal'], ['strict', 'Strict']], st.strictness || 'normal')}
      <p class="small muted">Lenient ignores wrong keys. Strict needs chords played together and restarts a chord after a wrong key.</p>
      <label class="l">Continuous mode – timing window</label>${seg('window', [['easy', 'Easy'], ['normal', 'Normal'], ['strict', 'Strict']], st.window || 'normal')}
      <label class="l">Look-ahead</label>${seg('lookBeats', [[3, 'Short'], [5, 'Normal'], [8, 'Long']], st.lookBeats || 5)}
      <div class="setrow"><div><b>Finger numbers on notes</b><span class="d">Shown when the score has fingering</span></div><button class="switch ${st.fingers !== false ? 'on' : ''}" data-sw="fingers"></button></div>
      <div class="setrow"><div><b>Note names on every key</b></div><button class="switch ${st.labels === 'all' ? 'on' : ''}" data-sw="labels"></button></div>
      <div class="setrow"><div><b>Play the other hand</b><span class="d">When practising one hand</span></div><button class="switch ${st.accompaniment ? 'on' : ''}" data-sw="accompaniment"></button></div>
      <div class="setrow"><div><b>Piano sound for my keys</b><span class="d">Turn off if your keyboard has its own speakers</span></div><button class="switch ${st.sound ? 'on' : ''}" data-sw="sound"></button></div>
      <div class="row end" style="margin-top:14px"><button class="btn sm" data-close>Done</button></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('[data-close]')) { ov.remove(); return; }
      const b = e.target.closest('[data-k] button');
      if (b) { const k = b.parentElement.dataset.k; const v = k === 'lookBeats' ? +b.dataset.v : b.dataset.v; this.app.store.set('settings.' + k, v); $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); if (k === 'lookBeats') { this.stage.setLook(v); this.stage.layout(); } if (k === 'window') s.tol = TOL[v] || 0.09; this.app.input.apply(); return; }
      const sw = e.target.closest('[data-sw]');
      if (sw) {
        const k = sw.dataset.sw; let on;
        if (k === 'labels') { on = st.labels !== 'all'; this.app.store.set('settings.labels', on ? 'all' : 'c'); this.stage.opts.labels = on ? 'all' : 'c'; }
        else { on = !(k === 'fingers' ? st.fingers !== false : st[k]); this.app.store.set('settings.' + k, on); if (k === 'fingers') this.stage.opts.fingers = on; }
        sw.classList.toggle('on', on); this.stage.dirty = true; this.app.input.apply(); if (this.recording) this.session.accompaniment = false;
      }
    });
  }
  async openInput() {
    const { openInputSheet } = await import('./views/devices.js');
    openInputSheet(this.app, () => { this.syncUI(); this.showHint(); });
  }
  setPlayIcon(playing) { this.q('[data-r=playico]').innerHTML = playing ? '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>' : '<path d="M7 4.5v15l13-7.5z"/>'; }
  async togglePlay() {
    const s = this.session;
    if (s.running) { s.pause(); return; }
    await this.app.input.enable();
    if (this.recording) this.session.accompaniment = false;
    this.syncUI();
    this.q('[data-r=hint]').classList.remove('show');
    await s.start();
  }
  onSheetTap(beat, bar) {
    const s = this.session, bl = s.bl;
    if (this.picking) {
      if (this.pickA == null) { this.pickA = bar; toast(`From measure ${bar + 1} – now tap the last measure`); return; }
      const a = Math.min(this.pickA, bar), b = Math.max(this.pickA, bar);
      s.setLoop(a * bl, Math.min(this.song.length, (b + 1) * bl)); s.seek(a * bl); this.picking = false; this.pickA = null; this.syncUI(); return;
    }
    s.seek(Math.max(0, bar * bl));
  }
  live() {
    const p = this.q('[data-r=live]'), st = this.session.stats;
    if (this.session.mode !== 'play' || !this.session.running && !st.hits) { p.style.opacity = 0; return; }
    p.style.opacity = 1;
    p.innerHTML = `<b class="ok">${st.hits}</b> ✓ <b class="bad">${st.misses}</b> missed <b class="warn">${st.wrong}</b> wrong`;
  }
  onEvent(e) {
    if (this.dead || !this.session) return;
    const s = this.session;
    if (e.type === 'state') { this.setPlayIcon(e.running); if (!e.running) this.showHint(); }
    else if (e.type === 'beat') {
      const hint = this.q('[data-r=hint]');
      if (s.running && e.beat < 0 && s.mode === 'play') { hint.textContent = Math.ceil(-e.beat); hint.classList.add('show', 'count'); }
      else if (s.running && hint.classList.contains('show')) hint.classList.remove('show', 'count');
    } else if (e.type === 'ok' || e.type === 'wrong' || e.type === 'combo') { if (s.mode === 'play') this.live(); }
    else if (e.type === 'timing') { const t = this.q('[data-r=tpop]'); t.textContent = e.kind === 'early' ? `early ${-e.ms} ms` : `late ${e.ms} ms`; t.className = 'timing-pop show ' + e.kind; clearTimeout(this._tp); this._tp = setTimeout(() => { t.className = 'timing-pop'; }, 700); }
    else if (e.type === 'step') { const p = this.q('[data-r=step]'); p.style.opacity = 1; p.textContent = `${e.index} / ${e.of}`; }
    else if (e.type === 'step-reset') toast('Chord restarted – play all its notes together');
    else if (e.type === 'pedal') this.showPedal(e.down);
    else if (e.type === 'finish') this.finish(e);
  }

  // ------------------------------------------------------------ results
  finish(e) {
    const app = this.app, song = this.song, ctx = this.ctx, s = this.session;
    this.setPlayIcon(false); this.live();
    if (e.mode === 'watch') { this.showHint(); return; }
    const bl = s.bl, speed = e.speed;
    const toSec = (b) => s.clock.sec(0, b) / speed;
    const practiced = s.practiced;
    let analysis = null, guided = null;
    if (e.mode === 'learn') guided = analyzeGuided(s.steps, bl);
    else {
      const from = s.loop ? s.loop.a : -Infinity, to = s.loop ? s.loop.b : Infinity;
      const log = s.loop && s.lastLoopLog?.length && !e.log.length ? s.lastLoopLog : e.log;
      analysis = analyze(practiced, log, { toSec, win: Math.max(s.window, 0.25), tol: s.tol, barLen: bl, from, to });
    }
    const acc = analysis ? analysis.accuracy : guided.accuracy;
    const stars = starsFor(acc);
    // ---- persist
    const mistakes = {};
    if (analysis) { for (const n of analysis.missedNotes) mistakes[n.m] = (mistakes[n.m] || 0) + 1; for (const w of analysis.wrongPairs) mistakes[w.want] = (mistakes[w.want] || 0) + 1; }
    else for (const stp of s.steps) if (stp.mistakes > 0) for (const n of stp.notes) mistakes[n.m] = (mistakes[n.m] || 0) + 1;
    const itemId = ctx.recordAs ?? ctx.itemId ?? song.id;
    const kind = ctx.kind || (song.drill ? 'drill' : 'song');
    const skills = ctx.skills || song.drill?.skills || song.techniques || [];
    app.store.recordSong({ id: itemId, title: song.title, level: song.tier || song.level }, { acc, stars, hand: e.hand, mistakes });
    app.store.addSession({
      kind, id: kind === 'drill' ? (song.drill?.key || itemId) : itemId, title: song.title, mode: e.mode, recorded: this.recording, hand: e.hand, speed, acc,
      timing: analysis ? analysis.timing : null, dur: Math.round(e.duration || 0), skills, lesson: ctx.lesson?.id,
      notes: analysis ? { total: analysis.total, correct: analysis.matched, wrong: analysis.wrong, missed: analysis.missed, extra: analysis.extra, early: analysis.early, late: analysis.late, chords: analysis.chords, chordsOk: analysis.chordsOk } : { total: guided.notes, correct: guided.notes - guided.wrong, wrong: guided.wrong, missed: 0, extra: 0 },
      bars: (analysis || guided).bars.map((b) => ({ bar: b.bar, missed: b.missed, wrong: b.wrong, n: b.expected })).filter((b) => b.missed + b.wrong > 0),
      best: (analysis || guided).best, worst: (analysis || guided).worst,
    });
    app.store.skillEvidence(skills, 'attempt', { acc, timing: analysis?.timing, speed, mode: e.mode });
    let lessonDone = false, passed = true;
    const L = ctx.lesson;
    if (L) {
      const minAcc = L.exercise?.minAcc ?? 0.75; const needSpeed = L.exercise?.speed ?? 0;
      passed = acc >= minAcc && speed >= needSpeed - 1e-6 && (L.exercise?.mode !== 'play' || e.mode === 'play');
      if (passed) lessonDone = app.store.completeLesson(L.id, acc, stars);
    }
    const pedal = analysis && song.pedal && e.pedalLog.length ? analyzePedal(song.pedal, e.pedalLog, toSec) : null;
    const vels = e.log.filter((x) => x.src === 'midi').map((x) => Math.round(x.v * 127));
    const velocity = vels.length > 8 ? { min: Math.min(...vels), max: Math.max(...vels) } : null;
    const q = ctx.queue, hasNext = !!ctx.onNext && (!q || ctx.index < q.length - 1);
    this.lastResult = { analysis, guided, log: e.log, pedalLog: e.pedalLog, speed };
    showReport({
      title: song.title, mode: e.mode, modeLabel: MODE_LABEL[this.recording ? 'record' : e.mode], speedLabel: `${Math.round(speed * 100)}% speed`, analysis, guided, tol: s.tol, barLen: bl,
      lesson: L, passed: L ? passed : undefined, minAcc: L?.exercise?.minAcc ?? 0.75, lessonDone, hasNext, pedal, velocity: e.mode === 'play' ? velocity : null,
      recorded: this.recording && e.log.length > 0,
      onAgain: () => { s.reset(); this.showHint(); this.live(); },
      onNext: () => { this.destroy(); ctx.onNext?.(); },
      onDone: () => this.close(true),
      onLoop: (a, b) => { s.setLoop(a * bl, Math.min(song.length, (b + 1) * bl)); s.setSpeed(Math.min(s.speed, 0.75)); s.reset(); s.seek(a * bl); if (this.mode === 'play' || this.mode === 'record') { /* keep mode */ } this.syncUI(); this.showHint(); toast(`Looping measures ${a + 1}–${b + 1} at ${Math.round(s.speed * 100)}%`); },
      onSave: (btn) => this.saveRecording(btn),
      onPlayback: () => this.playback(),
      onSaveDrill: song.drill && ctx.saveDrill !== false ? (btn) => { const ok = app.store.addDrill({ key: song.drill.key, ref: { drill: song.drill.id, params: song.drill.params }, title: song.title }); btn.innerHTML = `${ico('bookmarked')} ${ok ? 'Saved' : 'Already saved'}`; btn.disabled = true; } : null,
    });
  }
  recordingSong() {
    const s = this.session, r = this.lastResult; if (!r) return null;
    const notes = r.log.filter((x) => x.t > -4).map((x, i) => ({ id: i, t: Math.max(0, x.t), d: x.d || 0.25, m: x.m, v: x.v, h: this.song.notes.find((n) => n.m === x.m && Math.abs(n.t - x.t) < 1)?.h || (x.m < 60 ? 'L' : 'R') }));
    if (!notes.length) return null;
    const len = Math.max(...notes.map((n) => n.t + n.d));
    const speed = r.speed;
    const rec = { id: 'rec-' + Date.now().toString(36), title: `${this.song.title} – my recording`, composer: 'My recording', tempo: Math.round(this.song.tempo * speed), tempoMap: this.song.tempoMap?.map((x) => ({ beat: x.beat, bpm: x.bpm * speed })), ts: this.song.ts, key: this.song.key, notes, length: len, bars: Math.ceil(len / s.bl), custom: true, source: 'recording', exact: true, level: this.song.level, warnings: [] };
    if (r.pedalLog?.length) { const iv = []; let d = null; for (const p of r.pedalLog) { if (p.down && d == null) d = p.t; else if (!p.down && d != null) { iv.push([d, p.t]); d = null; } } if (iv.length) rec.pedal = iv; }
    return rec;
  }
  async saveRecording(btn) {
    const rec = this.recordingSong(); if (!rec) { toast('Nothing was recorded'); return; }
    const a = this.lastResult.analysis;
    await DB.putRecording({ id: rec.id, profile: this.app.store.profile, at: Date.now(), title: this.song.title, songId: this.song.id, song: rec, reference: { id: this.song.id, title: this.song.title }, summary: a ? { acc: a.accuracy, timing: a.timing, notes: a.total } : null, speed: this.lastResult.speed });
    if (btn) { btn.innerHTML = `${ico('check')} Saved to My recordings`; btn.disabled = true; }
    toast('Recording saved – find it under Play → My recordings');
  }
  playback() {
    const rec = this.recordingSong(); if (!rec) { toast('Nothing was recorded'); return; }
    const ref = this.song, app = this.app;
    this.destroy();
    import('./player.js').then(({ Player }) => new Player(app, rec, { mode: 'watch', isRecording: true, ghost: ref.notes, sub: 'Dashed outlines show the original score', onClose: () => app.route() }));
  }
  close(done = false) { const cb = this.ctx.onClose; this.destroy(); cb?.(done); }
  destroy() {
    if (this.dead) return; this.dead = true;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    clearInterval(this.timeTimer); window.removeEventListener('resize', this.onResize); window.removeEventListener('keydown', this._keyh); document.removeEventListener('fullscreenchange', this._fsh);
    this.offInput?.();
    this.session.destroy(); this.app.input.detach(); this.app.input.stopMic(); this.stage.destroy(); this.sheet.destroy(); this.root.remove();
    document.querySelectorAll('.overlay').forEach((o) => o.remove());
    if (this.app.player === this) this.app.player = null;
  }
}

/** Export any song (e.g. a recording) as a MIDI file. */
export function exportMidi(song) { return songToMidi(song); }
