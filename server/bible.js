// Servicio bíblico.
// Traducción principal: Reina-Valera 1909 (RV1909) — dominio público.
// Traducción secundaria: King James Version (KJV, 1769) — dominio público.
// Nota: la RVR1960 y la NVI tienen derechos de autor y NO se incluyen sin licencia.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, today } from './db.js';

export const TRANSLATIONS = [
  { id: 'RV1909', name: 'Reina-Valera 1909', lang: 'es', license: 'Dominio público' },
  { id: 'KJV', name: 'King James Version', lang: 'en', license: 'Dominio público' },
];
export const DEFAULT_T = 'RV1909';

const rv = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'rv1909.json'), 'utf8'));
const kjv = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'kjv_raw.json'), 'utf8').replace(/^﻿/, ''));
const TEXTS = { RV1909: rv.map(b => b.chapters), KJV: kjv.map(b => b.chapters) };
const tr = t => (TEXTS[t] ? t : DEFAULT_T);

const NAMES = ['Génesis', 'Éxodo', 'Levítico', 'Números', 'Deuteronomio', 'Josué', 'Jueces', 'Rut', '1 Samuel', '2 Samuel',
  '1 Reyes', '2 Reyes', '1 Crónicas', '2 Crónicas', 'Esdras', 'Nehemías', 'Ester', 'Job', 'Salmos', 'Proverbios',
  'Eclesiastés', 'Cantares', 'Isaías', 'Jeremías', 'Lamentaciones', 'Ezequiel', 'Daniel', 'Oseas', 'Joel', 'Amós',
  'Abdías', 'Jonás', 'Miqueas', 'Nahúm', 'Habacuc', 'Sofonías', 'Hageo', 'Zacarías', 'Malaquías', 'Mateo',
  'Marcos', 'Lucas', 'Juan', 'Hechos', 'Romanos', '1 Corintios', '2 Corintios', 'Gálatas', 'Efesios', 'Filipenses',
  'Colosenses', '1 Tesalonicenses', '2 Tesalonicenses', '1 Timoteo', '2 Timoteo', 'Tito', 'Filemón', 'Hebreos', 'Santiago', '1 Pedro',
  '2 Pedro', '1 Juan', '2 Juan', '3 Juan', 'Judas', 'Apocalipsis'];
export const BOOKS = NAMES.map((name, i) => ({
  id: i + 1, name, en: kjv[i].name, chapters: rv[i].chapters.length, testament: i < 39 ? 'AT' : 'NT',
}));
export const bookName = id => BOOKS[id - 1]?.name;

// Normaliza: minúsculas, sin acentos, ordinales → dígitos.
export const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const normBook = s => fold(s).replace(/\./g, '').replace(/^san\s+/, '')
  .replace(/^(primera|primero|1ra|1ro|1a|1o|i)\s+(de\s+)?/, '1 ').replace(/^(segunda|segundo|2da|2do|2a|2o|ii)\s+(de\s+)?/, '2 ')
  .replace(/^(tercera|tercero|3ra|3ro|3a|3o|iii)\s+(de\s+)?/, '3 ').replace(/^(first|second|third)\s+/, (m, w) => `${{ first: 1, second: 2, third: 3 }[w]} `)
  .replace(/^(\d)([a-z])/, '$1 $2').replace(/\s+/g, ' ').trim();

