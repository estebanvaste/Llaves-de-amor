// Cross-cutting services: auth, realtime pub/sub, moderation, storage, rate limiting.
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import { one, run, all, now, ROOT } from './db.js';

/* ---------------------------------- Auth ---------------------------------- */
const SESSION_DAYS = 30;
export const COOKIE = 'godly_session';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function verifyPassword(password, stored) {
  const [alg, s, h] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(h, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(s, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, actual);
}
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

export function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha(token), userId, now() + SESSION_DAYS * 86400);
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DAYS * 86400 * 1000, path: '/',
  });
}
export function destroySession(req, res) {
  const t = readCookie(req, COOKIE);
  if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
  res.clearCookie(COOKIE, { path: '/' });
}
export function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
export function authenticate(req, _res, next) {
  const t = readCookie(req, COOKIE);
  if (t) {
    const row = one(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                     WHERE s.token_hash = ? AND s.expires_at > ?`, sha(t), now());
    if (row && !row.banned) req.user = row;
  }
  next();
}
export const requireAuth = (req, res, next) =>
  req.user ? next() : res.status(401).json({ error: 'Inicia sesión para continuar.' });
export const requireMod = (req, res, next) =>
  req.user && ['admin', 'moderator'].includes(req.user.role) ? next() : res.status(403).json({ error: 'Se requiere acceso de moderador.' });

// Mutating API calls must be JSON or multipart (blocks classic form-based CSRF;
// SameSite=Lax cookies cover the rest).
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const ct = req.headers['content-type'] || '';
  if (ct.startsWith('application/json') || ct.startsWith('multipart/form-data')) return next();
  if (!req.headers['content-length'] || req.headers['content-length'] === '0') return next();
  res.status(415).json({ error: 'Tipo de contenido no admitido.' });
}

/* ------------------------------ Rate limiting ----------------------------- */
// In-memory token buckets. Swap for Redis (e.g. INCR + EXPIRE) when running multiple instances.
const buckets = new Map();
export function rateLimit({ windowMs, max, key = req => req.user?.id || req.ip }) {
  return (req, res, next) => {
    const k = `${req.baseUrl}${req.route?.path || req.path}:${key(req)}`;
    const t = Date.now();
    const b = buckets.get(k);
    if (!b || t - b.start > windowMs) { buckets.set(k, { start: t, n: 1 }); return next(); }
    if (++b.n > max) return res.status(429).json({ error: 'Estás haciendo eso con demasiada frecuencia. Espera un momento.' });
    next();
  };
}
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (t - b.start > 3600_000) buckets.delete(k); }, 600_000).unref();

/* -------------------------------- Realtime -------------------------------- */
// Server-Sent Events hub. Interface (publish/subscribe) mirrors a Redis pub/sub
// channel so a multi-instance deployment can fan out through Redis.
const clients = new Map(); // userId|'anon' -> Set<res>
export const realtime = {
  subscribe(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
    });
    res.write('retry: 4000\n\n');
    const key = req.user?.id ?? 'anon';
    if (!clients.has(key)) clients.set(key, new Set());
    clients.get(key).add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); clients.get(key)?.delete(res); });
  },
  toUser(userId, event, data) {
    for (const res of clients.get(userId) || []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  },
  broadcast(event, data) {
    for (const set of clients.values()) for (const res of set) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  },
  online: () => [...clients.values()].reduce((n, s) => n + s.size, 0),
};

export function notify(userId, { actorId = null, type, entityType = null, entityId = null, text }) {
  if (!userId || userId === actorId) return;
  if (actorId && one('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?', userId, actorId)) return;
  const r = run(`INSERT INTO notifications (user_id, actor_id, type, entity_type, entity_id, text) VALUES (?,?,?,?,?,?)`,
    userId, actorId, type, entityType, entityId, text);
  const unread = one('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read = 0', userId).n;
  realtime.toUser(userId, 'notification', { id: Number(r.lastInsertRowid), type, text, unread });
}

/* ------------------------------- Moderation ------------------------------- */
// First-line automatic filter. Content that matches is held from public view and
// queued for human review — never silently deleted. Production would add an ML
// classifier (text + image/video hashing) behind the same `screen()` interface.
const BLOCKED = [/\bkill yourself\b/i, /\bkys\b/i, /\bn[i1]gg/i, /\bf[a@]gg/i, /\bporn\b/i, /\bonlyfans\b/i,
  /\bsend (?:me )?(?:btc|crypto|bitcoin)\b/i, /\bwire (?:me )?money\b/i, /\b(?:env[ií]a(?:me)?|m[aá]nda(?:me)?) (?:btc|bitcoin|cripto|dinero)\b/i, /\bmat[aá]te\b/i, /\bporno\b/i, /\bcash ?app\b.*\$\w+/i];
const URL_SPAM = /(https?:\/\/\S+.*){4,}/i;
export function screen(text) {
  const t = String(text || '');
  const hit = BLOCKED.find(r => r.test(t));
  if (hit) return { flagged: true, reason: 'Filtro automático: posible abuso, contenido explícito o estafa' };
  if (URL_SPAM.test(t)) return { flagged: true, reason: 'Filtro automático: spam de enlaces' };
  return { flagged: false };
}
export function autoReport(targetType, targetId, reason) {
  run('INSERT INTO reports (reporter_id, target_type, target_id, reason, auto) VALUES (NULL, ?, ?, ?, 1)', targetType, targetId, reason);
}
export const blockedIds = userId => userId
  ? all('SELECT blocked_id id FROM blocks WHERE user_id = ? UNION SELECT user_id FROM blocks WHERE blocked_id = ?', userId, userId).map(r => r.id)
  : [];

/* --------------------------------- Storage -------------------------------- */
// Local disk for the MVP. In production, replace with presigned uploads to object
// storage (S3 / R2 / GCS) served through a CDN, plus a transcoding pipeline for video.
export const UPLOAD_DIR = path.join(ROOT, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const ALLOWED = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
};
export const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${Date.now().toString(36)}-${crypto.randomBytes(8).toString('hex')}${ALLOWED[file.mimetype]}`),
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => ALLOWED[file.mimetype]
    ? cb(null, true) : cb(Object.assign(new Error('Solo se permiten archivos JPG, PNG, WEBP, GIF, MP4, WEBM o MOV.'), { status: 400 })),
});
export function fileInfo(file) {
  if (!file) return {};
  // Verify magic bytes so a renamed file can't masquerade as media.
  const fd = fs.openSync(file.path, 'r'); const buf = Buffer.alloc(12); fs.readSync(fd, buf, 0, 12, 0); fs.closeSync(fd);
  const hex = buf.toString('hex');
  const ok = hex.startsWith('ffd8ff') || hex.startsWith('89504e47') || hex.startsWith('47494638') ||
    (hex.startsWith('52494646') && buf.toString('ascii', 8, 12) === 'WEBP') ||
    buf.toString('ascii', 4, 8) === 'ftyp' || hex.startsWith('1a45dfa3');
  if (!ok) { fs.unlinkSync(file.path); throw Object.assign(new Error('Ese archivo no parece una imagen o video válido.'), { status: 400 }); }
  return { media_url: `/uploads/${file.filename}`, media_type: file.mimetype.startsWith('video') ? 'video' : 'image' };
}
