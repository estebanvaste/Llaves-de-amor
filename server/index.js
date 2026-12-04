// Llaves de Amor — API + servidor web.
import { BRAND } from '../public/js/brand.js';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { db, one, all, run, tx, now, today, ROOT } from './db.js';
import {
  hashPassword, verifyPassword, createSession, destroySession, authenticate, requireAuth, requireMod,
  csrfGuard, rateLimit, realtime, notify, screen, autoReport, blockedIds, upload, fileInfo, UPLOAD_DIR,
} from './core.js';
import * as bible from './bible.js';
import { ask, aiEnabled, aiQuota } from './ai.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "img-src 'self' data: blob:", "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
    "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'",
  ].join('; '));
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(authenticate);
app.use('/api', csrfGuard);

/* -------------------------------- Helpers --------------------------------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const wrap = fn => (req, res, next) => { try { const r = fn(req, res, next); if (r?.catch) r.catch(next); } catch (e) { next(e); } };
const str = (v, max, { required = false, name = 'El campo' } = {}) => {
  const s = String(v ?? '').trim();
  if (required && !s) fail(400, `${name} es obligatorio.`);
  if (s.length > max) fail(400, `${name} debe tener ${max} caracteres o menos.`);
  return s;
};
const int = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const publicUser = u => u && ({
  id: u.id, username: u.username, display_name: u.display_name, avatar: u.avatar, verified: !!u.verified,
  account_type: u.account_type, bio: u.bio,
});
const extractTags = text => [...new Set((String(text).match(/#[\p{L}\d_]{2,30}/gu) || []).map(t => t.slice(1).toLowerCase()))].slice(0, 10).join(',');

/* ---------------------------- Post hydration ------------------------------ */
const POST_SQL = `
SELECT p.*, u.username, u.display_name, u.avatar, u.verified, u.account_type,
  c.name AS community_name, c.slug AS community_slug,
  (SELECT COUNT(*) FROM likes WHERE post_id = p.id) AS like_count,
  (SELECT COUNT(*) FROM comments WHERE post_id = p.id AND hidden = 0) AS comment_count,
  (SELECT COUNT(*) FROM posts r WHERE r.repost_of = p.id) AS repost_count,
  EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = $viewer) AS liked,
  EXISTS(SELECT 1 FROM saves WHERE post_id = p.id AND user_id = $viewer) AS saved,
  EXISTS(SELECT 1 FROM posts r WHERE r.repost_of = p.id AND r.user_id = $viewer) AS reposted,
  EXISTS(SELECT 1 FROM follows WHERE follower_id = $viewer AND following_id = p.user_id) AS following
FROM posts p
JOIN users u ON u.id = p.user_id AND u.banned = 0
LEFT JOIN communities c ON c.id = p.community_id`;
// Visibility: not hidden (unless own), not from blocked users, private-community posts only for members.
const VISIBLE = `(p.hidden = 0 OR p.user_id = $viewer)
  AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE user_id = $viewer UNION SELECT user_id FROM blocks WHERE blocked_id = $viewer)
  AND (p.community_id IS NULL OR c.privacy = 'public'
       OR EXISTS(SELECT 1 FROM community_members m WHERE m.community_id = p.community_id AND m.user_id = $viewer AND m.status = 'active'))`;

function shapePost(r) {
  return {
    id: r.id, kind: r.kind, body: r.body, media_url: r.media_url, media_type: r.media_type,
    verse_ref: r.verse_ref, verse_text: r.verse_text, music: r.music, tags: r.tags ? r.tags.split(',') : [],
    sponsored: !!r.sponsored, under_review: !!r.hidden, views: r.views, created_at: r.created_at,
    community: r.community_id ? { id: r.community_id, name: r.community_name, slug: r.community_slug } : null,
    author: { id: r.user_id, username: r.username, display_name: r.display_name, avatar: r.avatar, verified: !!r.verified, account_type: r.account_type },
    counts: { likes: r.like_count, comments: r.comment_count, reposts: r.repost_count },
    viewer: { liked: !!r.liked, saved: !!r.saved, reposted: !!r.reposted, following: !!r.following },
    repost_of: r.repost_of,
  };
}
function queryPosts(viewerId, where = '1=1', params = {}, tail = 'ORDER BY p.created_at DESC LIMIT 30') {
  const rows = db.prepare(`${POST_SQL} WHERE ${VISIBLE} AND ${where} ${tail}`).all({ viewer: viewerId || 0, ...params });
  const posts = rows.map(shapePost);
  const originals = [...new Set(posts.filter(p => p.repost_of).map(p => p.repost_of))];
  if (originals.length) {
    const map = new Map(db.prepare(`${POST_SQL} WHERE ${VISIBLE} AND p.id IN (${originals.join(',')})`)
      .all({ viewer: viewerId || 0 }).map(r => [r.id, shapePost(r)]));
    for (const p of posts) if (p.repost_of) p.original = map.get(p.repost_of) || null;
    return posts.filter(p => !p.repost_of || p.original);
  }
  return posts;
}
const getPost = (viewerId, id) => queryPosts(viewerId, 'p.id = $id', { id }, '')[0];

function rankForYou(viewerId, offset = 0, limit = 15) {
  const candidates = queryPosts(viewerId, `p.created_at > $since AND p.kind != 'repost'`, { since: now() - 60 * 86400 }, 'ORDER BY p.created_at DESC LIMIT 400');
  const t = now();
  const scored = candidates.map(p => {
    const hours = (t - p.created_at) / 3600;
    let score = (1 + p.counts.likes * 2 + p.counts.comments * 3 + p.counts.reposts * 4) / Math.pow(hours + 2, 1.2);
    if (p.viewer.following) score *= 2.5;
    if (p.author.id === viewerId) score *= 1.5;
    if (p.sponsored) score *= 0.6;
    return { p, score };
  }).sort((a, b) => b.score - a.score).map(x => x.p);
  return scored.slice(offset, offset + limit);
}

/* --------------------------------- Auth ----------------------------------- */
const USERNAME_RE = /^[a-z0-9_.]{3,24}$/i;
app.post('/api/auth/register', rateLimit({ windowMs: 3600_000, max: 10, key: r => r.ip }), wrap((req, res) => {
  const username = str(req.body.username, 24, { required: true, name: 'El nombre de usuario' }).toLowerCase();
  const email = str(req.body.email, 200, { required: true, name: 'El correo' }).toLowerCase();
  const password = String(req.body.password || '');
  const display_name = str(req.body.display_name || username, 50, { name: 'El nombre' });
  if (!USERNAME_RE.test(username)) fail(400, 'El usuario debe tener 3–24 letras, números, puntos o guiones bajos.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Introduce un correo electrónico válido.');
  if (password.length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres.');
  if (password.length > 200) fail(400, 'La contraseña es demasiado larga.');
  if (one('SELECT 1 FROM users WHERE username = ?', username)) fail(409, 'Ese nombre de usuario ya está en uso.');
  if (one('SELECT 1 FROM users WHERE email = ?', email)) fail(409, 'Ya existe una cuenta con ese correo.');
  const account_type = ['personal', 'creator', 'church'].includes(req.body.account_type) ? req.body.account_type : 'personal';
  const r = run('INSERT INTO users (username, email, password_hash, display_name, account_type) VALUES (?,?,?,?,?)',
    username, email, hashPassword(password), display_name, account_type);
  const id = Number(r.lastInsertRowid);
  // Bienvenida: sigue la cuenta oficial y a la anfitriona para que el inicio nunca esté vacío.
  for (const u of all('SELECT id FROM users WHERE username IN (?, ?)', BRAND.officialUsername, BRAND.host.username))
    run('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)', id, u.id);
  notify(id, { type: 'welcome', text: `¡Bienvenido a ${BRAND.name}! Empieza por la Llave del día o únete al Club de lectura de «${BRAND.book.title}».` });
  createSession(res, id);
  res.status(201).json({ ok: true });
}));
app.post('/api/auth/login', rateLimit({ windowMs: 900_000, max: 20, key: r => r.ip }), wrap((req, res) => {
  const login = str(req.body.login, 200, { required: true, name: 'El usuario o correo' });
  const u = one('SELECT * FROM users WHERE username = ? OR email = ?', login, login);
  if (!u || !verifyPassword(String(req.body.password || ''), u.password_hash)) fail(401, 'Usuario o contraseña incorrectos.');
  if (u.banned) fail(403, 'Esta cuenta ha sido suspendida por incumplir las normas de la comunidad.');
  createSession(res, u.id);
  res.json({ ok: true });
}));
app.post('/api/auth/logout', (req, res) => { destroySession(req, res); res.json({ ok: true }); });

function meCounts(userId) {
  return one(`SELECT
    (SELECT COUNT(*) FROM notifications WHERE user_id = $id AND read = 0) AS unread,
    (SELECT COUNT(*) FROM follows WHERE following_id = $id) AS followers,
    (SELECT COUNT(*) FROM follows WHERE follower_id = $id) AS following`, { id: userId });
}
app.get('/api/me', (req, res) => {
  if (!req.user) return res.json({ user: null, ai: { enabled: aiEnabled() } });
  const u = req.user;
  res.json({
    user: { ...publicUser(u), email: u.email, role: u.role, plan: u.plan, location: u.location, church: u.church,
      streak: liveStreak(u), private_prayers: !!u.private_prayers, ...meCounts(u.id) },
    ai: { enabled: aiEnabled(), ...aiQuota(u) },
  });
});
app.patch('/api/me', requireAuth, wrap((req, res) => {
  const b = req.body;
  const fields = {
    display_name: b.display_name !== undefined ? str(b.display_name, 50, { required: true, name: 'El nombre' }) : undefined,
    bio: b.bio !== undefined ? str(b.bio, 300, { name: 'La biografía' }) : undefined,
    location: b.location !== undefined ? str(b.location, 60, { name: 'La ubicación' }) : undefined,
    church: b.church !== undefined ? str(b.church, 80, { name: 'La iglesia' }) : undefined,
    private_prayers: b.private_prayers !== undefined ? (b.private_prayers ? 1 : 0) : undefined,
  };
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) run(`UPDATE users SET ${k} = ? WHERE id = ?`, v, req.user.id);
  res.json({ ok: true });
}));
app.post('/api/me/avatar', requireAuth, upload.single('file'), wrap((req, res) => {
  const info = fileInfo(req.file);
  if (info.media_type !== 'image') fail(400, 'La foto de perfil debe ser una imagen.');
  run('UPDATE users SET avatar = ? WHERE id = ?', info.media_url, req.user.id);
  res.json({ avatar: info.media_url });
}));

