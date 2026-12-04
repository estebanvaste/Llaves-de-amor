import { api, realtime } from '../api.js';
import { html, mount, icon, avatar, $, loading, empty } from '../ui.js';
import { layout, state, navigate } from '../app.js';
import { postCard, cachePosts, renderStories, infiniteFeed, renderComments, openComposer } from '../components.js';

export async function render({ view, params, query }) {
  if (view === 'post') return renderPost(+params[0]);
  if (view === 'tag') return renderTag(params[0]);
  const main = layout('home');
  const tab = query.get('tab') === 'siguiendo' ? 'following' : 'foryou';
  mount(main, html`
    <div id="stories"><div class="stories">${Array.from({ length: 6 }, () => html`<div class="story"><div class="skeleton" style="width:70px;height:70px;border-radius:50%"></div></div>`)}</div></div>
    <div class="card composer">
      ${avatar(state.me)}
      <button class="composer-fake" data-action="compose">¿Qué hay en tu corazón hoy, ${state.me.display_name.split(' ')[0]}?</button>
      <div class="composer-actions">
        <button class="icon-btn" data-action="compose-kind" data-kind="photo" aria-label="Foto o video">${icon('image')}</button>
        <button class="icon-btn" data-action="compose-kind" data-kind="verse" aria-label="Versículo">${icon('book')}</button>
        <button class="icon-btn" data-action="compose-kind" data-kind="testimony" aria-label="Testimonio">${icon('flame')}</button>
      </div>
    </div>
    <a class="card exp-cta" href="/experiencias"><span class="anon-avatar">${icon('quote', 'sm')}</span>
      <div class="grow"><b>Experiencias con Dios</b><div class="small muted">Comparte tu historia de forma anónima</div></div>${icon('left', 'sm flip')}</a>
    <div class="feed-tabs"><div class="seg"><a href="/" class="${tab === 'foryou' ? 'active' : ''}">Para ti</a>
      <a href="/?tab=siguiendo" class="${tab === 'following' ? 'active' : ''}">Siguiendo</a></div></div>
    <div class="new-posts" id="new-posts" hidden><button class="btn btn-primary btn-sm" id="show-new">${icon('up', 'sm')}Nuevas publicaciones</button></div>
    <div class="feed" id="feed"></div>`);
  renderStories($('#stories')).catch(() => {});
  const stop = infiniteFeed($('#feed'), next => api.get(`/api/feed?tab=${tab}${next.offset ? `&offset=${next.offset}` : ''}${next.before ? `&before=${next.before}` : ''}`), {
    emptyTpl: empty('users', 'Tu inicio está tranquilo', 'Sigue a creadores e iglesias para ver aquí sus publicaciones.', html`<a class="btn btn-primary" href="/descubrir">Descubrir personas</a>`),
  });
  // Tiempo real: aviso de nuevas publicaciones.
  const off = realtime.on('post', p => {
    if (p.author === state.me.username) return;
    $('#new-posts') && ($('#new-posts').hidden = false);
  });
  $('#show-new').onclick = () => { window.scrollTo({ top: 0, behavior: 'smooth' }); render({ view, params, query }); };
  const offCounts = realtime.on('post:counts', d => {
    document.querySelectorAll(`[data-action="like"][data-id="${d.id}"] span`).forEach(s => { s.textContent = d.likes || ''; });
  });
  return () => { stop(); off(); offCounts(); };
}
import { on } from '../ui.js';
on('compose-kind', el => openComposer({ kind: el.dataset.kind }));

async function renderPost(id) {
  const main = layout('post');
  mount(main, loading());
  try {
    const { post } = await api.get(`/api/posts/${id}`);
    cachePosts([post]);
    const target = post.original || post;
    mount(main, html`<div class="page-title"><div class="row"><button class="icon-btn" data-action="back" aria-label="Volver">${icon('left')}</button><h1 style="font-size:22px">Publicación</h1></div></div>
      ${postCard(post, { full: true })}
      <div class="card card-pad" style="margin-top:14px"><h3 style="margin:0 0 6px">Comentarios</h3><div id="comments"></div></div>`);
    renderComments($('#comments'), target.id, target.author.id);
  } catch (e) { mount(main, empty('info', 'Publicación no disponible', e.message)); }
}
async function renderTag(tag) {
  const main = layout('tag');
  mount(main, html`<div class="page-title"><div><h1>#${tag}</h1><p>Publicaciones con esta etiqueta</p></div></div><div class="feed" id="feed">${loading()}</div>`);
  const r = await api.get(`/api/tags/${encodeURIComponent(tag)}`);
  cachePosts(r.posts);
  mount($('#feed'), r.posts.length ? html`${r.posts.map(p => postCard(p))}` : empty('hash', 'Sin publicaciones', `Nadie ha usado #${tag} todavía. ¡Sé el primero!`));
}

on('back', () => (history.length > 1 ? history.back() : navigate('/')));
