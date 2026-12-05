// PianoPlay - lesson video component. Plays YouTube videos inside the app through YouTube's own
// embedded player (youtube-nocookie), with a fallback when a video cannot be embedded, and lets the
// user (or an administrator via library/videos.json) replace a lesson's video with a better one.
// Only verified videos are shown: curated ones (see content/videos.js), ones returned by the YouTube
// Data API search on our server, or links the user pastes that pass YouTube's oEmbed check.
import { VIDEOS, ytId } from './content/videos.js';
import { ico, esc, $, toast, fmtDur } from './ui.js';

let apiP = null;
function ytApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiP) return apiP;
  apiP = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { apiP = null; rej(new Error('offline')); };
    document.head.appendChild(s);
    setTimeout(() => { if (!window.YT?.Player) { apiP = null; rej(new Error('timeout')); } }, 12000);
  });
  return apiP;
}

/** The videos for a lesson: [main, ...alternates], each {id,title,instructor,duration?,source} */
export function lessonVideos(app, lesson) {
  const out = [];
  const user = app.store.data.videos[lesson.id];
  if (user?.id) out.push({ ...user, source: 'user' });
  const admin = app.adminVideos?.[lesson.id];
  if (admin?.id && !out.some((v) => v.id === admin.id)) out.push({ ...admin, source: 'admin' });
  for (const k of [].concat(lesson.video || [])) { const v = VIDEOS[k]; if (v && !out.some((x) => x.id === v.id)) out.push({ ...v, source: 'curated' }); }
  const durs = app.store.data.videoDur || {};
  return out.map((v) => ({ ...v, duration: v.duration ?? durs[v.id] ?? null }));
}

const searchUrl = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const watchUrl = (id) => 'https://www.youtube.com/watch?v=' + id;

/** Render the video block for a lesson into `el`. */
export function renderLessonVideo(app, lesson, el) {
  const vids = lessonVideos(app, lesson);
  let cur = 0;
  const draw = () => {
    const v = vids[cur];
    if (!v) {
      el.innerHTML = `<div class="video-empty"><div>${ico('video')}</div><b>No video chosen for this lesson yet</b><p class="small muted">PianoPlay only shows videos it has verified. Search for one or paste a YouTube link you trust.</p>
        <div class="row center wrapx"><button class="btn sm" data-v="find">${ico('search')} Find a video</button><a class="btn ghost sm" href="${searchUrl(lesson.search)}" target="_blank" rel="noopener">${ico('external')} Search on YouTube</a></div></div>`;
      return;
    }
    el.innerHTML = `<div class="video-frame" data-r="frame"><button class="video-facade" data-v="play" aria-label="Play video: ${esc(v.title)}"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="" loading="lazy" onerror="this.remove()"><span class="vplay">${ico('play')}</span></button></div>
      <div class="video-meta"><div class="grow"><b>${esc(v.title)}</b><span class="small muted">${esc(v.instructor || 'YouTube')}${v.duration ? ' · ' + fmtDur(v.duration) : ''}${v.source === 'user' ? ' · your choice' : v.source === 'admin' ? ' · chosen by your teacher' : ''}</span></div>
        <button class="iconbtn sm" data-v="find" aria-label="Replace this video" title="Replace video">${ico('refresh')}</button></div>
      ${vids.length > 1 ? `<div class="chips video-alts">${vids.map((x, i) => `<button class="chip ${i === cur ? 'on' : ''}" data-alt="${i}">${i === 0 ? 'Main video' : 'More: ' + esc(x.title.slice(0, 38)) + (x.title.length > 38 ? '…' : '')}</button>`).join('')}</div>` : ''}`;
  };
  const play = async () => {
    const v = vids[cur]; const frame = $('[data-r=frame]', el); if (!frame) return;
    frame.innerHTML = '<div class="video-loading"><div class="spin"></div></div>';
    const fail = (why) => {
      frame.innerHTML = `<div class="video-fallback"><b>${why === 'offline' ? 'You seem to be offline' : 'This video can’t be played inside PianoPlay'}</b><p class="small muted">${why === 'offline' ? 'Videos need an internet connection. The lesson text and exercises work offline.' : 'Its owner may have disabled embedding or removed it.'}</p>
        <div class="row center wrapx"><a class="btn ghost sm" href="${watchUrl(v.id)}" target="_blank" rel="noopener">${ico('external')} Open on YouTube</a><button class="btn sm" data-v="find">${ico('search')} Find another video</button></div></div>`;
    };
    if (!navigator.onLine) { fail('offline'); return; }
    try {
      const YT = await ytApi();
      frame.innerHTML = '<div data-r="yt"></div>';
      // eslint-disable-next-line no-new
      new YT.Player($('[data-r=yt]', frame), {
        videoId: v.id, host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1, origin: location.origin },
        events: {
          onReady: (e) => { const d = Math.round(e.target.getDuration?.() || 0); if (d) { const m = (app.store.data.videoDur ||= {}); if (m[v.id] !== d) { m[v.id] = d; app.store.save(); v.duration = d; const meta = el.querySelector('.video-meta .small'); if (meta && !meta.textContent.includes(':')) meta.textContent += ' · ' + fmtDur(d); } } },
          onError: (e) => fail([101, 150, 100].includes(e.data) ? 'embed' : 'embed'),
        },
      });
    } catch { fail(navigator.onLine ? 'embed' : 'offline'); }
  };
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-v=play]')) play();
    else if (e.target.closest('[data-v=find]')) openVideoPicker(app, lesson, () => { const nv = lessonVideos(app, lesson); vids.splice(0, vids.length, ...nv); cur = 0; draw(); });
    else { const a = e.target.closest('[data-alt]'); if (a) { cur = +a.dataset.alt; draw(); } }
  });
  draw();
}

