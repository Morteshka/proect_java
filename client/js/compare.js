// Сравнение двух запусков: карты в конце истории, показатели по месяцам и приспособленность по поколениям.

import { api } from './api.js';
import { el, num, pct, years } from './format.js';
import { IsoMap } from './iso.js';
import { LineChart } from './charts.js';
import { LOGO } from './main.js';

export async function renderCompare(root, ctx, params) {
  const cat = ctx.catalog;
  root.append(el('header', { class: 'topbar' },
    el('a', { class: 'brand', href: '#/', html: LOGO + '<b>City Evolution</b>' }),
    el('div', { class: 'run-title' }, el('div', { class: 'name' }, 'Сравнение запусков'), el('div', { class: 'status' }, 'Два seed или два генома бок о бок'))));
  const page = el('main', { class: 'compare' });
  root.append(page);
  const runs = await api.runs();
  if (runs.length < 2) {
    page.append(el('p', { class: 'hint' }, 'Для сравнения нужны хотя бы два мира. Создайте ещё один на главной.'), el('a', { class: 'btn', href: '#/' }, 'На главную'));
    return () => {};
  }
  const sel = (v) => el('select', {}, runs.map((r) => el('option', { value: r.id, selected: String(r.id) === String(v) }, `№${r.id} ${r.name}`)));
  const a = sel(params.get('a') || runs[1].id), b = sel(params.get('b') || runs[0].id);
  page.append(el('div', { class: 'compare-pick' },
    el('div', { class: 'field' }, el('label', { class: 'side-a' }, 'Запуск A'), a),
    el('div', { class: 'field' }, el('label', { class: 'side-b' }, 'Запуск B'), b),
    el('button', { class: 'btn primary', onclick: () => { location.hash = `#/compare?a=${a.value}&b=${b.value}`; } }, 'Сравнить')));
  if (!params.get('a') || !params.get('b')) return () => {};

  const data = await api.compare(params.get('a'), params.get('b'));
  const maps = [];
  const grid = el('div', { class: 'compare-grid' });
  page.append(grid);
  for (const side of ['a', 'b']) {
    const d = data[side];
    const r = d.run;
    const last = d.metrics[d.metrics.length - 1];
    const canvas = el('canvas', {});
    const box = el('section', { class: 'panel' },
      el('h2', { class: side === 'a' ? 'side-a' : 'side-b' }, `${side.toUpperCase()}: ${r.name}`),
      el('div', { class: 'hint' }, `${r.config.width}×${r.config.height}, seed ${r.config.seed}, популяция ${r.config.populationSize}, ${r.statusTitle}`),
      el('div', { class: 'compare-map', style: 'margin:10px 0' }, canvas),
      el('div', { class: 'stat-grid' },
        stat('Пройдено эпох', `${r.chapters.length} из 5`),
        stat('Лет истории', last ? years(Math.floor(last.tick / 12)) : '—'),
        stat('Жители в конце', last ? num(last.population) : '—'),
        stat('Довольство в конце', last ? pct(last.happiness) : '—'),
        stat('Поколений всего', num(d.generations.length)),
        stat('Откатов', num(r.chapters.reduce((s, c) => s + c.attempts - 1, 0)))),
      el('div', { class: 'section-title' }, 'Эпохи'),
      ...r.chapters.map((c) => el('div', { class: 'chapter' }, el('div', {}, el('div', { class: 't' }, c.title), el('div', { class: 'm' }, `за ${years(Math.round((c.endTick - c.startTick) / 12))}, жителей ${num(c.population)}`)), el('div', { class: 'm' }, `попыток ${c.attempts}`))));
    grid.append(box);
    const map = new IsoMap(canvas, cat, { interactive: true });
    maps.push(map);
    api.snapshots(r.id).then((idx) => idx.length && api.snapshot(r.id, idx[idx.length - 1].tick)).then((snap) => { if (snap) map.setSnapshot(snap); }).catch(() => {});
  }

  const chartsBox = el('section', { class: 'panel', style: 'margin-top:16px' }, el('h2', {}, 'Показатели'));
  page.append(chartsBox);
  const A = data.a.metrics, B = data.b.metrics;
  const n = Math.max(A.length, B.length);
  const pad = (arr, k) => Array.from({ length: n }, (_, i) => (arr[i] ? arr[i][k] : null));
  const label = (i) => `год ${Math.floor(i / 12) + 1}`;
  const line = (titleText, key, fmt) => {
    chartsBox.append(el('div', { class: 'section-title' }, titleText));
    const c = new LineChart(chartsBox, { height: 140, series: [{ name: 'A', color: '#6aa2e8', values: [] }, { name: 'B', color: '#e8b34b', values: [] }], format: fmt, xLabel: label });
    c.set([], [pad(A, key), pad(B, key)]);
  };
  chartsBox.append(el('div', { class: 'chart-legend' }, el('span', {}, el('i', { style: 'background:#6aa2e8' }), 'A'), el('span', {}, el('i', { style: 'background:#e8b34b' }), 'B')));
  line('Население', 'population', (v) => num(v));
  line('Довольство', 'happiness', (v) => pct(v));
  line('Знания в эпохе', 'knowledge', (v) => num(v));
  line('Пробки', 'congestion', (v) => v.toFixed(2));
  line('Загрязнение', 'pollution', (v) => v.toFixed(2));
  chartsBox.append(el('div', { class: 'section-title' }, 'Лучшая приспособленность по поколениям'));
  const gn = Math.max(data.a.generations.length, data.b.generations.length);
  const gpad = (arr) => Array.from({ length: gn }, (_, i) => (arr[i] ? arr[i].best : null));
  new LineChart(chartsBox, { height: 160, series: [{ name: 'A', color: '#6aa2e8', values: [] }, { name: 'B', color: '#e8b34b', values: [] }], format: (v) => v.toFixed(2) })
    .set([], [gpad(data.a.generations), gpad(data.b.generations)]);
  return () => maps.forEach((m) => m.destroy());
}

function stat(k, v) {
  return el('div', { class: 'stat' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v));
}