/* -------------------------------- Realtime -------------------------------- */
app.get('/api/stream', (req, res) => realtime.subscribe(req, res));

/* ---------------------------------- Users --------------------------------- */
function achievements(u) {
  const s = one(`SELECT
    (SELECT COUNT(*) FROM posts WHERE user_id = $id AND kind != 'repost') posts,
    (SELECT COUNT(*) FROM posts WHERE user_id = $id AND kind = 'testimony') testimonies,
    (SELECT COUNT(*) FROM prayer_support WHERE user_id = $id) prayed,
    (SELECT COUNT(*) FROM comments WHERE user_id = $id) comments,
    (SELECT COUNT(*) FROM communities WHERE owner_id = $id) communities,
    (SELECT COUNT(*) FROM challenge_completions WHERE user_id = $id) challenges,
    (SELECT COUNT(DISTINCT plan_id) FROM plan_progress WHERE user_id = $id) plans`, { id: u.id });
  const list = [
    { id: 'first-post', icon: 'sparkles', title: 'Primera luz', desc: 'Compartió su primera publicación', earned: s.posts >= 1 },
    { id: 'testimony', icon: 'flame', title: 'Vencedor', desc: 'Compartió un testimonio', earned: s.testimonies >= 1 },
    { id: 'prayer', icon: 'pray', title: 'Guerrero de oración', desc: 'Oró por 10 peticiones', earned: s.prayed >= 10, progress: Math.min(s.prayed, 10), goal: 10 },
    { id: 'streak7', icon: 'calendar', title: 'Lector fiel', desc: 'Racha de lectura de 7 días', earned: u.best_streak >= 7, progress: Math.min(u.best_streak, 7), goal: 7 },
    { id: 'explorer', icon: 'book', title: 'Explorador bíblico', desc: 'Leyó 25 capítulos', earned: u.chapters_read >= 25, progress: Math.min(u.chapters_read, 25), goal: 25 },
    { id: 'encourager', icon: 'message', title: 'Animador', desc: 'Dejó 10 comentarios', earned: s.comments >= 10, progress: Math.min(s.comments, 10), goal: 10 },
    { id: 'builder', icon: 'users', title: 'Constructor de comunidad', desc: 'Creó una comunidad', earned: s.communities >= 1 },
    { id: 'challenger', icon: 'target', title: 'Discípulo diario', desc: 'Completó 5 retos diarios', earned: s.challenges >= 5, progress: Math.min(s.challenges, 5), goal: 5 },
  ];
  return list;
}
const userByName = name => one('SELECT * FROM users WHERE username = ? AND banned = 0', name) || fail(404, 'Usuario no encontrado.');

app.get('/api/users/:username', wrap((req, res) => {
  const u = userByName(req.params.username);
  const viewer = req.user?.id || 0;
  if (blockedIds(viewer).includes(u.id)) fail(404, 'Usuario no encontrado.');
  const counts = one(`SELECT
    (SELECT COUNT(*) FROM posts WHERE user_id = $id AND kind != 'repost' AND hidden = 0) posts,
    (SELECT COUNT(*) FROM follows WHERE following_id = $id) followers,
    (SELECT COUNT(*) FROM follows WHERE follower_id = $id) following,
    (SELECT COALESCE(SUM((SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id)),0) FROM posts p WHERE p.user_id = $id) likes`, { id: u.id });
  const favorites = all('SELECT book, chapter, verse FROM bookmarks WHERE user_id = ? AND favorite = 1 ORDER BY created_at DESC LIMIT 6', u.id)
    .map(b => ({ ...b, ref: bible.refOf(b.book, b.chapter, b.verse), text: bible.verseText(b.book, b.chapter, b.verse) }));
  res.json({
    user: { ...publicUser(u), location: u.location, church: u.church, created_at: u.created_at, plan: u.plan === 'free' ? null : 'premium',
      streak: liveStreak(u), best_streak: u.best_streak, chapters_read: u.chapters_read },
    counts, favorites, achievements: achievements(u),
    viewer: {
      self: viewer === u.id,
      following: !!one('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?', viewer, u.id),
      follows_you: !!one('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?', u.id, viewer),
      blocked: !!one('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?', viewer, u.id),
    },
  });
}));
app.get('/api/users/:username/posts', wrap((req, res) => {
  const u = userByName(req.params.username);
  const viewer = req.user?.id || 0;
  const tab = req.query.tab || 'posts';
  const before = int(req.query.before) || 2 ** 31;
  let posts;
  if (tab === 'saved') {
    if (viewer !== u.id) fail(403, 'Las publicaciones guardadas son privadas.');
    posts = queryPosts(viewer, 'p.id IN (SELECT post_id FROM saves WHERE user_id = $uid) AND p.id < $before', { uid: u.id, before });
  } else if (tab === 'videos') {
    posts = queryPosts(viewer, `p.user_id = $uid AND p.media_type = 'video' AND p.id < $before`, { uid: u.id, before });
  } else if (tab === 'reposts') {
    posts = queryPosts(viewer, `p.user_id = $uid AND p.kind = 'repost' AND p.id < $before`, { uid: u.id, before });
  } else {
    posts = queryPosts(viewer, `p.user_id = $uid AND p.kind != 'repost' AND p.id < $before`, { uid: u.id, before });
  }
  res.json({ posts });
}));
app.post('/api/users/:username/follow', requireAuth, wrap((req, res) => {
  const u = userByName(req.params.username);
  if (u.id === req.user.id) fail(400, 'No puedes seguirte a ti mismo.');
  if (blockedIds(req.user.id).includes(u.id)) fail(403, 'No puedes seguir a este usuario.');
  const exists = one('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?', req.user.id, u.id);
  if (exists) run('DELETE FROM follows WHERE follower_id = ? AND following_id = ?', req.user.id, u.id);
  else {
    run('INSERT INTO follows (follower_id, following_id) VALUES (?, ?)', req.user.id, u.id);
    notify(u.id, { actorId: req.user.id, type: 'follow', entityType: 'user', entityId: req.user.id, text: `${req.user.display_name} comenzó a seguirte` });
  }
  res.json({ following: !exists, followers: one('SELECT COUNT(*) n FROM follows WHERE following_id = ?', u.id).n });
}));
app.post('/api/users/:username/block', requireAuth, wrap((req, res) => {
  const u = userByName(req.params.username);
  if (u.id === req.user.id) fail(400, 'No puedes bloquearte a ti mismo.');
  const exists = one('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?', req.user.id, u.id);
  tx(() => {
    if (exists) run('DELETE FROM blocks WHERE user_id = ? AND blocked_id = ?', req.user.id, u.id);
    else {
      run('INSERT INTO blocks (user_id, blocked_id) VALUES (?, ?)', req.user.id, u.id);
      run('DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)', req.user.id, u.id, u.id, req.user.id);
    }
  });
  res.json({ blocked: !exists });
}));
app.get(['/api/users/:username/followers', '/api/users/:username/following'], wrap((req, res) => {
  const u = userByName(req.params.username);
  const sql = req.path.endsWith('/followers')
    ? 'SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ? AND u.banned = 0 ORDER BY f.created_at DESC LIMIT 200'
    : 'SELECT u.* FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? AND u.banned = 0 ORDER BY f.created_at DESC LIMIT 200';
  const viewer = req.user?.id || 0;
  res.json({ users: all(sql, u.id).map(x => ({ ...publicUser(x), following: !!one('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?', viewer, x.id) })) });
}));
app.get('/api/suggestions', (req, res) => {
  const viewer = req.user?.id || 0;
  const rows = all(`SELECT u.*, (SELECT COUNT(*) FROM follows WHERE following_id = u.id) followers FROM users u
    WHERE u.id != ? AND u.banned = 0 AND u.id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)
    AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE user_id = ?)
    ORDER BY u.verified DESC, followers DESC LIMIT 8`, viewer, viewer, viewer);
  res.json({ users: rows.map(u => ({ ...publicUser(u), followers: u.followers })) });
});

