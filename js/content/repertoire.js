// PianoPlay - repertoire metadata: four-tier difficulty, period, genre, techniques (skills) and
// prerequisite lessons for the pieces in the library, plus catalog entries for requested pieces
// whose scores are not bundled yet (attach a MIDI/MusicXML file in the app, or drop one into
// library/ with "catalog": "<id>" in library/index.json – see library/README.md).
export const TIERS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

const COMPOSERS = {
  Bach: 'Johann Sebastian Bach', Beethoven: 'Ludwig van Beethoven', Brahms: 'Johannes Brahms', 'Burgmüller': 'Friedrich Burgmüller', Chopin: 'Frédéric Chopin',
  Debussy: 'Claude Debussy', Grieg: 'Edvard Grieg', Joplin: 'Scott Joplin', Liszt: 'Franz Liszt', Mozart: 'Wolfgang Amadeus Mozart', Rachmaninoff: 'Sergei Rachmaninoff',
  Satie: 'Erik Satie', Schubert: 'Franz Schubert', 'Strauss Jr.': 'Johann Strauss II', Tchaikovsky: 'Pyotr Ilyich Tchaikovsky', Clementi: 'Muzio Clementi', Petzold: 'Christian Petzold',
};
export const composerFull = (c = '') => COMPOSERS[c] || COMPOSERS[c.split(' ').slice(-1)[0]] || c;

