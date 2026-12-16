// Главная: список миров и форма нового мира.

import { api } from './api.js';
import { el, num, toast, EPOCH_IDS } from './format.js';
import { IsoMap } from './iso.js';
import { LOGO } from './main.js';

export async function renderHome(root, ctx) {
  const cat = ctx.catalog;
  root.append(el('header', { class: 'topbar' },
    el('a', { class: 'brand', href: '#/', html: LOGO + '<b>City Evolution</b>' }),
    el('div', { class: 'spacer' }),
    el('nav', { class: 'nav' },
      el('a', { href: 'gallery.html' }, 'Модели зданий'),
      el('a', { href: '#/compare' }, 'Сравнение'),
      el('a', { href: '/swagger-ui.html', target: '_blank' }, 'API'))));

  const home = el('main', { class: 'home' });
  root.append(home);

  const preview = el('canvas', { 'aria-label': 'Превью мира' });
  home.append(el('section', { class: 'hero' },
    el('div', {},
      el('h1', {}, 'От костра до мегаполиса без единого клика'),
      el('p', {}, 'Эволюция растит десятки городов и в каждой эпохе оставляет тот, что лучше справился. Вы смотрите, как живёт победитель, перематываете его историю и можете поправить его геном.'),
      el('p', {}, 'Новая эпоха наступает, когда город накопил знания и люди довольны. Если не справился ни один, эпоха начинается заново.'),
      el('div', { class: 'eras' }, cat.epochs.map((e) => el('span', {}, e.title)))),
    preview));

  const listPanel = el('section', { class: 'panel' }, el('h2', {}, 'Миры'));
  const formPanel = el('section', { class: 'panel' }, el('h2', {}, 'Новый мир'));
  home.append(el('div', { class: 'cols' }, listPanel, formPanel));

  // --- список
  const listBody = el('div', {});
  listPanel.append(listBody);
  async function loadList() {
    let runs;
    try { runs = await api.runs(); } catch (e) { listBody.replaceChildren(el('p', { class: 'empty' }, 'Не удалось загрузить список: ' + e.message)); return; }
    if (!runs.length) { listBody.replaceChildren(el('p', { class: 'empty' }, 'Миров пока нет. Задайте название и размер карты справа: эволюция начнётся сразу после создания.')); return; }
    const sel = new Set();
    const cmpBtn = el('button', { class: 'btn small', disabled: true, onclick: () => { const [a, b] = [...sel]; location.hash = `#/compare?a=${a}&b=${b}`; } }, 'Сравнить выбранные');
    const SHORT = { CREATED: 'Создан', RUNNING: 'Эволюция', PAUSED: 'Пауза', LIVING: 'Живёт', STOPPED: 'Остановлен', FAILED: 'Не выжил', INTERRUPTED: 'Прерван' };
    const rows = runs.map((r) => {
      const cb = el('input', { type: 'checkbox', 'aria-label': 'Выбрать для сравнения', onchange: (e) => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); cmpBtn.disabled = sel.size !== 2; } });
      // сколько эпох пройдено: текущая считается пройденной, когда город уже живёт
      const done = Math.max(0, r.epoch) + (r.status === 'LIVING' ? 1 : 0);
      const created = new Date(r.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
      return el('div', { class: 'world' },
        cb,
        el('div', { class: 'nm' }, el('a', { href: `#/run/${r.id}` }, r.name),
          el('div', { class: 'meta', title: r.statusTitle }, `${r.epochTitle}, карта ${r.width}×${r.height}, seed ${r.seed}` + (r.parentRunId ? `, форк №${r.parentRunId}` : '') + `, ${created}`)),
        el('div', { class: 'state' }, el('div', { class: 'steps', 'aria-label': `Пройдено эпох: ${done} из 5` }, [0, 1, 2, 3, 4].map((k) => el('i', { class: k < done ? 'on' : '' }))),
          el('span', { class: 'badge ' + r.status, title: r.statusTitle }, SHORT[r.status] || r.statusTitle)),
        el('button', { class: 'btn small danger del', 'aria-label': 'Удалить ' + r.name, onclick: async () => {
          if (!confirm(`Удалить мир «${r.name}» со всей историей?`)) return;
          await api.remove(r.id); loadList();
        } }, 'Удалить'));
    });
    listBody.replaceChildren(
      el('div', { class: 'world-list' }, rows),
      el('div', { class: 'list-actions' }, cmpBtn,
        el('label', { class: 'btn small', style: 'cursor:pointer' }, 'Загрузить город из файла', el('input', { type: 'file', accept: '.city', hidden: true, onchange: async (e) => {
          const f = e.target.files[0]; if (!f) return;
          try { const r = await api.importState(await f.arrayBuffer(), f.name.replace(/\.city$/, '')); location.hash = `#/run/${r.id}`; }
          catch (err) { toast(err.message, 'error'); }
        } }))));
  }
  loadList();
  const timer = setInterval(loadList, 5000);

  // --- форма
  const f = {};
  const field = (label, input, hint) => el('div', { class: 'field' }, el('label', {}, label), input, hint ? el('div', { class: 'hint' }, hint) : null);
  const number = (key, value, min, max, step = 1) => (f[key] = el('input', { type: 'number', value, min, max, step }));
  const randSeed = () => Math.floor(Math.random() * 1e9);
  f.name = el('input', { type: 'text', value: 'Мир у реки', maxlength: 80 });
  f.size = el('input', { type: 'range', min: 16, max: 150, value: 64 });
  const sizeLabel = el('div', { class: 'size-preview' });
  const updSize = () => { sizeLabel.textContent = `${f.size.value} × ${f.size.value} клеток` + (f.size.value > 110 ? ' — большая карта, эволюция будет дольше' : ''); };
  f.size.addEventListener('input', updSize); updSize();
  f.seed = el('input', { type: 'number', value: randSeed() });
  const seedBtn = el('button', { class: 'btn', type: 'button', onclick: () => { f.seed.value = randSeed(); } }, 'Случайный');

  const weights = ctx.schema.fitnessTerms.map((t, k) => {
    const r = el('input', { type: 'range', min: 0, max: 3, step: 0.1, value: 1 });
    const v = el('span', { class: 'hint' }, '×1.0');
    r.addEventListener('input', () => { v.textContent = '×' + Number(r.value).toFixed(1); });
    return { r, row: el('div', { class: 'field' }, el('label', {}, `${t.title} (${t.key})`, ' ', v), r) };
  });

  f.selection = el('select', {}, el('option', { value: 'TOURNAMENT' }, 'Турнирная'), el('option', { value: 'ROULETTE' }, 'Рулетка'));
  f.crossover = el('select', {}, el('option', { value: 'UNIFORM' }, 'Равномерное'), el('option', { value: 'ONE_POINT' }, 'Одноточечное'));
  const sys = await api.system().catch(() => ({ processors: 4 }));

  const submit = el('button', { class: 'btn primary', type: 'submit' }, 'Создать мир и начать эволюцию');
  const form = el('form', { class: 'form', onsubmit: async (e) => {
    e.preventDefault();
    submit.disabled = true;
    const cfg = {
      name: f.name.value, width: +f.size.value, height: +f.size.value, seed: +f.seed.value,
      populationSize: +f.populationSize.value, minGenerations: +f.minGenerations.value, maxGenerations: +f.maxGenerations.value,
      maxAttempts: +f.maxAttempts.value, mutationRate: +f.mutationRate.value, mutationSigma: +f.mutationSigma.value,
      crossoverRate: +f.crossoverRate.value, blockMutationRate: +f.blockMutationRate.value, elitism: +f.elitism.value,
      selection: f.selection.value, tournamentSize: +f.tournamentSize.value, crossover: f.crossover.value,
      threads: +f.threads.value, epochMonths: +f.epochMonths.value, maxAgents: +f.maxAgents.value, upgradeWindow: +f.upgradeWindow.value,
      weights: weights.map((w) => +w.r.value),
    };
    try { const r = await api.create(cfg); location.hash = `#/run/${r.id}`; }
    catch (err) { toast(err.message, 'error'); submit.disabled = false; }
  } },
    field('Название', f.name),
    field('Размер карты', f.size, null), sizeLabel,
    field('Seed мира', el('div', { class: 'with-btn' }, f.seed, seedBtn), 'Один и тот же seed всегда даёт тот же рельеф и ту же историю.'),
    el('div', { class: 'row2' },
      field('Городов в популяции', number('populationSize', 24, 4, 200)),
      field('Потоков оценки', number('threads', Math.max(1, sys.processors - 1), 1, 64))),
    el('div', { class: 'row2' },
      field('Поколений в эпохе, минимум', number('minGenerations', 4, 1, 100)),
      field('Поколений до отката', number('maxGenerations', 10, 1, 500))),
    el('details', { class: 'more' }, el('summary', {}, 'Параметры эволюции и симуляции'),
      el('div', { class: 'form', style: 'margin-top:8px' },
        el('div', { class: 'row2' }, field('Отбор', f.selection), field('Размер турнира', number('tournamentSize', 3, 2, 50))),
        el('div', { class: 'row2' }, field('Скрещивание', f.crossover), field('Вероятность скрещивания', number('crossoverRate', 0.8, 0, 1, 0.05))),
        el('div', { class: 'row2' }, field('Вероятность мутации гена', number('mutationRate', 0.12, 0, 1, 0.01)), field('Сила мутации (σ)', number('mutationSigma', 0.12, 0.01, 1, 0.01))),
        el('div', { class: 'row2' }, field('Блочная мутация', number('blockMutationRate', 0.08, 0, 1, 0.01)), field('Элита', number('elitism', 2, 0, 50))),
        el('div', { class: 'row2' }, field('Попыток эпохи (откатов)', number('maxAttempts', 10, 1, 100)), field('Месяцев на эпоху', number('epochMonths', 300, 60, 1200, 12))),
        el('div', { class: 'row2' }, field('Предел жителей', number('maxAgents', 15000, 100, 15000, 100)), field('Окно апгрейда, мес.', number('upgradeWindow', 48, 6, 240))))),
    el('details', { class: 'more' }, el('summary', {}, 'Веса приспособленности'),
      el('p', { class: 'hint' }, 'Множители к весам эпохи: в первобытной важнее выживание, в современной — довольство и пробки.'),
      weights.map((w) => w.row)),
    submit);
  formPanel.append(form);

  // --- заставка: маленький город, где здания разных эпох стоят рядом
  const map = new IsoMap(preview, cat, { interactive: false });
  decorative(map, cat);

  return () => { clearInterval(timer); map.destroy(); };
}