/* ---------------------------------- Posts --------------------------------- */
app.get('/api/feed', wrap((req, res) => {
  const viewer = req.user?.id || 0;
  const tab = req.query.tab === 'following' && viewer ? 'following' : 'foryou';
  if (tab === 'following') {
    const before = int(req.query.before) || 2 ** 31;
    const posts = queryPosts(viewer, `(p.user_id IN (SELECT following_id FROM follows WHERE follower_id = $viewer) OR p.user_id = $viewer) AND p.id < $before`, { before }, 'ORDER BY p.id DESC LIMIT 15');
    return res.json({ posts, next: posts.length === 15 ? { before: posts.at(-1).id } : null });
  }
  const offset = int(req.query.offset) || 0;
  const posts = rankForYou(viewer, offset, 15);
  res.json({ posts, next: posts.length === 15 ? { offset: offset + 15 } : null });
}));
app.get('/api/videos', wrap((req, res) => {
  const viewer = req.user?.id || 0;
  const offset = int(req.query.offset) || 0;
  const filter = req.query.filter;
  let where = `p.media_type = 'video' AND p.kind != 'repost'`;
  if (filter === 'following') where += ' AND p.user_id IN (SELECT following_id FROM follows WHERE follower_id = $viewer)';
  if (filter === 'music') where += ' AND p.music IS NOT NULL';
  const all_ = queryPosts(viewer, where, {}, 'ORDER BY p.created_at DESC LIMIT 200');
  const t = now();
  const ranked = all_.map(p => ({ p, s: (1 + p.counts.likes * 2 + p.counts.comments * 3 + p.views * 0.05) / Math.pow((t - p.created_at) / 3600 + 2, 0.8) }))
    .sort((a, b) => b.s - a.s).map(x => x.p);
  const posts = ranked.slice(offset, offset + 10);
  res.json({ posts, next: posts.length === 10 ? { offset: offset + 10 } : null });
}));
app.get('/api/posts/:id', wrap((req, res) => {
  const p = getPost(req.user?.id, int(req.params.id));
  if (!p) fail(404, 'Publicación no encontrada.');
  res.json({ post: p });
}));
app.post('/api/posts', requireAuth, rateLimit({ windowMs: 60_000, max: 10 }), upload.single('file'), wrap((req, res) => {
  const b = req.body;
  const kinds = ['text', 'photo', 'video', 'verse', 'testimony'];
  let kind = kinds.includes(b.kind) ? b.kind : 'text';
  const body = str(b.body, 2200, { name: 'La publicación' });
  const media = fileInfo(req.file);
  if (media.media_type === 'video' && kind !== 'testimony') kind = 'video';
  else if (media.media_type === 'image' && kind === 'text') kind = 'photo';
  let verse_ref = null, verse_text = null;
  if (b.verse_ref) {
    const p = bible.getPassage(str(b.verse_ref, 40));
    if (!p) fail(400, `No encontramos "${b.verse_ref}". Prueba con una referencia como Juan 3:16.`);
    if (p.verses.length > 10) fail(400, 'Comparte 10 versículos o menos a la vez.');
    verse_ref = p.ref; verse_text = p.text;
    if (kind === 'text') kind = 'verse';
  }
  if (!body && !media.media_url && !verse_ref) fail(400, 'Escribe algo, añade una foto o video, o comparte un versículo.');
  let community_id = null;
  if (b.community_id) {
    community_id = int(b.community_id);
    const m = one(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ? AND status = 'active'`, community_id, req.user.id);
    if (!m) fail(403, 'Únete a esta comunidad para publicar en ella.');
  }
  const music = b.music ? str(b.music, 80) : null;
  const sponsored = b.sponsored && ['church', 'creator'].includes(req.user.account_type) && req.user.plan !== 'free' ? 1 : 0;
  const s = screen(body);
  const r = run(`INSERT INTO posts (user_id, kind, body, media_url, media_type, verse_ref, verse_text, music, tags, community_id, sponsored, hidden)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, req.user.id, kind, body, media.media_url || null, media.media_type || null,
    verse_ref, verse_text, music, extractTags(body), community_id, sponsored, s.flagged ? 1 : 0);
  const id = Number(r.lastInsertRowid);
  if (s.flagged) autoReport('post', id, s.reason);
  else {
    realtime.broadcast('post', { id, author: req.user.username, community_id });
    // Mention notifications
    for (const m of new Set((body.match(/@([a-z0-9_.]{3,24})/gi) || []).map(x => x.slice(1).toLowerCase()))) {
      const mu = one('SELECT id FROM users WHERE username = ?', m);
      if (mu) notify(mu.id, { actorId: req.user.id, type: 'mention', entityType: 'post', entityId: id, text: `${req.user.display_name} te mencionó en una publicación` });
    }
  }
  res.status(201).json({ post: getPost(req.user.id, id), notice: s.flagged ? 'Tu publicación está siendo revisada por nuestro equipo de moderación antes de mostrarse públicamente.' : null });
}));
app.delete('/api/posts/:id', requireAuth, wrap((req, res) => {
  const p = one('SELECT * FROM posts WHERE id = ?', int(req.params.id)) || fail(404, 'Publicación no encontrada.');
  if (p.user_id !== req.user.id && !['admin', 'moderator'].includes(req.user.role)) fail(403, 'Solo puedes eliminar tus propias publicaciones.');
  run('DELETE FROM posts WHERE id = ?', p.id);
  if (p.media_url?.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(p.media_url)), () => {});
  res.json({ ok: true });
}));
function toggle(table, label) {
  return wrap((req, res) => {
    const post = getPost(req.user.id, int(req.params.id)) || fail(404, 'Publicación no encontrada.');
    const exists = one(`SELECT 1 FROM ${table} WHERE user_id = ? AND post_id = ?`, req.user.id, post.id);
    if (exists) run(`DELETE FROM ${table} WHERE user_id = ? AND post_id = ?`, req.user.id, post.id);
    else {
      run(`INSERT INTO ${table} (user_id, post_id) VALUES (?, ?)`, req.user.id, post.id);
      if (label) notify(post.author.id, { actorId: req.user.id, type: 'like', entityType: 'post', entityId: post.id, text: `A ${req.user.display_name} ${label}` });
    }
    const count = one(`SELECT COUNT(*) n FROM ${table} WHERE post_id = ?`, post.id).n;
    if (table === 'likes') realtime.broadcast('post:counts', { id: post.id, likes: count });
    res.json({ active: !exists, count });
  });
}
app.post('/api/posts/:id/like', requireAuth, toggle('likes', 'le gustó tu publicación'));
app.post('/api/posts/:id/save', requireAuth, toggle('saves'));
app.post('/api/posts/:id/repost', requireAuth, wrap((req, res) => {
  const post = getPost(req.user.id, int(req.params.id)) || fail(404, 'Publicación no encontrada.');
  const target = post.repost_of || post.id;
  const mine = one(`SELECT id FROM posts WHERE user_id = ? AND repost_of = ?`, req.user.id, target);
  if (mine) run('DELETE FROM posts WHERE id = ?', mine.id);
  else {
    const orig = one('SELECT * FROM posts WHERE id = ?', target);
    if (orig.community_id && one(`SELECT privacy FROM communities WHERE id = ?`, orig.community_id)?.privacy === 'private') fail(403, 'Las publicaciones de comunidades privadas no se pueden compartir.');
    run(`INSERT INTO posts (user_id, kind, repost_of, body) VALUES (?, 'repost', ?, '')`, req.user.id, target);
    notify(orig.user_id, { actorId: req.user.id, type: 'repost', entityType: 'post', entityId: target, text: `${req.user.display_name} compartió tu publicación` });
  }
  res.json({ active: !mine, count: one('SELECT COUNT(*) n FROM posts WHERE repost_of = ?', target).n });
}));
app.post('/api/posts/:id/view', (req, res) => { run('UPDATE posts SET views = views + 1 WHERE id = ?', int(req.params.id)); res.json({ ok: true }); });

app.get('/api/posts/:id/comments', wrap((req, res) => {
  const post = getPost(req.user?.id, int(req.params.id)) || fail(404, 'Publicación no encontrada.');
  const viewer = req.user?.id || 0;
  const blocked = blockedIds(viewer);
  const rows = all(`SELECT c.*, u.username, u.display_name, u.avatar, u.verified FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ? AND (c.hidden = 0 OR c.user_id = ?) AND u.banned = 0 ORDER BY c.created_at ASC LIMIT 300`, post.id, viewer)
    .filter(c => !blocked.includes(c.user_id));
  res.json({ comments: rows.map(c => ({ id: c.id, body: c.body, created_at: c.created_at, under_review: !!c.hidden,
    author: { id: c.user_id, username: c.username, display_name: c.display_name, avatar: c.avatar, verified: !!c.verified } })) });
}));
app.post('/api/posts/:id/comments', requireAuth, rateLimit({ windowMs: 60_000, max: 20 }), wrap((req, res) => {
  const post = getPost(req.user.id, int(req.params.id)) || fail(404, 'Publicación no encontrada.');
  const body = str(req.body.body, 1000, { required: true, name: 'El comentario' });
  const s = screen(body);
  const r = run('INSERT INTO comments (post_id, user_id, body, hidden) VALUES (?, ?, ?, ?)', post.id, req.user.id, body, s.flagged ? 1 : 0);
  const id = Number(r.lastInsertRowid);
  if (s.flagged) autoReport('comment', id, s.reason);
  else {
    notify(post.author.id, { actorId: req.user.id, type: 'comment', entityType: 'post', entityId: post.id, text: `${req.user.display_name} comentó: "${body.slice(0, 60)}"` });
    realtime.broadcast('comment', { post_id: post.id });
  }
  res.status(201).json({ comment: { id, body, created_at: now(), under_review: s.flagged, author: publicUser(req.user) } });
}));
app.delete('/api/comments/:id', requireAuth, wrap((req, res) => {
  const c = one('SELECT c.*, p.user_id post_owner FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?', int(req.params.id)) || fail(404, 'Comentario no encontrado.');
  if (![c.user_id, c.post_owner].includes(req.user.id) && !['admin', 'moderator'].includes(req.user.role)) fail(403, 'No permitido.');
  run('DELETE FROM comments WHERE id = ?', c.id);
  res.json({ ok: true });
}));

