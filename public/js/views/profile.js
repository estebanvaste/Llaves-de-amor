import { api } from '../api.js';
import { html, mount, icon, avatar, fmt, $, $$, toast, loading, empty, openModal, actionSheet, verifiedBadge } from '../ui.js';
import { layout, navigate, loadMe } from '../app.js';
import { postCard, cachePosts, followBtn, blockUser, report, userRow } from '../components.js';
import { tileGrid } from './discover.js';

const TABS = [['publicaciones', 'Publicaciones', 'posts'], ['videos', 'Videos', 'videos'], ['compartidos', 'Compartidos', 'reposts'], ['guardados', 'Guardados', 'saved']];

export async function render({ params, query }) {
  const username = params[0];
  const main = layout('profile');
  mount(main, loading());
  let d;
  try { d = await api.get(`/api/users/${encodeURIComponent(username)}`); }
  catch (e) { return mount(main, empty('user', 'Perfil no encontrado', e.message)); }
  const u = d.user, self = d.viewer.self;
  const tab = TABS.find(t => t[0] === query.get('tab') && (t[0] !== 'guardados' || self)) || TABS[0];
  const joined = new Date(u.created_at * 1000).toLocaleDateString('es', { month: 'long', year: 'numeric' });
  mount(main, html`
    <div class="profile-head">
      <div style="position:relative">${avatar(u, 'xl')}
        ${self ? html`<label class="icon-btn" style="position:absolute;right:-2px;bottom:-2px;background:var(--surface);box-shadow:var(--shadow-sm);cursor:pointer" aria-label="Cambiar foto">${icon('camera', 'sm')}<input type="file" id="avatar-in" accept="image/*" hidden></label>` : ''}</div>
      <div style="min-width:0">
        <h1>${u.display_name}${u.verified ? verifiedBadge() : ''}${u.plan ? html`<span class="premium-badge">${icon('crown', 'xs')}PREMIUM</span>` : ''}</h1>
        <div class="handle">@${u.username}${u.account_type === 'church' ? ' · Iglesia' : u.account_type === 'creator' ? ' · Creador' : ''}${d.viewer.follows_you ? html` <span class="tag">Te sigue</span>` : ''}</div>
        <div class="profile-stats">
          <div><b>${fmt(d.counts.posts)}</b><span>publicaciones</span></div>
          <button data-list="followers"><b id="fcount">${fmt(d.counts.followers)}</b><span>seguidores</span></button>
          <button data-list="following"><b>${fmt(d.counts.following)}</b><span>siguiendo</span></button>
          <div><b>${fmt(d.counts.likes)}</b><span>me gusta</span></div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${self ? html`<a class="btn btn-soft btn-sm" href="/ajustes">${icon('edit', 'sm')}Editar perfil</a><a class="btn btn-soft btn-sm" href="/ajustes">${icon('settings', 'sm')}Ajustes</a>`
            : d.viewer.blocked ? html`<button class="btn btn-outline btn-sm" id="unblock">Desbloquear</button>`
            : html`${followBtn(u.username, d.viewer.following)}<a class="btn btn-soft btn-sm" href="/oracion">${icon('pray', 'sm')}Orar</a>`}
          ${!self ? html`<button class="icon-btn" id="pmore" aria-label="Más opciones">${icon('more')}</button>` : ''}</div>
      </div>
    </div>
    ${u.bio ? html`<p class="profile-bio">${u.bio}</p>` : ''}
    <div class="profile-meta" style="margin-bottom:20px">
      ${u.church ? html`<span>${icon('church', 'xs')}${u.church}</span>` : ''}${u.location ? html`<span>${icon('pin', 'xs')}${u.location}</span>` : ''}
      <span>${icon('calendar', 'xs')}Se unió en ${joined}</span></div>
    <div class="grid-2" style="margin-bottom:20px;align-items:start">
      <div class="card streak-card"><div class="streak-num"><div class="flame">${icon('flame')}</div><div><b>${u.streak}</b><div class="small muted">${u.streak === 1 ? 'día de racha' : 'días de racha'} de lectura</div></div></div>
        <div class="row small muted" style="gap:18px"><span>Mejor racha: <b>${u.best_streak}</b></span><span>Capítulos leídos: <b>${fmt(u.chapters_read)}</b></span></div></div>
      <div class="card card-pad"><div class="row" style="justify-content:space-between;margin-bottom:10px"><b>Versículos favoritos</b>${self ? html`<a class="small link" href="/biblia?tab=guardados">Gestionar</a>` : ''}</div>
        ${d.favorites.length ? html`<div class="stack" style="gap:8px">${d.favorites.slice(0, 2).map(f => html`<a class="fav-verse" href="/biblia/leer/${f.book}/${f.chapter}#v${f.verse}"><b>${f.ref.toUpperCase()}</b><p>${f.text}</p></a>`)}</div>`
          : html`<p class="small muted" style="margin:0">${self ? 'Marca versículos como favoritos desde el lector de la Biblia.' : 'Aún no tiene versículos favoritos.'}</p>`}</div>
    </div>
    <div class="card card-pad" style="margin-bottom:20px"><div class="row" style="justify-content:space-between;margin-bottom:12px"><b>Logros</b><span class="small faint">${d.achievements.filter(a => a.earned).length} de ${d.achievements.length}</span></div>
      <div class="ach-grid">${d.achievements.map(a => html`<div class="ach ${a.earned ? 'on' : ''}" title="${a.desc}"><div class="ic">${icon(a.icon)}</div><b>${a.title}</b><small>${a.desc}</small>
        ${!a.earned && a.goal ? html`<div class="progress"><i style="width:${Math.round(a.progress / a.goal * 100)}%"></i></div>` : ''}</div>`)}</div></div>
    ${d.viewer.blocked ? empty('ban', 'Has bloqueado a esta persona', 'No verás su contenido ni podrá interactuar contigo.') : html`
    <div class="tabs">${TABS.filter(t => t[0] !== 'guardados' || self).map(([k, l]) => html`<a class="tab ${tab[0] === k ? 'active' : ''}" href="/u/${u.username}${k === 'publicaciones' ? '' : `?tab=${k}`}">${k === 'guardados' ? icon('lock', 'xs') : ''}${l}</a>`)}</div>
    <div id="ptab">${loading()}</div>`}`);

  $$('[data-list]').forEach(b => b.onclick = () => followList(u.username, b.dataset.list));
  $('#unblock')?.addEventListener('click', async () => { await blockUser(u.username); navigate(location.pathname, { replace: true }); });
  $('#pmore')?.addEventListener('click', () => actionSheet([
    { icon: 'link', label: 'Copiar enlace del perfil', run: () => { navigator.clipboard?.writeText(location.origin + `/u/${u.username}`); toast('Enlace copiado'); } },
    !d.viewer.blocked && { icon: 'ban', label: `Bloquear a @${u.username}`, danger: true, run: async () => { await blockUser(u.username); navigate(location.pathname, { replace: true }); } },
    { icon: 'flag', label: 'Reportar perfil', danger: true, run: () => report('user', u.id) },
  ]));
  $('#avatar-in')?.addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const fd = new FormData(); fd.append('file', f);
    try { await api.upload('/api/me/avatar', fd); await loadMe(); toast('Foto de perfil actualizada'); navigate(location.pathname + location.search, { replace: true }); }
    catch (err) { toast(err.message, { error: true }); }
  });
  if (d.viewer.blocked) return;
  const el = $('#ptab');
  try {
    const { posts } = await api.get(`/api/users/${u.username}/posts?tab=${tab[2]}`);
    cachePosts(posts);
    if (!posts.length) {
      const msgs = { posts: self ? 'Comparte tu primera publicación' : 'Aún no ha publicado nada', videos: 'Aún no hay videos', reposts: 'Aún no ha compartido publicaciones', saved: 'Guarda publicaciones para leerlas después: solo tú puedes verlas.' };
      return mount(el, empty(tab[2] === 'saved' ? 'bookmark' : 'grid', 'Nada por aquí todavía', msgs[tab[2]]));
    }
    mount(el, tab[2] === 'reposts' || tab[2] === 'saved' ? html`<div class="feed">${posts.map(p => postCard(p))}</div>` : tileGrid(posts));
  } catch (e) { mount(el, empty('lock', 'No disponible', e.message)); }
}


async function followList(username, list) {
  const m = openModal(loading(), { title: list === 'followers' ? 'Seguidores' : 'Siguiendo' });
  const body = m.el.querySelector('.modal-body') || m.el;
  try {
    const { users } = await api.get(`/api/users/${username}/${list}`);
    mount(body, users.length ? html`<div style="margin:0 -20px">${users.map(x => userRow(x))}</div>` : empty('users', list === 'followers' ? 'Aún sin seguidores' : 'Aún no sigue a nadie'));
  } catch (e) { mount(body, empty('users', e.message)); }
}
