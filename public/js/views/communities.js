import { api } from '../api.js';
import { html, mount, icon, avatar, nameLine, fmt, $, $$, toast, loading, empty, openModal, confirmDialog } from '../ui.js';
import { layout, state, navigate } from '../app.js';
import { postCard, cachePosts, eventRow, openComposer } from '../components.js';
import { communityCard } from './discover.js';

export async function render({ view, params, query }) {
  if (view === 'community') return renderCommunity(params[0], query.get('tab') || 'publicaciones');
  const main = layout('communities');
  const filter = query.get('filtro') || 'todas';
  const cat = query.get('categoria') || '';
  mount(main, html`
    <div class="page-title"><div><h1>Comunidades</h1><p>Grupos de oración, estudios bíblicos, eventos y amistad en la fe</p></div>
      <button class="btn btn-primary btn-sm" data-action="new-community">${icon('plus', 'sm')}Crear</button></div>
    <div class="tabs"><a class="tab ${filter === 'todas' && !cat ? 'active' : ''}" href="/comunidades">Explorar</a><a class="tab ${filter === 'mias' ? 'active' : ''}" href="/comunidades?filtro=mias">Mis comunidades</a><a class="tab ${filter === 'eventos' ? 'active' : ''}" href="/comunidades?filtro=eventos">Eventos</a></div>
    <div id="clist">${loading()}</div>`);
  if (filter === 'eventos') {
    const { events } = await api.get('/api/events');
    return mount($('#clist'), events.length ? html`<div class="card">${events.map(eventRow)}</div>` : empty('calendar', 'No hay eventos próximos', 'Únete a comunidades para ver y organizar eventos.'));
  }
  const r = await api.get(`/api/communities${filter === 'mias' ? '?filter=mine' : cat ? `?category=${encodeURIComponent(cat)}` : ''}`);
  mount($('#clist'), html`
    ${filter !== 'mias' ? html`<div class="chips" style="margin-bottom:16px"><a class="chip ${!cat ? 'active' : ''}" href="/comunidades">Todas</a>${r.categories.map(c => html`<a class="chip ${cat === c ? 'active' : ''}" href="/comunidades?categoria=${encodeURIComponent(c)}">${c}</a>`)}</div>` : ''}
    ${r.communities.length ? html`<div class="grid-2">${r.communities.map(communityCard)}</div>`
      : empty('users', filter === 'mias' ? 'Aún no te has unido a ninguna comunidad' : 'Sin comunidades en esta categoría', 'Crea una y reúne a otros creyentes.', html`<button class="btn btn-primary" data-action="new-community">Crear comunidad</button>`)}`);
}

import { on } from '../ui.js';
on('new-community', async () => {
  const { categories } = await api.get('/api/communities');
  const m = openModal(html`<form id="cform">
    <div class="field"><label>Nombre</label><input class="input" name="name" maxlength="60" required autofocus placeholder="Ej.: Estudio bíblico de los jueves"></div>
    <div class="field"><label>Descripción</label><textarea class="textarea" name="description" maxlength="500" placeholder="¿Para quién es esta comunidad y qué harán juntos?"></textarea></div>
    <div class="field"><label>Categoría</label><select class="select" name="category">${categories.map(c => html`<option>${c}</option>`)}</select></div>
    <div class="field"><label>Privacidad</label>
      <label class="row" style="padding:12px;border:1px solid var(--border);border-radius:12px;cursor:pointer;margin-bottom:6px"><input type="radio" name="privacy" value="public" checked>${icon('globe', 'sm')}<div><b>Pública</b><div class="small muted">Cualquiera puede ver y unirse</div></div></label>
      <label class="row" style="padding:12px;border:1px solid var(--border);border-radius:12px;cursor:pointer"><input type="radio" name="privacy" value="private">${icon('lock', 'sm')}<div><b>Privada</b><div class="small muted">Solo los miembros aprobados ven las publicaciones</div></div></label></div>
    <div class="field"><label>Imagen de portada (opcional)</label><input class="input" type="file" name="file" accept="image/*"></div>
    <button class="btn btn-primary btn-block">Crear comunidad</button></form>`, { title: 'Nueva comunidad' });
  $('#cform', m.el).onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (!e.target.file.files[0]) fd.delete('file');
    try { const r = await api.upload('/api/communities', fd); m.close(); toast('¡Comunidad creada! 🎉'); navigate(`/c/${r.community.slug}`); }
    catch (err) { toast(err.message, { error: true }); }
  };
});

