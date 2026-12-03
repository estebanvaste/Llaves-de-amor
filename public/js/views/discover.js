import { api } from '../api.js';
import { html, mount, icon, avatar, nameLine, fmt, $, $$, loading, empty, debounce, esc, raw } from '../ui.js';
import { layout, navigate } from '../app.js';
import { postCard, cachePosts, followBtn, userRow, verseOfDayCard } from '../components.js';

export async function render({ view, query }) {
  if (view === 'search') return renderSearch(query.get('q') || '', query.get('tipo') || 'todo');
  const main = layout('discover', { wide: true });
  mount(main, html`
    <div class="hero-search">
      <h1>Descubrir</h1><p>Creadores, música, comunidades y conversaciones que inspiran fe.</p>
      <form class="input-icon" id="dsearch">${icon('search', 'sm')}<input class="input" name="q" placeholder="Busca personas, publicaciones, comunidades o versículos" autocomplete="off"></form>
    </div>
    <div id="disc">${loading()}</div>`);
  $('#dsearch').onsubmit = e => { e.preventDefault(); const q = e.target.q.value.trim(); if (q) navigate(`/buscar?q=${encodeURIComponent(q)}`); };
  const d = await api.get('/api/discover');
  cachePosts([...d.popular, ...d.videos, ...d.discussions, ...d.testimonies]);
  mount($('#disc'), html`
    <div class="section-title"><div><h2>Creadores cristianos en tendencia</h2><p>Voces que están inspirando a la comunidad esta semana</p></div></div>
    <div class="hscroll">${d.creators.map(u => html`<div class="card creator-card">
      <a href="/u/${u.username}">${avatar(u, 'lg')}</a><a href="/u/${u.username}">${nameLine(u)}</a><small>${fmt(u.followers)} seguidores</small>
      <small class="ellipsis" style="max-width:100%">${u.account_type === 'church' ? 'Iglesia' : 'Creador'}</small>${followBtn(u.username, u.following)}</div>`)}</div>

    <div class="section-title"><div><h2>Videos inspiradores</h2><p>Enseñanzas, adoración y versículos en formato corto</p></div><a class="link" href="/videos">Ver todos</a></div>
    <div class="hscroll">${d.videos.map(p => videoThumb(p))}</div>

    <div class="section-title"><div><h2>Música cristiana</h2><p>Lo más escuchado en la comunidad</p></div><a class="link" href="/videos?filtro=musica">Explorar</a></div>
    <div class="hscroll">${d.music.map(m => html`<div class="card music-card"><div class="music-cover" style="background-image:url(/media/cover-${m.cover}.jpg)">${icon('music')}</div>
      <div class="grow"><b class="ellipsis" style="display:block">${m.title}</b><div class="small muted ellipsis">${m.artist}</div><div class="tiny faint">${m.genre} · ${m.plays} reproducciones</div></div></div>`)}</div>

    <div class="section-title"><div><h2>Publicaciones populares</h2><p>Lo que más ha conectado con la comunidad</p></div></div>
    ${tileGrid(d.popular)}

    <div class="section-title"><div><h2>Comunidades recomendadas</h2><p>Encuentra tu gente</p></div><a class="link" href="/comunidades">Ver todas</a></div>
    <div class="grid-auto">${d.communities.map(communityCard)}</div>

    <div class="section-title"><div><h2>Conversaciones bíblicas populares</h2><p>Preguntas y estudios con más participación</p></div></div>
    <div class="feed">${d.discussions.map(p => postCard(p))}</div>

    ${d.testimonies.length ? html`<div class="section-title"><div><h2>Testimonios</h2><p>Historias de lo que Dios está haciendo</p></div></div>
    <div class="feed">${d.testimonies.map(p => postCard(p))}</div>` : ''}
    <div style="margin-top:30px">${verseOfDayCard(d.verse, true)}</div>`);
}

export function videoThumb(p) {
  const poster = p.media_url.startsWith('/media/') ? p.media_url.replace('.mp4', '.jpg') : '';
  return html`<a class="video-thumb" href="/videos?v=${p.id}">${poster ? html`<img src="${poster}" alt="" loading="lazy">` : html`<video src="${p.media_url}" muted preload="metadata"></video>`}
    <div class="meta">${icon('playfill', 'xs')}${fmt(p.views)}</div></a>`;
}
export function tileGrid(posts) {
  if (!posts.length) return empty('grid', 'Aún no hay publicaciones');
  return html`<div class="grid-3">${posts.map(p => {
    const t = p.original || p;
    if (t.media_type === 'image') return html`<a class="tile" href="/p/${t.id}"><img src="${t.media_url}" alt="" loading="lazy"><div class="ov">${icon('heart', 'sm')} ${fmt(t.counts.likes)} ${icon('message', 'sm')} ${fmt(t.counts.comments)}</div></a>`;
    if (t.media_type === 'video') return html`<a class="tile" href="/videos?v=${t.id}">${t.media_url.startsWith('/media/') ? html`<img src="${t.media_url.replace('.mp4', '.jpg')}" alt="" loading="lazy">` : html`<video src="${t.media_url}" muted preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>`}<span class="kind">${icon('play', 'sm')}</span></a>`;
    return html`<a class="tile text-tile" href="/p/${t.id}"><span>${t.verse_text ? `“${t.verse_text}”` : t.body}</span></a>`;
  })}</div>`;
}
export function communityCard(c) {
  return html`<a class="card comm-card" href="/c/${c.slug}"><div class="comm-cover" style="background-image:url(${c.cover || '/media/cover-dawn.jpg'})"></div>
    <div class="body"><h4>${c.name}${c.privacy === 'private' ? icon('lock', 'xs') : ''}</h4><p>${c.description}</p>
    <div class="row"><span class="tag">${c.category}</span><span class="small faint">${fmt(c.members)} ${c.members === 1 ? 'miembro' : 'miembros'}</span>
    ${c.membership || c.joined ? html`<span class="tag gold" style="margin-left:auto">${c.membership?.status === 'pending' ? 'Pendiente' : 'Miembro'}</span>` : ''}</div></div></a>`;
}

