import { api } from '../api.js';
import { html, mount, icon, $, $$, toast, loading, empty, openModal, actionSheet, debounce, esc, raw } from '../ui.js';
import { layout, state, navigate } from '../app.js';
import { verseOfDayCard, openComposer } from '../components.js';

let BOOKS = null;
const getBooks = async () => (BOOKS ??= (await api.get('/api/bible/books')).books);
const TR_KEY = 'godly-tr';
const getTr = () => { try { return localStorage.getItem(TR_KEY) || 'RV1909'; } catch { return 'RV1909'; } };
const setTr = t => { try { localStorage.setItem(TR_KEY, t); } catch { /* */ } };
const DIAS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export async function render({ sub, params, query }) {
  if (sub === 'read') return renderReader(+params[0], +params[1]);
  if (sub === 'plan') return renderPlan(params[0]);
  const tab = query.get('tab') || 'hoy';
  const main = layout('bible');
  const TABS = [['hoy', 'Hoy', 'sun'], ['leer', 'Leer', 'book'], ['buscar', 'Buscar', 'search'], ['planes', 'Planes', 'calendar'], ['temas', 'Temas', 'hash'], ['guardados', 'Guardados', 'bookmark']];
  mount(main, html`
    <div class="page-title"><div><h1>Biblia</h1><p>Reina-Valera 1909 · gratis y para siempre</p></div>
      <a class="btn btn-gold btn-sm" href="/asistente">${icon('sparkles', 'sm')}Asistente de Fe</a></div>
    <div class="tabs">${TABS.map(([k, l, ic]) => html`<a class="tab ${tab === k ? 'active' : ''}" href="/biblia?tab=${k}">${icon(ic, 'sm')}${l}</a>`)}</div>
    <div id="btab">${loading()}</div>`);
  const el = $('#btab');
  if (tab === 'hoy') return renderToday(el);
  if (tab === 'leer') return renderBooks(el);
  if (tab === 'buscar') return renderSearch(el, query.get('q') || '');
  if (tab === 'planes') return renderPlans(el);
  if (tab === 'temas') return renderTopics(el);
  if (tab === 'guardados') return renderSaved(el);
}

/* ---------------------------------- Hoy ---------------------------------- */
async function renderToday(el) {
  const t = await api.get('/api/bible/today');
  const today = new Date().getDay();
  const days = Array.from({ length: 7 }, (_, i) => (today - 6 + i + 7) % 7);
  const lit = Math.min(t.streak || 0, 7);
  mount(el, html`
    <div class="bible-hero">
      ${verseOfDayCard(t.verse, true)}
      <div class="card streak-card">
        <div class="streak-num"><div class="flame">${icon('flame', 'lg')}</div><div><b>${t.streak || 0}</b><div class="small muted">${t.streak === 1 ? 'día de racha' : 'días de racha'}</div></div></div>
        <div class="week">${days.map((d, i) => { const last = t.read_today ? 6 : 5; return html`<div>${DIAS[d]}<i class="${i <= last && i > last - lit ? 'on' : ''}"></i></div>`; })}</div>
        <div class="small muted">${t.read_today ? '¡Ya leíste hoy! Sigue así 🙌' : 'Lee un capítulo hoy para mantener tu racha.'}</div>
        <div class="row small"><span>${icon('book', 'xs')} ${t.chapters_read} capítulos</span><span class="faint">·</span><span>Mejor racha: ${t.best_streak}</span></div>
      </div>
    </div>
    <div class="card challenge" style="margin-top:16px">
      <div class="ic">${icon('target')}</div>
      <div class="grow"><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.1em;font-weight:700">Reto espiritual de hoy</div>
        <h3 style="margin:2px 0 4px">${t.challenge.title}</h3><p class="muted" style="margin:0 0 8px">${t.challenge.text}</p>
        <div class="verse-preview" style="font-size:17px">${t.challenge.verse.text}<div class="small gold" style="font-family:var(--font);font-weight:700;margin-top:4px">${t.challenge.verse.ref}</div></div></div>
      <button class="btn ${t.challenge.completed ? 'btn-outline' : 'btn-primary'} btn-sm" id="ch-done" ${t.challenge.completed ? 'disabled' : ''}>${t.challenge.completed ? '✓ Completado' : 'Lo hice'}</button>
    </div>
    <div class="section-title"><div><h2>Continúa leyendo</h2></div></div>
    <div class="grid-2">
      <a class="card card-pad row" href="/biblia/leer/43/1"><div class="ic" style="width:44px;height:44px;border-radius:14px;background:var(--gold-soft);color:var(--gold);display:grid;place-items:center">${icon('book')}</div><div><b>Evangelio de Juan</b><div class="small muted">Un buen lugar para empezar</div></div></a>
      <a class="card card-pad row" href="/biblia/leer/19/23"><div class="ic" style="width:44px;height:44px;border-radius:14px;background:var(--gold-soft);color:var(--gold);display:grid;place-items:center">${icon('sun')}</div><div><b>Salmos 23</b><div class="small muted">Jehová es mi pastor</div></div></a>
    </div>
    <div class="section-title"><div><h2>Planes de lectura</h2></div><a class="link" href="/biblia?tab=planes">Ver todos</a></div>
    <div id="plans-mini">${loading()}</div>`);
  $('#ch-done').onclick = async e => {
    await api.post('/api/bible/challenge'); e.target.textContent = '✓ Completado'; e.target.disabled = true; e.target.className = 'btn btn-outline btn-sm'; toast('¡Reto completado! Dios te bendiga 🙏', { icon: 'target' });
  };
  const { plans } = await api.get('/api/plans');
  mount($('#plans-mini'), html`<div class="grid-auto">${plans.slice(0, 3).map(planCard)}</div>`);
}

