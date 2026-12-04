// Llaves de Amor — shell de la app, enrutador y estado global.
import { api, realtime } from './api.js';
import { html, mount, icon, avatar, toast, $, $$, on, closeAllModals, fmt } from './ui.js';
import { openComposer, rail } from './components.js';
import { BRAND } from './brand.js';

export const state = { me: null, ai: null, unread: 0 };

/* --------------------------------- Theme --------------------------------- */
const savedTheme = (() => { try { return localStorage.getItem('godly-theme'); } catch { return null; } })();
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#050b1c' : '#ffffff');
  try { localStorage.setItem('godly-theme', t); } catch { /* */ }
}
setTheme(savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

/* --------------------------------- Routes -------------------------------- */
const ROUTES = [
  [/^\/$/, 'home'], [/^\/descubrir$/, 'discover'], [/^\/videos$/, 'videos'],
  [/^\/biblia$/, 'bible'], [/^\/biblia\/leer\/(\d+)\/(\d+)$/, 'bible', 'read'], [/^\/biblia\/planes\/([\w-]+)$/, 'bible', 'plan'],
  [/^\/asistente$/, 'ai'], [/^\/comunidades$/, 'communities'], [/^\/c\/([\w-]+)$/, 'community'],
  [/^\/oracion$/, 'prayer'], [/^\/u\/([\w.]+)$/, 'profile'], [/^\/p\/(\d+)$/, 'post'], [/^\/tag\/(.+)$/, 'tag'],
  [/^\/buscar$/, 'search'], [/^\/notificaciones$/, 'notifications'], [/^\/premium$/, 'premium'],
  [/^\/moderacion$/, 'admin'], [/^\/libro$/, 'book'], [/^\/experiencias$/, 'experiences'], [/^\/ajustes$/, 'settings'],
];
const VIEW_FILES = {
  home: 'home', discover: 'discover', videos: 'videos', bible: 'bible', ai: 'ai', communities: 'communities', community: 'communities',
  prayer: 'prayer', profile: 'profile', post: 'home', tag: 'home', search: 'discover', book: 'book', experiences: 'experiences', notifications: 'misc', premium: 'misc', admin: 'misc', settings: 'misc',
};
const NAV = [
  { href: '/', label: 'Inicio', icon: 'home', view: 'home' },
  { href: '/descubrir', label: 'Descubrir', icon: 'compass', view: 'discover' },
  { href: '/videos', label: 'Videos', icon: 'play', view: 'videos' },
  { href: '/biblia', label: 'Biblia', icon: 'book', view: 'bible' },
  { href: '/comunidades', label: 'Comunidades', icon: 'users', view: 'communities' },
];
const NAV2 = [
  { href: '/libro', label: 'Llaves de amor', icon: 'key', view: 'book' },
  { href: '/experiencias', label: 'Experiencias con Dios', icon: 'quote', view: 'experiences' },
  { href: '/oracion', label: 'Muro de Oración', icon: 'pray', view: 'prayer' },
  { href: '/asistente', label: 'Asistente de Fe', icon: 'sparkles', view: 'ai' },
  { href: '/notificaciones', label: 'Notificaciones', icon: 'bell', view: 'notifications', badge: true },
  { href: '/buscar', label: 'Buscar', icon: 'search', view: 'search' },
  { href: '/premium', label: 'Premium', icon: 'crown', view: 'premium' },
];

let cleanup = null;
let currentView = null;

export function navigate(path, { replace = false } = {}) {
  if (path === location.pathname + location.search && !replace) return route();
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  route();
}
window.addEventListener('popstate', () => route());
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/uploads') || url.pathname.startsWith('/media')) return;
  e.preventDefault();
  closeAllModals();
  navigate(url.pathname + url.search);
});

