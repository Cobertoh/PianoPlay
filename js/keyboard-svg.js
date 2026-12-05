// PianoPlay - static keyboard diagrams for lessons and drills (SVG, theme-aware via CSS classes).
import { isBlack, midiToName, nameToMidi } from './music.js';

const BLACK_OFF = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 };

/**
 * opts: {lo, hi, marks: Map|obj midi -> {finger, hand:'L'|'R', label, order}, labels (names on marked keys), allLabels}
 * Keys carry data-m so a click can play them.
 */
export function keyboardSvg({ lo = 60, hi = 72, marks = {}, labels = false, allLabels = false, maxW = 720 } = {}) {
  const M = marks instanceof Map ? marks : new Map(Object.entries(marks).map(([k, v]) => [+k, v]));
  while (isBlack(lo)) lo--; while (isBlack(hi)) hi++;
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const W = Math.max(8, Math.min(26, maxW / whites.length)), H = Math.min(110, W * 4.4), bw = W * 0.6, bh = H * 0.62;
  const x = new Map(); whites.forEach((m, i) => x.set(m, i * W));
  const parts = [];
  for (const m of whites) {
    const k = M.get(m);
    parts.push(`<g class="kw${k ? ' on ' + (k.hand === 'L' ? 'l' : 'r') : ''}" data-m="${m}"><rect x="${x.get(m) + 0.5}" y="0.5" width="${W - 1}" height="${H}" rx="3"/>`);
    if (k?.finger) parts.push(`<circle cx="${x.get(m) + W / 2}" cy="${H - W * 0.62}" r="${W * 0.36}" class="fdot"/><text x="${x.get(m) + W / 2}" y="${H - W * 0.62 + W * 0.15}" class="fnum" font-size="${W * 0.44}">${k.finger}</text>`);
    const lab = k?.label ?? ((labels && k) || allLabels || m % 12 === 0 ? midiToName(m, false, m % 12 === 0 && !k) : '');
    if (lab && W >= 13) parts.push(`<text x="${x.get(m) + W / 2}" y="${H - (k?.finger ? W * 1.25 : W * 0.32)}" class="klab" font-size="${Math.min(10, W * 0.42)}">${lab}</text>`);
    parts.push('</g>');
  }
  for (let m = lo; m <= hi; m++) {
    if (!isBlack(m)) continue;
    const left = x.get(m - 1); if (left == null) continue;
    const bx = left + W - bw / 2 + (BLACK_OFF[m % 12] || 0) * W;
    const k = M.get(m);
    parts.push(`<g class="kb${k ? ' on ' + (k.hand === 'L' ? 'l' : 'r') : ''}" data-m="${m}"><rect x="${bx}" y="0" width="${bw}" height="${bh}" rx="2"/>`);
    if (k?.finger) parts.push(`<text x="${bx + bw / 2}" y="${bh - 6}" class="fnum b" font-size="${W * 0.42}">${k.finger}</text>`);
    else if (k && labels && W >= 16) parts.push(`<text x="${bx + bw / 2}" y="${bh - 6}" class="klab b" font-size="${W * 0.34}">${(k.label ?? midiToName(m, true, false)).replace('b', '♭')}</text>`);
    parts.push('</g>');
  }
  const width = whites.length * W;
  return `<svg class="kbd-svg" viewBox="0 0 ${width} ${H + 2}" width="${width}" height="${H + 2}" role="img" aria-label="Keyboard diagram">${parts.join('')}</svg>`;
}

/** Diagram for a lesson demo spec {keys:[names], fingers:[...], range:[lo,hi], labels} */
export function demoSvg(demo, maxW) {
  const ms = demo.keys.map((k) => (typeof k === 'number' ? k : nameToMidi(k)));
  const marks = new Map();
  ms.forEach((m, i) => { if (!marks.has(m)) marks.set(m, { finger: demo.fingers?.[i], hand: m < 60 && !demo.fingers ? 'L' : (demo.hand || (m < 60 ? 'L' : 'R')), label: demo.labels ? midiToName(m, false, demo.range ? true : false) : undefined }); });
  let lo, hi;
  if (demo.range) { lo = nameToMidi(demo.range[0]); hi = nameToMidi(demo.range[1]); }
  else { lo = Math.min(...ms) - 2; hi = Math.max(...ms) + 2; if (hi - lo < 14) { const c = (lo + hi) / 2; lo = Math.round(c - 7); hi = Math.round(c + 7); } }
  return keyboardSvg({ lo, hi, marks, labels: !!demo.labels, maxW });
}
