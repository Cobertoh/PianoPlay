# 🎹 PianoPlay

A complete piano education in the browser: a structured curriculum from first notes to advanced
technique, a falling-note visualiser driven by real musical data, MIDI-keyboard feedback, a drill
library, repertoire, recording and performance analysis. Installable (PWA), works offline, no build step.

> **Philosophy:** don't just teach songs – teach the piano.

## What's inside

| Section | What it does |
|---|---|
| **Lessons** | 6 courses · 10 modules · 73 lessons with milestones: Beginner Foundations, Finger Technique, Hand Independence, Scales, Chords & Music Theory, Advanced Technique. Each lesson has an explanation, key points, an embedded YouTube lesson, a keyboard diagram you can play, a guided exercise (graded) and completion tracking. |
| **Learn → Songs** | Library of 88 playable pieces (plus 10 catalogue entries) (built-in teaching arrangements + full Mutopia scores), filterable by difficulty (Beginner/Intermediate/Advanced/Expert), composer, period, genre, technique and learning time. Song pages: sheet music, required skills with your mastery, prerequisite lessons, section-by-section practice, progress and most-missed measures. Learning list (★). |
| **Learn → Drills** | 31 parameterised drills (scales in every key with standard fingering, arpeggios, inversions, progressions, finger independence, hand coordination, 3-against-2, rhythm, generated sight-reading, trills, octaves, repeated notes, grace notes, leaps, pedalling, dynamics). Adjustable key/hand/tempo. |
| **Learn → My Drills** | Save the *exact* variant of any drill (from a lesson or the library) and build custom practice routines that run back-to-back. |
| **Play** | Free-play workspace: live keyboard with rising notes, note/interval/chord recognition (incl. inversions), metronome, recording, playback, MIDI export, saved recordings, and comparison of score-following recordings with the original. |
| **Profile** | Practice time, lessons, songs learned, drills completed, notes played correctly, note & timing accuracy, missed notes, most-missed passages, 30-day practice chart, accuracy trend, full history (CSV export), skill mastery, settings, devices, local profiles. |

**Player modes** (for every lesson, drill and piece): *Watch* (visual demonstration) · *Guided* (waits
for you; lenient/normal/strict detection, repeat previous note/chord, loop a measure) · *Continuous*
(25/50/60/75/90/100 %, live marking of correct/missed/wrong/early/late) · *Record* (captures every
note against the score). Left/right/both hands, show/hide each hand's notes, full screen, metronome,
finger numbers, sustain-pedal lane.

**Look**: a black concert-style stage with an 88-key realistic keyboard (shrinks to the song's range on
small screens). Each piece gets its own colour theme (`js/themes.js`: Ember, Gold, Crimson, Amethyst,
Ocean, Aurora, Frost), picked from the piece or chosen in the player under ··· → Colours, and each hand
has its own colours within it. Notes shift colour as they fall, glow, shimmer, and burn hotter while
they sound; a glowing line runs along the keys with flares and rising embers where notes land. The
rest of the app is minimal black / dark blue / white.

