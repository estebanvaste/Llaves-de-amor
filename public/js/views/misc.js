import { api } from '../api.js';
import { html, mount, icon, avatar, timeAgo, $, $$, toast, loading, empty, confirmDialog } from '../ui.js';
import { layout, state, refreshBadges, setTheme, logout, loadMe } from '../app.js';

export async function render(ctx) {
  return ({ notifications, premium, admin, settings })[ctx.view](ctx);
}

/* ----------------------------- Notificaciones ----------------------------- */
const N_ICON = { like: 'heart', comment: 'message', follow: 'user', repost: 'repeat', prayer: 'pray', mention: 'message', community: 'users', event: 'calendar', moderation: 'shield', experience: 'quote' };
const nLink = n => n.entity_type === 'post' ? `/p/${n.entity_id}` : n.entity_type === 'prayer' ? '/oracion' : n.entity_type === 'experience' ? '/experiencias?filtro=mias' : n.entity_type === 'user' && n.actor ? `/u/${n.actor.username}`
  : n.entity_type === 'community' ? '/comunidades' : '/notificaciones';
async function notifications() {
  const main = layout('notifications');
  mount(main, html`<div class="page-title"><div><h1>Notificaciones</h1><p>Lo que ha pasado en tu comunidad</p></div></div><div class="card" id="nlist">${loading()}</div>`);
  const { notifications: list } = await api.get('/api/notifications');
  const groups = [['Nuevas', list.filter(n => !n.read)], ['Anteriores', list.filter(n => n.read)]].filter(g => g[1].length);
  mount($('#nlist'), list.length ? html`${groups.map(([t, items]) => html`<div class="card-head"><h3>${t}</h3></div>
    ${items.map(n => html`<a class="user-row" href="${nLink(n)}" style="${n.read ? '' : 'background:var(--gold-soft)'}">
      <div style="position:relative">${n.actor ? avatar(n.actor) : html`<div class="anon-avatar">${icon(N_ICON[n.type] || 'bell', 'sm')}</div>`}
        ${n.actor ? html`<span style="position:absolute;right:-4px;bottom:-4px;width:20px;height:20px;border-radius:50%;background:var(--gold);color:#fff;display:grid;place-items:center">${icon(N_ICON[n.type] || 'bell', 'xs')}</span>` : ''}</div>
      <div class="who"><div style="white-space:normal">${n.text}</div><small>${timeAgo(n.created_at)}</small></div></a>`)}`)}<div style="height:8px"></div>`
    : empty('bell', 'Sin notificaciones', 'Cuando alguien interactúe contigo, lo verás aquí.'));
  if (list.some(n => !n.read)) { await api.post('/api/notifications/read'); state.unread = 0; refreshBadges(); }
}

