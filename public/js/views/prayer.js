import { api, realtime } from '../api.js';
import { html, mount, icon, avatar, nameLine, fmt, timeAgo, $, $$, toast, loading, empty, openModal, confirmDialog, actionSheet, on } from '../ui.js';
import { layout, state } from '../app.js';
import { report } from '../components.js';

const CATS = ['General', 'Salud', 'Familia', 'Trabajo', 'Fe', 'Relaciones', 'Duelo', 'Provisión', 'Dirección', 'Gratitud'];
const FILTERS = [['', 'Todas'], ['needs', 'Necesitan oración'], ['answered', 'Respondidas'], ['mine', 'Mis peticiones']];
const MAP = { necesitan: 'needs', respondidas: 'answered', mias: 'mine' };
const SLUG = { needs: 'necesitan', answered: 'respondidas', mine: 'mias' };
let cache = new Map();

export async function render({ query }) {
  const main = layout('prayer');
  const filter = MAP[query.get('filtro')] || '';
  mount(main, html`
    <div class="prayer-hero" style="background:url(/media/cover-night.jpg) center/cover">
      <h1>Muro de Oración</h1>
      <p>“Sobrellevad los unos las cargas de los otros, y cumplid así la ley de Cristo.” — Gálatas 6:2</p>
      <div class="prayer-stats" id="pstats"></div>
    </div>
    <form class="card card-pad" id="pform" style="margin-bottom:18px">
      <div class="row" style="align-items:flex-start;gap:12px">${avatar(state.me)}
        <textarea class="textarea grow" name="body" rows="3" maxlength="1500" placeholder="¿Por qué podemos orar contigo?" required style="min-height:84px"></textarea></div>
      <div class="row" style="flex-wrap:wrap;gap:10px;margin-top:12px">
        <select class="select" name="category" style="width:auto;height:40px;padding:0 12px">${CATS.map(c => html`<option>${c}</option>`)}</select>
        <select class="select" name="visibility" style="width:auto;height:40px;padding:0 12px"><option value="public" ${state.me.private_prayers ? '' : 'selected'}>Visible para todos</option><option value="followers" ${state.me.private_prayers ? 'selected' : ''}>Solo mis seguidores</option></select>
        <label class="row small" style="gap:8px;cursor:pointer"><span class="switch"><input type="checkbox" name="anonymous"><span></span></span>Anónima</label>
        <button class="btn btn-primary btn-sm" style="margin-left:auto">${icon('pray', 'sm')}Pedir oración</button></div>
      <p class="tiny faint" style="margin:10px 0 0">${icon('shield', 'xs')} Las peticiones anónimas nunca muestran tu nombre a nadie. Orar y pedir oración es siempre gratis.</p>
    </form>
    <div class="chips" style="margin-bottom:16px">${FILTERS.map(([k, l]) => html`<a class="chip ${filter === k ? 'active' : ''}" href="/oracion${k ? `?filtro=${SLUG[k]}` : ''}">${l}</a>`)}</div>
    <div class="feed" id="plist">${loading()}</div>`);
  const form = $('#pform');
  form.onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form)); d.anonymous = !!d.anonymous;
    try { await api.post('/api/prayers', d); form.reset(); toast('Tu petición fue compartida. ¡No estás solo! 🙏'); load(); }
    catch (err) { toast(err.message, { error: true }); }
  };
  async function load() {
    const r = await api.get(`/api/prayers${filter ? `?filter=${filter}` : ''}`);
    cache = new Map(r.prayers.map(p => [p.id, p]));
    mount($('#pstats'), html`<div><b>${fmt(r.stats.prayers_lifted)}</b><span>Oraciones elevadas</span></div><div><b>${fmt(r.stats.total)}</b><span>Peticiones</span></div><div><b>${fmt(r.stats.answered)}</b><span>Respondidas</span></div>`);
    mount($('#plist'), r.prayers.length ? html`${r.prayers.map(prayerCard)}`
      : empty('pray', filter === 'mine' ? 'Aún no has compartido peticiones' : 'No hay peticiones aquí', filter === 'mine' ? 'Comparte lo que llevas en el corazón: la comunidad orará contigo.' : ''));
  }
  await load();
  const offs = [
    realtime.on('prayer:counts', d => { const el = $(`.prayer[data-id="${d.id}"] .pcount`); if (el) el.textContent = countLabel(d.prayed_count); }),
    realtime.on('prayer', () => {
      if (filter || $('#newp') || !$('#plist')) return;
      $('#plist').insertAdjacentHTML('beforebegin', '<button class="btn btn-soft btn-sm btn-block" id="newp" style="margin-bottom:12px">Hay nuevas peticiones · Ver</button>');
      $('#newp').onclick = () => { $('#newp').remove(); load(); };
    }),
  ];
  return () => offs.forEach(f => typeof f === 'function' && f());
}
const countLabel = n => n === 0 ? 'Sé el primero en orar' : `${fmt(n)} ${n === 1 ? 'persona ha orado' : 'personas han orado'}`;

