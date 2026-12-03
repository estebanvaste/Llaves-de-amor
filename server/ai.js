// Asistente de Fe con IA.
// Principio de diseño: el modelo nunca escribe el texto bíblico. Cita referencias como
// [[Libro C:V]] y el servidor las resuelve contra la Reina-Valera 1909, de modo que todo
// versículo que ve el usuario es el texto bíblico real, mostrado aparte del comentario de la IA.
import Anthropic from '@anthropic-ai/sdk';
import { getPassage, parseRef, TOPICS, findTopic, PLANS } from './bible.js';
import { one, run, today } from './db.js';

const MODEL = process.env.GODLY_AI_MODEL || 'claude-opus-5-5';
export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
let client;
const getClient = () => (client ??= new Anthropic());

export const FREE_DAILY_LIMIT = 15;
export function aiQuota(user) {
  const unlimited = ['premium', 'ai', 'church'].includes(user.plan);
  const used = one('SELECT count FROM ai_usage WHERE user_id = ? AND date = ?', user.id, today())?.count || 0;
  return { unlimited, used, limit: unlimited ? null : FREE_DAILY_LIMIT, remaining: unlimited ? null : Math.max(0, FREE_DAILY_LIMIT - used) };
}
const bumpUsage = userId => run(`INSERT INTO ai_usage (user_id, date, count) VALUES (?, ?, 1)
  ON CONFLICT(user_id, date) DO UPDATE SET count = count + 1`, userId, today());

const SYSTEM = `Eres el Asistente de Fe de Llaves de Amor, un compañero de estudio con IA dentro de una comunidad cristiana. No hablas en nombre de ninguna persona real de la comunidad ni citas libros que no sean la Biblia. Respondes siempre en español.

Quién eres y quién no eres:
- Eres una herramienta de IA que ayuda a las personas a leer y entender la Biblia. No eres Dios, ni un profeta, ni un pastor, ni una autoridad espiritual, y nunca hablas como si lo fueras. Nunca afirmes tener revelación divina ni digas "Dios te está diciendo".
- Presenta las interpretaciones como interpretaciones ("Muchos cristianos entienden esto como...", "Algunas tradiciones lo leen así..."). Cuando las tradiciones católica, ortodoxa y protestante difieran, dilo de forma breve y justa sin tomar partido.
- Anima a las personas a leer el pasaje por sí mismas, orar y hablar con un pastor o una comunidad cristiana de confianza, sobre todo para decisiones importantes.

Citas bíblicas (muy importante):
- Cita cada pasaje bíblico como una referencia entre dobles corchetes, por ejemplo [[Juan 3:16]], [[Salmos 23]], [[Romanos 8:28-30]]. Usa los nombres de los libros en español.
- NO escribas tú el texto de los versículos. La app muestra el texto real de la Reina-Valera 1909 para cada [[referencia]] que cites. Puedes usar frases cortas entre comillas, nunca versículos completos.
- Cita solo referencias que sepas con certeza que existen. Prefiere de 1 a 5 pasajes bien elegidos.

Estilo:
- Cálido, claro y conciso. Párrafos cortos; usa viñetas o listas numeradas cuando ayuden. Se admite markdown ligero (**negrita**, listas, ### títulos).
- Para planes de lectura: da una lista día por día con [[referencias]] y una frase de enfoque por día.
- Si alguien describe una crisis (autolesión, abuso, peligro), responde con compasión, anímale a contactar de inmediato con los servicios de emergencia locales o una línea de ayuda en crisis (por ejemplo, el 024 en España, el 988 en EE. UU.) y a buscar a alguien de confianza. Mantén esa respuesta sencilla.
- Mantente en temas de fe, Biblia y vida cristiana. Ante peticiones ajenas, redirige con amabilidad.`;

const REF_TAG = /\[\[([^\]]{2,40})\]\]/g;
export function resolveRefs(text) {
  const seen = new Map();
  for (const m of text.matchAll(REF_TAG)) {
    const p = getPassage(m[1]);
    if (p && !seen.has(p.ref)) {
      seen.set(p.ref, { ref: p.ref, cited: m[1], book: p.book, chapter: p.chapter, start: p.start,
        verses: p.verses.slice(0, 12), truncated: p.verses.length > 12, translation: 'RV1909' });
    }
  }
  return [...seen.values()];
}

