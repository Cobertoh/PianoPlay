// PianoPlay - input devices: MIDI keyboards (preferred), on-screen/computer keys, microphone (fallback).
import { ico, esc, $, $$, toast } from '../ui.js';
import { MidiInput } from '../midi.js';
import { midiToName } from '../music.js';

const nm = (m) => midiToName(m, false, true).replace('#', '♯');

function inputChoices(app) {
  const s = app.store.settings, ok = MidiInput.supported;
  const opt = (k, title, desc, dis) => `<button class="choice ${s.input === k ? 'on' : ''}" data-in="${k}" ${dis ? 'disabled' : ''}><span class="radio"></span><span class="grow tl"><b>${title}</b><small>${desc}</small></span></button>`;
  return opt('midi', 'MIDI keyboard <span class="badge rec">Recommended</span>', ok ? 'USB or Bluetooth MIDI. Exact notes, timing, velocity and sustain pedal.' : 'Not available in this browser (iPhone/iPad Safari has no Web MIDI). Use Chrome or Edge on a computer or Android.', !ok)
    + opt('touch', 'On-screen & computer keys', 'Tap the keyboard, or use your computer keys: Z S X D C V… (lower row) and Q 2 W 3 E… (upper row); − / = change octave.')
    + opt('mic', 'Microphone (fallback)', 'For an acoustic piano without MIDI. Less accurate: best for one or two notes at a time, between C3 and C7, in a quiet room.');
}

function monitorHtml() { return `<div class="monitor"><div class="mon-now" data-r="now">Play a key…</div><div class="mon-log" data-r="log"></div><div class="row small muted"><span>Pedal: <b data-r="ped">up</b></span><span data-r="vel"></span></div></div>`; }
function wireMonitor(app, root) {
  const log = [];
  const off = app.input.onAny((e) => {
    if (!root.isConnected) { off(); return; }
    if (e.type === 'on') {
      const name = nm(e.m); log.unshift(`${name}${e.source === 'midi' ? ` · ${Math.round(e.v * 127)}` : ''}`); log.length = Math.min(log.length, 10);
      const now = $('[data-r=now]', root); if (now) now.innerHTML = `<b>${name.replace(/(-?\d+)$/, '<sub>$1</sub>')}</b><small>${e.m < 60 ? 'below' : e.m === 60 ? 'is' : 'above'} middle C · MIDI ${e.m}</small>`;
      const l = $('[data-r=log]', root); if (l) l.innerHTML = log.map((x) => `<span>${x}</span>`).join('');
      const v = $('[data-r=vel]', root); if (v && e.source === 'midi') v.textContent = `Velocity ${Math.round(e.v * 127)} / 127`;
    } else if (e.type === 'pedal') { const p = $('[data-r=ped]', root); if (p) p.textContent = e.down ? 'down' : 'up'; }
    else if (e.type === 'devices') drawDevices(app, root);
  });
  return off;
}
function drawDevices(app, root) {
  const box = $('[data-r=devs]', root); if (!box) return;
  const midi = app.input.midi;
  if (!MidiInput.supported) { box.innerHTML = ''; return; }
  if (!midi?.access) { box.innerHTML = `<button class="btn sm" data-connect>${ico('piano')} Connect MIDI keyboard</button><p class="small muted">Your browser will ask for permission to use MIDI devices.</p>`; return; }
  const sel = app.store.settings.midiDevice || 'all';
  box.innerHTML = midi.devices.length ? `<label class="l">Input device</label><div class="list">${[{ id: 'all', name: 'All connected devices' }, ...midi.devices].map((d) => `<button class="choice sm ${sel === d.id ? 'on' : ''}" data-dev="${esc(d.id)}"><span class="radio"></span><span class="grow tl"><b>${esc(d.name)}</b>${d.manufacturer ? `<small>${esc(d.manufacturer)}${d.state === 'disconnected' ? ' · disconnected' : ''}</small>` : ''}</span></button>`).join('')}</div>`
    : '<p class="small muted">No MIDI devices found. Plug your keyboard in (USB, or pair it over Bluetooth) – it will appear here automatically.</p>';
}

/** Compact sheet used from the player's input chip. */
export function openInputSheet(app, onChange) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal"><h3>Input</h3><div class="list">${inputChoices(app)}</div><div data-r="devs" style="margin-top:12px"></div>${monitorHtml()}<div class="row end" style="margin-top:12px"><button class="btn sm" data-close>Done</button></div></div>`;
  document.body.appendChild(ov);
  const off = wireMonitor(app, ov);
  const refresh = () => { ov.querySelector('.list').innerHTML = inputChoices(app); drawDevices(app, ov); };
  if (app.store.settings.input === 'midi' || app.input.midi) app.input.ensureMidi().then(refresh).catch(() => {});
  drawDevices(app, ov);
  ov.addEventListener('click', async (e) => {
    if (e.target === ov || e.target.closest('[data-close]')) { off(); ov.remove(); onChange?.(); return; }
    const c = e.target.closest('[data-in]'); if (c && !c.disabled) { app.store.set('settings.input', c.dataset.in); app.input.stopMic(); if (c.dataset.in === 'midi') { try { await app.input.ensureMidi(); } catch (x) { toast(x.message); } } refresh(); onChange?.(); return; }
    if (e.target.closest('[data-connect]')) { try { await app.input.ensureMidi(); app.store.set('settings.input', 'midi'); refresh(); onChange?.(); } catch (x) { toast(x.message); } return; }
    const d = e.target.closest('[data-dev]'); if (d) { app.input.selectMidiDevice(d.dataset.dev); refresh(); }
  });
}