/* --------------------------------- Shell --------------------------------- */
function navItem(n, active) {
  const badge = n.badge && state.unread ? html`<span class="nav-badge">${state.unread > 99 ? '99+' : state.unread}</span>` : '';
  return html`<a class="nav-item ${active ? 'active' : ''}" href="${n.href}" title="${n.label}">${icon(n.icon)}<span>${n.label}</span>${badge}
</a>`;
}
function renderShell(view) {
  const me = state.me;
  const isMe = view === 'profile' && location.pathname === `/u/${me.username}`;
  const shell = html`
  <div class="shell">
    <aside class="sidebar" aria-label="Navegación principal">
      <a class="brand" href="/"><div class="brand-mark"></div><div class="brand-word">Llaves de <b>Amor</b></div></a>
      ${NAV.map(n => navItem(n, view === n.view || (n.view === 'communities' && view === 'community')))}
      ${navItem({ href: `/u/${me.username}`, label: 'Perfil', icon: 'user' }, isMe)}
      <div class="nav-sep"></div>
      ${NAV2.map(n => navItem(n, view === n.view))}
      ${['admin', 'moderator'].includes(me.role) ? navItem({ href: '/moderacion', label: 'Moderación', icon: 'shield' }, view === 'admin') : ''}
      <button class="btn btn-gold sidebar-cta" data-action="compose" title="Crear">${icon('plus')}<span>Crear</span></button>
      <a class="sidebar-foot" href="/ajustes" title="Ajustes">${avatar(me, 'sm')}<div class="meta"><b>${me.display_name}</b><span>@${me.username}</span></div>${icon('settings', 'sm')}</a>
    </aside>
    <div class="content">
      <header class="topbar">
        <a class="brand" href="/"><div class="brand-mark"></div><div class="brand-word">Llaves de <b>Amor</b></div></a>
        <a class="icon-btn" href="/libro" aria-label="Llaves de amor">${icon('key')}</a>
        <a class="icon-btn" href="/oracion" aria-label="Muro de Oración">${icon('pray')}</a>
        <a class="icon-btn" href="/asistente" aria-label="Asistente de Fe">${icon('sparkles')}</a>
        <a class="icon-btn" href="/notificaciones" aria-label="Notificaciones">${icon('bell')}${state.unread ? html`<i class="nav-dot"></i>` : ''}</a>
      </header>
      <div id="view"></div>
    </div>
    <nav class="bottombar" aria-label="Navegación">
      ${NAV.map(n => html`<a href="${n.href}" class="${view === n.view || (n.view === 'communities' && view === 'community') ? 'active' : ''}">${icon(n.icon)}<span>${n.label}</span></a>`)}
      <a href="/u/${me.username}" class="${isMe ? 'active' : ''}">${avatar(me, 'xs')}<span>Perfil</span></a>
    </nav>
  </div>`;
  mount($('#app'), shell);
}
export function refreshBadges() {
  $$('.nav-item[href="/notificaciones"]').forEach(a => {
    a.querySelector('.nav-badge')?.remove();
    if (state.unread) a.insertAdjacentHTML('beforeend', `<span class="nav-badge">${state.unread > 99 ? '99+' : state.unread}</span>`);
  });
  const tb = $('.topbar a[href="/notificaciones"]');
  if (tb) { tb.querySelector('.nav-dot')?.remove(); if (state.unread) tb.insertAdjacentHTML('beforeend', '<i class="nav-dot"></i>'); }
}

// Layout: main column + right rail (desktop).
export function layout(view, { wide = false, full = false, withRail = !wide && !full } = {}) {
  const el = $('#view');
  mount(el, html`<div class="page-wrap ${wide ? 'wide' : ''} ${full ? 'full' : ''}"><main class="main" id="main"></main>${withRail ? html`<aside class="rail" id="rail"></aside>` : ''}</div>
    ${!full && view !== 'ai' ? html`<button class="fab" data-action="compose" aria-label="Crear publicación">${icon('plus')}</button>` : ''}`);
  if (withRail) rail($('#rail'));
  return $('#main');
}

async function route() {
  const path = location.pathname;
  if (!state.me) return renderAuth();
  let view = 'home', params = [], sub = null;
  for (const [re, v, s] of ROUTES) {
    const m = path.match(re);
    if (m) { view = v; params = m.slice(1).map(decodeURIComponent); sub = s || null; break; }
  }
  if (!ROUTES.some(([re]) => re.test(path))) { history.replaceState({}, '', '/'); view = 'home'; }
  try { cleanup?.(); } catch { /* */ }
  cleanup = null;
  closeAllModals();
  if (currentView !== view || !$('.shell')) renderShell(view); else updateActive(view);
  currentView = view;
  window.scrollTo(0, 0);
  try {
    const mod = await import(`./views/${VIEW_FILES[view]}.js`);
    cleanup = await mod.render({ view, params, sub, query: new URLSearchParams(location.search) }) || null;
  } catch (e) {
    console.error(e);
    mount($('#view'), html`<div class="page-wrap"><main class="main"><div class="empty">${icon('info')}<h3>No se pudo cargar esta página</h3><p>${e.message}</p><a class="btn btn-primary" href="/">Volver al inicio</a></div></main></div>`);
  }
}
function updateActive(view) {
  renderShell(view);
}