app.get('/api/trending', (req, res) => {
  const rows = all(`SELECT tags FROM posts WHERE tags != '' AND hidden = 0 AND created_at > ?`, now() - 30 * 86400);
  const counts = {};
  for (const r of rows) for (const t of r.tags.split(',')) counts[t] = (counts[t] || 0) + 1;
  const tags = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag, count]) => ({ tag, count }));
  res.json({ tags });
});
app.get('/api/tags/:tag', wrap((req, res) => {
  const tag = String(req.params.tag).toLowerCase();
  const posts = queryPosts(req.user?.id, `(',' || p.tags || ',') LIKE $tag`, { tag: `%,${tag},%` }, 'ORDER BY p.created_at DESC LIMIT 40');
  res.json({ tag, posts });
}));

/* --------------------------------- Stories -------------------------------- */
app.get('/api/stories', (req, res) => {
  const viewer = req.user?.id || 0;
  const rows = all(`SELECT s.*, u.username, u.display_name, u.avatar, u.verified,
      EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.user_id = ?) seen,
      EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = s.user_id) following
    FROM stories s JOIN users u ON u.id = s.user_id AND u.banned = 0
    WHERE s.created_at > ? AND s.user_id NOT IN (SELECT blocked_id FROM blocks WHERE user_id = ?)
    ORDER BY s.created_at ASC`, viewer, viewer, now() - 86400, viewer);
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.user_id)) groups.set(r.user_id, { user: { id: r.user_id, username: r.username, display_name: r.display_name, avatar: r.avatar, verified: !!r.verified }, self: r.user_id === viewer, following: !!r.following, stories: [] });
    groups.get(r.user_id).stories.push({ id: r.id, media_url: r.media_url, media_type: r.media_type, text: r.text, bg: r.bg, created_at: r.created_at, seen: !!r.seen });
  }
  const list = [...groups.values()].map(g => ({ ...g, all_seen: g.stories.every(s => s.seen) }));
  list.sort((a, b) => (b.self - a.self) || (a.all_seen - b.all_seen) || (b.following - a.following));
  res.json({ groups: list });
});
app.post('/api/stories', requireAuth, rateLimit({ windowMs: 3600_000, max: 30 }), upload.single('file'), wrap((req, res) => {
  const media = fileInfo(req.file);
  const text = str(req.body.text, 200, { name: 'El texto de la historia' });
  if (!media.media_url && !text) fail(400, 'Añade una foto, un video o algo de texto.');
  const bg = ['navy', 'gold', 'dawn', 'sea', 'rose'].includes(req.body.bg) ? req.body.bg : 'navy';
  if (screen(text).flagged) fail(400, 'No se pudo publicar esta historia porque podría incumplir las normas de la comunidad.');
  run('INSERT INTO stories (user_id, media_url, media_type, text, bg) VALUES (?,?,?,?,?)', req.user.id, media.media_url || null, media.media_type || null, text, bg);
  res.status(201).json({ ok: true });
}));
app.post('/api/stories/:id/view', requireAuth, (req, res) => {
  run('INSERT OR IGNORE INTO story_views (story_id, user_id) VALUES (?, ?)', int(req.params.id), req.user.id);
  res.json({ ok: true });
});

/* -------------------------------- Discover -------------------------------- */
const MUSIC = [
  { title: 'Misericordias de la mañana', artist: 'Selah Colectivo', genre: 'Adoración', plays: '2.1M', cover: 'dawn' },
  { title: 'Aguas de reposo', artist: 'Rut y el Remanente', genre: 'Acústico', plays: '864K', cover: 'lake' },
  { title: 'Venga tu reino', artist: 'Ciudad Ascua', genre: 'Góspel', plays: '1.4M', cover: 'gold' },
  { title: 'Salmo 121 (Alzaré mis ojos)', artist: 'Coro del Monte', genre: 'Coral', plays: '512K', cover: 'hills' },
  { title: 'Inconmovible', artist: 'NOVA Adoración', genre: 'Pop', plays: '3.3M', cover: 'night' },
  { title: 'Gracia sobre gracia', artist: 'Lumen Jóvenes', genre: 'Hip-Hop', plays: '978K', cover: 'sea' },
];
app.get('/api/discover', (req, res) => {
  const viewer = req.user?.id || 0;
  const creators = all(`SELECT u.*, (SELECT COUNT(*) FROM follows WHERE following_id = u.id) followers,
      (SELECT COUNT(*) FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = u.id AND l.created_at > ?) recent_likes,
      EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND following_id = u.id) following
    FROM users u WHERE u.banned = 0 AND u.id != ? AND u.account_type IN ('creator','church')
    ORDER BY recent_likes DESC, followers DESC LIMIT 10`, now() - 14 * 86400, viewer, viewer)
    .map(u => ({ ...publicUser(u), followers: u.followers, following: !!u.following }));
  const popular = queryPosts(viewer, `p.kind != 'repost' AND p.media_type = 'image' AND p.created_at > $since`, { since: now() - 30 * 86400 },
    'ORDER BY (SELECT COUNT(*) FROM likes WHERE post_id = p.id) DESC LIMIT 12');
  const videos = queryPosts(viewer, `p.media_type = 'video' AND p.kind != 'repost'`, {}, 'ORDER BY (SELECT COUNT(*) FROM likes WHERE post_id = p.id) + p.views * 0.05 DESC LIMIT 8');
  const communities = all(`SELECT c.*, (SELECT COUNT(*) FROM community_members m WHERE m.community_id = c.id AND m.status = 'active') members,
      EXISTS(SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = ?) joined
    FROM communities c WHERE c.privacy = 'public' ORDER BY members DESC LIMIT 6`, viewer);
  const discussions = queryPosts(viewer, `p.community_id IS NOT NULL AND c.category IN ('Estudio bíblico','Teología','Apologética') AND p.kind != 'repost'`, {},
    'ORDER BY (SELECT COUNT(*) FROM comments WHERE post_id = p.id) DESC LIMIT 5');
  const testimonies = queryPosts(viewer, `p.kind = 'testimony'`, {}, 'ORDER BY (SELECT COUNT(*) FROM likes WHERE post_id = p.id) DESC LIMIT 4');
  res.json({ creators, popular, videos, communities, discussions, testimonies, music: MUSIC, verse: bible.verseOfDay() });
});

/* --------------------------------- Search --------------------------------- */
app.get('/api/search', wrap((req, res) => {
  const q = str(req.query.q, 100);
  if (q.length < 2) return res.json({ users: [], posts: [], communities: [], verses: [], reference: null });
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const viewer = req.user?.id || 0;
  const blocked = blockedIds(viewer);
  const users = all(`SELECT u.*, (SELECT COUNT(*) FROM follows WHERE following_id = u.id) followers FROM users u
    WHERE u.banned = 0 AND (u.username LIKE ? OR u.display_name LIKE ? OR u.church LIKE ?) ORDER BY u.verified DESC, followers DESC LIMIT 10`, like, like, like)
    .filter(u => !blocked.includes(u.id)).map(u => ({ ...publicUser(u), followers: u.followers }));
  const posts = queryPosts(viewer, `p.kind != 'repost' AND (p.body LIKE $q OR p.verse_ref LIKE $q OR p.tags LIKE $q)`, { q: like }, 'ORDER BY p.created_at DESC LIMIT 20');
  const communities = all(`SELECT c.*, (SELECT COUNT(*) FROM community_members m WHERE m.community_id = c.id AND m.status = 'active') members
    FROM communities c WHERE c.name LIKE ? OR c.description LIKE ? OR c.category LIKE ? LIMIT 10`, like, like, like);
  const b = bible.search(q, { limit: 20 });
  res.json({ users, posts, communities, verses: b.results, verse_total: b.total, reference: b.reference || null });
}));

