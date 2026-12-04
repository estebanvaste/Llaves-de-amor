// Sección del libro: presentación, Llave del día, plan de lectura y club de lectura.
import { api } from '../api.js';
import { html, mount, icon, avatar, $, toast, loading, empty } from '../ui.js';
import { layout } from '../app.js';
import { BRAND } from '../brand.js';
import { postCard, cachePosts, verseOfDayCard, followBtn } from '../components.js';

const CLUB = 'club-de-lectura-llaves-de-amor';
const PLAN = 'llaves-de-amor';

export async function render() {
  const main = layout('book', { withRail: false });
  const b = BRAND.book, h = BRAND.host;
  mount(main, html`
    <section class="book-hero">
      <div class="book-obj">${b.cover ? html`<img src="${b.cover}" alt="Portada de ${b.title}">`
        : html`<div class="book-cover"><div class="k">${icon('key')}</div><b>${b.title}</b><span>${h.name}</span></div>`}</div>
      <div class="book-info">
        <span class="tag gold">${icon('key', 'xs')}El libro</span>
        <h1>${b.title}</h1>
        <p class="by">de <a href="/u/${h.username}">${h.name}</a></p>
        <p class="desc">${b.description}</p>
        <div class="row" style="gap:10px;flex-wrap:wrap">
          ${b.buyUrl ? html`<a class="btn btn-gold" href="${b.buyUrl}" target="_blank" rel="noopener">${icon('bag', 'sm')}Conseguir el libro</a>` : ''}
          <button class="btn btn-primary" id="join-club">${icon('users', 'sm')}Unirme al club de lectura</button>
        </div>
      </div>
    </section>
    <div id="bk">${loading()}</div>`);

  const [today, plan, club, host] = await Promise.all([
    api.get('/api/bible/today'),
    api.get(`/api/plans/${PLAN}`).then(r => r.plan).catch(() => null),
    api.get(`/api/communities/${CLUB}`).catch(() => null),
    api.get(`/api/users/${h.username}`).catch(() => null),
  ]);
  if (club) cachePosts(club.posts);
  const joined = club?.community.membership?.status === 'active';
  const btn = $('#join-club');
  if (!club) btn.remove();
  else if (joined) { btn.className = 'btn btn-ghost-light'; btn.innerHTML = `${icon('check', 'sm').s}Estás en el club`; }
  btn.onclick = async () => {
    if (joined) return location.assign(`/c/${CLUB}`);
    await api.post(`/api/communities/${CLUB}/join`); toast('¡Bienvenido al club de lectura! 💛'); render();
  };

  const done = plan ? plan.schedule.filter(d => d.done).length : 0;
  mount($('#bk'), html`
    <div class="grid-2" style="align-items:stretch;margin-bottom:22px">
      ${verseOfDayCard(today.verse)}
      ${plan ? html`<a class="card card-pad plan-cta" href="/biblia/planes/${PLAN}">
        <span class="small muted">Plan de lectura · ${plan.days} días · gratis</span>
        <h3>${plan.title}</h3><p class="small muted" style="margin:0">${plan.description}</p>
        <div class="progress"><i style="width:${Math.round(done / plan.days * 100)}%"></i></div>
        <span class="small"><b>${done} de ${plan.days}</b> llaves abiertas · ${plan.enrolled ? 'Continuar' : 'Empezar hoy'} →</span></a>` : ''}
    </div>
    ${host ? html`<div class="card card-pad host-card"><a href="/u/${h.username}">${avatar(host.user, 'lg')}</a>
      <div class="grow"><b>${host.user.display_name}</b><div class="small muted">${host.user.bio || ''}</div></div>
      ${host.viewer.self ? '' : followBtn(h.username, host.viewer.following)}</div>` : ''}
    <a class="card exp-cta" href="/experiencias"><span class="anon-avatar">${icon('quote', 'sm')}</span>
      <div class="grow"><b>Experiencias con Dios</b><div class="small muted">Cuenta de forma anónima lo que Dios ha hecho en tu vida y lee las historias de otros.</div></div>${icon('left', 'sm flip')}</a>
    ${club ? html`<div class="section-title"><div><h2>${club.community.name}</h2><p>${club.community.members} miembros comparten lo que van leyendo</p></div><a class="link" href="/c/${CLUB}">Ver todo</a></div>
      <div class="feed">${club.posts.length ? club.posts.slice(0, 5).map(p => postCard(p)) : empty('message', 'Aún no hay conversaciones', 'Únete y comparte la primera.')}</div>` : ''}
    <p class="tiny faint center" style="margin-top:24px">Los textos bíblicos son de la Reina-Valera 1909 (dominio público).</p>`);
}