// id -> [tier, genre, techniques[], prerequisite lessons[]]
const META = {
  // built-in teaching arrangements
  'mary-lamb': ['Beginner', 'Folk', ['five-finger'], ['first-notes']],
  'ode-to-joy': ['Beginner', 'Classical theme', ['five-finger', 'hands-together'], ['sheet-music']],
  'twinkle-mozart': ['Beginner', 'Classical theme', ['hands-together'], ['hi-simultaneous']],
  'jingle-bells': ['Beginner', 'Holiday', ['hands-together'], ['hi-simultaneous']],
  'happy-birthday': ['Beginner', 'Folk', ['time-signatures'], ['time-signatures']],
  'frere-jacques': ['Beginner', 'Folk', ['five-finger'], ['first-notes']],
  'silent-night': ['Beginner', 'Holiday', ['time-signatures', 'hands-together'], ['time-signatures']],
  'surprise-symphony': ['Beginner', 'Classical theme', ['hands-together'], ['hi-simultaneous']],
  'beethoven-5': ['Beginner', 'Classical theme', ['octave-concept'], ['kb-octaves']],
  'minuet-g': ['Beginner', 'Minuet', ['hand-independence', 'time-signatures'], ['hi-hold']],
  'canon-d': ['Beginner', 'Baroque', ['hands-together', 'progressions'], ['th-progressions']],
  'greensleeves': ['Intermediate', 'Folk', ['scales-minor', 'time-signatures'], ['sc-natural']],
  'fur-elise': ['Intermediate', 'Bagatelle', ['broken-chords', 'hand-independence'], ['th-broken']],
  'moonlight-1': ['Intermediate', 'Sonata', ['broken-chords', 'voicing'], ['th-broken']],
  'alla-turca': ['Intermediate', 'Sonata', ['evenness', 'scales-minor'], ['sc-natural']],
  'prelude-c': ['Intermediate', 'Prelude', ['broken-chords', 'evenness'], ['th-broken']],
  'cello-prelude': ['Intermediate', 'Prelude', ['broken-chords', 'evenness'], ['th-broken']],
  'mountain-king': ['Intermediate', 'Orchestral theme', ['scales-minor', 'evenness'], ['sc-natural']],
  // full scores (Mutopia)
  'lib-40': ['Intermediate', 'Invention', ['hand-independence', 'finger-independence', 'evenness'], ['hi-sixteenths', 'fi-even']],
  'lib-59': ['Intermediate', 'Invention', ['hand-independence', 'broken-chords', 'scales-minor'], ['hi-sixteenths', 'th-broken']],
  'lib-61': ['Intermediate', 'Invention', ['hand-independence', 'evenness'], ['hi-sixteenths']],
  'lib-550': ['Advanced', 'Prelude', ['evenness', 'hand-independence', 'finger-independence'], ['hi-sixteenths', 'fi-accuracy']],
  'lib-5': ['Intermediate', 'Prelude', ['broken-chords', 'evenness', 'hand-independence'], ['th-broken', 'hi-hold']],
  'lib-931': ['Intermediate', 'Bagatelle', ['broken-chords', 'hand-independence', 'pedaling'], ['th-broken', 'hi-lh-patterns']],
  'lib-276': ['Intermediate', 'Sonata', ['broken-chords', 'voicing', 'pedaling', 'polyrhythm'], ['th-broken', 'adv-voicing']],
  'lib-299': ['Advanced', 'Sonata', ['octaves', 'scales-minor', 'repeated-notes', 'dynamics'], ['adv-octaves', 'adv-repeated', 'sc-harmonic']],
  'lib-295': ['Intermediate', 'Sonata', ['voicing', 'melody-accompaniment', 'pedaling'], ['adv-voicing', 'hi-melody']],
  'lib-1037': ['Beginner', 'Lullaby', ['melody-accompaniment'], ['hi-melody']],
  'lib-794': ['Intermediate', 'Waltz', ['lh-accompaniment', 'voicing'], ['hi-lh-patterns']],
  'lib-2164': ['Beginner', 'Waltz', ['lh-accompaniment'], ['hi-lh-patterns']],
  'lib-224': ['Beginner', 'Étude', ['melody-accompaniment', 'phrasing'], ['hi-melody']],
  'lib-203': ['Beginner', 'Étude', ['evenness', 'finger-independence', 'articulation'], ['fi-coordination']],
  'lib-1959': ['Expert', 'Ballade', ['octaves', 'arpeggios-wide', 'large-leaps', 'expression', 'pedaling', 'scales-two-octave'], ['adv-wide-arps', 'adv-octaves', 'adv-expressive']],
  'lib-422': ['Expert', 'Ballade', ['polyrhythm', 'arpeggios-wide', 'voicing', 'expression', 'pedaling'], ['hi-polyrhythm', 'adv-wide-arps', 'adv-expressive']],
  'lib-489': ['Expert', 'Étude', ['arpeggios-wide', 'voicing', 'pedaling'], ['adv-wide-arps', 'adv-voicing']],
  'lib-926': ['Expert', 'Étude', ['evenness', 'large-leaps', 'scales-major'], ['sc-all', 'adv-leaps']],
  'lib-508': ['Expert', 'Étude', ['scales-chromatic', 'finger-independence', 'evenness'], ['sc-fingering', 'fi-independence']],
  'lib-914': ['Expert', 'Étude', ['arpeggios-wide', 'large-leaps', 'evenness'], ['adv-wide-arps', 'adv-leaps']],
  'lib-743': ['Expert', 'Étude', ['arpeggios-wide', 'octaves', 'scales-minor', 'large-leaps'], ['adv-wide-arps', 'adv-octaves', 'sc-harmonic']],
  'lib-484': ['Advanced', 'Étude', ['arpeggios-wide', 'voicing', 'melody-accompaniment'], ['adv-wide-arps', 'adv-voicing']],
  'lib-1693': ['Expert', 'Impromptu', ['polyrhythm', 'arpeggios-wide', 'scales-chromatic', 'pedaling'], ['hi-polyrhythm', 'adv-wide-arps']],
  'lib-1687': ['Intermediate', 'Mazurka', ['lh-accompaniment', 'phrasing', 'grace-notes'], ['hi-lh-patterns', 'adv-grace']],
  'lib-1682': ['Intermediate', 'Mazurka', ['lh-accompaniment', 'phrasing'], ['hi-lh-patterns', 'adv-phrasing']],
  'lib-483': ['Advanced', 'Waltz', ['evenness', 'lh-accompaniment', 'large-leaps', 'trills'], ['hi-lh-patterns', 'adv-leaps', 'adv-trills']],
  'lib-1955': ['Advanced', 'Nocturne', ['arpeggios-wide', 'voicing', 'ornaments', 'pedaling'], ['adv-wide-arps', 'adv-grace']],
  'lib-582': ['Advanced', 'Nocturne', ['polyrhythm', 'arpeggios-wide', 'expression'], ['hi-polyrhythm', 'adv-wide-arps']],
  'lib-486': ['Advanced', 'Nocturne', ['arpeggios-wide', 'voicing', 'expression', 'pedaling'], ['adv-wide-arps', 'adv-voicing']],
  'lib-509': ['Intermediate', 'Nocturne', ['polyrhythm', 'arpeggios-wide', 'pedaling'], ['hi-polyrhythm', 'adv-wide-arps']],
  'lib-1590': ['Advanced', 'Nocturne', ['arpeggios-wide', 'ornaments', 'voicing', 'pedaling', 'large-leaps'], ['adv-wide-arps', 'adv-grace', 'adv-leaps']],
  'lib-470': ['Beginner', 'Prelude', ['voicing', 'pedaling'], ['adv-pedal']],
  'lib-2190': ['Advanced', 'Prelude', ['voicing', 'lh-accompaniment', 'expression'], ['adv-voicing']],
  'lib-469': ['Intermediate', 'Prelude', ['voicing', 'melody-accompaniment', 'pedaling'], ['adv-voicing']],
  'lib-472': ['Intermediate', 'Prelude', ['dynamics', 'voicing', 'inversions'], ['adv-dynamics', 'th-inversions']],
  'lib-2160': ['Advanced', 'Prelude', ['arpeggios-wide', 'evenness'], ['adv-wide-arps']],
  'lib-2221': ['Expert', 'Prelude', ['arpeggios-wide', 'scales-chromatic', 'octaves', 'large-leaps'], ['adv-wide-arps', 'adv-octaves']],
  'lib-471': ['Advanced', 'Prelude', ['repeated-notes', 'voicing', 'pedaling', 'dynamics'], ['adv-repeated', 'adv-voicing']],
  'lib-2168': ['Intermediate', 'Prelude', ['voicing', 'polyrhythm', 'octaves'], ['adv-voicing', 'adv-octaves']],
  'lib-468': ['Intermediate', 'Prelude', ['lh-accompaniment', 'voicing', 'expression', 'pedaling'], ['adv-voicing', 'adv-pedal']],
  'lib-2159': ['Advanced', 'Prelude', ['evenness', 'finger-independence', 'scales-major'], ['fi-accuracy']],
  'lib-511': ['Advanced', 'Waltz', ['lh-accompaniment', 'ornaments', 'phrasing'], ['hi-lh-patterns', 'adv-grace']],
  'lib-1777': ['Advanced', 'Arabesque', ['polyrhythm', 'arpeggios-wide', 'pedaling'], ['hi-polyrhythm', 'adv-wide-arps']],
  'lib-1778': ['Advanced', 'Impressionist', ['voicing', 'arpeggios-wide', 'pedaling', 'polyrhythm'], ['adv-voicing', 'adv-wide-arps', 'hi-polyrhythm']],
  'lib-781': ['Advanced', 'Lyric piece', ['octaves', 'large-leaps', 'dynamics'], ['adv-octaves', 'adv-leaps']],
  'lib-23': ['Advanced', 'Ragtime', ['large-leaps', 'octaves', 'hand-independence'], ['adv-leaps', 'adv-octaves']],
  'lib-263': ['Intermediate', 'Ragtime', ['large-leaps', 'hand-independence'], ['adv-leaps', 'hi-lh-patterns']],
  'lib-1647': ['Advanced', 'Consolation', ['voicing', 'arpeggios-wide', 'pedaling'], ['adv-voicing', 'adv-wide-arps']],
  'lib-2034': ['Advanced', 'Fantasia', ['arpeggios', 'scales-minor', 'expression'], ['adv-arpeggios', 'sc-harmonic']],
  'lib-446': ['Intermediate', 'March', ['inversions', 'dynamics'], ['th-inversions']],
  'lib-239': ['Intermediate', 'Gigue', ['hand-independence', 'evenness'], ['hi-sixteenths']],
  'lib-1770': ['Beginner', 'Minuet', ['hands-together', 'time-signatures'], ['hi-hold']],
  'lib-998': ['Intermediate', 'Sonata', ['alberti', 'scales-major', 'trills'], ['hi-melody', 'sc-c']],
  'lib-1007': ['Intermediate', 'Sonata', ['alberti', 'melody-accompaniment', 'phrasing'], ['hi-melody']],
  'lib-1027': ['Advanced', 'Sonata', ['evenness', 'hand-independence'], ['hi-sixteenths', 'fi-accuracy']],
  'lib-1379': ['Advanced', 'Sonata', ['scales-major', 'arpeggios', 'trills'], ['sc-two-octave', 'adv-arpeggios', 'adv-trills']],
  'lib-356': ['Advanced', 'Sonata', ['arpeggios', 'octaves', 'scales-minor'], ['adv-arpeggios', 'adv-octaves']],
  'lib-614': ['Intermediate', 'Sonata', ['voicing', 'phrasing'], ['adv-phrasing']],
  'lib-108': ['Advanced', 'Sonata', ['evenness', 'octaves', 'grace-notes', 'broken-chords'], ['adv-octaves', 'adv-grace']],
  'lib-2033': ['Advanced', 'Prelude', ['octaves', 'large-leaps', 'dynamics'], ['adv-octaves', 'adv-leaps']],
  'lib-1958': ['Advanced', 'Prelude', ['polyrhythm', 'hand-independence', 'voicing'], ['hi-polyrhythm']],
  'lib-2035': ['Intermediate', 'Impressionist', ['voicing', 'phrasing', 'pedaling'], ['adv-phrasing']],
  'lib-37': ['Beginner', 'Impressionist', ['lh-accompaniment', 'phrasing', 'pedaling', 'large-leaps'], ['adv-phrasing']],
  'lib-38': ['Beginner', 'Impressionist', ['lh-accompaniment', 'phrasing', 'pedaling'], ['adv-phrasing']],
  'lib-39': ['Beginner', 'Impressionist', ['lh-accompaniment', 'phrasing', 'pedaling'], ['adv-phrasing']],
  'lib-1054': ['Intermediate', 'Song transcription', ['arpeggios-wide', 'voicing', 'pedaling'], ['adv-voicing']],
  'lib-1192': ['Advanced', 'Impromptu', ['voicing', 'repeated-notes', 'dynamics'], ['adv-voicing', 'adv-repeated']],
  'lib-1551': ['Advanced', 'Impromptu', ['evenness', 'scales-major', 'lh-accompaniment'], ['fi-accuracy', 'hi-lh-patterns']],
  'lib-1193': ['Advanced', 'Impromptu', ['polyrhythm', 'voicing', 'arpeggios-wide'], ['hi-polyrhythm', 'adv-voicing']],
  'lib-519': ['Intermediate', 'Waltz', ['lh-accompaniment'], ['hi-lh-patterns']],
  'lib-2032': ['Beginner', 'Character piece', ['hands-together', 'voicing'], ['hi-melody']],
  'lib-896': ['Intermediate', 'Dance', ['evenness', 'scales-major'], ['fi-even']],
  'lib-803': ['Advanced', 'Character piece', ['evenness', 'large-leaps', 'scales-major'], ['adv-leaps']],
  'lib-1171': ['Intermediate', 'Character piece', ['voicing', 'phrasing', 'ornaments'], ['adv-phrasing']],
};