/* ------------------------------- Auth screens ----------------------------- */
function renderAuth(mode = 'login') {
  mount($('#app'), html`
  <div class="landing">
    <section class="landing-art">
      <div class="brand"><div class="brand-mark"></div><div class="brand-word">Llaves de <b>Amor</b></div></div>
      <div>
        <h1>Abre tu corazón<br>al <em>amor</em> de Dios.</h1>
        <p>${BRAND.tagline}. Lee la Palabra, oren juntos y comparte el camino con la comunidad del libro «${BRAND.book.title}», de ${BRAND.host.name}.</p>
        <div class="landing-feats">
          <span>${icon('key', 'sm')}Club de lectura</span><span>${icon('book', 'sm')}Biblia completa gratis</span><span>${icon('pray', 'sm')}Muro de Oración</span>
          <span>${icon('play', 'sm')}Videos cortos</span><span>${icon('sparkles', 'sm')}Asistente de Fe con IA</span>
        </div>
      </div>
    </section>
    <section class="auth-side">
      <div class="auth-card fade-in" id="auth-card"></div>
    </section>
  </div>`);
  renderAuthCard(mode);
}
function renderAuthCard(mode) {
  const card = $('#auth-card');
  if (mode === 'login') {
    mount(card, html`
      <h2>Bienvenido de nuevo</h2><p class="muted" style="margin:0 0 24px">Inicia sesión para continuar en ${BRAND.name}.</p>
      <form id="auth-form" novalidate>
        <div class="field"><label for="login">Usuario o correo</label><input class="input" id="login" name="login" autocomplete="username" required autofocus></div>
        <div class="field"><label for="password">Contraseña</label><input class="input" id="password" name="password" type="password" autocomplete="current-password" required></div>
        <p class="err" id="auth-err"></p>
        <button class="btn btn-primary btn-lg btn-block">Iniciar sesión</button>
      </form>
      <div class="or">o</div>
      <button class="btn btn-gold btn-lg btn-block" data-action="demo-login">${icon('sparkles', 'sm')}Probar la demo</button>
      <p class="center muted" style="margin-top:22px">¿Nuevo en ${BRAND.name}? <a class="link" href="#" data-action="auth-mode" data-mode="signup">Crea una cuenta</a></p>`);
  } else {
    mount(card, html`
      <h2>Crea tu cuenta</h2><p class="muted" style="margin:0 0 24px">Únete a creyentes de todo el mundo. Es gratis.</p>
      <form id="auth-form" novalidate>
        <div class="field"><label for="display_name">Nombre</label><input class="input" id="display_name" name="display_name" autocomplete="name" required autofocus></div>
        <div class="field"><label for="username">Nombre de usuario</label><input class="input" id="username" name="username" autocomplete="username" required pattern="[a-zA-Z0-9_.]{3,24}"></div>
        <div class="field"><label for="email">Correo electrónico</label><input class="input" id="email" name="email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="password">Contraseña</label><input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="8" required placeholder="Mínimo 8 caracteres"></div>
        <div class="field"><label for="account_type">Tipo de cuenta</label>
          <select class="select" id="account_type" name="account_type"><option value="personal">Personal</option><option value="creator">Creador de contenido</option><option value="church">Iglesia o ministerio</option></select></div>
        <p class="err" id="auth-err"></p>
        <button class="btn btn-primary btn-lg btn-block">Crear cuenta</button>
        <p class="tiny faint center" style="margin-top:14px">Al registrarte aceptas las Normas de la Comunidad y la Política de Privacidad de ${BRAND.name}.</p>
      </form>
      <p class="center muted" style="margin-top:18px">¿Ya tienes cuenta? <a class="link" href="#" data-action="auth-mode" data-mode="login">Inicia sesión</a></p>`);
  }
  $('#auth-form').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button.btn-primary');
    btn.disabled = true; $('#auth-err').textContent = '';
    try {
      await api.post(mode === 'login' ? '/api/auth/login' : '/api/auth/register', data);
      await boot();
      if (mode === 'signup') toast(`¡Bienvenido a ${BRAND.name}! 💛`);
    } catch (err) { $('#auth-err').textContent = err.message; btn.disabled = false; }
  };
}
on('auth-mode', el => renderAuthCard(el.dataset.mode));
on('demo-login', async () => {
  try { await api.post('/api/auth/login', { login: 'demo', password: 'godly123' }); await boot(); }
  catch (e) { toast(e.message, { error: true }); }
});
on('compose', () => openComposer());
export async function logout() {
  await api.post('/api/auth/logout');
  state.me = null;
  history.replaceState({}, '', '/');
  renderAuth();
}

/* --------------------------------- Boot ---------------------------------- */
export async function loadMe() {
  const r = await api.get('/api/me');
  state.me = r.user; state.ai = r.ai; state.unread = r.user?.unread || 0;
  return r.user;
}
let realtimeStarted = false;
async function boot() {
  try { await loadMe(); } catch { state.me = null; }
  if (state.me && !realtimeStarted) {
    realtimeStarted = true;
    realtime.connect();
    realtime.on('notification', n => {
      state.unread = n.unread; refreshBadges();
      if (location.pathname !== '/notificaciones') toast(n.text, { icon: 'bell' });
    });
  }
  currentView = null;
  route();
}
boot();
export { fmt };
