// Точка входа: загружает каталог и схему генома, переключает экраны по адресу (#/, #/run/ID, #/compare).

import { api } from './api.js';
import { el, toast } from './format.js';
import { renderHome } from './home.js';
import { renderRun } from './run.js';
import { renderCompare } from './compare.js';

const app = document.getElementById('app');
const ctx = { catalog: null, schema: null };
let cleanup = null;

export const LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,6 60,20 32,34 4,20" fill="#86b85c"/><polygon points="4,20 32,34 32,58 4,44" fill="#b85a43"/><polygon points="60,20 32,34 32,58 60,44" fill="#93432f"/><polygon points="32,22 44,28 32,34 20,28" fill="#e8b34b"/></svg>';

async function route() {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  app.innerHTML = '';
  const hash = location.hash.replace(/^#/, '') || '/';
  try {
    if (!ctx.catalog) {
      [ctx.catalog, ctx.schema] = await Promise.all([api.catalog(), api.schema()]);
    }
    const m = hash.match(/^\/run\/(\d+)/);
    if (m) cleanup = await renderRun(app, ctx, Number(m[1]));
    else if (hash.startsWith('/compare')) cleanup = await renderCompare(app, ctx, new URLSearchParams(hash.split('?')[1] || ''));
    else cleanup = await renderHome(app, ctx);
  } catch (e) {
    console.error(e);
    app.append(el('div', { class: 'home' },
      el('h1', { style: 'font-family: var(--display)' }, 'Сервер не отвечает'),
      el('p', { class: 'hint' }, 'Не удалось связаться с сервером симуляции: ' + e.message + '. Проверьте, что запущен сервер (docker compose up), и обновите страницу.'),
      el('button', { class: 'btn', onclick: () => route() }, 'Повторить')));
    toast(e.message, 'error');
  }
}

window.addEventListener('hashchange', route);
route();