// Requested repertoire that is not bundled yet. Each becomes playable as soon as a score is attached.
export const CATALOG = [
  { id: 'cat-liebestraum-3', title: 'Liebestraum No. 3 in A♭, S. 541', composer: 'Liszt', era: 'Romantic', tier: 'Expert', genre: 'Nocturne', techniques: ['arpeggios-wide', 'inversions', 'scales-major', 'large-leaps', 'polyrhythm', 'voicing', 'expression', 'pedaling'], prereq: ['adv-wide-arps', 'th-inversions', 'sc-all', 'adv-leaps', 'hi-polyrhythm', 'adv-voicing', 'adv-pedal', 'adv-expressive'], desc: 'A singing melody passed between the hands over sweeping arpeggios, with two famous cadenzas.' },
  { id: 'cat-la-campanella', title: 'La Campanella (Grandes études de Paganini No. 3)', composer: 'Liszt', era: 'Romantic', tier: 'Expert', genre: 'Étude', techniques: ['large-leaps', 'repeated-notes', 'trills', 'octaves'], prereq: ['adv-leaps', 'adv-repeated', 'adv-trills', 'adv-octaves'], desc: 'Right-hand leaps of over two octaves, repeated notes and trills.' },
  { id: 'cat-un-sospiro', title: 'Un sospiro (Trois études de concert No. 3)', composer: 'Liszt', era: 'Romantic', tier: 'Expert', genre: 'Étude', techniques: ['arpeggios-wide', 'voicing', 'pedaling', 'hand-independence'], prereq: ['adv-wide-arps', 'adv-voicing', 'adv-pedal'], desc: 'Arpeggios shared between crossing hands with the melody picked out by alternate thumbs.' },
  { id: 'cat-chopin-waltz-64-2', title: 'Waltz in C♯ minor, Op. 64 No. 2', composer: 'Chopin', era: 'Romantic', tier: 'Advanced', genre: 'Waltz', techniques: ['lh-accompaniment', 'evenness', 'phrasing', 'large-leaps'], prereq: ['hi-lh-patterns', 'adv-leaps', 'adv-phrasing'], desc: 'Waltz bass under a lyrical melody and a fast, light middle section.' },
  { id: 'cat-chopin-waltz-69-1', title: 'Waltz in A♭, Op. 69 No. 1 ("L\'adieu")', composer: 'Chopin', era: 'Romantic', tier: 'Advanced', genre: 'Waltz', techniques: ['lh-accompaniment', 'ornaments', 'expression'], prereq: ['hi-lh-patterns', 'adv-grace', 'adv-expressive'], desc: 'A tender farewell waltz with ornamented melody and rubato.' },
  { id: 'cat-clementi-36-1', title: 'Sonatina in C, Op. 36 No. 1', composer: 'Clementi', era: 'Classical', tier: 'Intermediate', genre: 'Sonatina', techniques: ['scales-major', 'alberti', 'broken-chords', 'hand-independence'], prereq: ['sc-c', 'hi-lh-patterns', 'th-broken'], desc: 'The classic first sonatina: scales, broken chords and Alberti bass.' },
  { id: 'cat-clementi-36-3', title: 'Sonatina in C, Op. 36 No. 3', composer: 'Clementi', era: 'Classical', tier: 'Intermediate', genre: 'Sonatina', techniques: ['scales-major', 'evenness', 'hand-independence'], prereq: ['sc-two-octave', 'hi-sixteenths'], desc: 'Brilliant scale passages in a cheerful sonata form.' },
  { id: 'cat-burgmuller-ballade', title: 'Ballade, Op. 100 No. 15', composer: 'Burgmüller', era: 'Romantic', tier: 'Intermediate', genre: 'Étude', techniques: ['repeated-notes', 'hand-independence', 'dynamics'], prereq: ['adv-repeated', 'adv-dynamics'], desc: 'Dramatic left-hand melody under repeated right-hand chords.' },
  { id: 'cat-burgmuller-chevaleresque', title: 'La Chevaleresque, Op. 100 No. 25', composer: 'Burgmüller', era: 'Romantic', tier: 'Advanced', genre: 'Étude', techniques: ['articulation', 'scales-major', 'dynamics'], prereq: ['adv-articulation', 'sc-two-octave'], desc: 'Crisp dotted rhythms and staccato in the final étude of Op. 100.' },
  { id: 'cat-bach-minuet-gm', title: 'Minuet in G minor, BWV Anh. 115', composer: 'Petzold', era: 'Baroque', tier: 'Beginner', genre: 'Minuet', techniques: ['hand-independence', 'scales-minor'], prereq: ['hi-hold', 'sc-natural'], desc: 'The companion of the Minuet in G from the Anna Magdalena Notebook.' },
];