/* --------------------------------- Premium -------------------------------- */
const MARKET = [
  ['photo-3', 'Diario de oración en piel', 'Taller Emaús', '24,90 €'], ['photo-7', 'Biblia de estudio RV1909', 'Librería Berea', '39,00 €'],
  ['photo-10', 'Lámina “Salmo 23”', 'Selah Arte', '15,00 €'], ['photo-5', 'Curso: Romanos en 8 semanas', 'Iglesia Gracia Viva', '29,00 €'],
];
async function premium() {
  const main = layout('premium', { wide: true });
  mount(main, loading());
  const { plans, current } = await api.get('/api/billing/plans');
  mount(main, html`
    <div class="center" style="max-width:640px;margin:10px auto 26px"><span class="tag gold">${icon('crown', 'xs')}Llaves de Amor Premium</span>
      <h1 style="font-size:clamp(28px,4vw,40px);letter-spacing:-.03em;margin:12px 0 8px">Profundiza en tu fe</h1>
      <p class="muted" style="margin:0">Herramientas de estudio avanzadas para quien quiere ir más allá. Y lo esencial, siempre gratis.</p></div>
    <div class="promise">${icon('shield', 'lg')}<div><b>Nuestra promesa</b><div class="small muted">La Biblia, la oración, el Muro de Oración, las comunidades y el apoyo espiritual <b>nunca</b> dependerán de un pago. Premium solo añade herramientas de estudio y comodidad.</div></div></div>
    <div class="plans">${plans.map(p => html`<div class="card plan ${p.highlight ? 'hl' : ''}" id="${p.id === 'church' ? 'iglesias' : ''}">
      ${p.highlight ? html`<span class="tag gold" style="align-self:flex-start">Más popular</span>` : ''}
      <h3>${p.name}</h3><div class="price">${p.price ? `${p.price.toFixed(2).replace('.', ',')} €` : '0 €'}${html`<small> /mes</small>`}</div>
      <p class="small muted" style="margin:0">${p.tagline}</p>
      <ul>${p.features.map(f => html`<li>${icon('check', 'sm')}<span>${f}</span></li>`)}</ul>
      ${current === p.id ? html`<button class="btn btn-soft btn-block" disabled>Tu plan actual</button>`
        : html`<button class="btn ${p.highlight ? 'btn-gold' : p.id === 'free' ? 'btn-soft' : 'btn-primary'} btn-block" data-plan="${p.id}">${p.id === 'free' ? 'Volver a Gratis' : p.id === 'church' ? 'Empezar como iglesia' : 'Elegir plan'}</button>`}
    </div>`)}</div>
    <p class="tiny faint center" style="margin-top:14px">Modo demostración: no se realiza ningún cobro. En producción, el pago se procesa con Stripe y el plan se activa mediante webhook verificado.</p>

    <div class="section-title" id="mercado"><div><h2>Mercado cristiano</h2><p>Libros, cursos, arte y recursos de creadores e iglesias verificadas</p></div><span class="tag">Próximamente</span></div>
    <div class="grid-auto">${MARKET.map(([img, t, by, price]) => html`<div class="card market-item"><div class="img" style="background-image:url(/media/${img}.jpg)"></div>
      <div class="body"><b class="ellipsis" style="display:block">${t}</b><div class="small muted">${by}</div><div style="margin-top:6px;font-weight:700">${price}</div></div></div>`)}</div>

    <div class="section-title"><div><h2>Para iglesias y ministerios</h2><p>Cómo ayuda Llaves de Amor a sostener tu ministerio</p></div></div>
    <div class="grid-2">
      ${[['ticket', 'Entradas para eventos', 'Vende entradas para conferencias y retiros. Comisión del 5% solo en eventos de pago; los gratuitos no pagan nada.'],
        ['trending', 'Contenido patrocinado', 'Promociona anuncios y eventos, siempre etiquetados como “Patrocinado” y revisados por moderación.'],
        ['bag', 'Tienda en el Mercado', 'Publica libros, cursos y recursos para tu comunidad.'],
        ['shield', 'Verificación y estadísticas', 'Insignia verificada, varios administradores y panel de crecimiento.']].map(([ic, t, d]) =>
        html`<div class="card card-pad row" style="align-items:flex-start;gap:14px"><div class="anon-avatar" style="color:var(--gold)">${icon(ic, 'sm')}</div><div><b>${t}</b><div class="small muted">${d}</div></div></div>`)}</div>`);
  $$('[data-plan]').forEach(b => b.onclick = async () => {
    const id = b.dataset.plan;
    if (id === 'free' && !await confirmDialog('¿Volver al plan Gratis? Mantendrás la Biblia, la oración y las comunidades.')) return;
    try { await api.post('/api/billing/subscribe', { plan: id }); await loadMe(); toast(id === 'free' ? 'Ahora estás en el plan Gratis' : '¡Plan activado! (demo) ✨'); premium(); }
    catch (e) { toast(e.message, { error: true }); }
  });
  if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 50);
}