/* --------------------------------- Search -------------------------------- */
const TABS = [['todo', 'Todo'], ['personas', 'Personas'], ['publicaciones', 'Publicaciones'], ['comunidades', 'Comunidades'], ['escrituras', 'Escrituras']];
function highlight(text, q) {
  const words = q.trim().split(/\s+/).filter(w => w.length > 1).map(w => w.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return esc(text);
  const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Resalta sin acentos: recorre el texto original con un índice plegado del mismo largo.
  const folded = fold(text).toLowerCase();
  const marks = new Array(text.length).fill(false);
  for (const w of words) { const re = new RegExp(w.toLowerCase(), 'g'); let m; while ((m = re.exec(folded))) for (let i = m.index; i < m.index + m[0].length; i++) marks[i] = true; }
  if (fold(text).length !== text.length) return esc(text);
  let out = '', open = false;
  for (let i = 0; i < text.length; i++) { if (marks[i] && !open) { out += '<mark>'; open = true; } if (!marks[i] && open) { out += '</mark>'; open = false; } out += esc(text[i]); }
  return raw(out + (open ? '</mark>' : ''));
}
async function renderSearch(q, tab) {
  const main = layout('search');
  mount(main, html`
    <div class="page-title"><div><h1>Buscar</h1><p>Personas, publicaciones, comunidades y toda la Biblia</p></div></div>
    <form class="input-icon" id="sform" style="margin-bottom:14px">${icon('search', 'sm')}<input class="input search-input" name="q" value="${q}" placeholder="Prueba “gracia”, “Juan 3:16” o “@pastor.daniel”" autofocus autocomplete="off"></form>
    <div class="tabs">${TABS.map(([k, l]) => html`<a class="tab ${tab === k ? 'active' : ''}" href="/buscar?q=${encodeURIComponent(q)}&tipo=${k}">${l}</a>`)}</div>
    <div id="sres">${q.length >= 2 ? loading() : empty('search', 'Empieza a buscar', 'Escribe al menos 2 caracteres.')}</div>`);
  const form = $('#sform');
  const go = debounce(() => navigate(`/buscar?q=${encodeURIComponent(form.q.value.trim())}&tipo=${tab}`, { replace: true }), 450);
  form.oninput = go;
  form.onsubmit = e => { e.preventDefault(); navigate(`/buscar?q=${encodeURIComponent(form.q.value.trim())}&tipo=${tab}`, { replace: true }); };
  const input = form.q; input.focus(); input.setSelectionRange(q.length, q.length);
  if (q.length < 2) return;
  const r = await api.get(`/api/search?q=${encodeURIComponent(q)}`);
  cachePosts(r.posts);
  const show = k => tab === 'todo' || tab === k;
  const sections = [];
  if (r.reference && show('escrituras')) sections.push(html`<div class="card" style="margin-bottom:16px"><div class="card-head"><h3>${r.reference.ref}</h3><a href="/biblia/leer/${r.reference.book}/${r.reference.chapter}">Leer capítulo</a></div>
    <div class="scripture" style="padding:6px 20px 20px;font-size:19px">${r.reference.verses.slice(0, 30).map(v => html`<span class="v"><sup>${v.verse}</sup>${v.text} </span>`)}</div></div>`);
  if (r.users.length && show('personas')) sections.push(html`<div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Personas</h3></div>${(tab === 'todo' ? r.users.slice(0, 4) : r.users).map(u => userRow(u))}<div style="height:8px"></div></div>`);
  if (r.communities.length && show('comunidades')) sections.push(html`<div class="section-title" style="margin-top:6px"><h2 style="font-size:17px">Comunidades</h2></div><div class="grid-2" style="margin-bottom:16px">${r.communities.slice(0, tab === 'todo' ? 2 : 20).map(communityCard)}</div>`);
  if (r.verses.length && show('escrituras')) sections.push(html`<div class="card" style="margin-bottom:16px;overflow:hidden"><div class="card-head"><h3>Escrituras</h3><span class="small faint">${r.verse_total} ${r.verse_total === 1 ? 'versículo' : 'versículos'} · RV1909</span></div>
    ${(tab === 'todo' ? r.verses.slice(0, 5) : r.verses).map(v => html`<a class="result" href="/biblia/leer/${v.book}/${v.chapter}#v${v.verse}"><b>${v.ref}</b><p>${highlight(v.text, q)}</p></a>`)}
    ${tab === 'todo' && r.verses.length > 5 ? html`<a class="result center link" href="/buscar?q=${encodeURIComponent(q)}&tipo=escrituras">Ver más versículos</a>` : ''}</div>`);
  if (r.posts.length && show('publicaciones')) sections.push(html`<div class="section-title" style="margin-top:6px"><h2 style="font-size:17px">Publicaciones</h2></div><div class="feed">${r.posts.map(p => postCard(p))}</div>`);
  mount($('#sres'), sections.length ? html`${sections}` : empty('search', 'Sin resultados', `No encontramos nada para “${q}”. Prueba con otra palabra.`));
}
