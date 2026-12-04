// Contenido de demostración para que una instalación nueva se sienta viva.
// Las personas y organizaciones son ficticias, salvo la cuenta de la anfitriona (BRAND.host),
// que se crea sin publicaciones: su contenido lo debe publicar ella.
import { run, one, tx, now } from './db.js';
import { hashPassword } from './core.js';
import { getPassage } from './bible.js';
import { BRAND } from '../public/js/brand.js';

const H = 3600, D = 86400;
// [usuario, nombre, bio, tipo, verificado, rol, ubicación, iglesia]
const USERS = [
  ['llavesdeamor', 'Llaves de Amor', 'Cuenta oficial de la comunidad Llaves de Amor. ✦', 'creator', 1, 'admin', 'En todo el mundo', ''],
  [BRAND.host.username, BRAND.host.name, BRAND.host.bio, 'creator', 1, 'user', '', ''],
  ['demo', 'Jordán Ríos', 'Salvado por gracia, impulsado por café ☕ | Aprendiendo a caminar con Jesús cada día', 'personal', 0, 'admin', 'Ciudad de México', 'Comunidad Piedra Angular'],
  ['iglesiagracia', 'Iglesia Gracia Viva', 'Una iglesia para la ciudad. Domingos 9:00 y 11:00 + en línea. Todos son bienvenidos.', 'church', 1, 'user', 'Madrid, España', ''],
  ['selahmusica', 'Selah Colectivo', 'Canciones de adoración para corazones quietos 🎶 Nuevo sencillo "Misericordias de la mañana"', 'creator', 1, 'user', 'Bogotá, Colombia', ''],
  ['manadiario', 'Maná Diario', 'Un versículo. Un pensamiento. Cada día. 📖', 'creator', 1, 'user', '', ''],
  ['pastor.daniel', 'Daniel Okafor', 'Pastor · Esposo · Papá de 3 · Esta temporada enseñando Romanos', 'creator', 1, 'user', 'Buenos Aires, Argentina', 'Iglesia Nuevo Pacto'],
  ['maria.lumen', 'María Lumen', 'Líder de jóvenes y artista. Pintando cómo se ve la gracia. 🎨', 'creator', 0, 'user', 'Sevilla, España', 'Iglesia Luz'],
  ['samuel.camina', 'Samuel Chen', 'Perfeccionista en recuperación. 3 años sobrio por la gracia de Dios.', 'personal', 0, 'user', 'Lima, Perú', ''],
  ['rutyelremanente', 'Rut y el Remanente', 'Himnos acústicos, antiguos y nuevos.', 'creator', 1, 'user', 'Santiago, Chile', ''],
  ['esperanza.kenia', 'Esperanza Wanjiru', 'Enfermera misionera en Nairobi. La oración cambia las cosas 🙏', 'personal', 0, 'user', 'Nairobi, Kenia', ''],
  ['teo.piensa', 'Teo Marín', 'Estudiante de seminario. Haciendo buenas preguntas a libros antiguos.', 'creator', 0, 'user', 'Guadalajara, México', ''],
  ['abi.fe', 'Abigail Moreno', 'Mamá de gemelos. Encontrando a Jesús en medio del caos.', 'personal', 0, 'user', 'Monterrey, México', 'Iglesia Gracia Viva'],
];

const vp = ref => { const x = getPassage(ref); return { verse_ref: x.ref, verse_text: x.text }; };

