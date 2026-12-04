// Experiencias con Dios: testimonios siempre anónimos.
import { api, realtime } from '../api.js';
import { html, mount, icon, fmt, timeAgo, $, toast, loading, empty, confirmDialog, actionSheet, on } from '../ui.js';
import { layout, state } from '../app.js';
import { report } from '../components.js';

let cache = new Map();

export async function render({ query }) {
  const main = layout('experiences');
  const mine = query.get('filtro') === 'mias';
  const cat = query.get('categoria') || '';
  mount(main, html`
    <section class="exp-hero">
      <div class="in">
        <span class="tag">${icon('eyeoff', 'xs')}Siempre anónimo</span>
        <h1>Experiencias con Dios</h1>
        <p>Lo que Dios ha hecho en tu vida, contado sin nombres. Tu historia puede ser la esperanza que otra persona necesita hoy.</p>
        <p class="ref">“Venid, oíd todos los que teméis á Dios, y contaré lo que ha hecho á mi alma.” — Salmos 66:16</p>
      </div>
    </section>
    <form class="card exp-form" id="eform">
      <label for="exp-body" class="exp-label">Cuenta tu experiencia</label>
      <textarea class="textarea" id="exp-body" name="body" rows="5" maxlength="3000" required placeholder="¿Cuándo sentiste a Dios cerca? ¿Qué oración te respondió? ¿Cómo te sostuvo en un momento difícil?"></textarea>
      <div class="exp-row">
        <select class="select" name="category" id="exp-cat" aria-label="Tema"><option value="">Tema…</option></select>
        <input class="input" name="place" maxlength="60" placeholder="Ciudad o país (opcional)" aria-label="Lugar (opcional)">
      </div>
      <div class="exp-foot">
        <p class="small muted">${icon('shield', 'xs')} Se publicará como <b>Anónimo</b>. Nadie verá tu nombre ni tu perfil; solo tú podrás borrarla. No incluyas datos que te identifiquen.</p>
        <button class="btn btn-gold">${icon('send', 'sm')}Compartir anónimamente</button>
      </div>
    </form>
    <div class="chips" id="echips" style="margin-bottom:16px"></div>
    <div class="feed" id="elist">${loading()}</div>
    <div class="center" id="emore"></div>`);

  const form = $('#eform');
  form.onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (d.body.trim().length < 20) return toast('Cuéntanos un poco más (al menos 20 caracteres).', { error: true });
    try {
      const r = await api.post('/api/experiences', d);
      form.reset();
      toast(r.under_review ? 'Gracias. Tu experiencia quedó en revisión antes de publicarse.' : 'Gracias por compartir lo que Dios ha hecho 💛');
      load(true);
    } catch (err) { toast(err.message, { error: true }); }
  };

  let next = null, first = true;
  async function load(reset) {
    if (reset) next = null;
    const q = new URLSearchParams();
    if (mine) q.set('filter', 'mine');
    if (cat) q.set('category', cat);
    if (next) q.set('before', next);
    const r = await api.get(`/api/experiences?${q}`);
    if (first) {
      $('#exp-cat').insertAdjacentHTML('beforeend', r.categories.map(c => `<option>${c}</option>`).join(''));
      mount($('#echips'), html`<a class="chip ${!cat && !mine ? 'active' : ''}" href="/experiencias">Todas · ${fmt(r.total)}</a>
        ${r.categories.map(c => html`<a class="chip ${cat === c ? 'active' : ''}" href="/experiencias?categoria=${encodeURIComponent(c)}">${c}</a>`)}
        <a class="chip ${mine ? 'active' : ''}" href="/experiencias?filtro=mias">${icon('lock', 'xs')}Mis experiencias</a>`);
      first = false;
    }
    for (const x of r.experiences) cache.set(x.id, x);
    const list = $('#elist');
    if (reset || !next) list.innerHTML = '';
    if (!r.experiences.length && !list.children.length) {
      mount(list, empty('quote', mine ? 'Aún no has compartido experiencias' : 'Aún no hay experiencias aquí', mine ? 'Solo tú ves esta lista. Tus experiencias se publican siempre como Anónimo.' : 'Sé la primera persona en contar lo que Dios ha hecho.'));
    } else list.insertAdjacentHTML('beforeend', r.experiences.map(x => card(x).s).join(''));
    next = r.next;
    mount($('#emore'), next ? html`<button class="btn btn-soft" id="emore-btn">Ver más experiencias</button>` : '');
    $('#emore-btn')?.addEventListener('click', () => load(false));
  }
  await load(true);
  const off = realtime.on('experience', () => {
    if (mine || cat || $('#enew')) return;
    $('#elist')?.insertAdjacentHTML('beforebegin', '<button class="btn btn-soft btn-sm btn-block" id="enew" style="margin-bottom:12px">Hay nuevas experiencias · Ver</button>');
    $('#enew').onclick = () => { $('#enew').remove(); load(true); };
  });
  return () => off?.();
}

function card(x) {
  return html`<article class="card exp" data-id="${x.id}">
    <div class="exp-top"><span class="anon-avatar">${icon('eyeoff', 'sm')}</span>
      <div class="grow"><b>Anónimo</b><div class="small faint">${timeAgo(x.created_at)}${x.place ? ` · ${x.place}` : ''}${x.mine ? ' · Escrita por ti' : ''}</div></div>
      <span class="tag gold">${x.category}</span>
      <button class="icon-btn" data-action="exp-more" data-id="${x.id}" aria-label="Más opciones">${icon('more')}</button></div>
    ${x.under_review ? html`<div class="tag" style="margin-top:10px">${icon('shield', 'xs')}En revisión: solo tú la ves</div>` : ''}
    <blockquote>${x.body}</blockquote>
    <div class="row" style="gap:12px">
      <button class="pray-btn ${x.amened ? 'on' : ''}" data-action="amen" data-id="${x.id}" ${x.mine ? 'disabled' : ''}>${icon('pray', 'sm')}Amén</button>
      <span class="small muted acount">${amenLabel(x.amens)}</span></div>
  </article>`;
}
const amenLabel = n => n ? `${fmt(n)} ${n === 1 ? 'persona dijo' : 'personas dijeron'} amén` : 'Sé el primero en decir amén';

on('amen', async el => {
  try {
    const r = await api.post(`/api/experiences/${el.dataset.id}/amen`);
    el.classList.toggle('on', r.amened);
    el.closest('.exp').querySelector('.acount').textContent = amenLabel(r.amens);
    if (r.amened) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], 300);
  } catch (e) { toast(e.message, { error: true }); }
});
on('exp-more', el => {
  const x = cache.get(+el.dataset.id);
  if (!x) return;
  actionSheet([
    (x.mine || ['admin', 'moderator'].includes(state.me.role)) && { label: 'Eliminar experiencia', icon: 'trash', danger: true, run: async () => {
      if (!await confirmDialog('¿Eliminar esta experiencia? No se puede deshacer.', { ok: 'Eliminar', danger: true })) return;
      await api.del(`/api/experiences/${x.id}`); el.closest('.exp').remove(); toast('Experiencia eliminada');
    } },
    !x.mine && { label: 'Reportar', icon: 'flag', danger: true, run: () => report('experience', x.id) },
  ]);
});