const ALIASES = {};
const add = (id, ...names) => names.forEach(n => { ALIASES[normBook(n)] = id; });
BOOKS.forEach(b => { add(b.id, b.name, b.en); });
add(1, 'gn', 'gen'); add(2, 'ex', 'exo', 'exod'); add(3, 'lv', 'lev'); add(4, 'nm', 'num'); add(5, 'dt', 'deut');
add(6, 'jos'); add(7, 'jue', 'jc', 'judg'); add(8, 'rt', 'ruth'); add(9, '1 s', '1 sam'); add(10, '2 s', '2 sam');
add(11, '1 r', '1 re', '1 rey', '1 kings', '1 kgs'); add(12, '2 r', '2 re', '2 rey', '2 kings', '2 kgs');
add(13, '1 cr', '1 cro', '1 cron', '1 chr'); add(14, '2 cr', '2 cro', '2 cron', '2 chr'); add(15, 'esd'); add(16, 'neh');
add(17, 'est', 'esth'); add(19, 'sal', 'salmo', 'ps', 'psa', 'psalm'); add(20, 'pr', 'prov'); add(21, 'ec', 'ecl', 'eccl');
add(22, 'cnt', 'cant', 'cantar', 'cantar de los cantares', 'song', 'song of songs'); add(23, 'is', 'isa');
add(24, 'jer'); add(25, 'lm', 'lam'); add(26, 'ez', 'eze', 'ezek'); add(27, 'dn', 'dan'); add(28, 'os', 'hos');
add(29, 'jl'); add(30, 'am'); add(31, 'abd', 'obad'); add(32, 'jon'); add(33, 'mi', 'miq', 'mic'); add(34, 'nah');
add(35, 'hab'); add(36, 'sof', 'zeph'); add(37, 'hag'); add(38, 'zac', 'zech'); add(39, 'mal');
add(40, 'mt', 'mat', 'matt'); add(41, 'mr', 'mc', 'mar', 'mk'); add(42, 'lc', 'luc', 'lk'); add(43, 'jn', 'jua');
add(44, 'hch', 'hech', 'act', 'acts'); add(45, 'ro', 'rom'); add(46, '1 co', '1 cor'); add(47, '2 co', '2 cor');
add(48, 'ga', 'gal'); add(49, 'ef', 'efe', 'eph'); add(50, 'fil', 'flp', 'phil'); add(51, 'col');
add(52, '1 ts', '1 tes', '1 thess'); add(53, '2 ts', '2 tes', '2 thess'); add(54, '1 ti', '1 tim'); add(55, '2 ti', '2 tim');
add(56, 'tit'); add(57, 'flm', 'file', 'philem'); add(58, 'heb'); add(59, 'stg', 'sant', 'snt', 'jas', 'stgo');
add(60, '1 p', '1 pe', '1 ped', '1 pet'); add(61, '2 p', '2 pe', '2 ped', '2 pet'); add(62, '1 jn', '1 john');
add(63, '2 jn', '2 john'); add(64, '3 jn', '3 john'); add(65, 'jud', 'jude'); add(66, 'ap', 'apoc', 'apocalipsis', 'rev', 'revelation', 'revelacion');

export function findBook(name) {
  const n = normBook(name);
  if (!n) return null;
  if (ALIASES[n]) return ALIASES[n];
  const hit = BOOKS.find(b => normBook(b.name).startsWith(n)) || BOOKS.find(b => normBook(b.en).startsWith(n));
  return hit ? hit.id : null;
}