/* ---------------------------------- Bible --------------------------------- */
app.get('/api/bible/books', (_req, res) => res.json({ books: bible.BOOKS, translations: bible.TRANSLATIONS }));
app.get('/api/bible/chapter/:book/:chapter', wrap((req, res) => {
  const ch = bible.getChapter(int(req.params.book), int(req.params.chapter), req.query.t) || fail(404, 'Capítulo no encontrado.');
  if (req.user) {
    const marks = all('SELECT verse, favorite FROM bookmarks WHERE user_id = ? AND book = ? AND chapter = ?', req.user.id, ch.book, ch.chapter);
    const notes = all('SELECT verse, body FROM notes WHERE user_id = ? AND book = ? AND chapter = ?', req.user.id, ch.book, ch.chapter);
    ch.bookmarks = marks; ch.notes = notes;
  }
  res.json(ch);
}));
app.get('/api/bible/passage', wrap((req, res) => res.json(bible.getPassage(String(req.query.ref || ''), req.query.t) || fail(404, 'Pasaje no encontrado.'))));
app.get('/api/bible/search', wrap((req, res) => {
  const testament = ['AT', 'NT'].includes(req.query.testament) ? req.query.testament : undefined;
  res.json(bible.search(str(req.query.q, 100), { limit: 100, testament, t: req.query.t }));
}));
app.get('/api/bible/topics', (_req, res) => res.json({ topics: Object.keys(bible.TOPICS) }));
app.get('/api/bible/topics/:topic', wrap((req, res) => {
  const refs = bible.TOPICS[req.params.topic] || fail(404, 'Tema no encontrado.');
  res.json({ topic: req.params.topic, passages: refs.map(r => bible.getPassage(r)).filter(Boolean) });
}));
app.get('/api/bible/today', (req, res) => {
  const out = { verse: bible.verseOfDay(), challenge: bible.dailyChallenge() };
  if (req.user) {
    out.challenge.completed = !!one('SELECT 1 FROM challenge_completions WHERE user_id = ? AND date = ?', req.user.id, today());
    out.streak = liveStreak(req.user); out.best_streak = req.user.best_streak; out.chapters_read = req.user.chapters_read;
    out.read_today = !!one('SELECT 1 FROM reading_log WHERE user_id = ? AND date = ?', req.user.id, today());
  }
  res.json(out);
});
app.post('/api/bible/challenge', requireAuth, (req, res) => {
  run('INSERT OR IGNORE INTO challenge_completions (user_id, date) VALUES (?, ?)', req.user.id, today());
  res.json({ completed: true });
});
// Una racha solo sigue viva si se leyó hoy o ayer.
const liveStreak = u => [today(), new Date(Date.now() - 86400000).toISOString().slice(0, 10)].includes(u.last_read_date) ? u.streak : 0;
function recordReading(user, book, chapter) {
  const fresh = run('INSERT OR IGNORE INTO reading_log (user_id, book, chapter, date) VALUES (?,?,?,?)', user.id, book, chapter, today()).changes;
  if (!fresh) return;
  const d = today();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  let streak = user.streak;
  if (user.last_read_date !== d) streak = user.last_read_date === yesterday ? streak + 1 : 1;
  run('UPDATE users SET streak = ?, best_streak = MAX(best_streak, ?), last_read_date = ?, chapters_read = chapters_read + 1 WHERE id = ?', streak, streak, d, user.id);
  Object.assign(user, { streak, last_read_date: d });
}
app.post('/api/bible/read', requireAuth, wrap((req, res) => {
  const book = int(req.body.book), chapter = int(req.body.chapter);
  if (!bible.getChapter(book, chapter)) fail(400, 'Capítulo no válido.');
  recordReading(req.user, book, chapter);
  const u = one('SELECT streak, best_streak, chapters_read FROM users WHERE id = ?', req.user.id);
  res.json(u);
}));
app.get('/api/bible/bookmarks', requireAuth, (req, res) => {
  const rows = all('SELECT * FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC', req.user.id);
  res.json({ bookmarks: rows.map(b => ({ ...b, favorite: !!b.favorite, ref: bible.refOf(b.book, b.chapter, b.verse), text: bible.verseText(b.book, b.chapter, b.verse) })) });
});
app.post('/api/bible/bookmarks', requireAuth, wrap((req, res) => {
  const { book, chapter, verse } = { book: int(req.body.book), chapter: int(req.body.chapter), verse: int(req.body.verse) };
  if (!bible.verseText(book, chapter, verse)) fail(400, 'Versículo no válido.');
  const existing = one('SELECT * FROM bookmarks WHERE user_id = ? AND book = ? AND chapter = ? AND verse = ?', req.user.id, book, chapter, verse);
  const favorite = req.body.favorite;
  if (favorite !== undefined) {
    if (existing) run('UPDATE bookmarks SET favorite = ? WHERE id = ?', favorite ? 1 : 0, existing.id);
    else run('INSERT INTO bookmarks (user_id, book, chapter, verse, favorite) VALUES (?,?,?,?,?)', req.user.id, book, chapter, verse, favorite ? 1 : 0);
    return res.json({ bookmarked: true, favorite: !!favorite });
  }
  if (existing) { run('DELETE FROM bookmarks WHERE id = ?', existing.id); return res.json({ bookmarked: false, favorite: false }); }
  run('INSERT INTO bookmarks (user_id, book, chapter, verse) VALUES (?,?,?,?)', req.user.id, book, chapter, verse);
  res.json({ bookmarked: true, favorite: false });
}));
app.get('/api/bible/notes', requireAuth, (req, res) => {
  const rows = all('SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC', req.user.id);
  res.json({ notes: rows.map(n => ({ ...n, ref: bible.refOf(n.book, n.chapter, n.verse), text: bible.verseText(n.book, n.chapter, n.verse) })) });
});
app.put('/api/bible/notes', requireAuth, wrap((req, res) => {
  const { book, chapter, verse } = { book: int(req.body.book), chapter: int(req.body.chapter), verse: int(req.body.verse) };
  if (!bible.verseText(book, chapter, verse)) fail(400, 'Versículo no válido.');
  const body = str(req.body.body, 5000, { name: 'La nota' });
  if (!body) { run('DELETE FROM notes WHERE user_id = ? AND book = ? AND chapter = ? AND verse = ?', req.user.id, book, chapter, verse); return res.json({ deleted: true }); }
  run(`INSERT INTO notes (user_id, book, chapter, verse, body, updated_at) VALUES (?,?,?,?,?,unixepoch())
    ON CONFLICT(user_id, book, chapter, verse) DO UPDATE SET body = excluded.body, updated_at = unixepoch()`, req.user.id, book, chapter, verse, body);
  res.json({ ok: true });
}));
app.get('/api/plans', (req, res) => {
  const uid = req.user?.id || 0;
  res.json({ plans: bible.PLANS.map(p => ({
    id: p.id, title: p.title, description: p.description, days: p.days, tier: p.tier, cover: p.cover,
    enrolled: !!one('SELECT 1 FROM plan_enrollments WHERE user_id = ? AND plan_id = ?', uid, p.id),
    completed_days: one('SELECT COUNT(*) n FROM plan_progress WHERE user_id = ? AND plan_id = ?', uid, p.id).n,
  })) });
});
app.get('/api/plans/:id', wrap((req, res) => {
  const p = bible.PLANS.find(x => x.id === req.params.id) || fail(404, 'Plan no encontrado.');
  const uid = req.user?.id || 0;
  const done = new Set(all('SELECT day FROM plan_progress WHERE user_id = ? AND plan_id = ?', uid, p.id).map(r => r.day));
  const locked = p.tier === 'premium' && !(req.user && req.user.plan !== 'free');
  res.json({ plan: { ...p, readings: undefined, locked,
    enrolled: !!one('SELECT 1 FROM plan_enrollments WHERE user_id = ? AND plan_id = ?', uid, p.id),
    schedule: p.readings.map((refs, i) => ({ day: i + 1, refs, done: done.has(i + 1),
      // Premium plans: Scripture is always readable; only the guided study notes are premium.
      reflection: locked ? null : `Lee ${refs.join(', ')} con calma. ¿Qué te muestra este pasaje sobre el carácter de Dios, y de qué manera puedes responder hoy?` })) } });
}));
app.post('/api/plans/:id/enroll', requireAuth, wrap((req, res) => {
  const p = bible.PLANS.find(x => x.id === req.params.id) || fail(404, 'Plan no encontrado.');
  run('INSERT OR IGNORE INTO plan_enrollments (user_id, plan_id) VALUES (?, ?)', req.user.id, p.id);
  res.json({ enrolled: true });
}));
app.post('/api/plans/:id/day/:day', requireAuth, wrap((req, res) => {
  const p = bible.PLANS.find(x => x.id === req.params.id) || fail(404, 'Plan no encontrado.');
  const day = int(req.params.day);
  if (!day || day < 1 || day > p.days) fail(400, 'Día no válido.');
  run('INSERT OR IGNORE INTO plan_enrollments (user_id, plan_id) VALUES (?, ?)', req.user.id, p.id);
  const done = one('SELECT 1 FROM plan_progress WHERE user_id = ? AND plan_id = ? AND day = ?', req.user.id, p.id, day);
  if (done) run('DELETE FROM plan_progress WHERE user_id = ? AND plan_id = ? AND day = ?', req.user.id, p.id, day);
  else {
    run('INSERT INTO plan_progress (user_id, plan_id, day) VALUES (?,?,?)', req.user.id, p.id, day);
    for (const r of p.readings[day - 1]) { const ref = bible.parseRef(r); if (ref) recordReading(req.user, ref.book, ref.chapter); }
  }
  res.json({ done: !done });
}));

/* ------------------------------- AI Assistant ------------------------------ */
app.get('/api/ai/status', requireAuth, (req, res) => res.json({ enabled: aiEnabled(), ...aiQuota(req.user) }));
app.post('/api/ai/ask', requireAuth, rateLimit({ windowMs: 60_000, max: 8 }), wrap(async (req, res) => {
  const msgs = Array.isArray(req.body.messages) ? req.body.messages.slice(-12) : [];
  const clean = msgs.filter(m => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!clean.length || clean.at(-1).role !== 'user') fail(400, 'Haz una pregunta para empezar.');
  while (clean.length && clean[0].role !== 'user') clean.shift();
  await ask(req.user, clean, res);
}));

/* ------------------------------- Communities ------------------------------ */
const CATEGORIES = ['Oración', 'Estudio bíblico', 'Adoración y música', 'Jóvenes', 'Mujeres', 'Hombres', 'Matrimonio y familia', 'Teología', 'Apologética', 'Misiones', 'Restauración', 'Iglesia', 'General'];
function membership(cid, uid) { return one('SELECT role, status FROM community_members WHERE community_id = ? AND user_id = ?', cid, uid || 0); }
function shapeCommunity(c, uid) {
  const m = membership(c.id, uid);
  return { id: c.id, slug: c.slug, name: c.name, description: c.description, category: c.category, privacy: c.privacy, cover: c.cover,
    members: one(`SELECT COUNT(*) n FROM community_members WHERE community_id = ? AND status = 'active'`, c.id).n,
    membership: m ? { role: m.role, status: m.status } : null, owner_id: c.owner_id };
}
const communityBySlug = slug => one('SELECT * FROM communities WHERE slug = ?', slug) || fail(404, 'Comunidad no encontrada.');