const estimateHours = (tier, notes) => { const rate = { Beginner: 220, Intermediate: 110, Advanced: 55, Expert: 30 }[tier] || 100; const h = Math.max(0.5, (notes || 200) / rate); return h < 2 ? Math.round(h * 2) / 2 : h < 10 ? Math.round(h) : Math.round(h / 5) * 5; };

/** Add repertoire metadata to a library song or stub (non-destructive). */
export function enrich(s) {
  const m = META[s.id];
  const tier = s.tier || m?.[0] || (s.level === 'Advanced' && (s.notes?.length || s.noteCount || 0) > 2500 ? 'Expert' : s.level) || 'Intermediate';
  const noteCount = s.noteCount ?? (Array.isArray(s.notes) && s.notes.length ? s.notes.length : s.notesN || 0);
  return {
    ...s,
    tier,
    composerFull: composerFull(s.composer),
    period: s.era || ({ Bach: 'Baroque', Mozart: 'Classical', Beethoven: 'Classical', Clementi: 'Classical' })[s.composer] || (s.cat === 'folk' ? 'Traditional' : s.cat === 'study' ? 'Practice' : 'Romantic'),
    genre: s.genre || m?.[1] || (s.cat === 'folk' ? 'Folk' : s.custom ? 'Imported' : 'Piece'),
    techniques: s.techniques || m?.[2] || [],
    prereqLessons: s.prereq || m?.[3] || [],
    hours: s.hours || estimateHours(tier, noteCount),
  };
}
