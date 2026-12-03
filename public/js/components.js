// Componentes compartidos.
import { api } from './api.js';
import { html, raw, mount, icon, avatar, nameLine, timeAgo, fmt, richText, toast, openModal, confirmDialog, actionSheet, lightbox, on, $, $$, debounce, loading, empty, esc } from './ui.js';
import { state, navigate } from './app.js';

const KIND_LABEL = { testimony: 'Testimonio' };

/* ------------------------------- Post card ------------------------------- */
export function postCard(p, { full = false } = {}) {
  if (p.kind === 'repost' && p.original) {
    return html`<article class="card post" data-post="${p.original.id}">
      <div class="post-reposted">${icon('repeat', 'xs')}<a href="/u/${p.author.username}">${p.author.id === state.me.id ? 'Compartiste' : `${p.author.display_name} compartió`}</a></div>
      ${postInner(p.original, full)}</article>`;
  }
  return html`<article class="card post" data-post="${p.id}">${postInner(p, full)}</article>`;
}
function postInner(p, full) {
  const a = p.author;
  return html`
  <header class="post-head">
    <a href="/u/${a.username}">${avatar(a)}</a>
    <div class="who">
      <a href="/u/${a.username}">${nameLine(a)}</a>
      <div class="sub">
        <a href="/u/${a.username}">@${a.username}</a><span>·</span><a href="/p/${p.id}">${timeAgo(p.created_at)}</a>
        ${p.community ? html`<span>·</span><a class="community-pill" href="/c/${p.community.slug}">${icon('users', 'xs')}${p.community.name}</a>` : ''}
        ${p.sponsored ? html`<span>·</span><span class="sponsored">Patrocinado</span>` : ''}
      </div>
    </div>
    <button class="icon-btn" data-action="post-more" data-id="${p.id}" aria-label="Más opciones">${icon('more')}</button>
  </header>
  ${p.under_review ? html`<div class="under-review">${icon('shield', 'xs')}En revisión: solo tú puedes ver esta publicación por ahora.</div>` : ''}
  ${p.kind === 'testimony' ? html`<div class="testimony-label">${icon('flame', 'xs')}${KIND_LABEL.testimony}</div>` : ''}
  ${p.body ? html`<div class="post-body ${full ? '' : 'clamp'}">${richText(p.body)}</div>` : ''}
  ${p.verse_ref ? html`<div class="verse-card"><blockquote>${p.verse_text}</blockquote><cite>${p.verse_ref} · RV1909</cite></div>` : ''}
  ${p.media_url ? html`<div class="post-media">${p.media_type === 'video'
      ? html`<video src="${p.media_url}" poster="${p.media_url.startsWith('/media/') ? p.media_url.replace('.mp4', '.jpg') : ''}" controls playsinline preload="metadata"></video>${p.music ? html`<div class="badge">${icon('music', 'xs')}${p.music}</div>` : ''}`
      : html`<img src="${p.media_url}" alt="" loading="lazy" data-action="zoom">`}</div>` : ''}
  <div class="post-actions">
    <button class="act like ${p.viewer.liked ? 'on' : ''}" data-action="like" data-id="${p.id}" aria-label="Me gusta">${icon('heart')}<span>${p.counts.likes ? fmt(p.counts.likes) : ''}</span></button>
    <button class="act" data-action="comments" data-id="${p.id}" aria-label="Comentarios">${icon('message')}<span>${p.counts.comments ? fmt(p.counts.comments) : ''}</span></button>
    <button class="act repost ${p.viewer.reposted ? 'on' : ''}" data-action="repost" data-id="${p.id}" aria-label="Compartir en mi perfil">${icon('repeat')}<span>${p.counts.reposts ? fmt(p.counts.reposts) : ''}</span></button>
    <button class="act" data-action="share" data-id="${p.id}" aria-label="Enviar">${icon('send')}</button>
    <span class="grow"></span>
    <button class="act save ${p.viewer.saved ? 'on' : ''}" data-action="save" data-id="${p.id}" aria-label="Guardar">${icon('bookmark')}</button>
  </div>
  ${!full && p.counts.comments ? html`<div class="post-foot"><button data-action="comments" data-id="${p.id}">Ver ${p.counts.comments === 1 ? 'el comentario' : `los ${p.counts.comments} comentarios`}</button></div>` : ''}`;
}