/** Search / paste / reset UI for replacing a lesson's video. */
export function openVideoPicker(app, lesson, onChange) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal wide"><h3>Video for “${esc(lesson.title)}”</h3>
    <div class="searchbox">${ico('search')}<input class="search" data-r="q" value="${esc(lesson.search)}" aria-label="Search YouTube"></div>
    <div data-r="results" class="vresults"><div class="row"><div class="spin"></div><span class="small muted">Searching YouTube…</span></div></div>
    <label class="l" style="margin-top:14px">Or paste a YouTube link</label>
    <div class="row"><input class="fld grow" data-r="link" placeholder="https://youtu.be/…"><button class="btn sm" data-r="use">Use</button></div>
    <p class="small muted" data-r="msg"></p>
    <div class="row end" style="margin-top:10px;gap:8px">${app.store.data.videos[lesson.id] ? '<button class="btn ghost sm" data-r="reset">Reset to default</button>' : ''}<button class="btn ghost sm" data-close>Close</button></div></div>`;
  document.body.appendChild(ov);
  const $r = (k) => ov.querySelector(`[data-r=${k}]`);
  const choose = (v) => { app.store.data.videos[lesson.id] = { id: v.id, title: v.title, instructor: v.instructor || '', duration: v.duration || null, at: Date.now() }; app.store.save(); toast('Video replaced'); ov.remove(); onChange?.(); };
  const search = async () => {
    const q = $r('q').value.trim(); const box = $r('results');
    box.innerHTML = '<div class="row"><div class="spin"></div><span class="small muted">Searching YouTube…</span></div>';
    try {
      const r = await fetch('/api/videos?q=' + encodeURIComponent(q));
      if (!r.ok && r.status !== 502) throw new Error('unavailable');
      const j = await r.json();
      if (j.configured === false || !('videos' in j)) throw new Error('not-configured');
      if (!j.videos.length) { box.innerHTML = `<p class="small muted">${esc(j.error || 'No embeddable videos found. Try other words.')}</p>`; return; }
      box.innerHTML = j.videos.map((v, i) => `<button class="vres" data-i="${i}"><img src="${esc(v.thumb)}" alt="" loading="lazy"><div class="grow"><b>${esc(v.title)}</b><span class="small muted">${esc(v.instructor)}${v.duration ? ' · ' + fmtDur(v.duration) : ''}${v.preferred ? ' · <span class="ok">recommended channel</span>' : ''}</span></div></button>`).join('');
      box.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) choose(j.videos[+b.dataset.i]); };
    } catch (x) {
      box.innerHTML = `<p class="small muted">In-app video search needs PianoPlay's server with a YouTube API key (see README → “Lesson videos”). You can still search on YouTube and paste a link below.</p><a class="btn ghost sm" target="_blank" rel="noopener" href="${searchUrl(q)}">${ico('external')} Search on YouTube</a>`;
    }
  };
  $r('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
  $r('use').addEventListener('click', async () => {
    const id = ytId($r('link').value); const msg = $r('msg');
    if (!id) { msg.textContent = 'That doesn’t look like a YouTube video link.'; return; }
    msg.textContent = 'Checking the video…';
    try {
      const r = await fetch('/api/oembed?id=' + id); const j = await r.json();
      if (!j.ok) { msg.textContent = j.error || 'That video can’t be used.'; return; }
      choose({ id, title: j.title, instructor: j.instructor });
    } catch {
      // without the server we cannot verify; be explicit about it
      msg.innerHTML = 'Can’t verify the video right now (server unavailable). <button class="linkbtn" data-r="force">Use it anyway</button>';
      ov.querySelector('[data-r=force]').onclick = () => choose({ id, title: 'YouTube video', instructor: '' });
    }
  });
  $r('reset')?.addEventListener('click', () => { delete app.store.data.videos[lesson.id]; app.store.save(); ov.remove(); onChange?.(); });
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) ov.remove(); });
  search();
}
