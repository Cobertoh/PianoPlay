// PianoPlay - colour themes for the stage. Every piece gets its own palette (chosen from the piece
// so it stays the same each time, or picked by the player), and each hand has its own colours
// within it. Notes shift from `far` to `near` as they fall, and burn toward `hot` while they sound.
// Colours are [r, g, b].
export const THEMES = {
  ember:    { name: 'Ember',    R: { far: [255, 206, 96], near: [255, 128, 34], hot: [255, 84, 40] },   L: { far: [255, 176, 70], near: [244, 92, 30], hot: [226, 48, 36] },   line: [255, 104, 44], spark: [255, 206, 120] },
  ocean:    { name: 'Ocean',    R: { far: [150, 206, 255], near: [64, 150, 255], hot: [130, 196, 255] }, L: { far: [110, 140, 255], near: [46, 86, 236], hot: [86, 124, 255] }, line: [80, 140, 255], spark: [170, 210, 255] },
  aurora:   { name: 'Aurora',   R: { far: [150, 255, 200], near: [30, 220, 150], hot: [110, 255, 190] }, L: { far: [110, 230, 255], near: [20, 176, 206], hot: [80, 220, 240] },  line: [40, 216, 170], spark: [170, 255, 220] },
  amethyst: { name: 'Amethyst', R: { far: [240, 160, 255], near: [200, 80, 255], hot: [230, 130, 255] }, L: { far: [170, 136, 255], near: [112, 64, 240], hot: [150, 104, 255] }, line: [176, 90, 255], spark: [232, 190, 255] },
  crimson:  { name: 'Crimson',  R: { far: [255, 150, 140], near: [255, 60, 76], hot: [255, 104, 96] },  L: { far: [255, 120, 90], near: [206, 28, 48], hot: [240, 70, 70] },    line: [255, 50, 64], spark: [255, 180, 160] },
  gold:     { name: 'Gold',     R: { far: [255, 226, 130], near: [255, 176, 40], hot: [255, 214, 110] }, L: { far: [255, 200, 100], near: [222, 140, 30], hot: [250, 176, 70] },  line: [255, 186, 70], spark: [255, 232, 170] },
  frost:    { name: 'Frost',    R: { far: [220, 244, 255], near: [130, 214, 255], hot: [200, 238, 255] }, L: { far: [170, 200, 236], near: [90, 150, 214], hot: [150, 190, 236] }, line: [170, 224, 255], spark: [235, 248, 255] },
};
export const THEME_KEYS = Object.keys(THEMES);

// pieces whose character suggests a palette (by id, title or composer keywords)
const HINTS = [
  [/liebestraum|nocturne|clair|moonlight|gymnop|traumerei|reverie|romance/i, 'amethyst'],
  [/fur elise|für elise|turkish|alla turca|minuet|mozart|canon|bach|prelude in c/i, 'gold'],
  [/fantaisie|revolution|winter wind|la campanella|tempest|storm|appassionata|hungarian/i, 'crimson'],
  [/water|ocean|barcarolle|jeux d|ondine|river|rain/i, 'ocean'],
  [/snow|winter|christmas|frost|ice/i, 'frost'],
  [/spring|forest|aurora|morning|pastoral/i, 'aurora'],
];
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/** the palette for a piece: the player's choice, a hint from the piece, or a stable pick by id */
export function themeFor(song, choice = 'auto') {
  if (choice && choice !== 'auto' && THEMES[choice]) return choice;
  const text = `${song?.id || ''} ${song?.title || ''} ${song?.composer || ''}`;
  for (const [re, k] of HINTS) if (re.test(text)) return k;
  return THEME_KEYS[hash(song?.id || song?.title || 'x') % THEME_KEYS.length];
}

export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const csv = (c) => `${c[0] | 0},${c[1] | 0},${c[2] | 0}`;