/* ---------------------------------- Leer --------------------------------- */
async function renderBooks(el) {
  const books = await getBooks();
  const group = (t, title) => html`<h3 style="margin:18px 4px 10px">${title}</h3><div class="book-grid">${books.filter(b => b.testament === t).map(b => html`<button data-action="pick-book" data-id="${b.id}">${b.name}</button>`)}</div>`;
  mount(el, html`<div class="card card-pad">${group('AT', 'Antiguo Testamento')}${group('NT', 'Nuevo Testamento')}</div>`);
}
import { on } from '../ui.js';
on('pick-book', async el => {
  const books = await getBooks();
  const b = books[+el.dataset.id - 1];
  const m = openModal(html`<div class="ch-grid">${Array.from({ length: b.chapters }, (_, i) => html`<button data-ch="${i + 1}">${i + 1}</button>`)}</div>`, { title: b.name });
  $$('[data-ch]', m.el).forEach(x => x.onclick = () => { m.close(); navigate(`/biblia/leer/${b.id}/${x.dataset.ch}`); });
});

async function renderReader(book, chapter) {
  const main = layout('bible');
  const t = getTr();
  mount(main, loading());
  const [books, ch] = await Promise.all([getBooks(), api.get(`/api/bible/chapter/${book}/${chapter}?t=${t}`).catch(() => null)]);
  if (!ch) return mount(main, empty('book', 'Capítulo no encontrado', '', html`<a class="btn btn-primary" href="/biblia?tab=leer">Ver libros</a>`));
  const marks = new Map((ch.bookmarks || []).map(b => [b.verse, b]));
  const notes = new Map((ch.notes || []).map(n => [n.verse, n.body]));
  const prev = chapter > 1 ? [book, chapter - 1] : book > 1 ? [book - 1, books[book - 2].chapters] : null;
  const next = chapter < ch.chapters ? [book, chapter + 1] : book < 66 ? [book + 1, 1] : null;
  const name = books[book - 1].name;
  mount(main, html`
    <div class="reader">
      <div class="reader-bar">
        <a class="icon-btn" href="/biblia?tab=leer" aria-label="Libros">${icon('left')}</a>
        <button class="book-btn" data-action="pick-book" data-id="${book}">${name} ${chapter}${icon('down', 'sm')}</button>
        <span class="grow"></span>
        <div class="seg"><button class="${t === 'RV1909' ? 'active' : ''}" data-tr="RV1909">RV1909</button><button class="${t === 'KJV' ? 'active' : ''}" data-tr="KJV">KJV</button></div>
      </div>
      <article class="card scripture">
        <h2>${name} ${chapter}</h2><div class="tr">${t === 'KJV' ? 'King James Version · Dominio público' : 'Reina-Valera 1909 · Dominio público'}</div>
        <div id="verses">${ch.verses.map(v => html`<span class="v ${marks.has(v.verse) ? 'marked' : ''} ${marks.get(v.verse)?.favorite ? 'fav' : ''} ${notes.has(v.verse) ? 'noted' : ''}" id="v${v.verse}" data-v="${v.verse}"><sup>${v.verse}</sup>${v.text} </span>`)}</div>
      </article>
      <div class="reader-end" style="margin-top:18px">
        ${prev ? html`<a class="btn btn-outline" href="/biblia/leer/${prev[0]}/${prev[1]}">${icon('left', 'sm')}${books[prev[0] - 1].name} ${prev[1]}</a>` : html`<span></span>`}
        <button class="btn btn-gold" id="mark-read">${icon('check', 'sm')}Capítulo leído</button>
        ${next ? html`<a class="btn btn-outline" href="/biblia/leer/${next[0]}/${next[1]}">${books[next[0] - 1].name} ${next[1]}${icon('right', 'sm')}</a>` : html`<span></span>`}
      </div>
      <p class="center small faint" style="margin-top:14px">Toca un versículo para marcarlo, añadir una nota, compartirlo o preguntar al Asistente de Fe.</p>
    </div>`);
  $$('[data-tr]').forEach(b => b.onclick = () => { setTr(b.dataset.tr); renderReader(book, chapter); });
  if (location.hash) setTimeout(() => { const v = $(location.hash); if (v) { v.scrollIntoView({ block: 'center', behavior: 'smooth' }); v.classList.add('sel'); setTimeout(() => v.classList.remove('sel'), 2500); } }, 100);
  $('#mark-read').onclick = async e => {
    try {
      const r = await api.post('/api/bible/read', { book, chapter });
      e.target.closest('button').innerHTML = `${icon('check', 'sm').s}¡Leído! Racha: ${r.streak}`;
      toast(`🔥 Racha de ${r.streak} ${r.streak === 1 ? 'día' : 'días'} · ${r.chapters_read} capítulos leídos`, { icon: 'flame' });
    } catch (err) { toast(err.message, { error: true }); }
  };
  $('#verses').onclick = e => {
    const span = e.target.closest('.v'); if (!span) return;
    const verse = +span.dataset.v;
    const ref = `${name} ${chapter}:${verse}`;
    const mk = marks.get(verse);
    $$('.v.sel').forEach(x => x.classList.remove('sel')); span.classList.add('sel');
    const sync = r => { span.classList.toggle('marked', r.bookmarked); span.classList.toggle('fav', r.favorite); if (r.bookmarked) marks.set(verse, { verse, favorite: r.favorite ? 1 : 0 }); else marks.delete(verse); };
    actionSheet([
      { icon: 'bookmark', label: mk ? 'Quitar marcador' : 'Marcar versículo', run: async () => { const r = await api.post('/api/bible/bookmarks', { book, chapter, verse }); sync(r); toast(r.bookmarked ? 'Versículo marcado' : 'Marcador quitado', { icon: 'bookmark' }); } },
      { icon: 'star', label: mk?.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos del perfil', run: async () => { const r = await api.post('/api/bible/bookmarks', { book, chapter, verse, favorite: !mk?.favorite }); sync(r); toast(r.favorite ? 'Añadido a tus versículos favoritos ⭐' : 'Quitado de favoritos', { icon: 'star' }); } },
      { icon: 'note', label: notes.has(verse) ? 'Editar nota' : 'Añadir nota personal', run: () => editNote(book, chapter, verse, ref, notes.get(verse) || '', body => { if (body) notes.set(verse, body); else notes.delete(verse); span.classList.toggle('noted', !!body); }) },
      { icon: 'share', label: 'Compartir como publicación', run: () => openComposer({ kind: 'verse', verse_ref: ref }) },
      { icon: 'copy', label: 'Copiar texto', run: async () => { try { await navigator.clipboard.writeText(`"${span.textContent.replace(/^\d+/, '').trim()}" — ${ref} (${t})`); toast('Copiado'); } catch { toast('No se pudo copiar', { error: true }); } } },
      { icon: 'sparkles', label: 'Explicar con el Asistente de Fe', run: () => navigate(`/asistente?q=${encodeURIComponent(`Explícame ${ref}`)}`) },
    ]);
  };
}
function editNote(book, chapter, verse, ref, current, done) {
  const m = openModal(html`<div class="verse-preview" style="margin:0 0 14px">${ref}</div>
    <textarea class="textarea" id="note-body" maxlength="5000" placeholder="¿Qué te está enseñando Dios con este versículo?" autofocus>${current}</textarea>
    <p class="tiny faint">Tus notas son privadas. Solo tú puedes verlas.</p>`, { title: 'Nota personal', foot: html`${current ? html`<button class="btn btn-ghost" id="note-del">Eliminar</button>` : ''}<button class="btn btn-primary" id="note-save">Guardar</button>` });
  const save = async body => { try { await api.put('/api/bible/notes', { book, chapter, verse, body }); done(body); m.close(); toast(body ? 'Nota guardada' : 'Nota eliminada', { icon: 'note' }); } catch (e) { toast(e.message, { error: true }); } };
  $('#note-save', m.el).onclick = () => save($('#note-body', m.el).value.trim());
  $('#note-del', m.el)?.addEventListener('click', () => save(''));
}

/* --------------------------------- Buscar -------------------------------- */
async function renderSearch(el, q) {
  mount(el, html`<form class="input-icon" id="bs" style="margin-bottom:12px">${icon('search', 'sm')}<input class="input search-input" name="q" value="${q}" placeholder="Busca palabras (“gracia”, “no temas”) o referencias (“Romanos 8:28”)" autofocus autocomplete="off"></form>
    <div class="chips" style="margin-bottom:14px"><button class="chip active" data-t="">Toda la Biblia</button><button class="chip" data-t="AT">Antiguo Testamento</button><button class="chip" data-t="NT">Nuevo Testamento</button></div>
    <div id="bres">${empty('search', 'Busca en las Escrituras', 'Más de 31.000 versículos de la Reina-Valera 1909. La búsqueda ignora acentos.')}</div>`);
  let testament = '';
  const form = $('#bs');
  const run = debounce(async () => {
    const v = form.q.value.trim();
    if (v.length < 2) return;
    mount($('#bres'), loading());
    const r = await api.get(`/api/bible/search?q=${encodeURIComponent(v)}${testament ? `&testament=${testament}` : ''}`);
    if (r.reference) return mount($('#bres'), html`<div class="card"><div class="card-head"><h3>${r.reference.ref}</h3><a href="/biblia/leer/${r.reference.book}/${r.reference.chapter}#v${r.reference.start}">Abrir en el lector</a></div>
      <div class="scripture" style="padding:6px 20px 22px;font-size:20px">${r.reference.verses.map(x => html`<span class="v"><sup>${x.verse}</sup>${x.text} </span>`)}</div></div>`);
    const words = v.split(/\s+/).filter(Boolean);
    const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const hi = text => {
      const f = fold(text);
      if (f.length !== text.length) return esc(text);
      const marks = new Array(text.length).fill(false);
      for (const w of words.map(fold)) { let i = f.indexOf(w); while (i > -1) { for (let k = i; k < i + w.length; k++) marks[k] = true; i = f.indexOf(w, i + 1); } }
      let out = '', open = false;
      for (let i = 0; i < text.length; i++) { if (marks[i] !== open) { out += marks[i] ? '<mark>' : '</mark>'; open = marks[i]; } out += esc(text[i]); }
      return raw(out + (open ? '</mark>' : ''));
    };
    mount($('#bres'), r.results.length ? html`<p class="small muted">${r.total} ${r.total === 1 ? 'resultado' : 'resultados'}${r.total > r.results.length ? ` · mostrando ${r.results.length}` : ''}</p>
      <div class="card" style="overflow:hidden">${r.results.map(x => html`<a class="result" href="/biblia/leer/${x.book}/${x.chapter}#v${x.verse}"><b>${x.ref}</b><p>${hi(x.text)}</p></a>`)}</div>`
      : empty('search', 'Sin resultados', 'Prueba con otras palabras.'));
  }, 300);
  form.oninput = run; form.onsubmit = e => { e.preventDefault(); run(); };
  $$('[data-t]', el).forEach(c => c.onclick = () => { testament = c.dataset.t; $$('[data-t]', el).forEach(x => x.classList.toggle('active', x === c)); run(); });
  if (q) run();
}

/* --------------------------------- Planes -------------------------------- */
function planCard(p) {
  const pct = Math.round((p.completed_days / p.days) * 100);
  return html`<a class="card plan-card" href="/biblia/planes/${p.id}"><div class="cover" style="background-image:url(/media/cover-${p.cover}.jpg)">${p.tier === 'premium' ? html`<span class="tag">${icon('crown', 'xs')}Premium</span>` : ''}</div>
    <div class="body"><h4>${p.title}</h4><div class="small muted">${p.description}</div><span class="grow"></span>
    <div class="small faint" style="margin-top:6px">${p.days} días${p.enrolled ? ` · ${p.completed_days}/${p.days} completados` : ''}</div>
    ${p.enrolled ? html`<div class="progress" style="margin-top:6px"><i style="width:${pct}%"></i></div>` : ''}</div></a>`;
}
async function renderPlans(el) {
  const { plans } = await api.get('/api/plans');
  const mine = plans.filter(p => p.enrolled);
  mount(el, html`
    ${mine.length ? html`<div class="section-title" style="margin-top:4px"><div><h2>Mis planes</h2></div></div><div class="grid-auto">${mine.map(planCard)}</div>` : ''}
    <div class="section-title"><div><h2>Todos los planes</h2><p>La lectura de la Biblia siempre es gratuita. Los planes premium añaden reflexiones guiadas.</p></div></div>
    <div class="grid-auto">${plans.map(planCard)}</div>
    <div class="card challenge" style="margin-top:18px"><div class="ic">${icon('sparkles')}</div><div class="grow"><b>¿Quieres un plan hecho a tu medida?</b><div class="small muted">Pide al Asistente de Fe un plan personalizado según tu temporada de vida.</div></div>
      <a class="btn btn-primary btn-sm" href="/asistente?q=${encodeURIComponent('Créame un plan de lectura de 7 días sobre la paz en tiempos de ansiedad')}">Crear plan</a></div>`);
}
async function renderPlan(id) {
  const main = layout('bible');
  mount(main, loading());
  const { plan } = await api.get(`/api/plans/${id}`);
  const done = plan.schedule.filter(d => d.done).length;
  const draw = () => mount(main, html`
    <div class="page-title"><div class="row"><a class="icon-btn" href="/biblia?tab=planes" aria-label="Volver">${icon('left')}</a><div><h1 style="font-size:24px">${plan.title}</h1><p>${plan.description}</p></div></div></div>
    <div class="card" style="overflow:hidden">
      <div style="height:160px;background:url(/media/cover-${plan.cover}.jpg) center/cover"></div>
      <div class="card-pad"><div class="row"><b class="grow">${plan.schedule.filter(d => d.done).length} de ${plan.days} días completados</b>${plan.tier === 'premium' ? html`<span class="tag gold">${icon('crown', 'xs')}Premium</span>` : ''}</div>
        <div class="progress" style="margin-top:10px"><i style="width:${plan.schedule.filter(d => d.done).length / plan.days * 100}%"></i></div>
        ${plan.locked ? html`<div class="promise" style="margin:14px 0 0">${icon('info')}<div class="small">Puedes leer todos los pasajes de este plan gratis. Las <b>reflexiones guiadas</b> son parte de <a class="link" href="/premium">Premium</a>.</div></div>` : ''}</div>
      ${plan.schedule.map(d => html`<div class="day-row">
        <button class="day-check ${d.done ? 'on' : ''}" data-day="${d.day}" aria-label="Marcar día ${d.day}">${d.done ? icon('check', 'xs') : ''}</button>
        <div class="grow"><b>Día ${d.day}</b><div class="small">${d.refs.map(r => html`<a class="link" href="${refLink(r)}">${r}</a> `)}</div>${d.reflection ? html`<div class="small muted" style="margin-top:4px">${d.reflection}</div>` : ''}</div></div>`)}
    </div>`);
  draw();
  void done;
  main.addEventListener('click', async e => {
    const b = e.target.closest('[data-day]'); if (!b) return;
    const r = await api.post(`/api/plans/${id}/day/${b.dataset.day}`);
    plan.schedule[+b.dataset.day - 1].done = r.done;
    draw();
    if (r.done) toast(`Día ${b.dataset.day} completado 🙌`);
  });
}
function refLink(r) {
  const books = BOOKS || [];
  const m = r.match(/^(.+?)\s+(\d+)/);
  const b = m && books.find(x => x.name === m[1]);
  return b ? `/biblia/leer/${b.id}/${m[2]}` : `/biblia?tab=buscar&q=${encodeURIComponent(r)}`;
}

/* ---------------------------------- Temas -------------------------------- */
async function renderTopics(el) {
  await getBooks();
  const { topics } = await api.get('/api/bible/topics');
  mount(el, html`<p class="muted" style="margin-top:0">Encuentra pasajes para lo que estás viviendo.</p><div class="topic-grid">${topics.map(t => html`<button data-topic="${t}">${t}</button>`)}</div><div id="topic-res" style="margin-top:18px"></div>`);
  $$('[data-topic]', el).forEach(b => b.onclick = async () => {
    $$('[data-topic]', el).forEach(x => x.style.borderColor = x === b ? 'var(--gold)' : '');
    const r = await api.get(`/api/bible/topics/${encodeURIComponent(b.dataset.topic)}`);
    mount($('#topic-res'), html`<div class="card" style="overflow:hidden"><div class="card-head"><h3 style="text-transform:capitalize">${r.topic}</h3>
      <a href="/asistente?q=${encodeURIComponent(`¿Qué dice la Biblia sobre ${r.topic}?`)}">Preguntar al Asistente</a></div>
      ${r.passages.map(p => html`<a class="passage" style="display:block" href="/biblia/leer/${p.book}/${p.chapter}#v${p.start}"><b>${p.ref}</b><p>${p.text}</p></a>`)}</div>`);
    $('#topic-res').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

/* -------------------------------- Guardados ------------------------------ */
async function renderSaved(el) {
  const [{ bookmarks }, { notes }] = await Promise.all([api.get('/api/bible/bookmarks'), api.get('/api/bible/notes')]);
  mount(el, html`
    <div class="section-title" style="margin-top:4px"><div><h2>Marcadores</h2></div></div>
    ${bookmarks.length ? html`<div class="card" style="overflow:hidden">${bookmarks.map(b => html`<a class="passage" style="display:block" href="/biblia/leer/${b.book}/${b.chapter}#v${b.verse}"><b>${b.favorite ? '⭐ ' : ''}${b.ref}</b><p>${b.text}</p></a>`)}</div>`
      : empty('bookmark', 'Sin marcadores', 'Toca un versículo en el lector para marcarlo.')}
    <div class="section-title"><div><h2>Notas personales</h2><p>Privadas: solo tú las ves</p></div></div>
    ${notes.length ? html`<div class="card" style="overflow:hidden">${notes.map(n => html`<a class="passage" style="display:block" href="/biblia/leer/${n.book}/${n.chapter}#v${n.verse}"><b>${n.ref}</b><p style="font-size:16px;color:var(--text-2)">${n.text}</p>
      <div style="margin-top:8px;padding:10px 12px;border-radius:10px;background:var(--surface-2);font-size:14px">${icon('note', 'xs')} ${n.body}</div></a>`)}</div>`
      : empty('note', 'Sin notas', 'Añade notas a los versículos mientras lees.')}`);
}
void state;