// Cache of loaded posts so actions can find authors etc.
export const postCache = new Map();
export const cachePosts = posts => { for (const p of posts) { postCache.set(p.id, p); if (p.original) postCache.set(p.original.id, p.original); } return posts; };

function updateCounts(id, sel, active, count) {
  $$(`[data-action="${sel}"][data-id="${id}"]`).forEach(b => {
    b.classList.toggle('on', active);
    const s = b.querySelector('span'); if (s && count !== undefined) s.textContent = count ? fmt(count) : '';
    if (active) { const svg = b.querySelector('svg'); svg?.classList.remove('pop'); void svg?.offsetWidth; svg?.classList.add('pop'); }
  });
}
on('like', async el => {
  const id = +el.dataset.id;
  const was = el.classList.contains('on');
  updateCounts(id, 'like', !was);
  try { const r = await api.post(`/api/posts/${id}/like`); updateCounts(id, 'like', r.active, r.count); }
  catch (e) { updateCounts(id, 'like', was); toast(e.message, { error: true }); }
});
on('save', async el => {
  const id = +el.dataset.id;
  try { const r = await api.post(`/api/posts/${id}/save`); updateCounts(id, 'save', r.active); toast(r.active ? 'Guardado en tu colección' : 'Eliminado de guardados', { icon: 'bookmark' }); }
  catch (e) { toast(e.message, { error: true }); }
});
on('repost', async el => {
  const id = +el.dataset.id;
  try { const r = await api.post(`/api/posts/${id}/repost`); updateCounts(id, 'repost', r.active, r.count); toast(r.active ? 'Compartido en tu perfil' : 'Ya no lo compartes', { icon: 'repeat' }); }
  catch (e) { toast(e.message, { error: true }); }
});
on('zoom', el => lightbox(el.src));
on('share', el => sharePost(+el.dataset.id));
export async function sharePost(id) {
  const url = `${location.origin}/p/${id}`;
  if (navigator.share) { try { await navigator.share({ title: 'Llaves de Amor', text: 'Mira esto en Llaves de Amor', url }); return; } catch { /* cancelado */ } }
  try { await navigator.clipboard.writeText(url); toast('Enlace copiado', { icon: 'link' }); } catch { toast(url); }
}
on('post-more', el => {
  const id = +el.dataset.id;
  const p = postCache.get(id);
  const mine = p?.author.id === state.me.id;
  const mod = ['admin', 'moderator'].includes(state.me.role);
  actionSheet([
    { icon: 'link', label: 'Copiar enlace', run: () => sharePost(id) },
    { icon: 'message', label: 'Abrir publicación', run: () => navigate(`/p/${id}`) },
    p && !mine && { icon: 'user', label: p.viewer.following ? `Dejar de seguir a @${p.author.username}` : `Seguir a @${p.author.username}`, run: () => toggleFollow(p.author.username) },
    !mine && { icon: 'flag', label: 'Reportar publicación', danger: true, run: () => report('post', id) },
    p && !mine && { icon: 'ban', label: `Bloquear a @${p.author.username}`, danger: true, run: () => blockUser(p.author.username) },
    (mine || mod) && { icon: 'trash', label: 'Eliminar publicación', danger: true, run: async () => {
      if (!await confirmDialog('¿Eliminar esta publicación? Esta acción no se puede deshacer.', { ok: 'Eliminar', danger: true })) return;
      try { await api.del(`/api/posts/${id}`); $$(`[data-post="${id}"]`).forEach(x => x.remove()); toast('Publicación eliminada'); } catch (e) { toast(e.message, { error: true }); }
    } },
  ]);
});
export async function toggleFollow(username) {
  try {
    const r = await api.post(`/api/users/${username}/follow`);
    for (const p of postCache.values()) if (p.author.username === username) p.viewer.following = r.following;
    toast(r.following ? `Ahora sigues a @${username}` : `Dejaste de seguir a @${username}`, { icon: 'user' });
    return r;
  } catch (e) { toast(e.message, { error: true }); }
}
on('follow', async el => {
  const r = await toggleFollow(el.dataset.user);
  if (!r) return;
  $$(`[data-action="follow"][data-user="${el.dataset.user}"]`).forEach(b => {
    b.classList.toggle('btn-primary', !r.following); b.classList.toggle('btn-outline', r.following);
    b.classList.toggle('on', r.following);
    b.textContent = r.following ? 'Siguiendo' : 'Seguir';
  });
});
export async function blockUser(username) {
  if (!await confirmDialog(`¿Bloquear a @${username}? No verás su contenido y no podrá interactuar contigo.`, { ok: 'Bloquear', danger: true })) return;
  try { const r = await api.post(`/api/users/${username}/block`); toast(r.blocked ? `Has bloqueado a @${username}` : `Has desbloqueado a @${username}`); if (r.blocked) navigate('/'); }
  catch (e) { toast(e.message, { error: true }); }
}

