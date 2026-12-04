// API client + realtime connection.
export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function request(method, url, body) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(url, opts);
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw new ApiError(res.status, data?.error || 'Algo salió mal. Inténtalo de nuevo.');
  return data;
}
export const api = {
  get: url => request('GET', url),
  post: (url, body) => request('POST', url, body ?? {}),
  put: (url, body) => request('PUT', url, body),
  patch: (url, body) => request('PATCH', url, body),
  del: url => request('DELETE', url),
  // Upload with progress (for large videos).
  upload(url, form, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
      xhr.onload = () => {
        let data = null; try { data = JSON.parse(xhr.responseText); } catch { /* */ }
        xhr.status < 300 ? resolve(data) : reject(new ApiError(xhr.status, data?.error || 'No se pudo subir el archivo.'));
      };
      xhr.onerror = () => reject(new ApiError(0, 'Error de red. Revisa tu conexión.'));
      xhr.send(form);
    });
  },
};

// Server-Sent Events with simple pub/sub for views.
const listeners = new Map();
let source;
export const realtime = {
  connect() {
    source?.close();
    source = new EventSource('/api/stream');
    for (const ev of ['post', 'notification', 'post:counts', 'prayer', 'prayer:counts', 'comment', 'report', 'experience'])
      source.addEventListener(ev, e => { let d; try { d = JSON.parse(e.data); } catch { return; } listeners.get(ev)?.forEach(fn => fn(d)); });
  },
  on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); return () => listeners.get(ev).delete(fn); },
};