// "Juan 3:16", "Jn 3:16-18", "Salmo 23", "1 Co 13:4-7", "Juan 3,16"
const REF_RE = /^\s*((?:[1-3]|i{1,3}|primera|segunda|tercera|first|second|third|san)?\s*[a-záéíóúñü][a-záéíóúñü .]*?)\s*(\d+)(?:[:,.](\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/i;
export function parseRef(ref, t = DEFAULT_T) {
  const m = String(ref || '').match(REF_RE);
  if (!m) return null;
  const book = findBook(m[1]);
  if (!book) return null;
  const chs = TEXTS[tr(t)][book - 1];
  const chapter = +m[2];
  if (chapter < 1 || chapter > chs.length) return null;
  const vs = chs[chapter - 1];
  const start = m[3] ? +m[3] : 1;
  let end = m[4] ? +m[4] : (m[3] ? +m[3] : vs.length);
  if (start < 1 || start > vs.length) return null;
  end = Math.min(Math.max(end, start), vs.length);
  return { book, chapter, start, end, whole: !m[3] };
}
export function formatRef({ book, chapter, start, end, whole }) {
  const name = bookName(book);
  if (whole) return `${name} ${chapter}`;
  return start === end ? `${name} ${chapter}:${start}` : `${name} ${chapter}:${start}-${end}`;
}
export function getPassage(ref, t = DEFAULT_T) {
  t = tr(t);
  const p = typeof ref === 'string' ? parseRef(ref, t) : ref;
  if (!p) return null;
  const vs = TEXTS[t][p.book - 1][p.chapter - 1];
  const verses = [];
  for (let v = p.start; v <= p.end; v++) verses.push({ verse: v, text: vs[v - 1] });
  return { ref: formatRef(p), ...p, translation: t, verses, text: verses.map(v => v.text).join(' ') };
}
export function getChapter(book, chapter, t = DEFAULT_T) {
  t = tr(t);
  const chs = TEXTS[t][book - 1];
  if (!chs || chapter < 1 || chapter > chs.length) return null;
  return { book, bookName: bookName(book), chapter, chapters: chs.length, translation: t,
    verses: chs[chapter - 1].map((text, i) => ({ verse: i + 1, text })) };
}
export const verseText = (book, chapter, verse, t = DEFAULT_T) => TEXTS[tr(t)][book - 1]?.[chapter - 1]?.[verse - 1] ?? null;
export const refOf = (b, c, v) => `${bookName(b)} ${c}:${v}`;

// Índice de búsqueda (sin acentos).
const FLAT = {};
for (const t of Object.keys(TEXTS)) {
  FLAT[t] = [];
  TEXTS[t].forEach((chs, bi) => chs.forEach((vs, ci) => vs.forEach((x, vi) => FLAT[t].push({ b: bi + 1, c: ci + 1, v: vi + 1, t: x, f: fold(x) }))));
}
export function search(q, { limit = 50, testament, t = DEFAULT_T } = {}) {
  t = tr(t);
  const query = String(q || '').trim();
  if (!query) return { results: [], total: 0 };
  const asRef = parseRef(query, t);
  if (asRef) return { reference: getPassage(asRef, t), results: [], total: 0 };
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const results = []; let total = 0;
  for (const r of FLAT[t]) {
    if (testament && (testament === 'AT') !== (r.b <= 39)) continue;
    if (terms.every(x => r.f.includes(x))) {
      total++;
      if (results.length < limit) results.push({ book: r.b, chapter: r.c, verse: r.v, ref: refOf(r.b, r.c, r.v), text: r.t });
    }
  }
  return { results, total, translation: t };
}

// Versículo del día (rotación determinista por fecha).
// "Llave del día": versículos sobre el amor de Dios, uno por día.
const DAILY = [
  'Juan 3:16', '1 Juan 4:19', 'Romanos 8:38-39', 'Jeremías 31:3', '1 Corintios 13:4-7', 'Sofonías 3:17',
  'Lamentaciones 3:22-23', '1 Juan 4:16', 'Efesios 3:17-19', 'Romanos 5:8', 'Salmos 136:1', 'Isaías 54:10',
  '1 Corintios 13:13', 'Juan 15:9', '1 Juan 3:1', 'Salmos 86:15', 'Colosenses 3:14', 'Romanos 13:10',
  'Isaías 43:4', 'Juan 13:34-35', '1 Pedro 4:8', 'Salmos 103:11', 'Efesios 2:4-5', 'Cantares 8:7',
  'Gálatas 5:22-23', '1 Juan 4:18', 'Salmos 34:18', 'Proverbios 3:3', 'Romanos 12:9-10', 'Salmos 139:14', 'Juan 15:13',
];
const dayIndex = (d = today()) => Math.floor(new Date(d + 'T00:00:00Z').getTime() / 86400000);
export const verseOfDay = (d = today()) => getPassage(DAILY[dayIndex(d) % DAILY.length]);

const CHALLENGES = [
  { title: 'Anima a alguien', text: 'Envía un mensaje de ánimo a un amigo que ha estado en tu corazón.', ref: '1 Tesalonicenses 5:11' },
  { title: 'Cinco minutos de quietud', text: 'Deja el teléfono y pasa cinco minutos en oración en silencio.', ref: 'Salmos 46:10' },
  { title: 'Lista de gratitud', text: 'Escribe tres cosas por las que estás agradecido hoy.', ref: '1 Tesalonicenses 5:18' },
  { title: 'Ora por un desconocido', text: 'Visita el Muro de Oración y ora por tres personas que no conoces.', ref: 'Santiago 5:16' },
  { title: 'Memoriza un versículo', text: 'Memoriza el versículo del día y dilo en voz alta antes de dormir.', ref: 'Salmos 119:11' },
  { title: 'Generosidad en secreto', text: 'Haz hoy un acto de bondad sin contárselo a nadie.', ref: 'Mateo 6:3-4' },
  { title: 'Lee un Salmo completo', text: 'Lee un Salmo despacio y comparte el versículo que más te habló.', ref: 'Salmos 1:1-2' },
  { title: 'Perdona', text: 'Presenta a Dios a alguien a quien necesitas perdonar y suéltalo en oración.', ref: 'Colosenses 3:13' },
  { title: 'Comparte tu testimonio', text: 'Publica un breve testimonio de algo que Dios ha hecho en tu vida.', ref: 'Apocalipsis 12:11' },
  { title: 'Sirve en casa', text: 'Sirve a alguien de tu casa de una manera que no espera.', ref: 'Gálatas 5:13' },
];
export function dailyChallenge(d = today()) {
  const c = CHALLENGES[dayIndex(d) % CHALLENGES.length];
  return { ...c, date: d, verse: getPassage(c.ref) };
}

const range = (book, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${book} ${from + i}`);
export const PLANS = [
  { id: 'llaves-de-amor', title: 'Siete llaves del amor de Dios', days: 7, tier: 'free', cover: 'rose',
    description: 'Siete pasajes de la Biblia sobre el amor de Dios, uno por día. Ideal para acompañar el Club de lectura.',
    readings: [['Juan 3:1-21'], ['Salmos 103'], ['Lucas 15:11-32'], ['Romanos 8:31-39'], ['1 Corintios 13'], ['Efesios 3:14-21'], ['1 Juan 4:7-21']] },
  { id: 'evangelio-de-juan-21', title: 'El Evangelio de Juan en 21 días', days: 21, tier: 'free', cover: 'dawn',
    description: 'Camina con Jesús a través del Evangelio de Juan, un capítulo al día.', readings: range('Juan', 1, 21).map(r => [r]) },
  { id: 'salmos-de-paz', title: 'Salmos de paz', days: 7, tier: 'free', cover: 'lake',
    description: 'Siete Salmos para temporadas de ansiedad, elegidos para aquietar el corazón.',
    readings: [['Salmos 23'], ['Salmos 46'], ['Salmos 91'], ['Salmos 121'], ['Salmos 139'], ['Salmos 27'], ['Salmos 62']] },
  { id: 'sermon-del-monte', title: 'El Sermón del Monte', days: 3, tier: 'free', cover: 'hills',
    description: 'La enseñanza más famosa de Jesús, leída con calma en tres días.', readings: [['Mateo 5'], ['Mateo 6'], ['Mateo 7']] },
  { id: 'romanos-a-fondo', title: 'Romanos: estudio a fondo', days: 16, tier: 'premium', cover: 'night',
    description: 'Un estudio capítulo por capítulo con preguntas de reflexión guiadas y notas de estudio.', readings: range('Romanos', 1, 16).map(r => [r]) },
  { id: 'sabiduria-diaria', title: 'Sabiduría para cada día', days: 31, tier: 'free', cover: 'gold',
    description: 'Un capítulo de Proverbios para cada día del mes.', readings: range('Proverbios', 1, 31).map(r => [r]) },
];

// Temas → pasajes (Buscador de Escrituras sin IA, y contexto para el asistente).
export const TOPICS = {
  'ansiedad': ['Filipenses 4:6-7', '1 Pedro 5:7', 'Mateo 6:34', 'Salmos 94:19', 'Juan 14:27'],
  'miedo': ['Isaías 41:10', '2 Timoteo 1:7', 'Salmos 27:1', 'Josué 1:9', 'Salmos 56:3'],
  'amor': ['1 Corintios 13:4-7', '1 Juan 4:7-8', 'Juan 15:13', 'Romanos 5:8', 'Juan 3:16'],
  'perdón': ['1 Juan 1:9', 'Efesios 4:32', 'Colosenses 3:13', 'Mateo 6:14-15', 'Salmos 103:12'],
  'esperanza': ['Romanos 15:13', 'Jeremías 29:11', 'Hebreos 11:1', 'Lamentaciones 3:22-23', 'Romanos 8:28'],
  'fortaleza': ['Isaías 40:31', 'Filipenses 4:13', '2 Corintios 12:9', 'Salmos 46:1', 'Nehemías 8:10'],
  'duelo': ['Salmos 34:18', 'Mateo 5:4', 'Apocalipsis 21:4', 'Juan 11:25-26', '2 Corintios 1:3-4'],
  'paz': ['Juan 14:27', 'Isaías 26:3', 'Filipenses 4:7', 'Salmos 4:8', 'Colosenses 3:15'],
  'fe': ['Hebreos 11:1', 'Hebreos 11:6', 'Romanos 10:17', 'Marcos 11:22-24', 'Santiago 2:17'],
  'sabiduría': ['Santiago 1:5', 'Proverbios 3:5-6', 'Proverbios 9:10', 'Colosenses 3:16', 'Salmos 111:10'],
  'matrimonio': ['Efesios 5:25', 'Génesis 2:24', 'Marcos 10:9', 'Colosenses 3:14', '1 Corintios 13:4-7'],
  'trabajo': ['Colosenses 3:23', 'Proverbios 16:3', 'Eclesiastés 9:10', '2 Tesalonicenses 3:10', 'Proverbios 14:23'],
  'dinero': ['Mateo 6:19-21', '1 Timoteo 6:10', 'Hebreos 13:5', 'Proverbios 3:9-10', 'Filipenses 4:19'],
  'oración': ['Mateo 6:9-13', 'Filipenses 4:6', '1 Tesalonicenses 5:17', 'Santiago 5:16', 'Mateo 7:7'],
  'salvación': ['Efesios 2:8-9', 'Romanos 10:9', 'Juan 3:16', 'Hechos 4:12', 'Romanos 6:23'],
  'soledad': ['Deuteronomio 31:6', 'Salmos 68:6', 'Mateo 28:20', 'Salmos 25:16', 'Isaías 41:10'],
  'propósito': ['Efesios 2:10', 'Jeremías 29:11', 'Romanos 8:28', 'Proverbios 19:21', 'Mateo 5:16'],
  'sanidad': ['Jeremías 17:14', 'Salmos 147:3', 'Santiago 5:14-15', 'Isaías 53:5', 'Éxodo 15:26'],
  'gratitud': ['1 Tesalonicenses 5:18', 'Salmos 100:4', 'Colosenses 3:17', 'Salmos 107:1', 'Filipenses 4:6'],
  'paciencia': ['Romanos 12:12', 'Gálatas 6:9', 'Santiago 1:4', 'Salmos 27:14', 'Isaías 40:31'],
  'ira': ['Santiago 1:19-20', 'Efesios 4:26', 'Proverbios 15:1', 'Salmos 37:8', 'Proverbios 29:11'],
  'tentación': ['1 Corintios 10:13', 'Santiago 4:7', 'Mateo 26:41', 'Hebreos 4:15', 'Salmos 119:11'],
};
const TOPIC_BY_FOLD = Object.fromEntries(Object.keys(TOPICS).map(k => [fold(k), k]));
const SYNONYMS = {
  ansioso: 'ansiedad', ansiosa: 'ansiedad', preocupado: 'ansiedad', preocupada: 'ansiedad', preocupacion: 'ansiedad', estres: 'ansiedad', estresado: 'ansiedad', nervios: 'ansiedad',
  temor: 'miedo', asustado: 'miedo', asustada: 'miedo', valor: 'miedo', valentia: 'miedo', perdonar: 'perdón', perdon: 'perdón',
  triste: 'duelo', tristeza: 'duelo', perdida: 'duelo', muerte: 'duelo', luto: 'duelo', depresion: 'esperanza', deprimido: 'esperanza', deprimida: 'esperanza',
  cansado: 'fortaleza', cansada: 'fortaleza', debil: 'fortaleza', fuerza: 'fortaleza', fuerzas: 'fortaleza', solo: 'soledad', sola: 'soledad',
  empleo: 'trabajo', carrera: 'trabajo', finanzas: 'dinero', deudas: 'dinero', enfermo: 'sanidad', enferma: 'sanidad', enfermedad: 'sanidad', salud: 'sanidad',
  gracias: 'gratitud', agradecido: 'gratitud', agradecida: 'gratitud', llamado: 'propósito', proposito: 'propósito', vocacion: 'propósito', salvo: 'salvación',
  esposo: 'matrimonio', esposa: 'matrimonio', pareja: 'matrimonio', esperar: 'paciencia', espera: 'paciencia', enojo: 'ira', enojado: 'ira', rabia: 'ira',
  pecado: 'tentación', tentacion: 'tentación', orar: 'oración', oracion: 'oración', sabiduria: 'sabiduría', amar: 'amor',
};
export function findTopic(text) {
  for (const w of fold(text).match(/[a-zñ]+/g) || []) {
    if (TOPIC_BY_FOLD[w]) return TOPIC_BY_FOLD[w];
    if (SYNONYMS[w]) return SYNONYMS[w];
  }
  return null;
}