function prayerCard(p) {
  const who = p.author ? html`<a href="/u/${p.author.username}">${avatar(p.author)}</a><div class="grow"><a href="/u/${p.author.username}"><b>${nameLine(p.author)}</b></a>`
    : html`<div class="anon-avatar">${icon('eyeoff', 'sm')}</div><div class="grow"><b>Anónimo</b>`;
  return html`<article class="card prayer ${p.status === 'answered' ? 'answered' : ''}" data-id="${p.id}">
    <div class="row" style="gap:12px">${who}
      <div class="small faint">${timeAgo(p.created_at)} · ${p.category}${p.visibility === 'followers' ? ' · Seguidores' : ''}${p.mine && p.anonymous ? ' · Publicada en anónimo' : ''}</div></div>
      ${p.status === 'answered' ? html`<span class="tag gold">${icon('check', 'xs')}Respondida</span>` : ''}
      <button class="icon-btn" data-action="prayer-more" data-id="${p.id}" aria-label="Más opciones">${icon('more')}</button></div>
    ${p.under_review ? html`<div class="tag" style="margin-top:10px">${icon('shield', 'xs')}En revisión: solo tú la ves</div>` : ''}
    <p class="body">${p.body}</p>
    ${p.updates.map(u => html`<div class="update"><b>Novedad · ${timeAgo(u.created_at)}</b><div>${u.body}</div></div>`)}
    <div class="row" style="margin-top:14px;gap:12px;flex-wrap:wrap">
      <button class="pray-btn ${p.prayed ? 'on' : ''}" data-action="pray" data-id="${p.id}">${icon('pray', 'sm')}${p.prayed ? 'Oraste por esto' : 'Oré por esto'}</button>
      <span class="small muted pcount">${countLabel(p.prayed_count)}</span>
      ${p.mine ? html`<button class="btn btn-soft btn-sm" data-action="prayer-update" data-id="${p.id}" style="margin-left:auto">${icon('edit', 'sm')}Compartir novedad</button>` : ''}</div>
  </article>`;
}

on('pray', async (el) => {
  const id = +el.dataset.id;
  el.classList.toggle('on');
  try {
    const r = await api.post(`/api/prayers/${id}/pray`);
    el.classList.toggle('on', r.prayed);
    el.innerHTML = `${icon('pray', 'sm').s}${r.prayed ? 'Oraste por esto' : 'Oré por esto'}`;
    const c = el.closest('.prayer').querySelector('.pcount'); if (c) c.textContent = countLabel(r.prayed_count);
    if (r.prayed) { el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], 350); toast('Gracias por orar 🙏'); }
  } catch (e) { el.classList.toggle('on'); toast(e.message, { error: true }); }
});
on('prayer-update', el => {
  const p = cache.get(+el.dataset.id);
  const m = openModal(html`<form id="uform">
    <div class="field"><label>¿Qué ha pasado desde que la compartiste?</label><textarea class="textarea" name="body" maxlength="1000" placeholder="Comparte cómo va, o cómo respondió Dios…"></textarea></div>
    <label class="toggle-row"><span><b>Marcar como respondida</b><div class="small muted">Avisaremos a quienes oraron por ella</div></span><span class="switch"><input type="checkbox" name="answered" ${p?.status === 'answered' ? 'checked' : ''}><span></span></span></label>
    <button class="btn btn-primary btn-block" style="margin-top:14px">Guardar</button></form>`, { title: 'Compartir novedad' });
  $('#uform', m.el).onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    try {
      await api.post(`/api/prayers/${el.dataset.id}/updates`, { body: f.body.value, answered: f.answered.checked });
      m.close(); toast(f.answered.checked ? '¡Gloria a Dios! 🎉' : 'Novedad publicada');
      import('../app.js').then(a => a.navigate(location.pathname + location.search, { replace: true }));
    } catch (err) { toast(err.message, { error: true }); }
  };
});
on('prayer-more', el => {
  const p = cache.get(+el.dataset.id);
  if (!p) return;
  const items = [];
  if (p.mine || ['admin', 'moderator'].includes(state.me.role)) items.push({ label: 'Eliminar petición', icon: 'trash', danger: true, run: async () => {
    if (!await confirmDialog('¿Eliminar esta petición de oración?', { ok: 'Eliminar', danger: true })) return;
    await api.del(`/api/prayers/${p.id}`); el.closest('.prayer').remove(); toast('Petición eliminada');
  } });
  if (!p.mine) items.push({ label: 'Reportar', icon: 'flag', danger: true, run: () => report('prayer', p.id) });
  items.push({ label: 'Copiar texto', icon: 'copy', run: () => { navigator.clipboard?.writeText(p.body); toast('Copiado'); } });
  actionSheet(items);
});
void $$;
