# Llaves de Amor

App de comunidad cristiana adaptada para Rochi Stevenson y su libro «Llaves de amor».

## Personalizar la marca

Todo se configura en `public/js/brand.js`: el nombre de la app, la anfitriona (nombre, usuario, bio y foto) y el libro (sinopsis, portada y enlace de compra). Después de cambiarlo, ejecuta `npm run seed` para regenerar la cuenta.

- Mientras no haya portada oficial (`book.cover`), se muestra una portada ilustrativa.
- La cuenta de Rochi se crea **sin publicaciones**: el contenido en su nombre debe publicarlo ella o su equipo.

## Sobre la base técnica

Red social cristiana premium (MVP funcional): feed con historias, videos verticales, Biblia completa (Reina-Valera 1909), Asistente de Fe con IA, comunidades, Muro de Oración, perfiles con rachas y logros, moderación y planes de pago. La interfaz está en español y se adapta a móvil y escritorio.

## Puesta en marcha

Requisitos: **Node 22.5 o superior**. No hace falta una base de datos externa: se usa `node:sqlite`.

```bash
npm install
npm start            # http://localhost:3000  (PORT=xxxx para cambiar el puerto)
```

La primera vez, la base de datos se crea y se llena sola con contenido de demostración.

- **Demo:** usuario `demo`, contraseña `godly123` (o el botón **Probar la demo**). La cuenta demo es administradora y puede entrar en `/moderacion`.
- **Reiniciar los datos:** `npm run seed`, o borra `data/godly.db*` y vuelve a arrancar.
- **IA:** define `ANTHROPIC_API_KEY` para activar el Asistente de Fe (usa el modelo `claude-opus-5-5`). Sin la clave, funciona como **Buscador de Escrituras** sin IA.
- **Medios de ejemplo:** `python3 scripts/generate-media.py` regenera las fotos y los videos de `public/media`. Necesita Pillow y ffmpeg.

## Funcionalidades

| Área | Qué incluye |
|---|---|
| **Inicio** | Historias de 24 h, compositor (texto, foto/video, versículo, testimonio), pestañas *Para ti* y *Siguiendo*, me gusta, comentarios, compartir, guardar, seguir, aviso en tiempo real de nuevas publicaciones, hashtags |
| **Descubrir** | Creadores en tendencia, videos, música, publicaciones populares, comunidades recomendadas, conversaciones bíblicas, testimonios, búsqueda global sin acentos |
| **Videos** | Feed vertical a pantalla completa con reproducción automática, doble toque para dar me gusta, sonido, progreso y filtros *Siguiendo* y *Música* |
| **Biblia** | RV1909 completa y KJV, versículo y reto diarios, lector por capítulos, búsqueda, planes de lectura, temas, marcadores, favoritos, notas y racha de lectura |
| **Asistente de Fe** | Respuestas en streaming. Las citas se resuelven en el servidor con el texto real de la Biblia y se muestran aparte, en tarjetas de Escritura. Etiqueta "Generado por IA" y aviso claro de que no es autoridad espiritual |
| **Comunidades** | Públicas y privadas (con solicitud de acceso), categorías, publicaciones de la comunidad, eventos con asistencia o entradas, miembros y normas |
| **Experiencias con Dios** | Testimonios **siempre anónimos** por tema (sanidad, provisión, perdón…), botón "Amén", reportes y moderación. La API nunca devuelve quién escribió cada experiencia |
| **Muro de Oración** | Peticiones públicas, para seguidores o **anónimas** (el autor nunca sale en la API), botón "Oré por esto" con contador en tiempo real, novedades y peticiones respondidas |
| **Perfil** | Avatar, bio, estadísticas, seguidores y seguidos, racha, logros, versículos favoritos, pestañas de publicaciones, videos, compartidos y guardados (privado), bloquear y reportar |
| **Moderación** | Filtro automático, ocultado automático con 3 reportes, cola de revisión (retirar, restaurar, descartar, suspender) y bloqueo entre usuarios |
| **Premium** | Planes Gratis, Premium, Estudio IA e Iglesia, Mercado y comisión en entradas. **La Biblia, la oración y el apoyo espiritual nunca son de pago** |

## Arquitectura

```
server/
  index.js   API REST (Express 5), SSE, estáticos y SPA
  core.js    auth (scrypt + sesiones httpOnly), CSRF, rate-limit, tiempo real, moderación, subidas
  db.js      esquema SQLite (WAL)
  bible.js   RV1909/KJV: parser de referencias (es/en), búsqueda, planes y temas
  ai.js      Asistente de Fe (Anthropic SDK, streaming NDJSON) y modo sin conexión
  seed.js    datos de demostración
public/
  index.html, css/app.css      sistema de diseño (navy, blanco y dorado; modo oscuro)
  js/app.js                    shell, enrutador (History API) y estado
  js/ui.js, api.js             plantillas con escape, iconos, modales, cliente API y SSE
  js/components.js             tarjetas de publicación, compositor, historias, comentarios…
  js/views/*.js                una vista por sección (se cargan bajo demanda)
```

**Seguridad**
- Contraseñas con scrypt; los tokens de sesión se guardan como hash SHA-256 en una cookie `httpOnly` con `SameSite=Lax`.
- Protección CSRF: las mutaciones solo aceptan JSON o multipart.
- CSP estricta (`script-src 'self'`) y escape de todo el HTML por defecto.
- Las subidas se verifican por *magic bytes*, y hay límites de frecuencia por ruta.

**Escalar a producción**
- **Base de datos:** SQLite → PostgreSQL. Las consultas son SQL estándar, así que basta cambiar `db.js`. Los feeds se pueden precalcular con fan-out en Redis.
- **Archivos:** `uploads/` → almacenamiento de objetos (S3/R2) con CDN, y transcodificación HLS para los videos.
- **Tiempo real:** el hub SSE (`realtime` en `core.js`) tiene la interfaz preparada para Redis pub/sub y varias instancias.
- **Búsqueda:** Postgres FTS u OpenSearch.
- **Pagos:** Stripe Checkout, con el plan activado solo por webhook verificado (ahora está en modo demo).
- **Moderación:** añadir un clasificador de contenido y revisión humana sobre la cola actual.

## Licencias de la Biblia

- **Reina-Valera 1909:** dominio público (fuente: scrollmapper/bible_databases).
- **King James Version:** dominio público.

La RVR1960, la NVI y otras traducciones modernas están protegidas por derechos de autor y requieren licencia de sus editoriales, por eso no se incluyen.

Todo el contenido de demostración (usuarios, iglesias, publicaciones) es ficticio.