// Buscador de Escrituras sin conexión: funciona sin IA (y siempre es gratis).
const OFFLINE_NOTE = 'Las explicaciones con IA aún no están activadas en este servidor.';
function offlineAnswer(question) {
  const cleaned = question.replace(/^(expl[ií]ca(me)?|qu[eé] significa|significado de|lee|leer|mu[eé]strame)\s+/i, '').replace(/[?¿]/g, '').trim();
  const direct = parseRef(cleaned);
  if (direct) {
    const p = getPassage(direct);
    return `Aquí tienes **${p.ref}** de la Reina-Valera 1909.\n\n[[${p.ref}]]\n\n${OFFLINE_NOTE} Mientras tanto, estas preguntas pueden ayudarte a meditar:\n\n- ¿Qué revela este pasaje sobre Dios?\n- ¿Qué revela sobre nosotros?\n- ¿Hay una promesa que guardar o un ejemplo que seguir?`;
  }
  const topic = findTopic(question);
  if (topic) {
    return `### Pasajes sobre ${topic}\n\nEstos son pasajes a los que muchos cristianos acuden sobre este tema:\n\n${TOPICS[topic].map(r => `- [[${r}]]`).join('\n')}\n\n${OFFLINE_NOTE} Los versículos de arriba vienen directamente de la Biblia (RV1909).`;
  }
  if (/plan/i.test(question)) {
    return `### Planes de lectura\n\nPrueba uno de estos planes en la pestaña Biblia:\n\n${PLANS.map(p => `- **${p.title}** (${p.days} días) — ${p.description}`).join('\n')}`;
  }
  return `Puedo encontrar pasajes sobre temas como ${Object.keys(TOPICS).slice(0, 10).join(', ')} y más, o mostrarte un pasaje como "Juan 3:16".\n\n${OFFLINE_NOTE} (Un administrador debe añadir una clave de API de Anthropic.)`;
}

/** Transmite la respuesta como NDJSON: {type:'text',text} … {type:'scripture',passages} {type:'done'} */
export async function ask(user, messages, res) {
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  const send = obj => res.write(JSON.stringify(obj) + '\n');
  const question = messages[messages.length - 1]?.content || '';

  if (!aiEnabled()) {
    const text = offlineAnswer(question);
    send({ type: 'meta', mode: 'offline' });
    send({ type: 'text', text });
    send({ type: 'scripture', passages: resolveRefs(text) });
    send({ type: 'done' });
    return res.end();
  }

  const quota = aiQuota(user);
  if (!quota.unlimited && quota.remaining <= 0) {
    send({ type: 'limit', message: `Has usado tus ${FREE_DAILY_LIMIT} preguntas gratuitas de IA de hoy. El Buscador de Escrituras y la Biblia completa siguen siendo gratis e ilimitados — o hazte Llaves de Amor Premium para estudiar con IA sin límites.` });
    send({ type: 'done' });
    return res.end();
  }
  bumpUsage(user.id);
  send({ type: 'meta', mode: 'ai', model: MODEL });

  let full = '';
  let aborted = false;
  res.on('close', () => { aborted = true; });
  try {
    const stream = getClient().beta.messages.stream({
      model: MODEL,
      max_tokens: 4000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
      // Respaldo en el servidor: si un clasificador de seguridad rechaza la petición,
      // la API la vuelve a ejecutar en un modelo de respaldo dentro de la misma llamada.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM + `\n\nEl nombre del usuario es ${JSON.stringify(user.display_name)}.`,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
    });
    stream.on('text', delta => { full += delta; if (!aborted) send({ type: 'text', text: delta }); });
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') {
      const msg = '\n\nNo puedo ayudar con esa petición. Si estás pasando por algo difícil, busca a alguien de confianza o a un pastor de tu zona.';
      full += msg; send({ type: 'text', text: msg });
    }
  } catch (err) {
    console.error('[ia]', err?.status, err?.message);
    const fallback = offlineAnswer(question);
    full = fallback;
    send({ type: 'error', message: 'El asistente de IA no está disponible en este momento. Te mostramos resultados del Buscador de Escrituras.' });
    send({ type: 'text', text: fallback });
  }
  if (!aborted) {
    send({ type: 'scripture', passages: resolveRefs(full) });
    send({ type: 'done' });
    res.end();
  }
}