// Декоративный городок для заставки: детерминированный, без сервера
function decorative(map, cat) {
  const w = 14, h = 14;
  const terrain = new Uint8Array(w * h), road = new Uint8Array(w * h), resource = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x + y > 21 || (x > 10 && y < 3)) terrain[i] = 1;
    else if (x < 2 || y < 2) terrain[i] = 2;
    if (y === 6 || x === 6) road[i] = x < 6 || y < 6 ? 2 : 3;
  }
  const enc = (a) => btoa(String.fromCharCode(...a));
  const ids = ['hut', 'log_house', 'brick_house', 'panel_block', 'residential_tower', 'market', 'school', 'hospital', 'factory', 'park_stadium', 'mill_farm', 'town_hall_m'];
  const pos = [[4, 4], [5, 4], [7, 4], [8, 4], [9, 4], [2, 7], [7, 7], [4, 7], [9, 7], [7, 9], [3, 2], [4, 9]];
  const buildings = [];
  ids.forEach((id, k) => { const t = cat.buildings.find((b) => b.id === id); if (t) buildings.push([k, t.index, pos[k][0], pos[k][1], 1, 0, 0, 0, -1]); });
  map.setSnapshot({ w, h, tick: 0, epoch: 2, terrain: enc(terrain), road: enc(road), resource: enc(resource), traffic: enc(new Uint8Array(w * h).fill(40)), buildings, centerX: 6, centerY: 6, dw: 2, dh: 2, districtSize: 8, overlays: null });
  map.centerOn(7, 7, 0.62);
}