app.get('/api/communities', (req, res) => {
  const uid = req.user?.id || 0;
  const f = req.query.filter;
  let rows;
  if (f === 'mine') rows = all(`SELECT c.* FROM communities c JOIN community_members m ON m.community_id = c.id WHERE m.user_id = ? ORDER BY m.created_at DESC`, uid);
  else if (req.query.category) rows = all(`SELECT * FROM communities WHERE category = ? ORDER BY created_at DESC`, req.query.category);
  else rows = all(`SELECT c.* FROM communities c ORDER BY (SELECT COUNT(*) FROM community_members WHERE community_id = c.id) DESC LIMIT 60`);
  res.json({ communities: rows.map(c => shapeCommunity(c, uid)), categories: CATEGORIES });
});
app.post('/api/communities', requireAuth, rateLimit({ windowMs: 3600_000, max: 5 }), upload.single('file'), wrap((req, res) => {
  const name = str(req.body.name, 60, { required: true, name: 'El nombre' });
  const description = str(req.body.description, 500, { name: 'La descripción' });
  const category = CATEGORIES.includes(req.body.category) ? req.body.category : 'General';
  const privacy = req.body.privacy === 'private' ? 'private' : 'public';
  if (screen(name + ' ' + description).flagged) fail(400, 'Ese nombre o descripción podría incumplir las normas de la comunidad.');
  const media = fileInfo(req.file);
  let slug = name.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 40) || 'comunidad';
  if (one('SELECT 1 FROM communities WHERE slug = ?', slug)) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  const id = tx(() => {
    const r = run('INSERT INTO communities (slug, name, description, category, privacy, cover, owner_id) VALUES (?,?,?,?,?,?,?)',
      slug, name, description, category, privacy, media.media_type === 'image' ? media.media_url : null, req.user.id);
    run(`INSERT INTO community_members (community_id, user_id, role) VALUES (?, ?, 'owner')`, r.lastInsertRowid, req.user.id);
    return Number(r.lastInsertRowid);
  });
  res.status(201).json({ community: shapeCommunity(one('SELECT * FROM communities WHERE id = ?', id), req.user.id) });
}));
app.get('/api/communities/:slug', wrap((req, res) => {
  const c = communityBySlug(req.params.slug);
  const uid = req.user?.id || 0;
  const shaped = shapeCommunity(c, uid);
  const canSee = c.privacy === 'public' || shaped.membership?.status === 'active';
  const members = all(`SELECT u.*, m.role FROM community_members m JOIN users u ON u.id = m.user_id WHERE m.community_id = ? AND m.status = 'active' ORDER BY m.role = 'owner' DESC, m.created_at LIMIT 12`, c.id)
    .map(u => ({ ...publicUser(u), role: u.role }));
  res.json({
    community: shaped, can_view: canSee,
    members: canSee ? members : members.slice(0, 5),
    posts: canSee ? queryPosts(uid, 'p.community_id = $cid', { cid: c.id }, 'ORDER BY p.created_at DESC LIMIT 30') : [],
    events: canSee ? eventsFor(uid, 'e.community_id = ?', [c.id]) : [],
    pending: ['owner', 'admin'].includes(shaped.membership?.role)
      ? all(`SELECT u.* FROM community_members m JOIN users u ON u.id = m.user_id WHERE m.community_id = ? AND m.status = 'pending'`, c.id).map(publicUser) : [],
  });
}));
app.post('/api/communities/:slug/join', requireAuth, wrap((req, res) => {
  const c = communityBySlug(req.params.slug);
  const m = membership(c.id, req.user.id);
  if (m) {
    if (m.role === 'owner') fail(400, 'El creador no puede abandonar su propia comunidad.');
    run('DELETE FROM community_members WHERE community_id = ? AND user_id = ?', c.id, req.user.id);
    return res.json({ membership: null });
  }
  const status = c.privacy === 'private' ? 'pending' : 'active';
  run('INSERT INTO community_members (community_id, user_id, status) VALUES (?, ?, ?)', c.id, req.user.id, status);
  if (status === 'pending') notify(c.owner_id, { actorId: req.user.id, type: 'community', entityType: 'community', entityId: c.id, text: `${req.user.display_name} pidió unirse a ${c.name}` });
  res.json({ membership: { role: 'member', status } });
}));
app.post('/api/communities/:slug/requests/:userId', requireAuth, wrap((req, res) => {
  const c = communityBySlug(req.params.slug);
  const m = membership(c.id, req.user.id);
  if (!['owner', 'admin'].includes(m?.role)) fail(403, 'Solo los administradores pueden gestionar solicitudes.');
  const uid = int(req.params.userId);
  if (req.body.approve) {
    run(`UPDATE community_members SET status = 'active' WHERE community_id = ? AND user_id = ?`, c.id, uid);
    notify(uid, { actorId: req.user.id, type: 'community', entityType: 'community', entityId: c.id, text: `¡Ya estás dentro! Tu solicitud para unirte a ${c.name} fue aprobada` });
  } else run(`DELETE FROM community_members WHERE community_id = ? AND user_id = ? AND status = 'pending'`, c.id, uid);
  res.json({ ok: true });
}));

function eventsFor(uid, where = '1=1', params = []) {
  return all(`SELECT e.*, c.name community_name, c.slug community_slug, u.username, u.display_name,
      (SELECT COUNT(*) FROM event_rsvps WHERE event_id = e.id) going,
      EXISTS(SELECT 1 FROM event_rsvps WHERE event_id = e.id AND user_id = ?) attending
    FROM events e JOIN users u ON u.id = e.user_id LEFT JOIN communities c ON c.id = e.community_id
    WHERE ${where} AND e.starts_at > ? ORDER BY e.starts_at ASC LIMIT 30`, uid, ...params, now() - 3 * 3600)
    .map(e => ({ ...e, attending: !!e.attending, online: !!e.online }));
}
app.get('/api/events', (req, res) => {
  res.json({ events: eventsFor(req.user?.id || 0, `(e.community_id IS NULL OR c.privacy = 'public' OR EXISTS(SELECT 1 FROM community_members m WHERE m.community_id = e.community_id AND m.user_id = ${int(req.user?.id) || 0} AND m.status = 'active'))`) });
});
app.post('/api/communities/:slug/events', requireAuth, wrap((req, res) => {
  const c = communityBySlug(req.params.slug);
  const m = membership(c.id, req.user.id);
  if (m?.status !== 'active') fail(403, 'Únete a esta comunidad para organizar eventos.');
  const title = str(req.body.title, 100, { required: true, name: 'El título' });
  const description = str(req.body.description, 1000, { name: 'La descripción' });
  const location = str(req.body.location, 120, { name: 'La ubicación' });
  const starts_at = Math.floor(new Date(req.body.starts_at).getTime() / 1000);
  if (!starts_at || starts_at < now()) fail(400, 'Elige una fecha y hora en el futuro.');
  const price = Math.max(0, Math.round(Number(req.body.ticket_price || 0) * 100));
  if (price > 0 && !['church', 'creator'].includes(req.user.account_type)) fail(403, 'La venta de entradas está disponible para cuentas de iglesia y creadores.');
  const r = run('INSERT INTO events (community_id, user_id, title, description, location, online, starts_at, ticket_price_cents) VALUES (?,?,?,?,?,?,?,?)',
    c.id, req.user.id, title, description, location, req.body.online ? 1 : 0, starts_at, price);
  for (const mem of all(`SELECT user_id FROM community_members WHERE community_id = ? AND status = 'active' AND user_id != ?`, c.id, req.user.id))
    notify(mem.user_id, { actorId: req.user.id, type: 'event', entityType: 'community', entityId: c.id, text: `Nuevo evento en ${c.name}: ${title}` });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
}));
app.post('/api/events/:id/rsvp', requireAuth, wrap((req, res) => {
  const e = one('SELECT * FROM events WHERE id = ?', int(req.params.id)) || fail(404, 'Evento no encontrado.');
  const exists = one('SELECT 1 FROM event_rsvps WHERE event_id = ? AND user_id = ?', e.id, req.user.id);
  if (exists) run('DELETE FROM event_rsvps WHERE event_id = ? AND user_id = ?', e.id, req.user.id);
  else run('INSERT INTO event_rsvps (event_id, user_id) VALUES (?, ?)', e.id, req.user.id);
  res.json({ attending: !exists, going: one('SELECT COUNT(*) n FROM event_rsvps WHERE event_id = ?', e.id).n });
}));

/* ------------------------------- Prayer Wall ------------------------------ */
function shapePrayer(p, uid) {
  const mine = p.user_id === uid;
  return {
    id: p.id, body: p.body, category: p.category, anonymous: !!p.anonymous, status: p.status, created_at: p.created_at,
    visibility: p.visibility, under_review: !!p.hidden, mine,
    // Anonymous requests never expose the author's identity to anyone through the API.
    author: p.anonymous ? null : { id: p.user_id, username: p.username, display_name: p.display_name, avatar: p.avatar, verified: !!p.verified },
    prayed_count: p.prayed_count, prayed: !!p.prayed,
    updates: all('SELECT id, body, created_at FROM prayer_updates WHERE prayer_id = ? ORDER BY created_at ASC', p.id),
  };
}
const PRAYER_SQL = `SELECT p.*, u.username, u.display_name, u.avatar, u.verified,
  (SELECT COUNT(*) FROM prayer_support WHERE prayer_id = p.id) prayed_count,
  EXISTS(SELECT 1 FROM prayer_support WHERE prayer_id = p.id AND user_id = $viewer) prayed
  FROM prayers p JOIN users u ON u.id = p.user_id AND u.banned = 0
  WHERE (p.hidden = 0 OR p.user_id = $viewer)
  AND (p.visibility = 'public' OR p.user_id = $viewer OR EXISTS(SELECT 1 FROM follows WHERE follower_id = $viewer AND following_id = p.user_id))
  AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE user_id = $viewer)`;
