import { api } from '../api.js';
import { html, mount, icon, avatar, fmt, $, $$, toast, loading, empty } from '../ui.js';
import { layout, state } from '../app.js';
import { cachePosts, openComposer, followBtn, sharePost } from '../components.js';

let muted = true;
export async function render({ query }) {
  const main = layout('videos', { full: true });
  const filter = query.get('filtro') === 'musica' ? 'music' : query.get('filtro') === 'siguiendo' ? 'following' : '';
  const start = +query.get('v') || null;
  mount(main, html`
    <div class="vtop"><div class="seg">
      <a href="/videos" class="${!filter ? 'active' : ''}">Para ti</a>
      <a href="/videos?filtro=siguiendo" class="${filter === 'following' ? 'active' : ''}">Siguiendo</a>
      <a href="/videos?filtro=musica" class="${filter === 'music' ? 'active' : ''}">Música</a></div>
      <button class="icon-btn upload" data-action="upload-video" aria-label="Subir video">${icon('plus')}</button></div>
    <div class="videos" id="vfeed">${loading()}</div>`);
  const feed = $('#vfeed');
  let offset = 0, done = false, busy = false, first = true;
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      const v = e.target.querySelector('video');
      if (e.isIntersecting && e.intersectionRatio > .6) {
        v.muted = muted; v.currentTime = 0; v.play().catch(() => {});
        if (!e.target.dataset.viewed) { e.target.dataset.viewed = 1; api.post(`/api/posts/${e.target.dataset.id}/view`).catch(() => {}); }
        if (e.target === feed.lastElementChild?.previousElementSibling || e.target === feed.lastElementChild) loadMore();
      } else v.pause();
    }
  }, { threshold: [0, .6, 1] });
  async function loadMore() {
    if (busy || done) return; busy = true;
    try {
      const r = await api.get(`/api/videos?offset=${offset}${filter ? `&filter=${filter}` : ''}`);
      let posts = r.posts;
      if (first && start && !posts.some(p => p.id === start)) {
        try { const { post } = await api.get(`/api/posts/${start}`); if (post.media_type === 'video') posts = [post, ...posts]; } catch { /* */ }
      } else if (first && start) posts = [posts.find(p => p.id === start), ...posts.filter(p => p.id !== start)];
      cachePosts(posts);
      if (first) {
        feed.innerHTML = '';
        if (!posts.length) mount(feed, html`<div class="vslide">${empty('play', 'Aún no hay videos aquí', filter === 'following' ? 'Sigue a creadores para ver sus videos.' : 'Sé el primero en subir un video.', html`<button class="btn btn-gold" data-action="upload-video">Subir video</button>`)}</div>`);
      }
      first = false;
      for (const p of posts) { feed.insertAdjacentHTML('beforeend', slide(p).s); io.observe(feed.lastElementChild); wire(feed.lastElementChild); }
      offset += r.posts.length; done = !r.next;
    } catch (e) { toast(e.message, { error: true }); }
    busy = false;
  }
  await loadMore();
  return () => { io.disconnect(); $$('video', feed).forEach(v => v.pause()); };
}

function slide(p) {
  const a = p.author;
  const poster = p.media_url.startsWith('/media/') ? p.media_url.replace('.mp4', '.jpg') : '';
  return html`<section class="vslide" data-id="${p.id}" data-post="${p.id}">
    ${poster ? html`<div class="vbg" style="background-image:url(${poster})"></div>` : ''}
    <div class="vframe">
      <video src="${p.media_url}" poster="${poster}" loop playsinline muted preload="metadata"></video>
      <div class="vplay">${icon('playfill')}</div>
      <div class="vshade"></div>
      <button class="icon-btn vmute" aria-label="Activar o silenciar sonido">${icon(muted ? 'mute' : 'volume')}</button>
      <div class="vinfo">
        <div class="who"><a href="/u/${a.username}">${avatar(a, 'sm')}</a><a href="/u/${a.username}">@${a.username}</a>
          ${a.id !== state.me.id ? html`<button class="vfollow ${p.viewer.following ? 'on' : ''}" data-action="follow" data-user="${a.username}">${p.viewer.following ? 'Siguiendo' : 'Seguir'}</button>` : ''}</div>
        ${p.body ? html`<p>${p.body}</p>` : ''}
        ${p.music ? html`<div class="music">${icon('music', 'xs')}<span>${p.music}</span></div>` : ''}
      </div>
      <div class="vrail">
        <a href="/u/${a.username}">${avatar(a, 'md')}</a>
        <button class="like ${p.viewer.liked ? 'on' : ''}" data-action="like" data-id="${p.id}"><span class="ic">${icon('heart')}</span><span>${fmt(p.counts.likes)}</span></button>
        <button data-action="comments" data-id="${p.id}"><span class="ic">${icon('message')}</span><span>${fmt(p.counts.comments)}</span></button>
        <button class="save ${p.viewer.saved ? 'on' : ''}" data-action="save" data-id="${p.id}"><span class="ic">${icon('bookmark')}</span><span>Guardar</span></button>
        <button data-action="share" data-id="${p.id}"><span class="ic">${icon('send')}</span><span>Enviar</span></button>
        ${p.music ? html`<div class="disc">${icon('music', 'xs')}</div>` : ''}
      </div>
      <div class="vprogress"><i></i></div>
    </div></section>`;
}
function wire(el) {
  const v = el.querySelector('video'), playIc = el.querySelector('.vplay'), bar = el.querySelector('.vprogress i');
  let lastTap = 0, tapTimer;
  v.addEventListener('timeupdate', () => { bar.style.width = `${(v.currentTime / v.duration) * 100 || 0}%`; });
  v.addEventListener('click', e => {
    const now = Date.now();
    if (now - lastTap < 300) { // doble toque = me gusta
      clearTimeout(tapTimer);
      const rect = el.querySelector('.vframe').getBoundingClientRect();
      const heart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      heart.setAttribute('viewBox', '0 0 24 24'); heart.classList.add('heart-burst');
      heart.innerHTML = '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>';
      heart.style.left = `${e.clientX - rect.left}px`; heart.style.top = `${e.clientY - rect.top}px`;
      el.querySelector('.vframe').append(heart); setTimeout(() => heart.remove(), 900);
      const btn = el.querySelector('[data-action="like"]');
      if (!btn.classList.contains('on')) btn.click();
    } else {
      tapTimer = setTimeout(() => {
        if (v.paused) { v.play(); playIc.classList.remove('show'); } else { v.pause(); playIc.classList.add('show'); }
      }, 280);
    }
    lastTap = now;
  });
  el.querySelector('.vmute').onclick = () => {
    muted = !muted;
    $$('.vslide video').forEach(x => { x.muted = muted; });
    $$('.vmute').forEach(b => { b.innerHTML = icon(muted ? 'mute' : 'volume').s; });
  };
}
import { on } from '../ui.js';
on('upload-video', () => openComposer({ kind: 'photo', onPosted: p => { if (p.media_type === 'video') location.assign(`/videos?v=${p.id}`); else toast('Publicado en tu perfil'); } }));
export { sharePost };
