// PianoPlay - MusicXML import (score-partwise, .musicxml/.xml and compressed .mxl).
// Reads pitches, durations, chords, rests, ties, voices (backup/forward), staves (→ hands),
// time/key signatures, tempo and fingering. Dependency-free so it also runs under Node for tests.
import { barLength, estimateDifficulty } from './music.js';

// ---------------------------------------------------------------- tiny XML parser
export function parseXml(src) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] != null) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs = {}; const ar = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a;
      while ((a = ar.exec(m[4] || ''))) attrs[a[1]] = decode(a[2] ?? a[3]);
      const el = { name: m[3], attrs, children: [], text: '' };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6]) top.text += decode(m[6]);
  }
  return root;
}
const decode = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e] ?? (e[1] === 'x' || e[1] === 'X' ? String.fromCodePoint(parseInt(e.slice(2), 16)) : String.fromCodePoint(+e.slice(1))));
const kids = (el, name) => el.children.filter((c) => c.name === name);
const kid = (el, name) => el?.children.find((c) => c.name === name);
const txt = (el, name) => { const k = kid(el, name); return k ? k.text.trim() : null; };
const find = (el, name) => { if (!el) return null; for (const c of el.children) { if (c.name === name) return c; const f = find(c, name); if (f) return f; } return null; };

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const FIFTHS_MAJ = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#' };
const FIFTHS_MIN = { '-7': 'Abm', '-6': 'Ebm', '-5': 'Bbm', '-4': 'Fm', '-3': 'Cm', '-2': 'Gm', '-1': 'Dm', 0: 'Am', 1: 'Em', 2: 'Bm', 3: 'F#m', 4: 'C#m', 5: 'G#m', 6: 'D#m', 7: 'A#m' };

/** MusicXML text -> PianoPlay song */
export function musicXmlToSong(xmlText, fallbackTitle = 'Imported score') {
  const doc = parseXml(xmlText);
  const score = find(doc, 'score-partwise');
  if (!score) { if (find(doc, 'score-timewise')) throw new Error('Timewise MusicXML is not supported – export as "partwise" (the default in MuseScore).'); throw new Error('Not a MusicXML score'); }
  const title = txt(find(score, 'work') || {}, 'work-title') || txt(score, 'movement-title') || fallbackTitle;
  const composer = (kids(find(score, 'identification') || { children: [] }, 'creator').find((c) => c.attrs.type === 'composer')?.text || '').trim();
  const parts = kids(score, 'part');
  if (!parts.length) throw new Error('This score has no parts');
  const notes = []; const tempoMap = []; let ts = null, key = null;
  parts.forEach((part, pi) => {
    let divisions = 1, pos = 0, measureStart = 0, lastStart = 0, staves = 1;
    const ties = new Map();          // pitch:staff -> note being extended
    for (const meas of kids(part, 'measure')) {
      pos = measureStart; let measureLen = 0;
      for (const el of meas.children) {
        if (el.name === 'attributes') {
          const dv = txt(el, 'divisions'); if (dv) divisions = +dv || 1;
          const st = txt(el, 'staves'); if (st) staves = +st;
          const time = kid(el, 'time'); if (time && !ts) ts = [+txt(time, 'beats') || 4, +txt(time, 'beat-type') || 4];
          const k = kid(el, 'key'); if (k && !key) { const f = txt(k, 'fifths') || '0'; key = (txt(k, 'mode') === 'minor' ? FIFTHS_MIN : FIFTHS_MAJ)[+f] || 'C'; }
        } else if (el.name === 'direction' || el.name === 'sound') {
          const snd = el.name === 'sound' ? el : find(el, 'sound');
          const tp = snd?.attrs.tempo; if (tp && pi === 0) tempoMap.push({ beat: pos / divisions, bpm: +tp });
        } else if (el.name === 'backup') { pos -= +txt(el, 'duration') || 0; }
        else if (el.name === 'forward') { pos += +txt(el, 'duration') || 0; measureLen = Math.max(measureLen, pos - measureStart); }
        else if (el.name === 'note') {
          if (kid(el, 'grace')) continue;                 // grace notes have no duration; skipped
          const dur = +txt(el, 'duration') || 0;
          const isChord = !!kid(el, 'chord');
          const start = isChord ? lastStart : pos;
          if (!isChord) { lastStart = pos; pos += dur; }
          measureLen = Math.max(measureLen, pos - measureStart);
          const p = kid(el, 'pitch');
          if (!p || kid(el, 'rest')) continue;
          const m = 12 * (+txt(p, 'octave') + 1) + STEP[txt(p, 'step')] + (+(txt(p, 'alter') || 0));
          const staff = +(txt(el, 'staff') || 1);
          const hand = parts.length > 1 ? (pi === 0 ? 'R' : 'L') : staves > 1 ? (staff >= 2 ? 'L' : 'R') : (m < 60 ? 'L' : 'R');
          const tieTypes = kids(el, 'tie').map((t) => t.attrs.type);
          const k2 = m + ':' + staff + ':' + pi;
          const fing = find(el, 'fingering');
          if (tieTypes.includes('stop') && ties.has(k2)) {
            const prev = ties.get(k2); prev.d += dur / divisions;
            if (!tieTypes.includes('start')) ties.delete(k2);
            continue;
          }
          const n = { t: start / divisions, d: Math.max(dur / divisions, 0.0625), m, h: hand };
          if (fing && /^\d$/.test(fing.text.trim())) n.f = +fing.text.trim();
          if (find(el, 'staccato')) n.st = 1;
          notes.push(n);
          if (tieTypes.includes('start')) ties.set(k2, n);
        }
      }
      measureStart += measureLen || (ts ? barLength(ts) * divisions : 4 * divisions);
    }
  });
  if (!notes.length) throw new Error('No notes found in this score');
  notes.sort((a, b) => a.t - b.t || a.m - b.m);
  notes.forEach((n, i) => (n.id = i));
  ts = ts || [4, 4];
  const len = Math.max(...notes.map((n) => n.t + n.d));
  const tm = tempoMap.sort((a, b) => a.beat - b.beat).filter((x, i, a) => !i || Math.abs(x.bpm - a[i - 1].bpm) > 0.5);
  const tempo = Math.round(tm[0]?.bpm || 90);
  if (tm.length && tm[0].beat > 0) tm.unshift({ beat: 0, bpm: tempo });
  const song = { id: 'xml-' + Date.now(), title, composer: composer || 'Imported score', tempo, tempoMap: tm.length > 1 ? tm : undefined, ts, key: key || 'C', notes, length: len, bars: Math.ceil(len / barLength(ts) - 1e-6), custom: true, source: 'musicxml', exact: true, warnings: [] };
  song.est = estimateDifficulty(song); song.level = song.est.label;
  return song;
}