app.get('/api/prayers', (req, res) => {
  const viewer = req.user?.id || 0;
  const f = req.query.filter;
  let extra = '';
  if (f === 'mine') extra = ' AND p.user_id = $viewer';
  else if (f === 'answered') extra = ` AND p.status = 'answered'`;
  else if (f === 'needs') extra = ` AND p.status = 'open' AND (SELECT COUNT(*) FROM prayer_support WHERE prayer_id = p.id) < 5`;
  if (req.query.category) extra += ' AND p.category = $cat';
  const rows = db.prepare(`${PRAYER_SQL}${extra} ORDER BY p.created_at DESC LIMIT 60`).all({ viewer, ...(req.query.category ? { cat: String(req.query.category) } : {}) });
  const stats = one(`SELECT (SELECT COUNT(*) FROM prayer_support) prayers_lifted, (SELECT COUNT(*) FROM prayers WHERE status = 'answered') answered, (SELECT COUNT(*) FROM prayers) total`);
  res.json({ prayers: rows.map(p => shapePrayer(p, viewer)), stats });
});
const PRAYER_CATS = ['Salud', 'Familia', 'Trabajo', 'Fe', 'Relaciones', 'Duelo', 'Provisión', 'Dirección', 'Gratitud', 'General'];
app.post('/api/prayers', requireAuth, rateLimit({ windowMs: 3600_000, max: 15 }), wrap((req, res) => {
  const body = str(req.body.body, 1500, { required: true, name: 'La petición de oración' });
  const category = PRAYER_CATS.includes(req.body.category) ? req.body.category : 'General';
  const visibility = req.body.visibility === 'followers' ? 'followers' : 'public';
  const s = screen(body);
  const r = run('INSERT INTO prayers (user_id, body, category, anonymous, visibility, hidden) VALUES (?,?,?,?,?,?)',
    req.user.id, body, category, req.body.anonymous ? 1 : 0, visibility, s.flagged ? 1 : 0);
  if (s.flagged) autoReport('prayer', Number(r.lastInsertRowid), s.reason);
  else realtime.broadcast('prayer', { id: Number(r.lastInsertRowid) });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
}));
app.post('/api/prayers/:id/pray', requireAuth, wrap((req, res) => {
  const p = one('SELECT * FROM prayers WHERE id = ?', int(req.params.id)) || fail(404, 'Petición de oración no encontrada.');
  const exists = one('SELECT 1 FROM prayer_support WHERE prayer_id = ? AND user_id = ?', p.id, req.user.id);
  if (exists) run('DELETE FROM prayer_support WHERE prayer_id = ? AND user_id = ?', p.id, req.user.id);
  else {
    run('INSERT INTO prayer_support (prayer_id, user_id) VALUES (?, ?)', p.id, req.user.id);
    // Notify the requester without revealing their identity to anyone; the prayer-er may be named.
    notify(p.user_id, { actorId: req.user.id, type: 'prayer', entityType: 'prayer', entityId: p.id, text: `${req.user.display_name} oró por tu petición 🙏` });
  }
  const count = one('SELECT COUNT(*) n FROM prayer_support WHERE prayer_id = ?', p.id).n;
  realtime.broadcast('prayer:counts', { id: p.id, prayed_count: count });
  res.json({ prayed: !exists, prayed_count: count });
}));
app.post('/api/prayers/:id/updates', requireAuth, wrap((req, res) => {
  const p = one('SELECT * FROM prayers WHERE id = ?', int(req.params.id)) || fail(404, 'Petición de oración no encontrada.');
  if (p.user_id !== req.user.id) fail(403, 'Solo quien compartió esta petición puede publicar novedades.');
  const body = str(req.body.body, 1000, { name: 'La novedad' });
  if (body) run('INSERT INTO prayer_updates (prayer_id, body) VALUES (?, ?)', p.id, body);
  if (req.body.answered !== undefined) run('UPDATE prayers SET status = ? WHERE id = ?', req.body.answered ? 'answered' : 'open', p.id);
  if (req.body.answered) {
    for (const s of all('SELECT user_id FROM prayer_support WHERE prayer_id = ?', p.id))
      notify(s.user_id, { actorId: p.anonymous ? null : req.user.id, type: 'prayer', entityType: 'prayer', entityId: p.id, text: `¡Una oración por la que oraste fue respondida! 🎉` });
  }
  res.json({ ok: true });
}));
app.delete('/api/prayers/:id', requireAuth, wrap((req, res) => {
  const p = one('SELECT * FROM prayers WHERE id = ?', int(req.params.id)) || fail(404, 'No encontrado.');
  if (p.user_id !== req.user.id && !['admin', 'moderator'].includes(req.user.role)) fail(403, 'No permitido.');
  run('DELETE FROM prayers WHERE id = ?', p.id);
  res.json({ ok: true });
}));

