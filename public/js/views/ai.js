import { html, mount, icon, $, $$, markdown, esc, toast } from '../ui.js';
import { layout, state, navigate } from '../app.js';

const SUGGESTIONS = [
  ['book', 'Explícame Romanos 8:28'],
  ['search', '¿Qué dice la Biblia sobre la ansiedad?'],
  ['calendar', 'Créame un plan de lectura de 7 días sobre el perdón'],
  ['info', '¿Qué es la gracia según el Nuevo Testamento?'],
  ['users', '¿Por qué hay diferentes denominaciones cristianas?'],
  ['pray', '¿Cómo puedo empezar a orar si nunca lo he hecho?'],
];
let history = []; // conversación de la sesión actual

export async function render({ query }) {
  const main = layout('ai', { withRail: false });
  const quota = state.ai || {};
  mount(main, html`
    <div class="ai-wrap">
      <div class="ai-head">
        <div class="ai-logo">${icon('sparkles', 'lg')}</div>
        <div class="grow"><h1 style="margin:0;font-size:24px;letter-spacing:-.02em">Asistente de Fe</h1>
          <div class="small muted">Tu compañero de estudio bíblico · ${quota.enabled ? (quota.unlimited ? 'IA ilimitada (Premium)' : `${quota.remaining ?? 0} de ${quota.limit} preguntas gratis hoy`) : 'Modo Buscador de Escrituras'}</div></div>
        ${history.length ? html`<button class="btn btn-soft btn-sm" id="new-chat">${icon('plus', 'sm')}Nueva</button>` : ''}
      </div>
      <div class="ai-notice">${icon('info', 'sm')}<div><b>Las respuestas son generadas por IA</b> y pueden contener errores: no son la Palabra de Dios ni una autoridad espiritual. Las Escrituras se muestran aparte, con el texto real de la <b>Reina-Valera 1909</b>. Contrasta siempre con la Biblia y con tu comunidad o pastor.</div></div>
      <div class="ai-msgs" id="msgs"></div>
      <div class="ai-input"><form id="ai-form"><textarea name="q" rows="1" placeholder="Pregunta sobre la Biblia o la fe cristiana…" maxlength="4000"></textarea>
        <button class="send" aria-label="Enviar">${icon('send', 'sm')}</button></form>
        <p class="tiny faint center" style="margin:8px 0 0">La lectura de la Biblia, la oración y el Buscador de Escrituras son siempre gratis.</p></div>
    </div>`);
  const msgs = $('#msgs');
  const form = $('#ai-form'), ta = form.q;
  const drawAll = () => {
    if (!history.length) {
      mount(msgs, html`<div><h3 style="margin:6px 0 12px">¿En qué te puedo ayudar hoy?</h3><div class="suggest">${SUGGESTIONS.map(([ic, s]) => html`<button data-q="${s}">${icon(ic, 'sm')}<span>${s}</span></button>`)}</div></div>`);
      $$('[data-q]', msgs).forEach(b => b.onclick = () => send(b.dataset.q));
      return;
    }
    mount(msgs, html`${history.map(m => m.role === 'user' ? html`<div class="msg-user">${m.content}</div>` : aiMessage(m))}`);
  };
  $('#new-chat')?.addEventListener('click', () => { history = []; render({ query: new URLSearchParams() }); });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`; });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = e => { e.preventDefault(); const q = ta.value.trim(); if (q) send(q); };
  let ctrl;
  async function send(q) {
    if (ctrl) return;
    ta.value = ''; ta.style.height = 'auto';
    history.push({ role: 'user', content: q });
    const reply = { role: 'assistant', content: '', passages: [], pending: true, mode: null };
    history.push(reply);
    drawAll();
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    ctrl = new AbortController();
    try {
      const res = await fetch('/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ messages: history.filter(m => !m.pending && !m.limit).map(m => ({ role: m.role, content: m.content })) }) });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'No se pudo contactar con el asistente.'); }
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      const last = () => msgs.lastElementChild;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) > -1) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === 'meta') reply.mode = ev.mode;
          else if (ev.type === 'text') { reply.content += ev.text; reply.pending = false; }
          else if (ev.type === 'scripture') reply.passages = ev.passages;
          else if (ev.type === 'limit') { reply.content = ev.message; reply.limit = true; reply.pending = false; }
          else if (ev.type === 'error') toast(ev.message, { error: true });
          if (last()) last().outerHTML = aiMessage(reply).s;
        }
      }
      if (state.ai && !state.ai.unlimited && reply.mode === 'ai') state.ai.remaining = Math.max(0, (state.ai.remaining ?? 1) - 1);
    } catch (e) {
      reply.pending = false; reply.content = e.message; reply.error = true;
      msgs.lastElementChild.outerHTML = aiMessage(reply).s;
    }
    reply.pending = false;
    ctrl = null;
  }
  drawAll();
  const q = query.get('q');
  if (q) { history.length && history.at(-1).content === q ? null : send(q); window.history.replaceState({}, '', '/asistente'); }
  return () => ctrl?.abort();
}

function aiMessage(m) {
  const refChip = r => `<span class="ref-chip" data-ref="${r}">${icon('book', 'xs').s}${r}</span>`;
  const label = m.mode === 'offline' ? html`<span class="label">${icon('search', 'xs')}Buscador de Escrituras <span class="tag">sin IA</span></span>`
    : html`<span class="label">${icon('sparkles', 'xs')}Asistente de Fe <span class="tag gold">Generado por IA</span></span>`;
  return html`<div class="msg-ai">${label}
    <div class="md">${m.pending ? html`<div class="typing"><span></span><span></span><span></span></div>` : markdown(m.content, refChip)}
      ${m.limit ? html`<div style="margin-top:12px"><a class="btn btn-gold btn-sm" href="/premium">${icon('crown', 'sm')}Ver Premium</a></div>` : ''}</div>
    ${m.passages?.length ? html`<div class="scripture-cards">${m.passages.map(p => html`<a class="sc" data-cited="${p.cited}" data-ref="${p.ref}" href="/biblia/leer/${p.book}/${p.chapter}#v${p.start}">
      <div class="hd"><b>${p.ref}</b><span>Escritura · RV1909</span></div>
      <p>${p.verses.map(v => html`<sup>${v.verse}</sup>${v.text} `)}${p.truncated ? '…' : ''}</p></a>`)}</div>` : ''}
  </div>`;
}
import { on } from '../ui.js';
on('noop', () => {});
document.addEventListener('click', e => {
  const chip = e.target.closest('.ref-chip');
  if (!chip) return;
  const card = [...document.querySelectorAll('.sc')].find(c => c.dataset.cited === chip.dataset.ref || c.dataset.ref === chip.dataset.ref);
  if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.02)' }, { transform: 'scale(1)' }], 400); }
  else navigate(`/buscar?q=${encodeURIComponent(chip.dataset.ref)}&tipo=escrituras`);
});
void esc;
