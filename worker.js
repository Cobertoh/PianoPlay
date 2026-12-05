// PianoPlay server part (Cloudflare Worker, free tier). Serves the app's static files and a tiny API that
// lets the app find songs and read their audio – browsers block web pages from downloading audio from
// other sites directly. Only two sources are allowed:
//   • Apple's iTunes Search API – official 30-second previews of almost any song
//   • the Internet Archive – full-length recordings that are free / public domain / Creative Commons
// It never downloads from YouTube, Spotify or other services whose terms forbid it.
//
// Lesson videos: /api/videos searches YouTube through the official YouTube Data API (needs the
// YOUTUBE_API_KEY secret: `npx wrangler secret put YOUTUBE_API_KEY`) and only returns videos the API
// reports as embeddable; /api/oembed verifies a pasted YouTube link through YouTube's public oEmbed
// endpoint (no key needed). Both return metadata only – the video itself plays in YouTube's player.
const ALLOWED = ['itunes.apple.com', 'mzstatic.com', 'archive.org'];
const MAX_BYTES = 40 * 1024 * 1024;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600', ...cors } });
const allowedHost = (u) => { try { const h = new URL(u).hostname; return new URL(u).protocol === 'https:' && ALLOWED.some((d) => h === d || h.endsWith('.' + d)); } catch { return false; } };

const PREFERRED = ['pianote', 'bill hilton', 'josh wright', 'piano lessons on the web', 'hoffman academy', 'pianist magazine', 'graham fitch', 'nahre sol', 'paul barton', 'liberty park music', 'piano lesson with warren', 'jazer lee', 'pianopig', 'living pianos', 'tonebase', 'zebra keys'];
const isoDur = (s) => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : null; };
const ytIdOk = (id) => /^[\w-]{11}$/.test(id || '');

export async function handleApi(req, fetcher = fetch, env = {}) {
  const url = new URL(req.url), p = url.pathname;
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    if (p === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      if (!q) return json({ previews: [], full: [] });
      const [it, ia] = await Promise.allSettled([
        fetcher(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=12`).then((r) => r.json()),
        fetcher(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`(${q}) AND mediatype:audio`)}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=downloads&sort[]=downloads+desc&rows=10&output=json`).then((r) => r.json()),
      ]);
      const previews = it.status === 'fulfilled' ? (it.value.results || []).filter((r) => r.previewUrl).map((r) => ({ title: r.trackName, artist: r.artistName, art: r.artworkUrl100, url: r.previewUrl, seconds: 30 })) : [];
      const full = ia.status === 'fulfilled' ? (ia.value.response?.docs || []).map((d) => ({ id: d.identifier, title: Array.isArray(d.title) ? d.title[0] : d.title || d.identifier, artist: Array.isArray(d.creator) ? d.creator[0] : d.creator || '' })) : [];
      return json({ previews, full });
    }
    if (p === '/api/oembed') {         // verify a YouTube video exists and may be embedded
      const id = url.searchParams.get('id') || '';
      if (!ytIdOk(id)) return json({ ok: false, error: 'That is not a YouTube video link.' }, 400);
      const r = await fetcher(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`);
      if (r.status === 401 || r.status === 403) return json({ ok: false, id, error: 'The owner of this video does not allow it to be embedded.' }, 200);
      if (!r.ok) return json({ ok: false, id, error: 'Video not found (it may be private or removed).' }, 200);
      const o = await r.json();
      return json({ ok: true, id, title: o.title || '', instructor: o.author_name || '', channelUrl: o.author_url || '' });
    }
    if (p === '/api/videos') {         // YouTube Data API search, embeddable videos only
      const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
      if (!q) return json({ videos: [] });
      if (!env.YOUTUBE_API_KEY) return json({ configured: false, videos: [], error: 'Video search is not set up on this server (YOUTUBE_API_KEY missing).' });
      const key = encodeURIComponent(env.YOUTUBE_API_KEY);
      const sr = await (await fetcher(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=strict&relevanceLanguage=en&maxResults=15&q=${encodeURIComponent(q + ' piano')}&key=${key}`)).json();
      if (sr.error) return json({ configured: true, videos: [], error: 'YouTube search failed: ' + (sr.error.message || 'unknown error') }, 502);
      const ids = (sr.items || []).map((i) => i.id?.videoId).filter(ytIdOk);
      if (!ids.length) return json({ configured: true, videos: [] });
      const vr = await (await fetcher(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status,statistics&id=${ids.join(',')}&key=${key}`)).json();
      const videos = (vr.items || []).filter((v) => v.status?.embeddable && v.status?.privacyStatus === 'public').map((v) => ({
        id: v.id, title: v.snippet?.title || '', instructor: v.snippet?.channelTitle || '', duration: isoDur(v.contentDetails?.duration), views: +(v.statistics?.viewCount || 0),
        thumb: v.snippet?.thumbnails?.medium?.url || '', preferred: PREFERRED.some((c) => (v.snippet?.channelTitle || '').toLowerCase().includes(c)),
      })).filter((v) => !v.duration || (v.duration >= 60 && v.duration <= 3600));
      videos.sort((a, b) => (b.preferred - a.preferred) || ids.indexOf(a.id) - ids.indexOf(b.id));
      return json({ configured: true, videos: videos.slice(0, 10) });
    }
    if (p === '/api/lookup') {           // Apple Music link -> preview
      const id = (url.searchParams.get('id') || '').replace(/\D/g, '');
      const r = await (await fetcher(`https://itunes.apple.com/lookup?id=${id}&entity=song`)).json();
      const t = (r.results || []).find((x) => x.previewUrl);
      return t ? json({ title: t.trackName, artist: t.artistName, url: t.previewUrl, seconds: 30 }) : json({ error: 'No preview for that song' }, 404);
    }
    if (p === '/api/ia-files') {         // Internet Archive item -> its audio tracks
      const id = (url.searchParams.get('id') || '').replace(/[^\w.\-]/g, '');
      const m = await (await fetcher(`https://archive.org/metadata/${id}`)).json();
      const files = (m.files || []).filter((f) => /mp3/i.test(f.format || '') || /\.mp3$/i.test(f.name)).map((f) => ({ name: f.name, title: f.title || f.name.replace(/\.[^.]+$/, ''), seconds: f.length ? Math.round(parseFloat(f.length) || 0) : null, url: `https://archive.org/download/${id}/${f.name.split('/').map(encodeURIComponent).join('/')}` }));
      return json({ title: m.metadata?.title || id, artist: m.metadata?.creator || '', license: m.metadata?.licenseurl || '', files: files.slice(0, 60) });
    }
    if (p === '/api/audio') {
      const target = url.searchParams.get('url') || '';
      if (!allowedHost(target)) return json({ error: 'That site isn’t supported.' }, 400);
      const r = await fetcher(target, { redirect: 'follow' });
      if (!r.ok) return json({ error: 'Could not download that audio (' + r.status + ')' }, 502);
      if (!allowedHost(r.url || target)) return json({ error: 'Redirected to an unsupported site.' }, 400);
      const len = +r.headers.get('content-length') || 0;
      if (len > MAX_BYTES) return json({ error: 'That file is too big (over 40 MB).' }, 413);
      return new Response(r.body, { headers: { 'Content-Type': r.headers.get('content-type') || 'audio/mpeg', ...(len ? { 'Content-Length': String(len) } : {}), 'Cache-Control': 'public, max-age=86400', ...cors } });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) { return json({ error: 'Search is unavailable right now.' }, 502); }
}

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname.startsWith('/api/')) return handleApi(req, fetch, env);
    return env.ASSETS.fetch(req);
  },
};