/* --------------------------- Experiencias con Dios -------------------------- */
const EXP_CATS = ['Sanidad', 'Provisión', 'Paz en la tormenta', 'Familia', 'Perdón', 'Restauración', 'Oración respondida', 'Llamado', 'Otra'];
const shapeExperience = (e, viewer) => ({
  id: e.id, body: e.body, category: e.category, place: e.place || null, created_at: e.created_at,
  amens: e.amens, amened: !!e.amened, mine: e.user_id === viewer, under_review: !!e.hidden,
  // Nunca se devuelve user_id ni ningún dato de la autora.
});
app.get('/api/experiences', (req, res) => {
  const viewer = req.user?.id || 0;
  const params = { viewer };
  let where = '(e.hidden = 0 OR e.user_id = $viewer)';
  if (req.query.filter === 'mine') where += ' AND e.user_id = $viewer';
  if (EXP_CATS.includes(req.query.category)) { where += ' AND e.category = $cat'; params.cat = req.query.category; }
  const before = int(req.query.before);
  if (before) { where += ' AND e.id < $before'; params.before = before; }
  const rows = db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM experience_amens WHERE experience_id = e.id) amens,
    EXISTS(SELECT 1 FROM experience_amens WHERE experience_id = e.id AND user_id = $viewer) amened
    FROM experiences e WHERE ${where} ORDER BY e.id DESC LIMIT 30`).all(params);
  res.json({ experiences: rows.map(e => shapeExperience(e, viewer)), categories: EXP_CATS,
    total: one('SELECT COUNT(*) n FROM experiences WHERE hidden = 0').n, next: rows.length === 30 ? rows.at(-1).id : null });
});
app.post('/api/experiences', requireAuth, rateLimit({ windowMs: 3600_000, max: 10 }), wrap((req, res) => {
  const body = str(req.body.body, 3000, { required: true, name: 'Tu experiencia' });
  if (body.length < 20) fail(400, 'Cuéntanos un poco más (al menos 20 caracteres).');
  const category = EXP_CATS.includes(req.body.category) ? req.body.category : 'Otra';
  const place = str(req.body.place, 60, { name: 'El lugar' }) || null;
  const s = screen(`${body} ${place || ''}`);
  const r = run('INSERT INTO experiences (user_id, body, category, place, hidden) VALUES (?,?,?,?,?)', req.user.id, body, category, place, s.flagged ? 1 : 0);
  const id = Number(r.lastInsertRowid);
  if (s.flagged) autoReport('experience', id, s.reason);
  else realtime.broadcast('experience', { id });
  res.status(201).json({ id, under_review: s.flagged });
}));
app.post('/api/experiences/:id/amen', requireAuth, wrap((req, res) => {
  const e = one('SELECT * FROM experiences WHERE id = ? AND hidden = 0', int(req.params.id)) || fail(404, 'Experiencia no encontrada.');
  const had = one('SELECT 1 FROM experience_amens WHERE experience_id = ? AND user_id = ?', e.id, req.user.id);
  if (had) run('DELETE FROM experience_amens WHERE experience_id = ? AND user_id = ?', e.id, req.user.id);
  else {
    run('INSERT INTO experience_amens (experience_id, user_id) VALUES (?, ?)', e.id, req.user.id);
    // Aviso a la autora sin revelar a nadie quién es.
    if (e.user_id !== req.user.id) notify(e.user_id, { type: 'experience', entityType: 'experience', entityId: e.id, text: 'Alguien dijo «Amén» a la experiencia que compartiste 🙏' });
  }
  res.json({ amened: !had, amens: one('SELECT COUNT(*) n FROM experience_amens WHERE experience_id = ?', e.id).n });
}));
app.delete('/api/experiences/:id', requireAuth, wrap((req, res) => {
  const e = one('SELECT * FROM experiences WHERE id = ?', int(req.params.id)) || fail(404, 'No encontrado.');
  if (e.user_id !== req.user.id && !['admin', 'moderator'].includes(req.user.role)) fail(403, 'No permitido.');
  run('DELETE FROM experiences WHERE id = ?', e.id);
  res.json({ ok: true });
}));

/* ------------------------------ Notifications ----------------------------- */
app.get('/api/notifications', requireAuth, (req, res) => {
  const rows = all(`SELECT n.*, u.username, u.display_name, u.avatar FROM notifications n LEFT JOIN users u ON u.id = n.actor_id
    WHERE n.user_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT 60`, req.user.id);
  res.json({ notifications: rows.map(n => ({ id: n.id, type: n.type, text: n.text, read: !!n.read, created_at: n.created_at,
    entity_type: n.entity_type, entity_id: n.entity_id,
    actor: n.actor_id && n.type !== 'prayer' ? { username: n.username, display_name: n.display_name, avatar: n.avatar } : (n.actor_id ? { username: n.username, display_name: n.display_name, avatar: n.avatar } : null) })) });
});
app.post('/api/notifications/read', requireAuth, (req, res) => {
  run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

/* ------------------------------- Moderation ------------------------------- */
const REPORT_REASONS = ['Spam o estafa', 'Acoso o intimidación', 'Discurso de odio', 'Desnudos o contenido sexual', 'Violencia o amenazas', 'Enseñanza falsa presentada como hecho', 'Riesgo de autolesión', 'Suplantación de identidad', 'Otro'];
app.post('/api/reports', requireAuth, rateLimit({ windowMs: 3600_000, max: 30 }), wrap((req, res) => {
  const target_type = ['post', 'comment', 'prayer', 'user', 'experience'].includes(req.body.target_type) ? req.body.target_type : fail(400, 'Reporte no válido.');
  const target_id = int(req.body.target_id) || fail(400, 'Reporte no válido.');
  const reason = REPORT_REASONS.includes(req.body.reason) ? req.body.reason : 'Otro';
  run('INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES (?,?,?,?,?)', req.user.id, target_type, target_id, reason, str(req.body.details, 500));
  // Auto-hide content after multiple independent reports, pending review.
  const n = one(`SELECT COUNT(DISTINCT reporter_id) n FROM reports WHERE target_type = ? AND target_id = ? AND status = 'open'`, target_type, target_id).n;
  const table = { post: 'posts', comment: 'comments', prayer: 'prayers', experience: 'experiences' }[target_type];
  if (table && n >= 3) run(`UPDATE ${table} SET hidden = 1 WHERE id = ?`, target_id);
  for (const mod of all(`SELECT id FROM users WHERE role IN ('admin','moderator')`)) realtime.toUser(mod.id, 'report', { target_type });
  res.status(201).json({ ok: true, message: 'Gracias. Nuestro equipo de moderación revisará este reporte.' });
}));
app.get('/api/reports/reasons', (_req, res) => res.json({ reasons: REPORT_REASONS }));

function reportTarget(r) {
  if (r.target_type === 'post') { const p = one('SELECT p.*, u.username FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?', r.target_id); return p && { text: p.body || p.verse_ref || '(publicación multimedia)', media_url: p.media_url, media_type: p.media_type, username: p.username, user_id: p.user_id, hidden: !!p.hidden }; }
  if (r.target_type === 'comment') { const c = one('SELECT c.*, u.username FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?', r.target_id); return c && { text: c.body, username: c.username, user_id: c.user_id, hidden: !!c.hidden }; }
  if (r.target_type === 'prayer') { const p = one('SELECT p.*, u.username FROM prayers p JOIN users u ON u.id = p.user_id WHERE p.id = ?', r.target_id); return p && { text: p.body, username: p.anonymous ? '(anónimo)' : p.username, user_id: p.user_id, hidden: !!p.hidden }; }
  if (r.target_type === 'experience') { const e = one('SELECT * FROM experiences WHERE id = ?', r.target_id); return e && { text: e.body, username: '(anónimo)', user_id: e.user_id, hidden: !!e.hidden }; }
  if (r.target_type === 'user') { const u = one('SELECT * FROM users WHERE id = ?', r.target_id); return u && { text: u.bio, username: u.username, user_id: u.id, banned: !!u.banned }; }
}
app.get('/api/admin/reports', requireMod, (req, res) => {
  const status = ['open', 'actioned', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
  const rows = all(`SELECT r.*, u.username reporter FROM reports r LEFT JOIN users u ON u.id = r.reporter_id WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 100`, status);
  res.json({ reports: rows.map(r => ({ ...r, auto: !!r.auto, target: reportTarget(r) })) });
});
app.get('/api/admin/stats', requireMod, (_req, res) => {
  res.json(one(`SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM posts) posts, (SELECT COUNT(*) FROM prayers) prayers,
    (SELECT COUNT(*) FROM communities) communities, (SELECT COUNT(*) FROM reports WHERE status = 'open') open_reports,
    (SELECT COUNT(*) FROM users WHERE plan != 'free') subscribers, (SELECT COUNT(*) FROM users WHERE created_at > unixepoch() - 86400) new_today`));
});
app.post('/api/admin/reports/:id', requireMod, wrap((req, res) => {
  const r = one('SELECT * FROM reports WHERE id = ?', int(req.params.id)) || fail(404, 'Reporte no encontrado.');
  const action = req.body.action;
  const table = { post: 'posts', comment: 'comments', prayer: 'prayers', experience: 'experiences' }[r.target_type];
  const t = reportTarget(r);
  tx(() => {
    if (action === 'remove' && table) run(`UPDATE ${table} SET hidden = 1 WHERE id = ?`, r.target_id);
    if (action === 'restore' && table) run(`UPDATE ${table} SET hidden = 0 WHERE id = ?`, r.target_id);
    if (action === 'ban' && t?.user_id) {
      const target = one('SELECT role FROM users WHERE id = ?', t.user_id);
      if (target?.role === 'admin') fail(400, 'Los administradores no pueden ser suspendidos.');
      run('UPDATE users SET banned = 1 WHERE id = ?', t.user_id);
      run('DELETE FROM sessions WHERE user_id = ?', t.user_id);
    }
    const status = action === 'dismiss' || action === 'restore' ? 'dismissed' : 'actioned';
    run(`UPDATE reports SET status = ? WHERE target_type = ? AND target_id = ? AND status = 'open'`, status, r.target_type, r.target_id);
  });
  if (action === 'remove' && t?.user_id) notify(t.user_id, { type: 'moderation', text: 'Parte de tu contenido fue retirado por incumplir nuestras normas de la comunidad.' });
  res.json({ ok: true });
}));

/* ------------------------------ Monetization ------------------------------ */
const PLANS = [
  { id: 'free', name: 'Gratis', price: 0, tagline: 'Todo lo que necesitas para crecer en la fe y en comunidad.',
    features: ['Biblia completa, búsqueda, marcadores y notas', 'Muro de Oración — siempre gratis', 'Comunidades y eventos', 'Versículo y reto diario', `${15} preguntas de estudio con IA al día`] },
  { id: 'premium', name: `${BRAND.name} Premium`, price: 7.99, highlight: true, tagline: 'Profundiza en tu estudio, sin anuncios.',
    features: ['Todo lo del plan Gratis', 'Asistente de Fe con IA ilimitado', 'Planes de estudio premium con reflexiones guiadas', 'Inicio sin anuncios ni patrocinados', 'Insignia premium y temas de perfil', 'Videos HD de hasta 10 minutos'] },
  { id: 'ai', name: 'Estudio IA', price: 3.99, tagline: 'Estudio bíblico ilimitado asistido por IA.',
    features: ['Asistente de Fe con IA ilimitado', 'Planes de lectura personalizados', 'Explicaciones de pasajes y referencias cruzadas'] },
  { id: 'church', name: 'Iglesia y Ministerio', price: 49, tagline: 'Herramientas para iglesias, ministerios y negocios cristianos.',
    features: ['Página de organización verificada', 'Venta de entradas (comisión del 5%)', 'Publicaciones y anuncios promocionados', 'Panel de estadísticas de miembros', 'Varios administradores', 'Tienda en el Mercado'] },
];
app.get('/api/billing/plans', (req, res) => res.json({ plans: PLANS, current: req.user?.plan || null, demo: true }));
app.post('/api/billing/subscribe', requireAuth, wrap((req, res) => {
  // Demo mode: no payment is taken. In production this creates a Stripe Checkout
  // session and the plan is set by the verified Stripe webhook, never by the client.
  const plan = PLANS.find(p => p.id === req.body.plan) || fail(400, 'Plan desconocido.');
  run('UPDATE users SET plan = ? WHERE id = ?', plan.id, req.user.id);
  if (plan.id === 'church') run(`UPDATE users SET account_type = 'church' WHERE id = ?`, req.user.id);
  res.json({ plan: plan.id, demo: true });
}));

/* ---------------------------------- Static -------------------------------- */
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', setHeaders: res => res.setHeader('Content-Disposition', 'inline') }));
app.use('/media', express.static(path.join(ROOT, 'public', 'media'), { maxAge: '7d' }));
app.use(express.static(path.join(ROOT, 'public'), { index: false, maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
app.get('/health', (_req, res) => res.json({ ok: true, online: realtime.online() }));
app.get(/^\/(?!api\/|uploads\/).*/, (_req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
app.use('/api', (_req, res) => res.status(404).json({ error: 'No encontrado.' }));

app.use((err, req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500) console.error(err);
  if (req.file && status >= 400) fs.rm(req.file.path, () => {});
  if (res.headersSent) return res.end();
  res.status(status).json({ error: status >= 500 ? 'Algo salió mal. Inténtalo de nuevo.' : (err.code === 'LIMIT_FILE_SIZE' ? 'El archivo es demasiado grande (máximo 100 MB).' : err.message) });
});

// Seed on first run so the app is never empty.
if (!one('SELECT 1 FROM users LIMIT 1')) {
  const { seed } = await import('./seed.js');
  await seed();
}

const PORT = +process.env.PORT || 3000;
app.listen(PORT, () => console.log(`\n  ✦ ${BRAND.name} está en marcha en http://localhost:${PORT}\n    Asistente IA: ${aiEnabled() ? 'activado' : 'modo sin conexión (define ANTHROPIC_API_KEY para activarlo)'}\n`));
