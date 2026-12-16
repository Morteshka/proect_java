// REST и WebSocket сервера. Адрес API берётся с той же страницы (nginx проксирует /api и /ws),
// но его можно переопределить параметром ?api=http://host:8080.

const params = new URLSearchParams(location.search);
export const API_BASE = (params.get('api') || '').replace(/\/$/, '');

async function request(method, path, body, raw = false) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    if (body instanceof ArrayBuffer || body instanceof Blob) { opts.body = body; opts.headers['Content-Type'] = 'application/octet-stream'; }
    else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  }
  const res = await fetch(API_BASE + path, opts);
  if (!res.ok) {
    let msg = res.status + ' ' + res.statusText;
    try { const j = await res.json(); if (j.error) msg = j.error; } catch { /* тело не JSON */ }
    throw new Error(msg);
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  catalog: () => request('GET', '/api/catalog'),
  schema: () => request('GET', '/api/genome/schema'),
  system: () => request('GET', '/api/system'),
  runs: () => request('GET', '/api/runs'),
  run: (id) => request('GET', `/api/runs/${id}`),
  create: (cfg) => request('POST', '/api/runs?start=true', cfg),
  remove: (id) => request('DELETE', `/api/runs/${id}`),
  command: (id, cmd) => request('POST', `/api/runs/${id}/${cmd}`),
  speed: (id, speed) => request('PUT', `/api/runs/${id}/speed`, { speed }),
  generations: (id) => request('GET', `/api/runs/${id}/generations`),
  genomes: (id) => request('GET', `/api/runs/${id}/genomes`),
  applyGenome: (id, genes, mode) => request('POST', `/api/runs/${id}/genomes`, { genes, mode }),
  snapshots: (id) => request('GET', `/api/runs/${id}/snapshots`),
  snapshot: (id, tick) => request('GET', `/api/runs/${id}/snapshots/${tick}`),
  events: (id, from = 0) => request('GET', `/api/runs/${id}/events?from=${from}&limit=1500`),
  metrics: (id) => request('GET', `/api/runs/${id}/metrics`),
  inspect: (id, x, y) => request('GET', `/api/runs/${id}/live/inspect?x=${x}&y=${y}`),
  stateUrl: (id) => `${API_BASE}/api/runs/${id}/live/state`,
  importState: (buf, name) => request('POST', `/api/runs/import?name=${encodeURIComponent(name)}`, buf),
  compare: (a, b) => request('GET', `/api/compare?a=${a}&b=${b}`),
};

export function wsUrl(id) {
  const base = API_BASE || location.origin;
  return base.replace(/^http/, 'ws') + `/ws/runs/${id}`;
}

// Подписка на запуск с автопереподключением
export function subscribe(id, onMessage, onState) {
  let ws = null, closed = false, retry = 0;
  const open = () => {
    ws = new WebSocket(wsUrl(id));
    ws.onopen = () => { retry = 0; onState && onState('open'); };
    ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = () => {
      onState && onState('closed');
      if (!closed) setTimeout(open, Math.min(8000, 500 * 2 ** retry++));
    };
  };
  open();
  return {
    send: (obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
    close: () => { closed = true; ws && ws.close(); },
  };
}