// ---------------------------------------------------------------- .mxl (zip) support
export async function unzipMusicXml(buffer) {
  const d = new DataView(buffer), u8 = new Uint8Array(buffer);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (d.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a valid .mxl file');
  const count = d.getUint16(eocd + 10, true); let p = d.getUint32(eocd + 16, true);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true), nlen = d.getUint16(p + 28, true), xlen = d.getUint16(p + 30, true), clen = d.getUint16(p + 32, true), off = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    files.set(name, { method, csize, off });
    p += 46 + nlen + xlen + clen;
  }
  const read = async (name) => {
    const f = files.get(name); if (!f) return null;
    const lnl = d.getUint16(f.off + 26, true), lxl = d.getUint16(f.off + 28, true);
    const data = u8.subarray(f.off + 30 + lnl + lxl, f.off + 30 + lnl + lxl + f.csize);
    if (f.method === 0) return new TextDecoder().decode(data);
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed .mxl files – export uncompressed .musicxml instead.');
    const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return new TextDecoder().decode(out);
  };
  const container = await read('META-INF/container.xml');
  let rootPath = container && find(parseXml(container), 'rootfile')?.attrs['full-path'];
  if (!rootPath) rootPath = [...files.keys()].find((n) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith('META-INF'));
  const xml = rootPath && await read(rootPath);
  if (!xml) throw new Error('No score found inside the .mxl file');
  return xml;
}

/** File (ArrayBuffer + name) of any supported score type -> song */
export async function scoreFileToSong(buffer, name = 'score') {
  const { midiToSong } = await import('./midi.js');
  const base = name.replace(/\.[^.]+$/, '');
  if (/\.mxl$/i.test(name)) return musicXmlToSong(await unzipMusicXml(buffer), base);
  if (/\.(musicxml|xml)$/i.test(name)) return musicXmlToSong(new TextDecoder().decode(buffer), base);
  return midiToSong(buffer, base);
}
