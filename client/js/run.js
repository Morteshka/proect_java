// Экран запуска: живая карта, лента эпох, панели города, эволюции, генома, журнала и реплея.

import { api, subscribe } from './api.js';
import { el, num, pct, years, toast, EPOCH_IDS } from './format.js';
import { IsoMap, trafficColor, LAND_COLORS, LAND_NAMES } from './iso.js';
import { LineChart } from './charts.js';
import { LOGO } from './main.js';
import { crisisSnapshot, openCrisis } from './crisis.js';

const SPEEDS = [1, 2, 5, 10, 30];
const OVERLAYS = [
  ['none', 'Обычный вид'], ['traffic', 'Пробки'], ['zones', 'Зоны'], ['happiness', 'Довольство'], ['crime', 'Преступность'],
  ['pollution', 'Загрязнение'], ['noise', 'Шум'], ['health', 'Медицина'], ['police', 'Полиция'], ['fire', 'Пожарные'], ['education', 'Школы'],
  ['commerce', 'Торговля'], ['leisure', 'Досуг'], ['sanitation', 'Вывоз мусора'],
];
const ICON = {
  play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor"/></svg>',
};

export async function renderRun(root, ctx, id) {
  const cat = ctx.catalog;
  const schema = ctx.schema;
  let run = await api.run(id);
  const state = {
    viewer: run.viewer, metrics: [], events: [], evoEvents: [], generations: [], tick: 0, epoch: 0, mode: 'live',
    replayIndex: [], lastUi: 0, selected: null, speed: 2,
  };

  // ------------------------------------------------------------------ шапка
  const title = el('div', { class: 'run-title' }, el('div', { class: 'name' }, run.name), el('div', { class: 'status' }));
  const eras = cat.epochs.map((e) => {
    const node = el('div', { class: 'era', title: e.description },
      el('div', { class: 'fill' }), el('div', { class: 'viewer' }), el('div', { class: 'label' }, e.title), el('div', { class: 'sub' }, 'впереди'));
    return node;
  });
  const timeline = el('div', { class: 'timeline', role: 'list', 'aria-label': 'Эпохи' }, eras);
  const playBtn = el('button', { class: 'icon-btn', 'aria-label': 'Пауза просмотра', html: ICON.pause, onclick: () => {
    sock.send({ cmd: state.viewer.paused ? 'resume' : 'pause' });
  } });
  const speedChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Скорость' }, SPEEDS.map((m) => el('button', {
    'data-m': m, onclick: () => sock.send({ cmd: 'speed', value: m * 2 }),
  }, '×' + m)));
  const evoBtns = el('div', { class: 'playback' });
  root.append(el('header', { class: 'topbar' },
    el('a', { class: 'brand', href: '#/', 'aria-label': 'К списку миров', html: LOGO }),
    title, timeline,
    el('div', { class: 'playback' }, playBtn, speedChips), evoBtns));

  // ------------------------------------------------------------------ карта
  const canvas = el('canvas', { class: 'map', 'aria-label': 'Карта города. Перетаскивание — сдвиг, колесо — масштаб, клик — инспектор.' });
  const hud = el('div', { class: 'hud' });
  const banner = el('div', { class: 'banner', role: 'status' }, el('span', { class: 'dot' }), el('span', {}));
  const inspector = el('aside', { class: 'inspector', 'aria-live': 'polite' });
  const legend = el('div', { class: 'legend' });
  const overlayChips = el('div', { class: 'chips' }, OVERLAYS.map(([key, label]) => el('button', { 'data-k': key, class: key === 'none' ? 'on' : '', onclick: () => setOverlay(key) }, label)));
  const mapWrap = el('section', { class: 'map-wrap' }, canvas, hud, banner, inspector, el('div', { class: 'overlay-bar' }, overlayChips), legend);
  const tabsDef = [['city', 'Город'], ['evo', 'Эволюция'], ['genome', 'Геном'], ['log', 'Журнал'], ['replay', 'Реплей']];
  const tabBtns = el('div', { class: 'tabs', role: 'tablist' }, tabsDef.map(([k, t]) => el('button', { role: 'tab', 'data-k': k, onclick: () => setTab(k) }, t)));
  const tabBody = el('div', { class: 'tab-body' });
  const sidebar = el('aside', { class: 'sidebar' }, tabBtns, tabBody);
  root.append(el('div', { class: 'run-layout' }, mapWrap, sidebar));

  const map = new IsoMap(canvas, cat);
  let closeCrisis, crisisSeen = false, disposed = false;
  const crisisButton = el('button', {class:'btn', onclick:async () => {
    if (closeCrisis) return;
    try {
      if (state.mode === 'live' && state.epoch === 3 && map.data) {
        launchCrisis(crisisSnapshot(map, state.metrics.at(-1)));
      } else {
        const index = await api.snapshots(id);
        const entry = index.find(item => item.epoch === 3);
        if (!entry) return toast('Кризис откроется в IV эпохе. Дождитесь постиндустриального города.');
        launchCrisis(await api.snapshot(id,entry.tick));
      }
    } catch (e) { toast(e.message,'error'); }
  }}, 'Кризис IV эпохи · Штаб');
  function launchCrisis(snap) {
    if (disposed || closeCrisis || snap.epoch !== 3) return;
    closeCrisis = openCrisis(cat,snap,run.config.seed,() => {
      closeCrisis = null;
      map.covered = false;
      map.dirty = true;
    });
    map.covered = !!closeCrisis;
    crisisSeen = true;
  }
  function checkCrisis(m) {
    if (!crisisSeen && m.epoch === 3 && state.mode === 'live') {
      launchCrisis(crisisSnapshot(map,m.metrics));
    }
  }
  map.on('select', (s) => openInspector(s));
  // Подсказка: что происходит на клетке под курсором (происшествие, стройка, пробка)
  const tip = el('div', { class: 'map-tip' });
  mapWrap.append(tip);
  map.on('select', () => tip.classList.remove('on'));
  map.on('hover', (h) => {
    // сначала — житель или машина под курсором (куда идёт/едет), потом — что происходит на клетке
    const v = h && map.vehicles.vehicleAt(h.wx, h.wy);
    if (map.hoverVehicle !== v) { map.hoverVehicle = v; map.dirty = true; }
    const info = h && (v ? map.vehicles.describe(v) : map.vehicles.infoAt(h.x, h.y));
    if (!info) { tip.classList.remove('on'); return; }
    const r = mapWrap.getBoundingClientRect();
    tip.replaceChildren(el('b', {}, info.title), ...info.lines.map((l) => el('div', {}, l)));
    tip.className = `map-tip on ${info.kind}`;
    tip.style.left = Math.min(r.width - 300, h.cx - r.left + 16) + 'px';
    tip.style.top = Math.max(8, h.cy - r.top + 16) + 'px';
  });
  // Происшествия на улицах (пожар, бандиты, вызов врача) — в журнал
  map.on('incident', (e) => {
    state.events.push({ tick: state.tick, type: 'incident', text: e.text, x: e.done ? -1 : e.x, y: e.done ? -1 : e.y, severity: e.done ? 0 : 1 });
    drawLog();
  });

  // ------------------------------------------------------------------ панели
  const panes = {};
  const charts = {};
  let currentTab = 'city';
  function setTab(k) {
    currentTab = k;
    for (const b of tabBtns.children) b.classList.toggle('on', b.dataset.k === k);
    tabBody.replaceChildren(panes[k]);
    if (k === 'genome') buildGenomePane();
    if (k === 'replay') loadReplayIndex();
    if (k === 'city') redrawCityCharts();
    if (k === 'evo') redrawEvo();
  }

  function setOverlay(k) {
    map.overlay = k; map.dirty = true;
    for (const b of overlayChips.children) b.classList.toggle('on', b.dataset.k === k);
    legend.classList.toggle('on', k !== 'none');
    if (k === 'traffic') legend.innerHTML = `Загрузка дорог:<span style="background:${trafficColor(0.2)}"></span>свободно<span style="background:${trafficColor(0.8)}"></span>плотно<span style="background:${trafficColor(1.2)}"></span>затор<span style="background:${trafficColor(2)}"></span>пробка`;
    else if (k === 'zones') legend.innerHTML = 'Районы:' + LAND_NAMES.slice(0, 4).map((n, i) => `<span style="background:${LAND_COLORS[i].replace(/[\d.]+\)$/, '0.9)')}"></span>${n}`).join('') + ' · цвет поверх — категория здания';
    else if (k === 'noise') legend.textContent = 'Красным отмечены шумные районы у дорог, производств и транспортных узлов';
    else if (k === 'crime' || k === 'pollution') legend.innerHTML = 'Чем краснее квартал, тем выше показатель';
    else if (k !== 'none') legend.innerHTML = `Доступность за время доезда:<span style="background:rgba(92,197,173,.7)"></span>успевают<span style="background:rgba(232,179,75,.7)"></span>на пределе<span style="background:rgba(214,64,52,.7)"></span>не успевают`;
  }

  // ------------------------------------------------------------------ город
  function buildCityPane() {
    const p = el('div', {});
    p.append(crisisButton);
    p.append(el('div', { class: 'section-title' }, 'Сейчас'), el('div', { class: 'stat-grid', id: 'stats' }));
    p.append(el('div', { class: 'section-title' }, 'Условия перехода в новую эпоху'), el('div', { class: 'reqs', id: 'reqs' }));
    const add = (key, titleText, opts) => { p.append(el('div', { class: 'section-title' }, titleText)); charts[key] = new LineChart(p, opts); };
    const monthLabel = (i) => { const m = state.metrics[i]; return m ? `год ${Math.floor(m.tick / 12) + 1}` : ''; };
    add('pop', 'Население', { series: [{ name: 'Жители', color: '#6aa2e8', values: [], fill: 'rgba(106,162,232,0.12)' }], yMin: 0, xLabel: monthLabel });
    add('hap', 'Довольство и порог эпохи', { series: [{ name: 'Довольство', color: '#5cc5ad', values: [] }, { name: 'Занятость', color: '#9fb0c8', values: [], dash: [2, 3], width: 1.2 }], yMin: 0, yMax: 1, format: (v) => pct(v), xLabel: monthLabel });
    add('know', 'Знания эпохи и порог перехода', { series: [{ name: 'Знания', color: '#e8b34b', values: [], fill: 'rgba(232,179,75,0.12)' }], yMin: 0, xLabel: monthLabel });
    add('res', 'Еда и материалы', { series: [{ name: 'Еда', color: '#a6c46b', values: [] }, { name: 'Материалы', color: '#c0904a', values: [] }], yMin: 0, xLabel: monthLabel, format: (v) => num(v) });
    add('money', 'Казна', { series: [{ name: 'Деньги', color: '#e8b34b', values: [] }, { name: 'Доход', color: '#5cc5ad', values: [], width: 1.2 }, { name: 'Расходы', color: '#e0614d', values: [], width: 1.2 }], xLabel: monthLabel, format: (v) => num(v) });
    add('env', 'Пробки, загрязнение, преступность', { series: [{ name: 'Пробки (v/c)', color: '#ec803c', values: [] }, { name: 'Загрязнение', color: '#9fb0c8', values: [] }, { name: 'Преступность', color: '#e0614d', values: [] }], yMin: 0, xLabel: monthLabel, format: (v) => v.toFixed(2) });
    panes.city = p;
  }

  function cityStats() {
    const m = state.metrics[state.metrics.length - 1];
    const box = panes.city.querySelector('#stats');
    if (!m || !box) return;
    const money = m.epoch > 0;
    const s = (k, v) => el('div', { class: 'stat' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v));
    box.replaceChildren(
      s('Жители', num(m.population)), s('За месяц', `+${m.births + m.immigrants} / −${m.deaths + m.emigrants}`),
      s('Занятость', pct(m.employment)), s('Бездомные', num(m.homeless)),
      s('Еда', `${num(m.food)} (${m.foodBalance >= 0 ? '+' : ''}${num(m.foodBalance)})`), s('Материалы', num(m.materials)),
      money ? s('Казна', num(m.money)) : s('Деньги', 'ещё нет'), money ? s('Доход / расход', `${num(m.income)} / ${num(m.expenses)}`) : s('Знаний в месяц', num(m.knowledgeRate, 1)),
      s('Ученики', num(m.students)), s('Преступники / в тюрьме', `${num(m.criminals)} / ${num(m.jailed)}`),
      s('Медицина рядом', pct(m.healthCoverage)), s('Зданий / дорог', `${num(m.buildings)} / ${num(m.roadTiles)}`));
    // Что ещё нужно городу, чтобы перейти в следующую эпоху (условия должны держаться holdMonths месяцев подряд)
    const es = cat.epochs[m.epoch];
    const reqBox = panes.city.querySelector('#reqs');
    if (es && reqBox) {
      const row = (ok, text, val) => el('div', { class: 'req' + (ok ? ' ok' : '') }, el('span', { class: 'mark' }, ok ? '✓' : '·'), el('span', {}, text), el('span', { class: 'val' }, val));
      const rows = [
        row(m.knowledge >= es.knowledgeThreshold, 'Знания', `${num(m.knowledge)} из ${num(es.knowledgeThreshold)}`),
        row(m.happiness >= es.wellbeingThreshold, 'Довольство', `${pct(m.happiness)} из ${pct(es.wellbeingThreshold)}`),
        row(m.population >= es.minPopulation, 'Жители', `${num(m.population)} из ${num(es.minPopulation)}`),
      ];
      if (es.minEmployment) rows.push(row(m.employment >= es.minEmployment, 'Занятость', `${pct(m.employment)} из ${pct(es.minEmployment)}`));
      if (es.minHealth) rows.push(row(m.healthCoverage >= es.minHealth, 'Медицина рядом', `${pct(m.healthCoverage)} из ${pct(es.minHealth)}`));
      if (es.maxCrime < 1) rows.push(row(m.crime <= es.maxCrime, 'Преступность', `${pct(m.crime)}, не больше ${pct(es.maxCrime)}`));
      rows.push(row(!m.epidemic && !m.riot && m.food > 0, 'Нет эпидемии, бунта и голода', ''));
      if (es.money) rows.push(row(m.money >= 0, 'Казна без долгов', num(m.money)));
      reqBox.replaceChildren(...rows, el('div', { class: 'hint' }, `Все условия должны выполняться ${es.holdMonths} мес. подряд.`));
    }
  }

  function redrawCityCharts() {
    if (currentTab !== 'city') return;
    const ms = downsample(state.metrics, 600);
    const col = (k) => ms.map((m) => m[k]);
    charts.pop.set([], [col('population')]);
    charts.hap.thresholds = [{ values: col('wellbeingThreshold'), color: 'rgba(232,179,75,0.8)' }];
    charts.hap.set([], [col('happiness'), col('employment')]);
    charts.know.thresholds = [{ values: col('knowledgeThreshold'), color: 'rgba(233,238,246,0.6)' }];
    charts.know.set([], [col('knowledge')]);
    charts.res.set([], [col('food'), col('materials')]);
    charts.money.set([], [col('money'), col('income'), col('expenses')]);
    charts.env.set([], [col('congestion'), col('pollution'), col('crime')]);
    const marks = [];
    for (let i = 1; i < ms.length; i++) if (ms[i].epoch !== ms[i - 1].epoch) marks.push({ index: i, label: cat.epochs[ms[i].epoch].title });
    for (const c of Object.values(charts)) { c.marks = marks; c.draw(); }
    cityStats();
  }

  // ------------------------------------------------------------------ эволюция
  let fitChart, divChart;
  function buildEvoPane() {
    const p = el('div', {});
    p.append(el('div', { class: 'section-title' }, 'Ход эволюции'), el('div', { class: 'hint', id: 'evo-status' }));
    p.append(el('div', { class: 'section-title' }, 'Приспособленность по поколениям'));
    p.append(el('div', { class: 'chart-legend' }, el('span', {}, el('i', { style: 'background:#e8b34b' }), 'лучшая'), el('span', {}, el('i', { style: 'background:#6aa2e8' }), 'средняя'), el('span', {}, el('i', { style: 'background:#7d8aa0' }), 'худшая')));
    fitChart = new LineChart(p, { height: 170, series: [{ name: 'Лучшая', color: '#e8b34b', values: [], width: 2.2 }, { name: 'Средняя', color: '#6aa2e8', values: [] }, { name: 'Худшая', color: '#7d8aa0', values: [], width: 1 }], format: (v) => v.toFixed(2), xLabel: (i) => { const g = state.generations[i]; return g ? `${cat.epochs[g.epoch].title}, попытка ${g.attempt + 1}, поколение ${g.generation + 1}` : ''; } });
    p.append(el('div', { class: 'section-title' }, 'Сколько городов взяли порог'));
    divChart = new LineChart(p, { height: 90, series: [{ name: 'Взяли порог', color: '#5cc5ad', values: [] }, { name: 'Вымерли или банкроты', color: '#e0614d', values: [] }], yMin: 0, format: (v) => v.toFixed(0) });
    p.append(el('div', { class: 'section-title' }, 'История эпох'), el('div', { id: 'chapters' }));
    p.append(el('div', { class: 'section-title' }, 'Что ценится в эпохах'), el('div', { class: 'hint', id: 'weights' }));
    panes.evo = p;
  }

  function redrawEvo() {
    const gens = state.generations;
    const st = panes.evo.querySelector('#evo-status');
    st.textContent = evoStatusText();
    fitChart.bands = [];
    fitChart.marks = [];
    let from = 0;
    for (let i = 1; i <= gens.length; i++) {
      if (i === gens.length || gens[i].epoch !== gens[i - 1].epoch) {
        if (gens[from] && gens[from].epoch % 2 === 1) fitChart.bands.push({ from, to: i - 1, color: 'rgba(233,238,246,0.04)' });
        if (i < gens.length) fitChart.marks.push({ index: i, label: cat.epochs[gens[i].epoch].title });
        from = i;
      } else if (gens[i].attempt !== gens[i - 1].attempt) fitChart.marks.push({ index: i, label: 'откат', color: 'rgba(224,97,77,0.8)' });
    }
    if (currentTab === 'evo') {
      fitChart.set([], [gens.map((g) => g.best), gens.map((g) => g.average), gens.map((g) => g.worst)]);
      divChart.marks = fitChart.marks;
      divChart.set([], [gens.map((g) => g.reached), gens.map((g) => g.failed)]);
    }
    const box = panes.evo.querySelector('#chapters');
    const rows = cat.epochs.map((e, k) => {
      const ch = run.chapters.find((c) => c.epoch === k);
      if (ch) return el('div', { class: 'chapter' }, el('div', {}, el('div', { class: 't' }, e.title), el('div', { class: 'm' }, `${ch.startDate} — ${ch.endDate}: порог взят за ${years(Math.round((ch.endTick - ch.startTick) / 12))}, жителей ${num(ch.population)}`)),
        el('div', { class: 'm', style: 'text-align:right' }, `попыток ${ch.attempts}`, el('br'), `поколений ${ch.generations}`));
      const evolving = run.evolving && run.epoch === k;
      return el('div', { class: 'chapter pending' }, el('div', {}, el('div', { class: 't' }, e.title), el('div', { class: 'm' }, evolving ? 'эволюция идёт' : 'ещё не пройдена')), el('div', {}));
    });
    box.replaceChildren(...rows);
    panes.evo.querySelector('#weights').replaceChildren(...cat.epochs.map((e) => {
      const names = schema.fitnessTerms.map((t) => t.title.toLowerCase());
      const top = e.weights.map((w, k) => [w, names[k]]).sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1]);
      return el('div', {}, `${e.title}: важнее всего ${top[0]} и ${top[1]}. Порог: знания ${num(e.knowledgeThreshold)}, довольство ${pct(e.wellbeingThreshold)}, жителей от ${num(e.minPopulation)}.`);
    }));
  }

  function evoStatusText() {
    const last = state.generations[state.generations.length - 1];
    if (run.status === 'LIVING') return 'Эволюция завершена: город прошёл все эпохи и живёт в современной. Стратегию живого города можно менять на вкладке «Геном».';
    if (run.status === 'FAILED') return run.message || 'Эволюция не нашла стратегию.';
    if (!last) return run.evolving ? 'Оценивается первое поколение городов…' : (run.message || 'Эволюция не запущена.');
    const e = cat.epochs[last.epoch].title;
    return `Эпоха «${e}», попытка ${last.attempt + 1}, поколение ${last.generation + 1}: лучшая приспособленность ${last.best.toFixed(3)}, порог взяли ${last.reached} из ${run.config.populationSize} городов. Поколение оценено за ${(last.millis / 1000).toFixed(1)} с.`;
  }

  // ------------------------------------------------------------------ геном
  let genomeState = null;
  async function buildGenomePane() {
    const p = panes.genome;
    p.replaceChildren(el('div', { class: 'hint' }, 'Загружаю геномы…'));
    let records = [];
    try { records = await api.genomes(id); } catch (e) { p.replaceChildren(el('div', { class: 'hint' }, e.message)); return; }
    const sources = [];
    for (const ch of run.chapters) sources.push({ label: `Чемпион эпохи «${cat.epochs[ch.epoch].title}»`, genes: ch.genes });
    const best = records.filter((r) => r.origin === 'best');
    if (best.length) { const b = best[best.length - 1]; sources.push({ label: `Лучший последнего поколения (${cat.epochs[b.epoch].title})`, genes: b.genes }); }
    for (const r of records.filter((r) => r.origin === 'edited').slice(-5)) sources.push({ label: `Ваша правка №${r.id}`, genes: r.genes });
    if (!sources.length) sources.push({ label: 'Стандартный геном', genes: schema.genes.map((g) => g.default) });
    const pick = el('select', { 'aria-label': 'Исходный геном' }, sources.map((s, k) => el('option', { value: k }, s.label)));
    const bestIdx = sources.findIndex((s) => s.label.startsWith('Лучший'));
    pick.value = String(run.evolving && bestIdx >= 0 ? bestIdx : Math.max(0, run.chapters.length - 1));
    const body = el('div', {});
    const actions = el('div', { class: 'sticky-actions' });
    p.replaceChildren(
      el('p', { class: 'hint' }, 'Геном — стратегия города: что и где строить, как тратить казну и как жители выбирают работу, жильё и услуги. Измените гены и отправьте геном в эволюцию, в новый запуск или живому городу.'),
      el('div', { class: 'field' }, el('label', {}, 'Взять за основу'), pick), body, actions);
    const render = () => {
      const src = sources[+pick.value] || sources[0];
      genomeState = { base: src.genes.slice(), genes: src.genes.slice() };
      const groups = new Map();
      for (const g of schema.genes) { if (!groups.has(g.group)) groups.set(g.group, []); groups.get(g.group).push(g); }
      body.replaceChildren(...[...groups.entries()].map(([name, genes]) => el('div', { class: 'gene-group' }, el('h4', {}, name), genes.map((g) => {
        const val = el('span', { class: 'val' }, genomeState.genes[g.index].toFixed(2));
        const row = el('div', { class: 'gene' });
        const input = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: genomeState.genes[g.index], 'aria-label': g.title, oninput: (e) => {
          genomeState.genes[g.index] = +e.target.value; val.textContent = (+e.target.value).toFixed(2);
          row.classList.toggle('changed', Math.abs(genomeState.genes[g.index] - genomeState.base[g.index]) > 0.004);
        } });
        row.append(el('label', {}, g.title, el('small', {}, g.description)), val, input);
        return row;
      }))));
    };
    pick.onchange = render;
    render();
    const send = async (mode) => {
      try {
        const r = await api.applyGenome(id, genomeState.genes, mode);
        toast(r.message);
        if (mode === 'fork' && r.runId !== id) location.hash = `#/run/${r.runId}`;
      } catch (e) { toast(e.message, 'error'); }
    };
    actions.append(
      el('button', { class: 'btn primary', disabled: !run.evolving, title: run.evolving ? '' : 'Эволюция сейчас не идёт', onclick: () => send('inject') }, 'Добавить в эволюцию'),
      el('button', { class: 'btn', onclick: () => send('fork') }, 'Новый мир с этим геномом'),
      el('button', { class: 'btn', disabled: !state.viewer.living, title: state.viewer.living ? '' : 'Доступно после современной эпохи', onclick: () => send('live') }, 'Применить к живому городу'),
      el('button', { class: 'btn small', onclick: () => render() }, 'Сбросить'));
  }

  // ------------------------------------------------------------------ журнал
  let logFilter = 'all';
  function buildLogPane() {
    const p = el('div', {});
    const chips = el('div', { class: 'chips', style: 'margin-bottom:8px' }, [['all', 'Все'], ['bad', 'Беды'], ['evo', 'Эволюция'], ['build', 'Стройки']].map(([k, t]) =>
      el('button', { 'data-k': k, class: k === 'all' ? 'on' : '', onclick: () => { logFilter = k; for (const b of chips.children) b.classList.toggle('on', b.dataset.k === k); drawLog(); } }, t)));
    p.append(chips, el('div', { class: 'journal', id: 'journal' }));
    panes.log = p;
  }
  function drawLog() {
    const box = panes.log.querySelector('#journal');
    if (!box || currentTab !== 'log') return;
    let all = [...state.events.map((e) => ({ ...e, src: 'city' })), ...state.evoEvents.map((e) => ({ ...e, src: 'evo' }))];
    if (logFilter === 'bad') all = all.filter((e) => e.src === 'city' && e.severity >= 2);
    if (logFilter === 'evo') all = all.filter((e) => e.src === 'evo');
    if (logFilter === 'build') all = all.filter((e) => e.type === 'build' || e.type === 'upgrade');
    all.sort((a, b) => b.tick - a.tick || (b.src === 'evo') - (a.src === 'evo'));
    box.replaceChildren(...all.slice(0, 400).map((e) => {
      const loc = e.x >= 0 && e.src === 'city';
      return el('div', { class: `ev sev${e.severity} ${e.src === 'evo' ? 'evo' : ''} ${loc ? 'locatable' : ''}`, onclick: loc ? () => { map.centerOn(e.x, e.y); map.selected = [e.x, e.y]; } : null }, e.text);
    }));
    if (!all.length) box.append(el('div', { class: 'hint' }, 'Событий пока нет.'));
  }

  // ------------------------------------------------------------------ реплей
  let replayTimer = null;
  function buildReplayPane() {
    const p = el('div', {});
    p.append(el('p', { class: 'hint' }, 'Реплей показывает записанную историю чемпионов: эпоха за эпохой, со снимками каждые полгода. Город в реплее — точная копия того, что прожил чемпион.'),
      el('div', { id: 'replay' }));
    panes.replay = p;
  }
  async function loadReplayIndex() {
    const box = panes.replay.querySelector('#replay');
    try { state.replayIndex = await api.snapshots(id); } catch (e) { box.replaceChildren(el('div', { class: 'hint' }, e.message)); return; }
    if (!state.replayIndex.length) { box.replaceChildren(el('div', { class: 'hint' }, 'Записей пока нет: они появятся, когда эволюция пройдёт первую эпоху.')); return; }
    const slider = el('input', { type: 'range', min: 0, max: state.replayIndex.length - 1, value: 0, 'aria-label': 'Момент истории' });
    const label = el('div', { class: 'hint' });
    const playR = el('button', { class: 'icon-btn', html: ICON.play, 'aria-label': 'Проиграть реплей' });
    const show = async () => {
      const it = state.replayIndex[+slider.value];
      label.textContent = `${cat.epochs[it.epoch].title}, ${it.date}`;
      enterReplay();
      const snap = await api.snapshot(id, it.tick);
      if (state.mode === 'replay') { map.setSnapshot(snap); updateHud(snap.metrics, snap); }
    };
    slider.oninput = () => show();
    playR.onclick = () => {
      if (replayTimer) { clearInterval(replayTimer); replayTimer = null; playR.innerHTML = ICON.play; return; }
      playR.innerHTML = ICON.pause;
      replayTimer = setInterval(() => { if (+slider.value >= +slider.max) { clearInterval(replayTimer); replayTimer = null; playR.innerHTML = ICON.play; return; } slider.value = +slider.value + 1; show(); }, 700);
    };
    box.replaceChildren(el('div', { class: 'replay-bar' }, playR, slider), label,
      el('div', { style: 'margin-top:10px' }, el('button', { class: 'btn', onclick: () => leaveReplay() }, 'Вернуться к живому городу')));
  }
  function enterReplay() {
    if (state.mode === 'replay') return;
    state.mode = 'replay';
    map.playing = false;
    banner.classList.add('on'); banner.lastChild.textContent = 'Реплей истории: живой город продолжает жить в фоне';
  }
  function leaveReplay() {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    state.mode = 'live';
    map.playing = true;
    sock.close();
    sock = connect();
  }

  // ------------------------------------------------------------------ инспектор
  async function openInspector({ x, y, building }) {
    inspector.classList.add('on');
    inspector.replaceChildren(el('div', { class: 'hint' }, 'Загружаю…'));
    const close = el('button', { class: 'close', 'aria-label': 'Закрыть', onclick: () => { inspector.classList.remove('on'); map.selected = null; map.dirty = true; } }, '×');
    if (state.mode === 'replay') {
      const t = building ? cat.buildings[building.type] : null;
      inspector.replaceChildren(close, el('h3', {}, t ? t.name : `Клетка ${x}, ${y}`), el('div', { class: 'desc' }, t ? t.description : 'В реплее доступны только здания.'));
      return;
    }
    let info;
    try { info = await api.inspect(id, x, y); } catch (e) { inspector.replaceChildren(close, el('div', { class: 'hint' }, e.message)); return; }
    const kv = (pairs) => el('div', { class: 'kv' }, pairs.filter(Boolean).flatMap(([k, v]) => [el('span', { class: 'k' }, k), el('span', {}, v)]));
    const parts = [close];
    const live = map.vehicles.infoAt(x, y);
    if (live) parts.push(el('div', { class: `incident ${live.kind}` }, el('b', {}, live.title), ...live.lines.map((l) => el('div', {}, l))));
    if (info.building) {
      const b = info.building;
      parts.push(el('h3', {}, b.name), el('div', { class: 'desc' }, b.description),
        kv([['Категория', b.category], ['Эпоха', b.epoch], ['Состояние', b.state], ['Построено', `год ${b.builtYear}`],
          b.residentsMax ? ['Жильцы', `${b.residents} из ${b.residentsMax}`] : null, b.jobs ? ['Работники', `${b.workers} из ${b.jobs}`] : null,
          b.capacity ? ['Обслуживает', `${b.users || '—'} / мощность ${b.capacity}`] : null,
          b.upgradeTo ? ['Улучшится до', b.upgradeTo + (b.upgradeAt ? ` (${b.upgradeAt})` : '')] : null]));
      if (b.people && b.people.length) parts.push(el('div', { class: 'people' }, el('div', { class: 'k' }, el('b', {}, 'Люди')), b.people.map((pp) =>
        el('div', {}, el('span', {}, `${pp.female ? 'Ж' : 'М'}, ${pp.age} ${years(pp.age).split(' ')[1]}, ${pp.role}${pp.job && pp.role !== 'работает' ? ', ' + pp.job : ''}${pp.sick ? ', болеет' : ''}${pp.criminal ? ', преступник' : ''}`), el('span', {}, pct(pp.happiness))))));
    } else if (info.road) {
      parts.push(el('h3', {}, info.road.name), kv([['Поездок в месяц', num(info.road.load)], ['Пропускная способность', num(info.road.capacity)], ['Загрузка', pct(info.road.congestion)]]));
    } else {
      parts.push(el('h3', {}, info.terrain), el('div', { class: 'desc' }, info.resource !== '—' ? 'Ресурс: ' + info.resource : 'Свободная клетка'));
    }
    if (info.district) {
      const d = info.district;
      parts.push(el('div', { class: 'section-title' }, 'Квартал'), kv([['Жителей', num(d.population)], ['Довольство', pct(d.happiness)], ['Преступность', pct(d.crime)], ['Загрязнение', pct(d.pollution)], ['Шум', pct(d.noise ?? 0)],
        ...Object.entries(d.coverage || {}).map(([k, v]) => [k, v.minutes < 0 ? 'не доехать' : `${v.minutes} мин (норма ${v.limit})`])]));
    }
    inspector.replaceChildren(...parts);
  }

  // ------------------------------------------------------------------ HUD и шапка
  function updateHud(m, s) {
    if (!m) return;
    const e = cat.epochs[m.epoch];
    const kn = Math.min(1, m.knowledge / Math.max(1, m.knowledgeThreshold));
    const card = (k, v, extra) => el('div', { class: 'card' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v), extra || null);
    hud.replaceChildren(...[
      el('div', { class: 'hud-strip' },
        el('div', { class: 'card date' }, el('div', { class: 'era-name' }, e.title), el('div', { class: 'v' }, s && s.date ? s.date : `год ${Math.floor(m.tick / 12) + 1}`)),
        card('Жители', num(m.population)),
        card('Довольство', pct(m.happiness), el('div', { class: 'progress' }, el('i', { class: 'teal', style: `width:${Math.min(100, (m.happiness / m.wellbeingThreshold) * 100)}%` }))),
        card('Знания к порогу', pct(kn), el('div', { class: 'progress' }, el('i', { style: `width:${kn * 100}%` }))),
        m.epoch > 0 ? card('Казна', num(m.money)) : card('Еда / материалы', `${num(m.food)} / ${num(m.materials)}`),
        card('Пробки', m.congestion < 0.5 ? 'низкие' : m.congestion < 1 ? 'средние' : 'сильные')),
      m.riot === 2 ? el('div', { class: 'card alert riot', title: 'Революция: власть свергнута. Жертвы, поджоги, город теряет знания и казну. Армия и полиция пытаются навести порядок.' }, el('div', { class: 'k' }, 'Событие'), el('div', { class: 'v' }, 'Революция'))
        : m.riot ? el('div', { class: 'card alert riot', title: 'Бунт недовольных: толпы на улицах, погромы. Армия и полиция сдерживают горожан. Если не справятся — может начаться революция.' }, el('div', { class: 'k' }, 'Событие'), el('div', { class: 'v' }, 'Бунт'))
        : null,
      m.epidemic ? el('div', { class: 'card alert epidemic', title: 'Эпидемия: люди болеют и умирают, учёные и мастера гибнут — город теряет знания. Больницы снижают потери.' }, el('div', { class: 'k' }, 'Событие'), el('div', { class: 'v' }, 'Эпидемия')) : null].filter(Boolean));
  }

  function updateHeader() {
    title.lastChild.textContent = run.message ? `${run.statusTitle}. ${run.message !== run.statusTitle ? run.message : ''}` : run.statusTitle;
    const last = state.generations[state.generations.length - 1];
    eras.forEach((node, k) => {
      const ch = run.chapters.find((c) => c.epoch === k);
      const evolving = run.evolving && run.epoch === k && !ch;
      node.classList.toggle('done', !!ch);
      node.classList.toggle('evolving', evolving);
      const sub = node.querySelector('.sub');
      const fill = node.querySelector('.fill');
      if (ch) sub.textContent = `пройдена за ${years(Math.round((ch.endTick - ch.startTick) / 12))}`;
      else if (evolving) {
        const g = last && last.epoch === k ? last : null;
        sub.textContent = g ? `поколение ${g.generation + 1}${g.attempt ? `, попытка ${g.attempt + 1}` : ''}` : 'эволюция начинается';
        fill.style.width = g ? `${Math.min(95, ((g.generation + 1) / run.config.minGenerations) * 60)}%` : '4%';
      } else if (!run.evolving && k < run.epoch) { node.classList.add('done'); sub.textContent = 'пройдена'; }
      else if (run.status === 'LIVING' && k === run.epoch) { node.classList.add('done'); sub.textContent = 'город живёт здесь'; }
      else { sub.textContent = run.status === 'FAILED' && run.epoch === k ? 'не пройдена' : 'впереди'; fill.style.width = '0'; }
      // где сейчас просмотр
      const watching = state.epoch === k && state.mode === 'live';
      node.classList.toggle('watching', watching);
      if (watching) {
        const v = node.querySelector('.viewer');
        const span = ch ? Math.max(1, ch.endTick - ch.startTick) : run.config.epochMonths;
        const start = ch ? ch.startTick : (state.metrics.find((mm) => mm.epoch === k) || { tick: state.tick }).tick;
        v.style.left = `${Math.max(0, Math.min(100, ((state.tick - start) / span) * 100))}%`;
      }
    });
    // Кнопки эволюции
    const b = [];
    if (run.status === 'RUNNING') b.push(el('button', { class: 'btn', onclick: () => cmd('pause') }, 'Пауза эволюции'));
    if (run.status === 'PAUSED') b.push(el('button', { class: 'btn primary', onclick: () => cmd('resume') }, 'Продолжить'));
    if (['CREATED', 'STOPPED', 'INTERRUPTED', 'FAILED'].includes(run.status) && run.chapters.length < 5) b.push(el('button', { class: 'btn primary', onclick: () => cmd('start') }, run.chapters.length ? 'Продолжить эволюцию' : 'Запустить эволюцию'));
    if (run.status === 'RUNNING' || run.status === 'PAUSED') b.push(el('button', { class: 'btn danger', onclick: () => { if (confirm('Остановить эволюцию? Пройденные эпохи сохранятся, продолжить можно позже.')) cmd('stop'); } }, 'Остановить'));
    b.push(el('a', { class: 'btn', href: api.stateUrl(id), download: `city-${id}.city`, title: 'Скачать полное состояние живого города' }, 'Сохранить город'));
    evoBtns.replaceChildren(...b);
    // Воспроизведение
    playBtn.innerHTML = state.viewer.paused ? ICON.play : ICON.pause;
    playBtn.setAttribute('aria-label', state.viewer.paused ? 'Продолжить просмотр' : 'Пауза просмотра');
    for (const c of speedChips.children) c.classList.toggle('on', Math.abs(+c.dataset.m * 2 - state.viewer.speed) < 0.01);
    // Баннер ожидания
    if (state.mode === 'live') {
      let text = null;
      if (state.viewer.state === 'waiting') {
        const e = cat.epochs[Math.min(4, run.chapters.length)];
        text = last && run.evolving ? `Эволюция подбирает стратегию для эпохи «${e.title}»: поколение ${last.generation + 1}` : `Эволюция подбирает стратегию для эпохи «${e.title}»`;
      } else if (state.viewer.state === 'ended') text = run.status === 'FAILED' ? 'История остановилась: эволюция не нашла стратегию для следующей эпохи' : 'Это всё, что эволюция успела пройти. Продолжите эволюцию, чтобы история пошла дальше';
      else if (state.viewer.paused) text = 'Просмотр на паузе';
      banner.classList.toggle('on', !!text);
      if (text) banner.lastChild.textContent = text;
    }
  }

  async function cmd(c) {
    try { run = await api.command(id, c); updateHeader(); redrawEvo(); } catch (e) { toast(e.message, 'error'); }
  }

  // ------------------------------------------------------------------ поток
  function onMessage(m) {
    switch (m.type) {
      case 'run':
        run = m.run; state.viewer = run.viewer; updateHeader(); break;
      case 'snapshot':
        if (state.mode !== 'live') return;
        map.setSnapshot(m);
        state.tick = m.tick; state.epoch = m.epoch;
        state.events = m.events.slice();
        trimMetrics(m.tick);
        pushMetric(m.metrics);
        updateHud(m.metrics, m); updateHeader(); drawLog(); redrawCityCharts();
        checkCrisis(m);
        break;
      case 'tick': {
        if (state.mode !== 'live' || !map.data || m.tick <= state.tick) return;
        map.applyDelta(m);
        state.tick = m.tick;
        if (m.epoch !== state.epoch) { state.epoch = m.epoch; toast(`Город вступил в эпоху «${cat.epochs[m.epoch].title}»`); }
        pushMetric(m.metrics);
        checkCrisis(m);
        for (const e of m.events) state.events.push(e);
        if (state.events.length > 1500) state.events.splice(0, state.events.length - 1500);
        const now = performance.now();
        if (now - state.lastUi > 300) {
          state.lastUi = now;
          updateHud(m.metrics, m);
          updateHeader();
          if (m.events.length) drawLog();
        }
        if (now - (state.lastCharts || 0) > 1200) { state.lastCharts = now; redrawCityCharts(); }
        break;
      }
      case 'generation':
        state.generations.push(m.record);
        run.epoch = m.record.epoch;
        updateHeader(); if (currentTab === 'evo') redrawEvo();
        break;
      case 'epoch':
        api.run(id).then((r) => { run = r; updateHeader(); redrawEvo(); });
        if (m.kind === 'advance') toast(`Эволюция прошла эпоху «${m.title}» за ${m.attempts} ${m.attempts === 1 ? 'попытку' : 'попытки'}`);
        if (m.kind === 'rollback') toast(`Откат эпохи «${cat.epochs[m.epoch].title}»: начинаем заново с мутированными геномами`, 'error');
        break;
      case 'status':
        run.status = m.status; run.statusTitle = m.title; run.message = m.message;
        run.evolving = m.status === 'RUNNING' || m.status === 'PAUSED';
        updateHeader(); redrawEvo();
        break;
      case 'viewer':
        state.viewer = { ...state.viewer, ...m };
        map.playing = !m.paused && state.mode === 'live';
        updateHeader();
        break;
      case 'log':
        state.evoEvents.push(m.event); drawLog(); break;
      default:
    }
  }

  function pushMetric(m) {
    if (!m) return;
    const last = state.metrics[state.metrics.length - 1];
    if (last && last.tick >= m.tick) return;
    state.metrics.push(m);
    if (state.metrics.length > 6000) state.metrics.splice(0, 1000);
  }
  function trimMetrics(tick) {
    while (state.metrics.length && state.metrics[state.metrics.length - 1].tick > tick) state.metrics.pop();
  }

  function connect() {
    return subscribe(id, onMessage, (s) => { if (s === 'closed' && state.mode === 'live') { banner.classList.add('on'); banner.lastChild.textContent = 'Связь с сервером потеряна, переподключаюсь…'; } });
  }

  buildCityPane();
  buildEvoPane();
  buildLogPane();
  buildReplayPane();
  panes.genome = el('div', {});

  // Начальная загрузка: история поколений, события эволюции, показатели прошлого
  const [gens, evts, mets] = await Promise.all([api.generations(id), api.events(id).catch(() => []), api.metrics(id).catch(() => [])]);
  state.generations = gens;
  state.evoEvents = evts.filter((e) => e.source === 'evolution');
  state.metrics = mets; // обрежется по тику первого снапшота
  let sock = connect();
  setTab('city');
  updateHeader();

  return () => { disposed = true; closeCrisis?.(); sock.close(); map.destroy(); if (replayTimer) clearInterval(replayTimer); };
}

function downsample(arr, max) {
  if (arr.length <= max) return arr;
  const step = arr.length / max;
  const out = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.floor(i * step)]);
  out[out.length - 1] = arr[arr.length - 1];
  return out;
}