export function renderDevices(el, app) {
  const s = app.store.settings;
  el.innerHTML = `<header class="head"><div class="row"><button class="iconbtn" data-go="profile" aria-label="Back">${ico('back')}</button><div><div class="eyebrow">Profile</div><h1>Connected devices</h1></div></div></header>
    <section class="block"><div class="block-h">${ico('piano')} How do you play?</div><div class="list" data-r="choices">${inputChoices(app)}</div><div data-r="devs" style="margin-top:14px"></div></section>
    <section class="block"><div class="block-h">${ico('eye')} Live input</div><p class="small muted">Press keys to check your setup: note name, octave and velocity appear here instantly.</p>${monitorHtml()}</section>
    <section class="block" data-r="micbox" style="${s.input === 'mic' ? '' : 'display:none'}"><div class="block-h">${ico('mic')} Microphone</div>
      <label class="l">Sensitivity</label><input type="range" min="0" max="100" value="${Math.round(s.sensitivity * 100)}" data-rg="sensitivity">
      <label class="l">Timing offset <span data-r="latv">${Math.round((s.latency || 0) * 1000)} ms</span></label><input type="range" min="0" max="300" step="10" value="${Math.round((s.latency || 0) * 1000)}" data-rg="latency">
      <div class="row"><button class="btn sm ghost" data-calib>${ico('mic')} Calibrate</button><div class="meter grow"><i data-r="lvl"></i></div></div><p class="small muted" data-r="calmsg">Calibrate in a quiet moment, then play a key – the bar should jump.</p></section>
    <section class="block"><div class="block-h">${ico('info')} Tips</div><ul class="points small"><li>Web MIDI works in Chrome, Edge and Opera (desktop and Android). Safari on iPhone and iPad does not support it.</li><li>PianoPlay uses the MIDI timestamp of every key, so timing analysis is accurate to a few milliseconds.</li><li>The sustain pedal (CC 64) is read and checked in pedalling exercises.</li><li>If your keyboard has its own speakers, turn off “Piano sound for my keys” in Settings.</li></ul></section>`;
  const off = wireMonitor(app, el);
  const refresh = () => { $('[data-r=choices]', el).innerHTML = inputChoices(app); drawDevices(app, el); $('[data-r=micbox]', el).style.display = app.store.settings.input === 'mic' ? '' : 'none'; };
  if (MidiInput.supported && (s.input === 'midi' || app.input.midi)) app.input.ensureMidi().then(refresh).catch(() => {});
  drawDevices(app, el);
  // free play sound + input target while on this page so keys are heard
  app.input.attach({ mode: 'free', press: (m, v, src) => { if (src !== 'mic' && app.store.settings.sound) app.audio.play(m, 0.6, v); }, release() {} });
  el.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-in]'); if (c && !c.disabled) { app.store.set('settings.input', c.dataset.in); app.input.stopMic(); if (c.dataset.in === 'midi') { try { await app.input.ensureMidi(); } catch (x) { toast(x.message); } } if (c.dataset.in === 'mic') await app.input.enable(); refresh(); return; }
    if (e.target.closest('[data-connect]')) { try { await app.input.ensureMidi(); app.store.set('settings.input', 'midi'); refresh(); } catch (x) { toast(x.message); } return; }
    const d = e.target.closest('[data-dev]'); if (d) { app.input.selectMidiDevice(d.dataset.dev); refresh(); return; }
    if (e.target.closest('[data-calib]')) {
      const msg = $('[data-r=calmsg]', el); msg.textContent = 'Listening… stay quiet for a moment.';
      try { await app.input.enable(); if (!app.input.mic?.running) return; app.input.onLevel = (v) => { const b = $('[data-r=lvl]', el); if (b) b.style.width = Math.min(100, v * 900) + '%'; }; const n = await app.input.mic.calibrate(1500); msg.textContent = n > 4 ? 'Quite a lot of background noise – try a quieter spot or lower sensitivity.' : 'Calibrated. Now play a key – the bar should jump.'; app.input.apply(); } catch (x) { msg.textContent = 'Could not use the microphone: ' + x.message; }
    }
  });
  $$('[data-rg]', el).forEach((r) => r.addEventListener('input', () => { if (r.dataset.rg === 'latency') { app.store.data.settings.latency = +r.value / 1000; $('[data-r=latv]', el).textContent = r.value + ' ms'; } else app.store.data.settings.sensitivity = +r.value / 100; app.store.save(); app.input.apply(); }));
  window.addEventListener('hashchange', () => { off(); app.input.detach(); app.input.onLevel = null; }, { once: true });
}