async function renderCommunity(slug, tab) {
  const main = layout('community');
  mount(main, loading());
  let d;
  try { d = await api.get(`/api/communities/${slug}`); } catch (e) { return mount(main, empty('users', 'Comunidad no encontrada', e.message)); }
  cachePosts(d.posts);
  const c = d.community, m = c.membership;

  const joinLabel = !m ? (c.privacy === 'private' ? 'Solicitar unirse' : 'Unirse') : m.status === 'pending' ? 'Solicitud enviada' : m.role === 'owner' ? 'Administras' : 'Miembro ✓';
  const TABS = [['publicaciones', 'Publicaciones'], ['eventos', 'Eventos'], ['miembros', 'Miembros'], ['info', 'Información']];
  mount(main, html`
    <div class="comm-hero" style="background-image:url(${c.cover || '/media/cover-dawn.jpg'})"><div class="in">
      <div><span class="tag">${c.privacy === 'private' ? icon('lock', 'xs') : icon('globe', 'xs')}${c.privacy === 'private' ? 'Privada' : 'Pública'} · ${c.category}</span>
        <h1>${c.name}</h1><div class="small" style="opacity:.8">${fmt(c.members)} ${c.members === 1 ? 'miembro' : 'miembros'}</div></div>
      <button class="btn ${m ? 'btn-outline' : 'btn-gold'}" id="join" ${m?.role === 'owner' ? 'disabled' : ''} style="${m ? 'background:rgba(255,255,255,.15);color:#fff;border-color:rgba(255,255,255,.3)' : ''}">${joinLabel}</button></div></div>
    ${d.pending.length ? html`<div class="card card-pad" style="margin-top:16px"><b>Solicitudes pendientes (${d.pending.length})</b>${d.pending.map(u => html`<div class="user-row" style="padding:10px 0">${avatar(u, 'sm')}<div class="who">${nameLine(u)}<small>@${u.username}</small></div>
      <button class="btn btn-xs btn-primary" data-req="${u.id}" data-ok="1">Aprobar</button><button class="btn btn-xs btn-soft" data-req="${u.id}">Rechazar</button></div>`)}</div>` : ''}
    <div class="tabs" style="margin-top:18px">${TABS.map(([k, l]) => html`<a class="tab ${tab === k ? 'active' : ''}" href="/c/${slug}?tab=${k}">${l}</a>`)}</div>
    <div id="ctab"></div>`);
  $('#join').onclick = async () => {
    if (m && !await confirmDialog(`¿Salir de ${c.name}?`, { ok: 'Salir' })) return;
    try { const r = await api.post(`/api/communities/${slug}/join`); toast(!r.membership ? 'Has salido de la comunidad' : r.membership.status === 'pending' ? 'Solicitud enviada a los administradores' : `¡Bienvenido a ${c.name}! 🙌`); renderCommunity(slug, tab); }
    catch (e) { toast(e.message, { error: true }); }
  };
  $$('[data-req]').forEach(b => b.onclick = async () => { await api.post(`/api/communities/${slug}/requests/${b.dataset.req}`, { approve: !!b.dataset.ok }); renderCommunity(slug, tab); });
  const el = $('#ctab');
  if (!d.can_view) return mount(el, html`<div class="card lock-panel"><div class="ic">${icon('lock', 'lg')}</div><h3>Esta comunidad es privada</h3><p class="muted">Solicita unirte para ver sus publicaciones, eventos y conversaciones.</p></div>`);
  const active = m?.status === 'active';
  if (tab === 'publicaciones') {
    mount(el, html`${active ? html`<div class="card composer" style="display:flex">${avatar(state.me)}<button class="composer-fake" id="cpost">Comparte algo con ${c.name}…</button></div>` : ''}
      <div class="feed" id="cfeed">${d.posts.length ? d.posts.map(p => postCard(p)) : empty('message', 'Aún no hay publicaciones', active ? '¡Empieza la conversación!' : 'Únete para participar.')}</div>`);
    $('#cpost')?.addEventListener('click', () => openComposer({ community: c.id, onPosted: () => renderCommunity(slug, tab) }));
  } else if (tab === 'eventos') {
    mount(el, html`${active ? html`<button class="btn btn-primary btn-sm" id="new-ev" style="margin-bottom:14px">${icon('calendar', 'sm')}Organizar evento</button>` : ''}
      ${d.events.length ? html`<div class="card">${d.events.map(eventRow)}</div>` : empty('calendar', 'No hay eventos próximos', active ? 'Organiza el primero: un estudio, una vigilia, una salida…' : '')}`);
    $('#new-ev')?.addEventListener('click', () => newEvent(slug, () => renderCommunity(slug, tab)));
  } else if (tab === 'miembros') {
    mount(el, html`<div class="card">${d.members.map(u => html`<div class="user-row"><a href="/u/${u.username}">${avatar(u)}</a><a class="who" href="/u/${u.username}">${nameLine(u)}<small>@${u.username}</small></a>
      ${u.role === 'owner' ? html`<span class="tag gold">Fundador</span>` : u.role === 'admin' ? html`<span class="tag">Admin</span>` : ''}</div>`)}<div style="height:8px"></div></div>
      ${c.members > d.members.length ? html`<p class="small muted center">y ${c.members - d.members.length} más</p>` : ''}`);
  } else {
    mount(el, html`<div class="card card-pad"><h3 style="margin-top:0">Acerca de</h3><p style="white-space:pre-wrap">${c.description || 'Sin descripción.'}</p>
      <div class="stack small muted" style="gap:8px"><span>${icon('users', 'xs')} ${fmt(c.members)} miembros</span><span>${icon(c.privacy === 'private' ? 'lock' : 'globe', 'xs')} ${c.privacy === 'private' ? 'Privada: solo los miembros ven el contenido' : 'Pública: cualquiera puede ver y unirse'}</span><span>${icon('hash', 'xs')} ${c.category}</span></div>
      <h3>Normas</h3><ul class="small muted" style="padding-left:18px;margin:0"><li>Habla con amor y respeto (Efesios 4:29).</li><li>Nada de spam, ventas no solicitadas ni estafas.</li><li>Protege la privacidad de las peticiones de oración.</li><li>Reporta lo que incumpla las normas: los moderadores lo revisarán.</li></ul></div>`);
  }
}
function newEvent(slug, done) {
  const isOrg = ['church', 'creator'].includes(state.me.account_type);
  const m = openModal(html`<form id="evform">
    <div class="field"><label>Título</label><input class="input" name="title" required maxlength="100" autofocus placeholder="Ej.: Vigilia de oración"></div>
    <div class="field"><label>Fecha y hora</label><input class="input" type="datetime-local" name="starts_at" required></div>
    <div class="field"><label>Lugar</label><input class="input" name="location" maxlength="120" placeholder="Dirección o enlace"></div>
    <label class="toggle-row"><span>Evento en línea</span><span class="switch"><input type="checkbox" name="online"><span></span></span></label>
    <div class="field"><label>Descripción</label><textarea class="textarea" name="description" maxlength="1000"></textarea></div>
    ${isOrg ? html`<div class="field"><label>Precio de la entrada (€, 0 = gratis)</label><input class="input" type="number" name="ticket_price" min="0" step="0.01" value="0"><span class="tiny faint">Llaves de Amor cobra una comisión del 5% en las entradas de pago.</span></div>` : ''}
    <button class="btn btn-primary btn-block">Publicar evento</button></form>`, { title: 'Organizar evento' });
  $('#evform', m.el).onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target)); d.online = !!d.online;
    try { await api.post(`/api/communities/${slug}/events`, d); m.close(); toast('Evento publicado 📅'); done(); } catch (err) { toast(err.message, { error: true }); }
  };
}