export async function seed() {
  console.log('  Cargando contenido de demostración…');
  tx(() => {
    const pw = hashPassword('godly123');
    const ids = {};
    USERS.forEach(([username, name, bio, type, verified, role, location, church], i) => {
      const r = run(`INSERT INTO users (username, email, password_hash, display_name, bio, account_type, verified, role, location, church, created_at, plan, streak, best_streak, chapters_read)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, username, `${username.replace('.', '')}@example.com`, pw, name, bio, type, verified, role, location, church,
        now() - (200 - i * 10) * D, username === 'iglesiagracia' ? 'church' : 'free', i % 9, 7 + i, 12 + i * 4);
      ids[username] = Number(r.lastInsertRowid);
    });
    run(`UPDATE users SET avatar = '/media/avatar-godly.svg' WHERE username = 'llavesdeamor'`);
    if (BRAND.host.avatar) run('UPDATE users SET avatar = ? WHERE username = ?', BRAND.host.avatar, BRAND.host.username);

    const names = Object.keys(ids);
    const big = ['selahmusica', 'manadiario', 'pastor.daniel', 'iglesiagracia'];
    for (const a of names) for (const b of names) {
      if (a === b) continue;
      const h = (a.length * 7 + b.length * 13 + a.charCodeAt(0) + b.charCodeAt(1)) % 10;
      if (b === 'llavesdeamor' || b === BRAND.host.username || (big.includes(b) ? h < 8 : h < 4)) run('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)', ids[a], ids[b]);
    }

    // Comunidades
    const comms = [
      ['club-de-lectura-llaves-de-amor', 'Club de lectura · Llaves de amor', `Un espacio para leer juntos «${BRAND.book.title}», de ${BRAND.host.name}, conversar sobre lo que nos habla y orar unos por otros.`, 'Estudio bíblico', 'public', 'cover-rose', 'llavesdeamor'],
      ['circulo-de-oracion', 'Círculo Global de Oración', 'Orando unos por otros en todas las naciones, 24/7. Comparte peticiones y testimonios de respuesta.', 'Oración', 'public', 'cover-night', 'esperanza.kenia'],
      ['romanos-versiculo-a-versiculo', 'Romanos versículo a versículo', 'Un recorrido lento y cuidadoso por la carta a los Romanos. Un capítulo nuevo cada semana.', 'Estudio bíblico', 'public', 'cover-gold', 'pastor.daniel'],
      ['compositores-de-adoracion', 'Compositores de adoración', 'Para compositores y músicos que crean música para la iglesia. Comparte maquetas, letras y opiniones.', 'Adoración y música', 'public', 'cover-dawn', 'selahmusica'],
      ['mamas-con-fe', 'Mamás con fe', 'Ánimo, sinceridad y oración para madres en cada etapa.', 'Mujeres', 'public', 'cover-rose', 'abi.fe'],
      ['pregunta-a-un-teologo', 'Pregunta a un teólogo', 'Se aceptan preguntas difíciles. Se exigen respuestas con caridad.', 'Teología', 'public', 'cover-lake', 'teo.piensa'],
      ['miembros-gracia-viva', 'Miembros Gracia Viva', 'Espacio privado para los grupos pequeños de la Iglesia Gracia Viva.', 'Iglesia', 'private', 'cover-hills', 'iglesiagracia'],
      ['libertad-restauracion', 'Libertad y Restauración', 'Un grupo privado y seguro para quienes salen de las adicciones de la mano de Jesús.', 'Restauración', 'private', 'cover-sea', 'samuel.camina'],
      ['jovenes-en-llamas', 'Jóvenes en Llamas', 'Creyentes de la generación Z compartiendo fe, memes y conversaciones reales.', 'Jóvenes', 'public', 'cover-dawn', 'maria.lumen'],
    ];
    const cid = {};
    comms.forEach(([slug, name, desc, cat, privacy, cover, owner]) => {
      const r = run('INSERT INTO communities (slug, name, description, category, privacy, cover, owner_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
        slug, name, desc, cat, privacy, `/media/${cover}.jpg`, ids[owner], now() - 90 * D);
      cid[slug] = Number(r.lastInsertRowid);
      run(`INSERT INTO community_members (community_id, user_id, role) VALUES (?, ?, 'owner')`, cid[slug], ids[owner]);
      names.forEach((n, i) => { if (n !== owner && n !== BRAND.host.username && (i + slug.length) % 3 !== 0) run('INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?)', cid[slug], ids[n]); });
    });
    run('INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?)', cid['miembros-gracia-viva'], ids.demo);
    run('DELETE FROM community_members WHERE community_id = ? AND user_id = ?', cid['libertad-restauracion'], ids.demo);

    const M = {
      manana: 'Misericordias de la mañana — Selah Colectivo', aguas: 'Aguas de reposo — Rut y el Remanente', gracia: 'Gracia sobre gracia — Lumen Jóvenes',
      incon: 'Inconmovible — NOVA Adoración', salmo: 'Salmo 121 (Alzaré mis ojos) — Coro del Monte', reino: 'Venga tu reino — Ciudad Ascua',
    };
    // [usuario, tipo, texto, extra, horas]
    const posts = [
      ['manadiario', 'verse', 'Pase lo que pase hoy, empieza aquí. #mañana #misericordia', vp('Lamentaciones 3:22-23'), 2],
      ['selahmusica', 'video', 'Grabado al amanecer. "Nuevas son cada mañana" 🌅 #adoración', { media_url: '/media/video-1.mp4', media_type: 'video', music: M.manana }, 3],
      ['samuel.camina', 'testimony', 'Hace tres años entré al sótano de una iglesia para mi primera reunión de recuperación. Estaba enojado, avergonzado y cansado de fingir. Alguien me dio un café y me dijo "aquí perteneces". Hoy celebro 3 años sobrio. No porque yo sea fuerte, sino porque Su gracia lo es. Si estás donde yo estaba: hay esperanza. #testimonio #restauración', {}, 5],
      ['iglesiagracia', 'photo', 'Los domingos por la mañana son distintos cuando sale el sol sobre la ciudad. ¡Te esperamos a las 9:00 y 11:00! #iglesia #domingo', { media_url: '/media/photo-1.jpg', media_type: 'image' }, 7],
      ['pastor.daniel', 'text', 'Romanos 8 empieza con "ninguna condenación" y termina con "nada nos podrá apartar". Todo lo que hay en medio es el evangelio en alta definición. ¿Qué versículo de Romanos 8 te sostuvo en una temporada difícil? #romanos #biblia', {}, 9],
      ['maria.lumen', 'photo', 'Nueva pintura: "Estad quietos". Acrílico sobre lienzo, 4 semanas de tardes. El Salmo 46 en bucle todo el tiempo. 🎨 #arte #salmos', { media_url: '/media/photo-3.jpg', media_type: 'image' }, 11],
      ['rutyelremanente', 'video', 'Un pequeño himno para tu tiempo a solas con Dios. Estad quietos. 🎻', { media_url: '/media/video-2.mp4', media_type: 'video', music: M.aguas }, 14],
      ['esperanza.kenia', 'testimony', 'El mes pasado oramos por una niña en la clínica con una fiebre que ningún medicamento bajaba. Su mamá le cantó himnos toda la noche. Esta mañana entró a mi consultorio para regalarme un dibujo. Dios es bueno. 🙏 #testimonio #misiones', { media_url: '/media/photo-7.jpg', media_type: 'image' }, 20],
      ['teo.piensa', 'text', 'Opinión: leer la Biblia en bloques grandes (un libro entero de una sentada) cambiará tu forma de entenderla más que cualquier comentario. Prueba Filipenses esta noche: son unos 15 minutos. #biblia #estudio', {}, 26],
      ['llavesdeamor', 'photo', `Bienvenidos a ${BRAND.name}: un hogar para compartir la fe, orar unos por otros y descubrir juntos el amor de Dios. Únete al Club de lectura de «${BRAND.book.title}» 📖💛 #llavesdeamor`, { media_url: '/media/photo-2.jpg', media_type: 'image' }, 30],
      ['manadiario', 'video', 'Porque de tal manera amó Dios al mundo… 💛 #evangelio', { media_url: '/media/video-3.mp4', media_type: 'video', music: M.gracia }, 33],
      ['abi.fe', 'text', 'Los gemelos se despertaron a las 4:12. Leí el Salmo 121 en voz alta mientras los mecía. "No dormirá el que te guarda." Menos mal que uno de los dos no duerme 😅 #vidademamá', {}, 38],
      ['selahmusica', 'photo', 'Sesión de composición en la hora dorada. Nuevo EP en primavera. ✨ #adoración #música', { media_url: '/media/photo-10.jpg', media_type: 'image' }, 44],
      ['pastor.daniel', 'verse', 'El versículo para memorizar de esta semana en nuestra iglesia. #romanos', vp('Romanos 8:38-39'), 50],
      ['maria.lumen', 'video', 'La luz resplandece en las tinieblas ✨ Resumen de la noche de jóvenes #jóvenes', { media_url: '/media/video-4.mp4', media_type: 'video', music: M.incon }, 56],
      ['iglesiagracia', 'photo', '¡Domingo de bautismos en el lago! 14 hermanos y hermanas declararon públicamente su fe. 🌊 #bautismo #iglesia', { media_url: '/media/photo-11.jpg', media_type: 'image' }, 62],
      ['esperanza.kenia', 'video', 'Caminata de oración al atardecer. La paz os dejo. 🌊', { media_url: '/media/video-5.mp4', media_type: 'video', music: M.aguas }, 70],
      ['rutyelremanente', 'photo', 'Los himnarios antiguos guardan tanta sabiduría. Si solo pudieras conservar un himno, ¿cuál sería? #himnos', { media_url: '/media/photo-9.jpg', media_type: 'image' }, 75],
      ['teo.piensa', 'verse', '¿Toda la Biblia en una frase? #teología', vp('Miqueas 6:8'), 80],
      ['manadiario', 'video', 'Alzaré mis ojos á los montes ⛰️', { media_url: '/media/video-6.mp4', media_type: 'video', music: M.salmo }, 86],
      ['samuel.camina', 'photo', 'Caminata matutina antes del trabajo. Hablando con Dios como con un amigo. #oración', { media_url: '/media/photo-5.jpg', media_type: 'image' }, 95],
      ['llavesdeamor', 'video', 'Lámpara es á mis pies tu palabra. Empieza hoy un plan de lectura en la pestaña Biblia 📖 #biblia', { media_url: '/media/video-7.mp4', media_type: 'video', music: M.manana }, 100],
      ['selahmusica', 'video', 'El amor nunca deja de ser. Versión acústica este viernes 🌹', { media_url: '/media/video-8.mp4', media_type: 'video', music: M.reino }, 110],
      ['abi.fe', 'photo', 'Vela + café + Salmos = cordura. #tiempoconDios', { media_url: '/media/photo-8.jpg', media_type: 'image' }, 120],
      ['iglesiagracia', 'photo', 'Noche de adoración bajo las estrellas este viernes. Trae una manta y un amigo. ⭐ #adoración', { media_url: '/media/photo-4.jpg', media_type: 'image', sponsored: 1 }, 26],
      ['maria.lumen', 'photo', 'Pintado para nuestra sala de jóvenes. La cruz al atardecer. #arte', { media_url: '/media/photo-12.jpg', media_type: 'image' }, 130],
      ['pastor.daniel', 'photo', 'Tomé el camino largo a casa y los montes estaban predicando. #creación', { media_url: '/media/photo-6.jpg', media_type: 'image' }, 140],
      // Debates en comunidades
      ['abi.fe', 'text', `¡Hoy empiezo el club de lectura de «${BRAND.book.title}»! 📖💛 ¿Desde qué ciudad leen? Yo desde Monterrey, con café y los gemelos dormidos (por ahora).`, { community: 'club-de-lectura-llaves-de-amor' }, 5],
      ['maria.lumen', 'verse', 'Día 5 del plan "Siete llaves del amor de Dios". Este pasaje lo leí tres veces seguidas. ¿Cuál es la frase que más les tocó? #llavesdeamor', { ...vp('1 Corintios 13:4-7'), community: 'club-de-lectura-llaves-de-amor' }, 9],
      ['samuel.camina', 'text', 'Propuesta para el grupo: cada uno comparte una "llave" que Dios le haya dado esta semana. La mía: pedir perdón primero, aunque cueste. 🔑', { community: 'club-de-lectura-llaves-de-amor' }, 16],
      ['pastor.daniel', 'text', 'Romanos 1:16 — Pablo dice que no se avergüenza del evangelio. ¿Por qué crees que necesitaba decirle eso a los cristianos de Roma? Conversemos. 👇', { community: 'romanos-versiculo-a-versiculo' }, 15],
      ['teo.piensa', 'text', 'Pregunta para el grupo: ¿cómo le explican la Trinidad a un niño de 10 años sin caer en una herejía? (Todas mis analogías están mal 😂)', { community: 'pregunta-a-un-teologo' }, 22],
      ['esperanza.kenia', 'text', 'El generador de nuestra clínica se averió en pleno turno de noche. Por favor oren por fondos para reemplazarlo. 🙏', { community: 'circulo-de-oracion' }, 8],
      ['selahmusica', 'text', 'Comparte un verso de tu canción en el que te hayas atascado y te ayudamos a terminarlo. Empiezo yo: "Tu misericordia me encuentra al despuntar el día…"', { community: 'compositores-de-adoracion' }, 30],
      ['iglesiagracia', 'text', 'Líderes de grupos pequeños: ya están en los archivos las nuevas guías de Efesios. ¡Gracias por servir!', { community: 'miembros-gracia-viva' }, 12],
      ['maria.lumen', 'text', '¿Qué es lo que más te gustaría que los cristianos mayores entendieran de tu generación?', { community: 'jovenes-en-llamas' }, 18],
      ['abi.fe', 'text', 'Truco de supervivencia: cada semana pego un versículo encima del fregadero. Esta semana es Isaías 40:11 — "pastoreará suavemente las paridas". 💛', { community: 'mamas-con-fe' }, 28],
      ['demo', 'verse', 'Me aferro a este esta semana. #paz', vp('Juan 14:27'), 48],
      ['demo', 'photo', 'Carrera y oración al amanecer antes de empezar el día. 🙌', { media_url: '/media/photo-1.jpg', media_type: 'image' }, 72],
    ];
    const postIds = [];
    for (const [user, kind, body, extra, hours] of posts) {
      const tags = [...new Set((body.match(/#[\p{L}\d_]{2,30}/gu) || []).map(t => t.slice(1).toLowerCase()))].join(',');
      const r = run(`INSERT INTO posts (user_id, kind, body, media_url, media_type, verse_ref, verse_text, music, tags, community_id, sponsored, views, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, ids[user], kind, body, extra.media_url || null, extra.media_type || null, extra.verse_ref || null,
        extra.verse_text || null, extra.music || null, tags, extra.community ? cid[extra.community] : null, extra.sponsored || 0,
        extra.media_type === 'video' ? 200 + hours * 37 : 0, now() - hours * H);
      postIds.push({ id: Number(r.lastInsertRowid), user, hours });
    }
    postIds.forEach((post, i) => {
      names.forEach((n, j) => { if ((i * 3 + j * 5) % 7 < 4 + (post.user === 'llavesdeamor' ? 2 : 0)) run('INSERT OR IGNORE INTO likes (user_id, post_id, created_at) VALUES (?, ?, ?)', ids[n], post.id, now() - post.hours * H + 600); });
    });
    const C = [
      [2, 'abi.fe', 'Esto me hizo llorar de alegría. ¡Qué orgullo, Samuel! 💛'], [2, 'pastor.daniel', 'Gracia sobre gracia. Gracias por tu valentía al compartirlo.'],
      [2, 'esperanza.kenia', 'Orando por muchos años más de libertad, hermano 🙏'], [4, 'teo.piensa', 'Romanos 8:28, pero leído junto con el v. 29 pega mucho más fuerte.'],
      [4, 'demo', 'El 8:18 me sostuvo durante la enfermedad de mi papá. "No son de comparar con la gloria venidera."'], [4, 'maria.lumen', '¡El versículo 26! Cuando no tenía palabras, el Espíritu sí.'],
      [5, 'selahmusica', 'Esto es precioso, María 😍'], [7, 'samuel.camina', 'Se me erizó la piel. Gracias por el trabajo que haces.'], [8, 'rutyelremanente', 'Lo hice con Marcos la semana pasada. Totalmente de acuerdo.'],
      [11, 'manadiario', 'Las mamás son heroínas. 💪'], [17, 'pastor.daniel', '"Alcancé salvación (Estoy bien con mi Dios)". Sin dudarlo.'], [17, 'abi.fe', '¡Grande es tu fidelidad!'],
      [27, 'teo.piensa', 'Porque el evangelio parecía locura en Roma: un Mesías crucificado era un escándalo.'], [27, 'demo', '¿Quizás porque ellos mismos estaban tentados a avergonzarse?'],
      [28, 'pastor.daniel', 'Sinceramente, a veces "es un misterio y está bien" es la respuesta más fiel para un niño de 10 años.'], [28, 'maria.lumen', 'Yo leo con ellos Mateo 28:19 y dejo que surjan las preguntas.'],
      [29, 'abi.fe', 'Orando ahora mismo. 🙏'], [29, 'iglesiagracia', 'A nuestro equipo de misiones le encantaría ayudar. Te escribimos.'],
      [32, 'samuel.camina', 'Que no somos superficiales, solo estamos cansados de lo falso.'], [0, 'maria.lumen', 'Lo necesitaba hoy.'], [9, 'abi.fe', '¡Bienvenidos todos a casa! 🎉'],
    ];
    C.forEach(([pi, user, body], i) => run('INSERT INTO comments (post_id, user_id, body, created_at) VALUES (?,?,?,?)', postIds[pi].id, ids[user], body, now() - postIds[pi].hours * H + 1200 + i * 60));
    run(`INSERT INTO posts (user_id, kind, repost_of, created_at) VALUES (?, 'repost', ?, ?)`, ids.demo, postIds[2].id, now() - 4 * H);
    run(`INSERT INTO posts (user_id, kind, repost_of, created_at) VALUES (?, 'repost', ?, ?)`, ids['pastor.daniel'], postIds[7].id, now() - 18 * H);
    run('INSERT OR IGNORE INTO saves (user_id, post_id) VALUES (?, ?)', ids.demo, postIds[4].id);
    run('INSERT OR IGNORE INTO saves (user_id, post_id) VALUES (?, ?)', ids.demo, postIds[8].id);

    const stories = [
      ['selahmusica', '/media/photo-10.jpg', 'image', 'Día de estudio 🎶', 'navy', 1],
      ['selahmusica', null, null, '"Cantad á Jehová canción nueva" — Salmos 96:1', 'gold', 1.5],
      ['manadiario', null, null, 'Estad quietos, y conoced que yo soy Dios. — Salmos 46:10', 'dawn', 3],
      ['iglesiagracia', '/media/photo-4.jpg', 'image', 'Noche de adoración el viernes ⭐', 'navy', 5],
      ['maria.lumen', '/media/photo-3.jpg', 'image', 'En proceso 🎨', 'navy', 6],
      ['esperanza.kenia', '/media/video-5.mp4', 'video', '', 'navy', 9],
      ['pastor.daniel', null, null, 'Romanos 8 esta noche a las 19:00. ¡Trae tus preguntas!', 'sea', 10],
      ['abi.fe', '/media/photo-8.jpg', 'image', 'Club de las 4 a. m. ☕', 'navy', 12],
    ];
    for (const [u, m, t, text, bg, h] of stories) run('INSERT INTO stories (user_id, media_url, media_type, text, bg, created_at) VALUES (?,?,?,?,?,?)', ids[u], m, t, text, bg, now() - h * H);

    const ev = [
      ['miembros-gracia-viva', 'iglesiagracia', 'Noche de adoración bajo las estrellas', 'Trae una manta, un amigo y un corazón abierto. ¡Chocolate caliente gratis!', 'Parque del Retiro, Madrid', 0, 3, 0],
      ['romanos-versiculo-a-versiculo', 'pastor.daniel', 'Estudio en vivo: Romanos 8', 'Recorramos juntos Romanos 8 en directo. Preguntas y respuestas al final.', 'En línea — Llaves de Amor Live', 1, 1, 0],
      ['compositores-de-adoracion', 'selahmusica', 'Retiro de composición 2027', 'Tres días de composición, adoración y descanso en las montañas.', 'Villa de Leyva, Colombia', 0, 40, 14900],
      ['club-de-lectura-llaves-de-amor', 'llavesdeamor', 'Encuentro en línea del club de lectura', 'Nos conectamos para conversar sobre lo leído esta semana y orar juntos. Trae tu libro y tu Biblia.', 'En línea', 1, 5, 0],
      ['circulo-de-oracion', 'esperanza.kenia', 'Cadena de oración de 24 horas', 'Apúntate a un turno de 30 minutos y ora con creyentes de más de 40 países.', 'En línea', 1, 6, 0],
      ['jovenes-en-llamas', 'maria.lumen', 'Noche de jóvenes: conversaciones reales', 'Juegos, adoración y una conversación honesta sobre la fe y la ansiedad.', 'Iglesia Luz, Sevilla', 0, 9, 0],
    ];
    ev.forEach(([c, u, title, desc, loc, online, days, price]) => {
      const r = run('INSERT INTO events (community_id, user_id, title, description, location, online, starts_at, ticket_price_cents) VALUES (?,?,?,?,?,?,?,?)',
        cid[c], ids[u], title, desc, loc, online, now() + days * D + 19 * H - (now() % D), price);
      names.forEach((n, i) => { if ((i + days) % 3 === 0) run('INSERT OR IGNORE INTO event_rsvps (event_id, user_id) VALUES (?, ?)', r.lastInsertRowid, ids[n]); });
    });

    const pr = [
      ['abi.fe', 'Mi mamá empieza la quimioterapia el lunes. Pido oración por fuerza para su cuerpo y paz para toda nuestra familia.', 'Salud', 0, 'open', 6],
      ['samuel.camina', 'Entrevista de trabajo el jueves para un puesto que me encantaría. Oro por claridad y para que se haga la voluntad de Dios de cualquier manera.', 'Trabajo', 0, 'open', 11],
      ['demo', 'Por favor oren por mi hermano. Se alejó de la fe hace unos años y está pasando por una temporada muy oscura.', 'Familia', 1, 'open', 20],
      ['esperanza.kenia', 'Nuestra clínica necesita un generador nuevo antes de la temporada de lluvias. Oramos por provisión.', 'Provisión', 0, 'open', 8],
      ['maria.lumen', '¡Testimonio! Después de dos años orando, mi papá vino conmigo a la iglesia el domingo. 😭🙏', 'Gratitud', 0, 'answered', 30],
      ['teo.piensa', 'Luchando con dudas últimamente. No me estoy alejando, solo estoy cansado. Agradecería oración por sentir de nuevo la presencia de Dios.', 'Fe', 1, 'open', 40],
      ['pastor.daniel', 'Por nuestra iglesia: el mes que viene lanzamos un banco de alimentos. Oren por voluntarios y por las familias a las que serviremos.', 'General', 0, 'open', 50],
      ['rutyelremanente', 'Perdí a mi abuela esta semana. Ella me enseñó cada himno que conozco. Con dolor, pero agradecida.', 'Duelo', 0, 'open', 16],
      ['abi.fe', 'Actualización: ¡nuestros gemelos nacieron sanos después de un embarazo difícil! Gracias a todos por orar.', 'Gratitud', 0, 'answered', 300],
    ];
    pr.forEach(([u, body, cat, anon, status, h], i) => {
      const r = run('INSERT INTO prayers (user_id, body, category, anonymous, status, created_at) VALUES (?,?,?,?,?,?)', ids[u], body, cat, anon, status, now() - h * H);
      names.forEach((n, j) => { if (n !== u && (i + j) % 3 !== 1) run('INSERT OR IGNORE INTO prayer_support (prayer_id, user_id) VALUES (?, ?)', r.lastInsertRowid, ids[n]); });
      if (status === 'answered') run('INSERT INTO prayer_updates (prayer_id, body, created_at) VALUES (?,?,?)', r.lastInsertRowid, '¡Dios respondió! Gracias por acompañarme en oración. 🙌', now() - (h - 2) * H);
    });

    for (const [b, c, v, f] of [[43, 14, 27, 1], [19, 23, 1, 1], [50, 4, 13, 1], [23, 40, 31, 0], [45, 8, 28, 1]]) run('INSERT INTO bookmarks (user_id, book, chapter, verse, favorite) VALUES (?,?,?,?,?)', ids.demo, b, c, v, f);
    run('INSERT INTO notes (user_id, book, chapter, verse, body) VALUES (?, 43, 14, 27, ?)', ids.demo, 'Una paz que el mundo no puede dar ni quitar. Leer esto antes de cada conversación difícil.');
    run(`INSERT INTO plan_enrollments (user_id, plan_id) VALUES (?, 'salmos-de-paz')`, ids.demo);
    run(`INSERT INTO plan_progress (user_id, plan_id, day) VALUES (?, 'salmos-de-paz', 1), (?, 'salmos-de-paz', 2)`, ids.demo, ids.demo);
    run(`UPDATE users SET streak = 4, best_streak = 9, chapters_read = 18, last_read_date = date('now', '-1 day') WHERE id = ?`, ids.demo);

    // Experiencias con Dios (anónimas, de ejemplo).
    const exps = [
      ['esperanza.kenia', 'Oración respondida', 'Durante dos años pedí trabajo y nada salía. Una noche le dije a Dios que ya no sabía cómo orar, solo "aquí estoy". A la semana me llamaron de un lugar al que ni siquiera había enviado mi currículum: alguien de la iglesia me había recomendado sin decírmelo.', 'Lima, Perú', 6, 9],
      ['samuel.camina', 'Restauración', 'Mi papá y yo no nos hablábamos desde hacía once años. Empecé a orar por él cada mañana, sin esperar nada. En su cumpleaños le escribí "te quiero" y me contestó con una foto de cuando yo era niño. Hoy comemos juntos los domingos.', '', 20, 12],
      ['abi.fe', 'Paz en la tormenta', 'La noche antes de la cirugía de mi hija no podía respirar del miedo. Abrí la Biblia al azar en el Salmo 4: "En paz me acostaré, y asimismo dormiré". Dormí. La operación salió bien, pero lo que más recuerdo es esa paz que no venía de mí.', 'Monterrey, México', 30, 15],
      ['teo.piensa', 'Llamado', 'Estaba a punto de dejar la fe porque tenía demasiadas preguntas. Un anciano de mi congregación me dijo: "Dios no le tiene miedo a tus preguntas". Esa frase me devolvió a la Biblia, y ahora estudio para servir.', '', 52, 7],
      ['maria.lumen', 'Sanidad', 'Viví años con ansiedad y ataques de pánico. Dios usó a una psicóloga cristiana, a mi grupo pequeño y muchas noches de oración. No fue de un día para otro, pero hoy puedo decir que estoy en paz. Él también sana a través de personas.', 'Sevilla, España', 70, 18],
      ['rutyelremanente', 'Provisión', 'Nos quedaba lo justo para el alquiler y la nevera estaba vacía. Al volver del culto había dos bolsas de mercado en la puerta, sin nota. Nunca supimos quién fue. Ese día mis hijos aprendieron que Dios ve.', 'Santiago, Chile', 96, 21],
      ['pastor.daniel', 'Perdón', 'Alguien me hizo mucho daño en el ministerio. Pasé meses repitiendo la conversación en mi cabeza. Cuando por fin oré por esa persona con nombre y apellido, algo se soltó en mí. No cambió lo que pasó, pero me cambió a mí.', '', 130, 10],
    ];
    for (const [u, cat, body, place, h, amens] of exps) {
      const r = run('INSERT INTO experiences (user_id, body, category, place, created_at) VALUES (?,?,?,?,?)', ids[u], body, cat, place || null, now() - h * H);
      names.slice(0, amens).forEach(x => { if (x !== u) run('INSERT OR IGNORE INTO experience_amens (experience_id, user_id) VALUES (?, ?)', r.lastInsertRowid, ids[x]); });
    }

    const n = [
      ['selahmusica', 'follow', 'Selah Colectivo comenzó a seguirte', 3], ['pastor.daniel', 'like', 'A Daniel Okafor le gustó tu publicación', 5],
      ['abi.fe', 'prayer', 'Abigail Moreno oró por tu petición 🙏', 8], ['teo.piensa', 'comment', 'Teo Marín comentó: "¿Quizás porque ellos mismos…"', 14],
    ];
    n.forEach(([a, type, text, h]) => run('INSERT INTO notifications (user_id, actor_id, type, text, created_at) VALUES (?,?,?,?,?)', ids.demo, ids[a], type, text, now() - h * H));
    run(`INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES (?, 'comment', 1, 'Spam o estafa', 'Reporte de ejemplo para la demo del panel de moderación')`, ids['teo.piensa']);
  });
  console.log('  Acceso de demostración → usuario: demo  contraseña: godly123');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (one('SELECT 1 FROM users LIMIT 1')) console.log('La base de datos ya tiene datos. Borra data/godly.db para volver a cargarlos.');
  else await seed();
}