/* -------------------------------- Reports -------------------------------- */
let reasonsCache;
export async function report(target_type, target_id) {
  reasonsCache ??= (await api.get('/api/reports/reasons')).reasons;
  const m = openModal(html`
    <p class="muted" style="margin-top:0">Tu reporte es confidencial. Nuestro equipo de moderación lo revisará con cuidado.</p>
    <form id="report-form">
      <div class="stack" style="gap:8px;margin-bottom:14px">${reasonsCache.map((r, i) => html`<label class="row" style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;cursor:pointer"><input type="radio" name="reason" value="${r}" ${i === 0 ? 'checked' : ''}>${r}</label>`)}</div>
      <div class="field"><label>Detalles (opcional)</label><textarea class="textarea" name="details" maxlength="500" style="min-height:70px"></textarea></div>
      <button class="btn btn-danger btn-block">Enviar reporte</button>
    </form>`, { title: 'Reportar' });
  $('#report-form', m.el).onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    try { const r = await api.post('/api/reports', { target_type, target_id, ...d }); m.close(); toast(r.message, { icon: 'shield' }); }
    catch (err) { toast(err.message, { error: true }); }
  };
}

/* ------------------------------- Comments -------------------------------- */
function commentItem(c, postOwnerId) {
  const canDelete = c.author.id === state.me.id || postOwnerId === state.me.id || ['admin', 'moderator'].includes(state.me.role);
  return html`<div class="comment" data-comment="${c.id}">
    <a href="/u/${c.author.username}">${avatar(c.author, 'sm')}</a>
    <div class="grow">
      <div class="bubble"><a href="/u/${c.author.username}">${nameLine(c.author)}</a><p>${richText(c.body)}</p></div>
      <div class="comment-meta"><span>${timeAgo(c.created_at)}</span>${c.under_review ? html`<span class="tag danger">En revisión</span>` : ''}
        ${c.author.id !== state.me.id ? html`<button data-action="report-comment" data-id="${c.id}">Reportar</button>` : ''}
        ${canDelete ? html`<button data-action="delete-comment" data-id="${c.id}">Eliminar</button>` : ''}</div>
    </div></div>`;
}
export async function renderComments(container, postId, ownerId) {
  mount(container, loading());
  const { comments } = await api.get(`/api/posts/${postId}/comments`);
  mount(container, html`
    <div class="comment-list">${comments.length ? comments.map(c => commentItem(c, ownerId)) : html`<p class="muted center" style="padding:20px 0">Aún no hay comentarios. ¡Sé el primero en animar!</p>`}</div>
    <form class="comment-form">${avatar(state.me, 'sm')}<input class="input" name="body" placeholder="Escribe un comentario amable…" maxlength="1000" autocomplete="off" required>
      <button class="icon-btn" aria-label="Enviar">${icon('send')}</button></form>`);
  const form = container.querySelector('.comment-form');
  form.onsubmit = async e => {
    e.preventDefault();
    const input = form.body; const body = input.value.trim();
    if (!body) return;
    input.disabled = true;
    try {
      const { comment } = await api.post(`/api/posts/${postId}/comments`, { body });
      const list = container.querySelector('.comment-list');
      if (list.querySelector('p.muted')) list.innerHTML = '';
      list.insertAdjacentHTML('beforeend', commentItem(comment, ownerId).s);
      input.value = '';
      $$(`[data-action="comments"][data-id="${postId}"] span`).forEach(s => s.textContent = fmt((+s.textContent || 0) + 1));
      if (comment.under_review) toast('Tu comentario será revisado antes de mostrarse públicamente.', { icon: 'shield' });
    } catch (err) { toast(err.message, { error: true }); }
    input.disabled = false; input.focus();
  };
}
on('comments', el => {
  const id = +el.dataset.id;
  const m = openModal(html`<div id="cm"></div>`, { title: 'Comentarios' });
  renderComments($('#cm', m.el), id, postCache.get(id)?.author.id).then(() => $('#cm input', m.el)?.focus());
});
on('report-comment', el => report('comment', +el.dataset.id));
on('delete-comment', async el => {
  if (!await confirmDialog('¿Eliminar este comentario?', { ok: 'Eliminar', danger: true })) return;
  try { await api.del(`/api/comments/${el.dataset.id}`); $(`[data-comment="${el.dataset.id}"]`)?.remove(); } catch (e) { toast(e.message, { error: true }); }
});

/* -------------------------------- Composer ------------------------------- */
const KINDS = [['text', 'edit', 'Publicación'], ['photo', 'image', 'Foto o video'], ['verse', 'book', 'Versículo'], ['testimony', 'flame', 'Testimonio']];
export async function openComposer({ kind = 'text', verse_ref = '', community = null, onPosted } = {}) {
  let file = null;
  let mine = [];
  try { mine = (await api.get('/api/communities?filter=mine')).communities.filter(c => c.membership?.status === 'active'); } catch { /* */ }
  const m = openModal(html`
    <div class="row" style="margin-bottom:14px">${avatar(state.me)}<div><b>${state.me.display_name}</b><div class="small muted">@${state.me.username}</div></div></div>
    <div class="kind-tabs" role="tablist">${KINDS.map(([k, ic, l]) => html`<button class="chip ${k === kind ? 'active' : ''}" data-kind="${k}" type="button">${icon(ic, 'xs')}${l}</button>`)}</div>
    <form id="compose-form">
      <textarea class="textarea" name="body" maxlength="2200" placeholder="" autofocus style="min-height:120px;border:0;padding:4px 2px;font-size:17px;box-shadow:none"></textarea>
      <div id="verse-box" class="field" hidden><label>Referencia bíblica</label><input class="input" name="verse_ref" placeholder="Ej.: Juan 3:16, Salmos 23:1-3, Fil 4:13" value="${verse_ref}"><div id="verse-prev"></div></div>
      <div id="media-box" hidden>
        <label class="media-drop" id="drop">${icon('image', 'lg')}<div style="margin-top:8px;font-weight:600">Añade una foto o un video</div><div class="small faint">JPG, PNG, WEBP, GIF, MP4, WEBM o MOV · hasta 100 MB</div>
          <input type="file" name="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden></label>
        <div id="media-prev"></div>
        <div class="field" id="music-field" hidden style="margin-top:12px"><label>Música (opcional)</label><input class="input" name="music" maxlength="80" placeholder="Canción — Artista"></div>
      </div>
      ${mine.length ? html`<div class="field" style="margin-top:12px"><label>Publicar en</label><select class="select" name="community_id"><option value="">Mi perfil (público)</option>
        ${mine.map(c => html`<option value="${c.id}" ${community === c.id ? 'selected' : ''}>${c.name}${c.privacy === 'private' ? ' 🔒' : ''}</option>`)}</select></div>` : ''}
      <div id="progress" class="progress" hidden style="margin-top:12px"><i style="width:0"></i></div>
    </form>`, { title: 'Crear publicación', foot: html`<span class="small faint grow" id="count">0 / 2200</span><button class="btn btn-primary" id="post-btn">Publicar</button>` });
  const el = m.el, form = $('#compose-form', el), ta = form.body;
  const placeholders = { text: '¿Qué hay en tu corazón hoy?', photo: 'Escribe un pie de foto…', verse: '¿Por qué te habla este versículo? (opcional)', testimony: 'Comparte lo que Dios ha hecho en tu vida…' };
  const setKind = k => {
    kind = k;
    $$('[data-kind]', el).forEach(b => b.classList.toggle('active', b.dataset.kind === k));
    $('#verse-box', el).hidden = k !== 'verse';
    $('#media-box', el).hidden = !(k === 'photo' || k === 'testimony');
    ta.placeholder = placeholders[k];
  };
  setKind(kind);
  $$('[data-kind]', el).forEach(b => b.onclick = () => setKind(b.dataset.kind));
  ta.oninput = () => { $('#count', el).textContent = `${ta.value.length} / 2200`; };
  const vInput = form.verse_ref;
  const preview = debounce(async () => {
    const v = vInput.value.trim();
    if (!v) return mount($('#verse-prev', el), '');
    try { const p = await api.get(`/api/bible/passage?ref=${encodeURIComponent(v)}`); mount($('#verse-prev', el), html`<div class="verse-preview">${p.text}<div class="small gold" style="font-family:var(--font);font-weight:700;margin-top:6px">${p.ref} · RV1909</div></div>`); }
    catch { mount($('#verse-prev', el), html`<p class="small muted">No encontramos esa referencia todavía…</p>`); }
  }, 350);
  vInput.oninput = preview; if (verse_ref) preview();
  const fileInput = form.file;
  fileInput.onchange = () => {
    file = fileInput.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const isVideo = file.type.startsWith('video');
    $('#drop', el).hidden = true;
    $('#music-field', el).hidden = !isVideo;
    mount($('#media-prev', el), html`<div class="media-preview">${isVideo ? html`<video src="${url}" controls playsinline></video>` : html`<img src="${url}" alt="">`}
      <button class="icon-btn" type="button" id="rm-media" aria-label="Quitar">${icon('x')}</button></div>`);
    $('#rm-media', el).onclick = () => { file = null; fileInput.value = ''; mount($('#media-prev', el), ''); $('#drop', el).hidden = false; $('#music-field', el).hidden = true; };
  };
  $('#post-btn', el).onclick = async () => {
    const fd = new FormData();
    fd.append('kind', kind);
    fd.append('body', ta.value);
    if (kind === 'verse') fd.append('verse_ref', vInput.value);
    if (file && (kind === 'photo' || kind === 'testimony')) fd.append('file', file);
    if (form.music?.value) fd.append('music', form.music.value);
    if (form.community_id?.value) fd.append('community_id', form.community_id.value);
    const btn = $('#post-btn', el); btn.disabled = true; btn.textContent = 'Publicando…';
    const prog = $('#progress', el); if (file) prog.hidden = false;
    try {
      const r = await api.upload('/api/posts', fd, f => { prog.firstElementChild.style.width = `${Math.round(f * 100)}%`; });
      m.close();
      toast(r.notice || '¡Publicado! 🙌', { icon: r.notice ? 'shield' : 'check' });
      cachePosts([r.post]);
      if (onPosted) onPosted(r.post);
      else if (location.pathname === '/') { const feed = $('#feed'); feed?.insertAdjacentHTML('afterbegin', postCard(r.post).s); }
      else navigate(`/p/${r.post.id}`);
    } catch (e) { toast(e.message, { error: true }); btn.disabled = false; btn.textContent = 'Publicar'; }
  };
}

/* -------------------------------- Stories -------------------------------- */
let storyGroups = [];
export async function renderStories(el) {
  const { groups } = await api.get('/api/stories');
  storyGroups = groups;
  const mine = groups.find(g => g.self);
  mount(el, html`<div class="stories" role="list">
    <button class="story" data-action="${mine ? 'story-open' : 'story-new'}" data-i="${mine ? groups.indexOf(mine) : ''}" role="listitem">
      <div class="story-ring ${mine ? (mine.all_seen ? 'seen' : '') : 'seen'}">${avatar(state.me)}<span class="story-add" data-action="story-new">${icon('plus')}</span></div><span>Tu historia</span></button>
    ${groups.filter(g => !g.self).map(g => html`<button class="story" data-action="story-open" data-i="${groups.indexOf(g)}" role="listitem">
      <div class="story-ring ${g.all_seen ? 'seen' : ''}">${avatar(g.user)}</div><span>${g.user.username}</span></button>`)}
  </div>`);
}
on('story-new', () => {
  let file = null, bg = 'navy';
  const m = openModal(html`
    <form id="story-form">
      <div id="story-prev" class="bg-navy" style="aspect-ratio:9/12;border-radius:18px;display:grid;place-items:center;overflow:hidden;position:relative;color:#fff;margin-bottom:14px">
        <div id="story-prev-text" style="font-family:var(--serif);font-size:26px;font-style:italic;text-align:center;padding:24px;position:relative;z-index:1">Tu mensaje aquí</div></div>
      <div class="field"><label>Texto</label><input class="input" name="text" maxlength="200" placeholder="Un versículo, una oración, un pensamiento…" autofocus></div>
      <div class="row wrap" style="margin-bottom:14px">${['navy', 'gold', 'dawn', 'sea', 'rose'].map(b => html`<button type="button" class="bg-${b}" data-bg="${b}" style="width:36px;height:36px;border-radius:50%;border:3px solid ${b === 'navy' ? 'var(--gold)' : 'transparent'}" aria-label="Fondo ${b}"></button>`)}
        <span class="grow"></span><label class="btn btn-soft btn-sm">${icon('camera', 'sm')}Foto o video<input type="file" name="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden></label></div>
      <button class="btn btn-primary btn-block">Compartir historia</button>
      <p class="tiny faint center">Las historias desaparecen a las 24 horas.</p>
    </form>`, { title: 'Nueva historia' });
  const f = $('#story-form', m.el), prev = $('#story-prev', m.el);
  f.text.oninput = () => { $('#story-prev-text', m.el).textContent = f.text.value || 'Tu mensaje aquí'; };
  $$('[data-bg]', m.el).forEach(b => b.onclick = () => { bg = b.dataset.bg; prev.className = `bg-${bg}`; $$('[data-bg]', m.el).forEach(x => x.style.borderColor = x === b ? 'var(--gold)' : 'transparent'); });
  f.file.onchange = () => {
    file = f.file.files[0]; if (!file) return;
    const url = URL.createObjectURL(file);
    prev.querySelector('img,video')?.remove();
    prev.insertAdjacentHTML('afterbegin', file.type.startsWith('video') ? `<video src="${url}" autoplay muted loop playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>` : `<img src="${url}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" alt="">`);
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(); fd.append('text', f.text.value); fd.append('bg', bg); if (file) fd.append('file', file);
    try { await api.upload('/api/stories', fd); m.close(); toast('Historia compartida ✨'); const s = $('#stories'); if (s) renderStories(s); }
    catch (err) { toast(err.message, { error: true }); }
  };
});
on('story-open', el => openStoryViewer(+el.dataset.i));
function openStoryViewer(gi) {
  let si = 0, timer, raf, start;
  const root = document.createElement('div');
  root.className = 'story-viewer';
  document.body.append(root);
  document.body.style.overflow = 'hidden';
  const close = () => { clearTimeout(timer); cancelAnimationFrame(raf); root.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', key); const s = $('#stories'); if (s) renderStories(s); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); };
  document.addEventListener('keydown', key);
  const next = () => { const g = storyGroups[gi]; if (si < g.stories.length - 1) si++; else if (gi < storyGroups.length - 1) { gi++; si = 0; } else return close(); show(); };
  const prev = () => { if (si > 0) si--; else if (gi > 0) { gi--; si = 0; } show(); };
  function show() {
    clearTimeout(timer); cancelAnimationFrame(raf);
    const g = storyGroups[gi], s = g.stories[si];
    s.seen = true;
    api.post(`/api/stories/${s.id}/view`).catch(() => {});
    mount(root, html`<div class="story-frame ${s.media_url ? '' : 'bg-' + s.bg}">
      <div class="story-bars">${g.stories.map((_, i) => html`<div><i style="width:${i < si ? 100 : 0}%"></i></div>`)}</div>
      <div class="story-head"><a href="/u/${g.user.username}" data-close-story>${avatar(g.user, 'sm')}</a><b>${g.user.display_name}</b><span style="opacity:.7;font-size:13px">${timeAgo(s.created_at)}</span><span class="grow"></span><button class="icon-btn" data-x aria-label="Cerrar">${icon('x')}</button></div>
      ${s.media_type === 'video' ? html`<video src="${s.media_url}" autoplay playsinline muted></video>` : s.media_url ? html`<img src="${s.media_url}" alt="">` : ''}
      ${s.text ? html`<div class="story-text ${s.media_url ? 'caption' : ''}">${s.text}</div>` : ''}
      <button class="story-tap l" aria-label="Anterior"></button><button class="story-tap r" aria-label="Siguiente"></button>
    </div>`);
    root.querySelector('[data-x]').onclick = close;
    root.querySelector('[data-close-story]').onclick = close;
    root.querySelector('.story-tap.l').onclick = prev;
    root.querySelector('.story-tap.r').onclick = next;
    root.onclick = e => { if (e.target === root) close(); };
    const bar = root.querySelectorAll('.story-bars i')[si];
    const vid = root.querySelector('video');
    const dur = vid ? 8000 : 5000;
    start = performance.now();
    const tick = t => { bar.style.width = `${Math.min(100, (t - start) / dur * 100)}%`; if (t - start < dur) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    timer = setTimeout(next, dur);
  }
  show();
}

/* ---------------------------------- Rail --------------------------------- */
export async function rail(el) {
  mount(el, html`<div class="rail-search"><form class="input-icon" data-search>${icon('search', 'sm')}<input class="input search-input" name="q" placeholder="Buscar en Llaves de Amor" autocomplete="off"></form></div><div id="rail-body">${loading()}</div>`);
  el.querySelector('[data-search]').onsubmit = e => { e.preventDefault(); const q = e.target.q.value.trim(); if (q) navigate(`/buscar?q=${encodeURIComponent(q)}`); };
  const [today, sugg, trend, events] = await Promise.all([
    api.get('/api/bible/today'), api.get('/api/suggestions'), api.get('/api/trending'), api.get('/api/events'),
  ]).catch(() => [null, { users: [] }, { tags: [] }, { events: [] }]);
  const body = $('#rail-body', el);
  if (!body) return;
  mount(body, html`
    ${today ? verseOfDayCard(today.verse) : ''}
    ${today?.challenge ? html`<a class="card challenge" href="/biblia"><div class="ic">${icon('target')}</div><div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.1em;font-weight:700">Reto de hoy</div><b>${today.challenge.title}</b><div class="small muted">${today.challenge.text}</div></div></a>` : ''}
    <div class="card"><div class="card-head"><h3>A quién seguir</h3><a href="/descubrir">Ver más</a></div>
      ${sugg.users.slice(0, 4).map(u => userRow(u))}<div style="height:8px"></div></div>
    ${trend.tags.length ? html`<div class="card"><div class="card-head"><h3>Tendencias</h3></div>
      ${trend.tags.slice(0, 6).map(t => html`<a class="trend" href="/tag/${t.tag}"><b>#${t.tag}</b><small>${t.count} ${t.count === 1 ? 'publicación' : 'publicaciones'}</small></a>`)}<div style="height:8px"></div></div>` : ''}
    ${events.events.length ? html`<div class="card"><div class="card-head"><h3>Próximos eventos</h3><a href="/comunidades">Ver todos</a></div>${events.events.slice(0, 3).map(eventRow)}</div>` : ''}
    <div class="rail-foot">© 2026 Llaves de Amor<br><a href="/premium">Premium</a> · <a href="/premium#iglesias">Iglesias</a> · <a href="/premium#mercado">Mercado</a> · <a href="/ajustes">Privacidad</a><br>Texto bíblico: Reina-Valera 1909 (dominio público)</div>`);
}
export function verseOfDayCard(v, big = false) {
  return html`<div class="card votd ${big ? 'big' : ''}"><div class="eyebrow">${icon('key', 'xs')}Llave del día</div><p>${v.text}</p><cite>${v.ref} · RV1909</cite>
    <div class="actions"><button class="btn btn-sm btn-glass" data-action="share-verse" data-ref="${v.ref}">${icon('share', 'sm')}Compartir</button>
    <a class="btn btn-sm btn-glass" href="/biblia/leer/${v.book}/${v.chapter}">${icon('book', 'sm')}Leer capítulo</a></div></div>`;
}
on('share-verse', el => openComposer({ kind: 'verse', verse_ref: el.dataset.ref }));
export function userRow(u, { showFollow = true } = {}) {
  return html`<div class="user-row"><a href="/u/${u.username}">${avatar(u)}</a><a class="who" href="/u/${u.username}">${nameLine(u)}<small>@${u.username}${u.followers !== undefined ? ` · ${fmt(u.followers)} seguidores` : ''}</small></a>
    ${showFollow && u.id !== state.me.id ? followBtn(u.username, u.following) : ''}</div>`;
}
export const followBtn = (username, following, size = 'btn-sm') =>
  html`<button class="btn ${size} ${following ? 'btn-outline on' : 'btn-primary'}" data-action="follow" data-user="${username}">${following ? 'Siguiendo' : 'Seguir'}</button>`;
const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
export function eventRow(e) {
  const d = new Date(e.starts_at * 1000);
  const time = d.toLocaleString('es', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return html`<div class="event" data-event="${e.id}">
    <div class="event-date"><small>${MESES[d.getMonth()]}</small><b>${d.getDate()}</b></div>
    <div class="grow"><h4>${e.title}</h4>
      <div class="small muted">${[time, e.online ? 'En línea' : e.location].filter(Boolean).join(' · ')}</div>
      ${e.community_name ? html`<a class="small gold" href="/c/${e.community_slug}">${e.community_name}</a>` : ''}
      <div class="row" style="margin-top:8px"><button class="btn btn-xs ${e.attending ? 'btn-outline' : 'btn-primary'}" data-action="rsvp" data-id="${e.id}">${e.attending ? '✓ Asistiré' : e.ticket_price_cents ? `Entradas · ${(e.ticket_price_cents / 100).toFixed(2)} €` : 'Asistiré'}</button>
      <span class="tiny faint" data-going="${e.id}">${e.going} ${e.going === 1 ? 'asistente' : 'asistentes'}</span></div>
    </div></div>`;
}
on('rsvp', async el => {
  try {
    const r = await api.post(`/api/events/${el.dataset.id}/rsvp`);
    $$(`[data-action="rsvp"][data-id="${el.dataset.id}"]`).forEach(b => { b.className = `btn btn-xs ${r.attending ? 'btn-outline' : 'btn-primary'}`; b.textContent = r.attending ? '✓ Asistiré' : 'Asistiré'; });
    $$(`[data-going="${el.dataset.id}"]`).forEach(s => s.textContent = `${r.going} ${r.going === 1 ? 'asistente' : 'asistentes'}`);
    toast(r.attending ? '¡Nos vemos allí! 🙌' : 'Asistencia cancelada', { icon: 'calendar' });
  } catch (e) { toast(e.message, { error: true }); }
});

/* ----------------------------- Infinite feed ----------------------------- */
export function infiniteFeed(container, fetchPage, { emptyTpl } = {}) {
  let next = {}, busy = false, done = false;
  const sentinel = document.createElement('div');
  sentinel.style.height = '1px';
  container.after(sentinel);
  const load = async () => {
    if (busy || done) return;
    busy = true;
    const spin = document.createElement('div'); spin.className = 'spinner'; container.after(spin);
    try {
      const r = await fetchPage(next);
      cachePosts(r.posts);
      if (!r.posts.length && !container.children.length) mount(container, emptyTpl || empty('home', 'Nada por aquí todavía', 'Sigue a más personas o únete a comunidades para llenar tu inicio.'));
      else container.insertAdjacentHTML('beforeend', r.posts.map(p => postCard(p).s).join(''));
      next = r.next || {}; done = !r.next;
    } catch (e) { toast(e.message, { error: true }); done = true; }
    spin.remove(); busy = false;
  };
  const io = new IntersectionObserver(es => es[0].isIntersecting && load(), { rootMargin: '800px' });
  io.observe(sentinel);
  load();
  return () => { io.disconnect(); sentinel.remove(); };
}
export { esc, raw };