/* ------------------------------- Moderación ------------------------------- */
const TYPE = { post: 'Publicación', comment: 'Comentario', prayer: 'Petición de oración', user: 'Perfil', experience: 'Experiencia anónima' };
async function admin({ query }) {
  const main = layout('admin');
  if (!['admin', 'moderator'].includes(state.me.role)) return mount(main, empty('shield', 'Acceso restringido', 'Solo el equipo de moderación puede ver esta página.'));
  const status = query.get('estado') === 'resueltos' ? 'actioned' : query.get('estado') === 'descartados' ? 'dismissed' : 'open';
  mount(main, html`<div class="page-title"><div><h1>Moderación</h1><p>Mantén Llaves de Amor seguro, amable y fiel a sus normas</p></div></div>
    <div class="stat-grid" id="stats"></div>
    <div class="tabs"><a class="tab ${status === 'open' ? 'active' : ''}" href="/moderacion">Pendientes</a><a class="tab ${status === 'actioned' ? 'active' : ''}" href="/moderacion?estado=resueltos">Resueltos</a><a class="tab ${status === 'dismissed' ? 'active' : ''}" href="/moderacion?estado=descartados">Descartados</a></div>
    <div class="card" id="rlist">${loading()}</div>`);
  const [s, { reports }] = await Promise.all([api.get('/api/admin/stats'), api.get(`/api/admin/reports?status=${status}`)]);
  mount($('#stats'), html`${[['Usuarios', s.users], ['Publicaciones', s.posts], ['Peticiones', s.prayers], ['Comunidades', s.communities], ['Reportes abiertos', s.open_reports], ['Suscriptores', s.subscribers]]
    .map(([l, v]) => html`<div class="card stat"><b>${v}</b><span>${l}</span></div>`)}`);
  mount($('#rlist'), reports.length ? html`${reports.map(r => html`<div class="report" data-id="${r.id}">
    <div class="row" style="flex-wrap:wrap;gap:8px"><span class="tag">${TYPE[r.target_type]}</span><span class="tag ${r.auto ? 'gold' : ''}">${r.reason}</span>
      <span class="small faint">${r.auto ? 'Filtro automático' : `Reportado por @${r.reporter}`} · ${timeAgo(r.created_at)}</span>
      ${r.target?.hidden ? html`<span class="tag">${icon('eyeoff', 'xs')}Oculto</span>` : ''}${r.target?.banned ? html`<span class="tag">Suspendido</span>` : ''}</div>
    ${r.target ? html`<blockquote><b>@${r.target.username}</b>: ${r.target.text || '(sin texto)'}</blockquote>
      ${r.target.media_type === 'image' ? html`<img src="${r.target.media_url}" alt="" style="max-height:160px;border-radius:12px;margin-bottom:10px">` : ''}` : html`<blockquote class="muted">El contenido ya no existe.</blockquote>`}
    ${r.details ? html`<p class="small muted">Detalles: ${r.details}</p>` : ''}
    ${status === 'open' ? html`<div class="row" style="gap:8px;flex-wrap:wrap">
      ${r.target_type !== 'user' ? html`<button class="btn btn-sm btn-primary" data-act="remove">${icon('eyeoff', 'sm')}Retirar</button><button class="btn btn-sm btn-soft" data-act="restore">Restaurar</button>` : ''}
      <button class="btn btn-sm btn-soft" data-act="dismiss">Descartar</button>
      <button class="btn btn-sm btn-outline" data-act="ban" style="color:var(--danger)">${icon('ban', 'sm')}Suspender autor</button></div>` : ''}
  </div>`)}` : empty('check', status === 'open' ? '¡Todo en orden!' : 'Nada aquí', status === 'open' ? 'No hay reportes pendientes.' : ''));
  $$('[data-act]').forEach(b => b.onclick = async () => {
    const act = b.dataset.act;
    if (act === 'ban' && !await confirmDialog('¿Suspender a este usuario? Se cerrarán sus sesiones.', { ok: 'Suspender', danger: true })) return;
    try { await api.post(`/api/admin/reports/${b.closest('.report').dataset.id}`, { action: act }); toast({ remove: 'Contenido retirado', restore: 'Contenido restaurado', dismiss: 'Reporte descartado', ban: 'Usuario suspendido' }[act]); admin({ query }); }
    catch (e) { toast(e.message, { error: true }); }
  });
}