**Hand guide** (`js/fingering.js`, `js/hands.js`): live, see-through human hands drawn the way you see
your own at the piano – long tapered fingers with joints and nails reaching up the keys from knuckles at
the front edge, palm and wrist below. The hand glides to where the coming notes are (never stretching
past a real hand's reach), the next finger moves over its key and lifts before it drops, held keys stay
down, out-of-reach held notes are released (the pedal sustains them), free fingers rest relaxed, and
the hand moves up the keys for black keys. The finger number sits on the fingertip. Uses the score's
fingering where it exists, otherwise a suggested five-finger-position fingering. Toggle with the ✋ button.

**Analysis** (`js/analysis.js`) is computed only from real input vs. the score: matched, wrong-key,
missed and extra notes; early/late beyond a tolerance; mean/SD timing error (rushing/dragging);
chords complete and together; per-measure accuracy; best and hardest 4-bar sections; short-held
notes; pedal changes (MIDI CC 64) and velocity range. Every session is stored and feeds the skill
model and recommendations.

**Skills & personal path** (`js/skills.js`, `js/recommend.js`): 54 skills with prerequisites. Each
has four evidence-based levels – *understands* → *can play slowly* (≥85 % guided/slow) → *at normal
speed* (≥85 % continuous at ≥90 % tempo, timing ≥70 %) → *mastered* (≥93 % at tempo on 3 days).
Suggestions prioritise struggling skills, the weaker hand, the next lesson and the skill gaps of the
pieces on your learning list (e.g. Liebestraum → wide arpeggios, inversions, scales, leaps, 3-against-2,
voicing, pedal). Nothing is locked; any suggestion can be dismissed.

**Input**: Web MIDI first (device selection, hot-plug, multiple devices, sustain pedal, event
timestamps, auto-switch when a keyboard is played). Fallbacks: on-screen keys, computer keyboard,
microphone.

## Deploy (Cloudflare)
The repo is a Cloudflare Worker with static assets (`wrangler.jsonc`): `worker.js` answers `/api/*`,
everything else is the static app.
```bash
npx wrangler deploy
```

### Lesson videos (YouTube)
- 59 curated videos are bundled (`js/content/videos.js`). Every id came from a search of youtube.com;
  titles are the videos' own. Nothing is invented. If a video is removed or can't be embedded, the
  lesson shows a fallback (open on YouTube / find another).
- **In-app search for (replacement) videos** uses the official YouTube Data API and returns only
  embeddable, public videos, preferring reputable piano channels. Create a free API key (Google Cloud →
  YouTube Data API v3) and add it as a secret:
  ```bash
  npx wrangler secret put YOUTUBE_API_KEY
  ```
  Without the key, users can still paste a YouTube link; it is verified through YouTube's oEmbed
  endpoint (`/api/oembed`, no key needed).
- **Teachers/administrators** can set a lesson's video for everyone in `library/videos.json`:
  `{"lessons": {"kb-layout": {"id": "…", "title": "…", "instructor": "…"}}}`. Users can override per device.

## Adding content without rebuilding
- **Lessons/courses** – edit `js/content/curriculum.js`, or drop extra courses into
  `library/curriculum.json` (same shape) – loaded at start-up.
- **Drills** – add a generator to `DRILLS` in `js/content/drills.js` (notes with pitch, time, length, hand, finger).
- **Pieces** – put a `.mid` or `.musicxml` file in `library/midi/` and add an entry to
  `library/index.json`. Add `"catalog": "cat-liebestraum-3"` to fill one of the requested pieces
  listed in `js/content/repertoire.js`. Users can also attach a MIDI/MusicXML file to those pieces
  on the song page, or import any piece (MIDI, MusicXML/.mxl, audio) via Learn → Import.
- **Repertoire metadata** (tier, genre, techniques, prerequisite lessons) – `js/content/repertoire.js`.

## Development
```bash
npm test          # 104 tests: theory, library, analysis, fingering, curriculum integrity, MusicXML, worker API, audio engine
npm run dev       # static server on http://localhost:5173
```
Plain ES modules, no framework, no build. Engine (`stage.js`, `session.js`, `player.js`, `analysis.js`)
is separate from content (`js/content/*`) and views (`js/views/*`).

## Honest limitations / not finished yet
- **Accounts are local.** Progress lives in the browser (localStorage + IndexedDB) with multiple local
  profiles and JSON backup/restore. There is no server-side account or cross-device sync yet; the
  Worker is ready for it (a D1/KV binding + auth would be the next step).
- **Some requested pieces are catalogue entries without scores** – Liebestraum No. 3, La Campanella,
  Un sospiro, Chopin Waltzes Op. 64 No. 2 & Op. 69 No. 1, Clementi Sonatinas Op. 36 No. 1 & 3, more
  Burgmüller, Minuet in G minor. They have full metadata, prerequisites and skill plans, and become
  playable as soon as a public-domain MIDI/MusicXML is added (no network access was available to
  fetch them while building).
- **Lessons without a curated video** (e.g. octaves concept, G/D/A/E major, repeated notes, leaps,
  voicing) show "find a video" until one is chosen – by search (needs the API key) or a pasted link.
- **Video durations** are read from the YouTube player when a video is first played, then cached.
- **Fingering** is shown for keys with a standard fingering; editions disagree for some minor keys
  (E♭/B♭ minor) and black-key arpeggios, so those are played without numbers rather than guessed.
- **Microphone detection** is a fallback: most reliable for C3–C7 and one or two notes at a time.
  iPhone/iPad Safari has no Web MIDI.
- **Sheet music** is engraved from note data (accurate pitches/rhythms, simplified engraving – no
  slurs, dynamics or fingering marks on the staff; fingers are shown on the falling notes).
- **Voicing and rubato** are taught but not scored (velocity range is reported for dynamics).

## Credits
- Sheet music / MIDI: [Mutopia Project](https://www.mutopiaproject.org) (public domain or Creative Commons; licence per piece in `library/index.json`).
- Piano samples: Salamander Grand Piano by Alexander Holm, CC BY 3.0.
- Audio transcription: [Basic Pitch](https://github.com/spotify/basic-pitch-ts) by Spotify, Apache 2.0.
- Music-notation glyphs: GNU FreeFont FreeSerif (GPL with font exception).
- Lesson videos are played from YouTube and belong to their creators.