/* --------------------------------- Ajustes -------------------------------- */
async function settings() {
  const main = layout('settings');
  const me = state.me;
  const dark = document.documentElement.dataset.theme === 'dark';
  mount(main, html`<div class="page-title"><div><h1>Ajustes</h1><p>Tu perfil, privacidad y preferencias</p></div></div>
    <form class="card card-pad" id="sform" style="margin-bottom:18px"><h3 style="margin-top:0">Perfil</h3>
      <div class="row" style="gap:14px;margin-bottom:14px">${avatar(me, 'lg')}<a class="btn btn-soft btn-sm" href="/u/${me.username}">${icon('camera', 'sm')}Cambiar foto desde tu perfil</a></div>
      <div class="field"><label>Nombre</label><input class="input" name="display_name" value="${me.display_name}" maxlength="50" required></div>
      <div class="field"><label>Biografía</label><textarea class="textarea" name="bio" maxlength="300">${me.bio || ''}</textarea></div>
      <div class="grid-2"><div class="field"><label>Iglesia</label><input class="input" name="church" value="${me.church || ''}" maxlength="80"></div>
        <div class="field"><label>Ubicación</label><input class="input" name="location" value="${me.location || ''}" maxlength="60"></div></div>
      <button class="btn btn-primary">Guardar cambios</button></form>
    <div class="card card-pad" style="margin-bottom:18px"><h3 style="margin-top:0">Preferencias</h3>
      <label class="toggle-row"><span><b>Modo oscuro</b><div class="small muted">Más descanso para la vista por la noche</div></span><span class="switch"><input type="checkbox" id="dark" ${dark ? 'checked' : ''}><span></span></span></label>
      <label class="toggle-row"><span><b>Peticiones de oración privadas por defecto</b><div class="small muted">Tus nuevas peticiones solo las verán tus seguidores</div></span><span class="switch"><input type="checkbox" id="pp" ${me.private_prayers ? 'checked' : ''}><span></span></span></label></div>
    <div class="card card-pad" style="margin-bottom:18px"><h3 style="margin-top:0">Cuenta</h3>
      <div class="stack small muted" style="gap:6px;margin-bottom:14px"><span>Usuario: <b>@${me.username}</b></span><span>Correo: <b>${me.email}</b></span>
        <span>Plan: <b>${me.plan === 'free' ? 'Gratis' : me.plan === 'church' ? 'Iglesia y Ministerio' : me.plan === 'ai' ? 'Estudio IA' : 'Premium'}</b> · <a class="link" href="/premium">Gestionar</a></span></div>
      ${['admin', 'moderator'].includes(me.role) ? html`<a class="btn btn-soft btn-sm" href="/moderacion" style="margin-right:8px">${icon('shield', 'sm')}Panel de moderación</a>` : ''}
      <button class="btn btn-outline btn-sm" id="logout">${icon('logout', 'sm')}Cerrar sesión</button></div>
    <p class="tiny faint center">Llaves de Amor · Texto bíblico: Reina-Valera 1909 (dominio público)</p>`);
  $('#sform').onsubmit = async e => {
    e.preventDefault();
    try { await api.patch('/api/me', Object.fromEntries(new FormData(e.target))); await loadMe(); toast('Perfil actualizado'); }
    catch (err) { toast(err.message, { error: true }); }
  };
  $('#dark').onchange = e => setTheme(e.target.checked ? 'dark' : 'light');
  $('#pp').onchange = async e => { await api.patch('/api/me', { private_prayers: e.target.checked }); state.me.private_prayers = e.target.checked; toast('Preferencia guardada'); };
  $('#logout').onclick = () => logout();
}
