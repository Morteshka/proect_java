// Изометрическая карта на Canvas 2D: рельеф и дороги кэшируются чанками,
// здания и транспорт рисуются поверх с сортировкой по глубине.

import { TW, TH, RES, buildingVariant, buildingSprite, terrainSprite, roadSprite, highwaySprite, roundaboutSprite, resourceSprite, plotSprite, roadWorkSprite, onSpriteReady } from './sprites.js';
import { railTile, railAt, rampTile } from './transit.js';
import { Vehicles, OPEN_LOTS } from './vehicles.js';

function spriteFor(type, b, noShadow) {
  if (OPEN_LOTS.has(type.id)) return buildingSprite(type, b.state, b.lotRd ?? 0,noShadow);
  const variant = b.state ? buildingVariant(type,b) : 0;
  return buildingSprite(type, b.state, variant,noShadow);
}

// Один затемнённый вариант на растровый спрайт, независимо от числа домов.
const darkSprites = new WeakMap();
function darkSprite(sprite) {
  let dark = darkSprites.get(sprite);
  if (!dark) {
    const img = document.createElement('canvas');
    img.width = sprite.img.width;
    img.height = sprite.img.height;
    const ctx = img.getContext('2d');
    ctx.filter = 'brightness(38%) saturate(35%)';
    ctx.drawImage(sprite.img, 0, 0);
    dark = {...sprite, img};
    darkSprites.set(sprite, dark);
  }
  return dark;
}

const CH = 16; // клеток в чанке
const PDX = [1, 0, -1, 0], PDY = [0, 1, 0, -1];
// Виды дорожных клеток (как на сервере): улица, магистраль вдоль x / y, развязка вдоль x / y, кольцо
export const RK = { STREET: 0, HW_X: 1, HW_Y: 2, EXIT_X: 3, EXIT_Y: 4, RING: 5 };
export const isHighway = (k) => k >= 1 && k <= 4;
// Ведёт ли клетка вида k в сторону dir: по магистрали — только вдоль оси
const conn = (k, dir) => (k === 1 ? (dir & 1) === 0 : k === 2 ? (dir & 1) === 1 : true);
// Плоские здания (площадки, поля): транспорт на них рисуется поверх
const FLAT = new Set(['car_park', 'parking_lot']);
// Функциональные зоны: центр, промзона, сельхозугодья, жилые районы, край промзоны
export const LAND_COLORS = ['rgba(232,179,75,0.30)', 'rgba(150,110,90,0.40)', 'rgba(140,200,90,0.35)', 'rgba(100,160,220,0.22)', 'rgba(170,130,110,0.25)'];
export const LAND_NAMES = ['Центр', 'Промзона', 'Сельхозугодья', 'Жилые районы', 'Край промзоны'];
const PAD_TOP = 48;

export function b64bytes(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const CATEGORY_COLORS = {
  ADMIN: '#e8b34b', HOUSING: '#6fbf73', FOOD: '#d8c24a', INDUSTRY: '#c0704a', COMMERCE: '#4a90d9', FINANCE: '#9b7ad8',
  HEALTH: '#e05a5a', POLICE: '#3d6fd1', FIRE: '#f08a3a', MILITARY: '#7d8a5a', PRISON: '#7a7a7a', EDUCATION: '#5cc5ad', LEISURE: '#8fd16a',
  SANITATION: '#a08a5a', PARKING: '#8a96a6',
};

export class IsoMap {
  constructor(canvas, catalog, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.catalog = catalog;
    this.types = catalog.buildings;
    this.interactive = opts.interactive !== false;
    this.zoom = 0.8;
    this.camX = 0; this.camY = 0;
    this.overlay = 'none';
    this.selected = null;
    this.hover = null;
    this.chunks = new Map();
    this.lotSide = new Map();
    this.chunkZoom = 0;
    this.data = null;
    this.vehicles = new Vehicles(this);
    this.dirty = true;
    this.playing = true;
    this.listeners = {};
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    // Землю перестраиваем только когда загрузились спрайты земли (здания и транспорт рисуются отдельно)
    this.unsubscribeSprites = onSpriteReady((ground) => {
      if (ground) {this.chunks.clear();this.streetView=null;}
      this.dirty = true;
    });
    if (this.interactive) this.bindInput();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement || canvas);
    this.loop = this.loop.bind(this);
    this.last = performance.now();
    // У кризисной сцены единый цикл для города и движущихся объектов.
    if (!opts.manual) this.raf = requestAnimationFrame(this.loop);
    window.__iso = this; // для отладки из консоли браузера
  }

  on(ev, f) { (this.listeners[ev] ||= []).push(f); }
  emit(ev, arg) { for (const f of this.listeners[ev] || []) f(arg); }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.zoomTimer);
    this.unsubscribeSprites();
    this.ro.disconnect();
    this.destroyed = true;
    if (window.__iso === this) delete window.__iso;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.cw = Math.max(1, r.width); this.ch = Math.max(1, r.height);
    this.bufferWidth=Math.round(this.cw*this.dpr);
    this.bufferHeight=Math.round(this.ch*this.dpr);
    this.dirty = true;
  }

  // ------------------------------------------------------------------ данные

  setSnapshot(s, { recenter = false } = {}) {
    const first = !this.data || this.data.w !== s.w || this.data.h !== s.h;
    const d = {
      w: s.w, h: s.h, tick: s.tick, epoch: s.epoch,
      railAxis:s.railAxis??-1, railLine:s.railLine??-1, busLines:s.busLines||[],
      terrain: b64bytes(s.terrain), resource: b64bytes(s.resource), road: b64bytes(s.road),
      kind: s.roadKind ? b64bytes(s.roadKind) : new Uint8Array(s.w * s.h),
      traffic: b64bytes(s.traffic), buildings: new Map(), at: new Int32Array(s.w * s.h).fill(-1),
      barriers: new Map(),
      overlays: s.overlays, dw: s.dw, dh: s.dh, ds: s.districtSize, centerX: s.centerX, centerY: s.centerY,
    };
    this.data = d;
    for (const b of s.buildings) this.putBuilding(b);
    // В карантине кроны перекрывают людей и машины на соседней улице.
    // Оставляем в чанке только основание леса.
    if(this.vehicles.lockdown){
      d.woods=[];
      for(let i=0;i<d.terrain.length;i++){
        if(d.terrain[i]!==2||d.road[i]||d.at[i]>=0)continue;
        const x=i%d.w,y=Math.floor(i/d.w),[tx,ty]=this.tileTop(x,y);
        const trees=terrainSprite('canopy',(x*31+y*17)%6);
        d.woods.push({tx,ty,depth:x+y+.8,paint(g){if(trees.ready)blit(g,trees,tx,ty);}});
      }
    }
    this.chunks.clear();
    if (first || recenter) this.vehicles.reset();
    this.vehicles.jobs.clear();
    this.vehicles.fx=this.vehicles.fx.filter(u=>u.kind!=='worker');
    if(!this.vehicles.lockdown)for(const b of d.buildings.values()){
      if(b.state===0)this.vehicles.newBuilding(b,true);
    }
    this.vehicles.cityStatus(s.metrics);
    this.vehicles.buildingsChanged();
    this.computeLots();
    this.roadsChanged();
    if (first || recenter) this.centerOn(s.centerX + 1, s.centerY + 1, first ? this.fitZoom() : this.zoom);
    this.dirty = true;
  }

  fitZoom() {
    const d = this.data;
    const span = Math.max(24, Math.min(Math.max(d.w, d.h), 44));
    return Math.max(0.35, Math.min(1.4, this.cw / (span * TW * 0.9)));
  }

  putBuilding(arr) {
    const d = this.data;
    const [id, type, x, y] = arr;
    const old = d.buildings.get(id);
    if (old) this.clearFootprint(old);
    const t = this.types[type];
    const b = { id, type, x, y, w: t.w, h: t.h, state: arr[4], residents: arr[5], workers: arr[6], users: arr[7], upgradeAt: arr[8] };
    d.buildings.set(id, b);
    d.sorted = null;
    for (let yy = y; yy < y + t.h; yy++) for (let xx = x; xx < x + t.w; xx++) d.at[yy * d.w + xx] = id;
  }

  clearFootprint(b) {
    const d = this.data;
    for (let yy = b.y; yy < b.y + b.h; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) if (d.at[yy * d.w + xx] === b.id) d.at[yy * d.w + xx] = -1;
  }

  applyDelta(m) {
    const d = this.data;
    if (!d) return;
    d.tick = m.tick; d.epoch = m.epoch;
    if(m.busLines)d.busLines=m.busLines;
    if(m.railAxis!=null&&(d.railAxis!==m.railAxis||d.railLine!==m.railLine)){
      d.railAxis=m.railAxis;d.railLine=m.railLine;
      this.chunks.clear();this.streetView=null;
    }
    this.vehicles.cityStatus(m.metrics);
    let roads = false;
    d.pending ||= new Map();
    const fresh = [];
    for (const [i, ter, road, kind = 0] of m.tiles) {
      d.terrain[i] = ter;
      this.invalidateTile(i);
      if (d.kind[i] !== kind) {
        // кольцо или съезд на готовой дороге — короткая перестройка
        if (d.road[i] > 0 && road > 0) { this.roadWork(i, 4); roads = true; }
        d.kind[i] = kind;
      }
      if (road > 0 && d.road[i] === 0) {
        // Новая дорога появится, когда её уложит бригада
        if (!d.pending.has(i)) fresh.push(i);
        d.pending.set(i, road);
        continue;
      }
      if (road === 0) d.pending.delete(i);
      if (d.road[i] !== road) {
        roads = true;
        if (road > d.road[i] && d.road[i] > 0) this.roadWork(i, 1.2); // модернизация: короткий ремонт
        d.road[i] = road;
      }
    }
    if (fresh.length) this.planRoad(fresh);
    const before = new Set(d.buildings.keys());
    for (const id of m.removed) {
      const b = d.buildings.get(id);
      if (b) { this.clearFootprint(b); d.buildings.delete(id); d.sorted = null; }
    }
    for (const b of m.buildings) {
      this.putBuilding(b);
      const nb = d.buildings.get(b[0]);
      if (nb && nb.state === 0 && !before.has(b[0])) this.vehicles.newBuilding(nb);
    }
    if (m.removed.length || m.buildings.length) this.vehicles.buildingsChanged();
    for (const e of m.events || []) this.vehicles.serverEvent(e);
    if (m.traffic) { d.traffic = b64bytes(m.traffic); this.vehicles.retarget(); }
    if (m.overlays) d.overlays = m.overlays;
    if (m.tiles.length || m.removed.length || m.buildings.length) this.computeLots();
    if (roads) this.roadsChanged();
    this.dirty = true;
  }

  // Парковки: свободные ровные клетки у дороги с машинами рядом с общественными зданиями.
  // Чисто визуальный слой: на сервере их нет, и стройка на клетке парковку убирает.
  // Открытые парковки (здания категории «Парковки»): клетки, их сторона к дороге и въезд.
  computeLots() {
    const d = this.data;
    const lot = new Int8Array(d.w * d.h).fill(-1);
    const groups = new Map();
    const old = d.lotGroup;
    d.lot = lot; // fillLot ниже читает разметку новых парковок
    for (const b of d.buildings.values()) {
      const type = this.types[b.type];
      if (b.state === 0 || !OPEN_LOTS.has(type.id)) continue;
      let entry = -1, rd = -1, road = -1;
      // Сторона к дороге закрепляется за парковкой: при модернизации соседних дорог она не «разворачивается»
      const keep = this.lotSide.get(b.id);
      const order = keep === undefined ? [0, 1, 2, 3] : [keep, ...[0, 1, 2, 3].filter((k) => k !== keep)];
      for (const k of order) for (let y = b.y; y < b.y + b.h && entry < 0; y++) for (let x = b.x; x < b.x + b.w && entry < 0; x++) {
        {
          const xx = x + PDX[k], yy = y + PDY[k];
          if (xx >= b.x && xx < b.x + b.w && yy >= b.y && yy < b.y + b.h) continue;
          if (xx < 0 || yy < 0 || xx >= d.w || yy >= d.h) continue;
          if (d.road[yy * d.w + xx] >= 3 && !isHighway(d.kind[yy * d.w + xx])) { entry = y * d.w + x; rd = k; road = yy * d.w + xx; break; }
        }
      }
      b.lotRd = rd < 0 ? 0 : rd;
      if (entry < 0) continue;
      this.lotSide.set(b.id, rd);
      const tiles = [];
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) tiles.push(y * d.w + x);
      // Въездами служат все клетки парковки вдоль той же дороги
      const g = { id: b.id, tiles, rd, entry, road };
      for (const t of tiles) {
        const tx = t % d.w + PDX[rd], ty = ((t / d.w) | 0) + PDY[rd];
        const onRoad = tx >= 0 && ty >= 0 && tx < d.w && ty < d.h && d.road[ty * d.w + tx] >= 3 && !isHighway(d.kind[ty * d.w + tx]);
        if (onRoad) lot[t] = rd;
        groups.set(t, g);
      }
      if (!old || !old.has(entry) || old.get(entry).id !== b.id) this.vehicles.fillLot(g);
    }
    d.lot = lot;
    d.lotGroup = groups;
  }

  // Порядок укладки новой дороги: от клетки, примыкающей к готовой дороге, вдоль трассы
  planRoad(tiles) {
    const d = this.data;
    const set = new Set(tiles);
    const near = (i, test) => {
      const x = i % d.w, y = (i / d.w) | 0;
      for (let k = 0; k < 4; k++) {
        const xx = x + PDX[k], yy = y + PDY[k];
        if (xx < 0 || yy < 0 || xx >= d.w || yy >= d.h) continue;
        const j = yy * d.w + xx;
        if (test(j)) return j;
      }
      return -1;
    };
    let first = tiles.find((i) => near(i, (j) => d.road[j] > 0) >= 0);
    const anchor = first === undefined ? -1 : near(first, (j) => d.road[j] > 0);
    if (first === undefined) first = tiles[0];
    const order = [first], seen = new Set([first]);
    for (let h = 0; h < order.length; h++) {
      const x = order[h] % d.w, y = (order[h] / d.w) | 0;
      for (let k = 0; k < 4; k++) {
        const j = (y + PDY[k]) * d.w + x + PDX[k];
        if (set.has(j) && !seen.has(j)) { seen.add(j); order.push(j); }
      }
    }
    for (const i of tiles) if (!seen.has(i)) order.push(i);
    this.vehicles.newRoad(order, anchor, (i, phase) => this.setRoadTile(i, phase));
  }
  setRoadTile(i, phase) {
    const d = this.data;
    if (!d.pending || !d.pending.has(i)) return;
    if (phase === 'work') { this.roadWork(i, 10); return; }
    d.road[i] = d.pending.get(i);
    d.pending.delete(i);
    d.roadWork && d.roadWork.delete(i);
    this.invalidateTile(i);
    this.roadsDirty = true;
    this.dirty = true;
  }
  roadWork(i, sec) {
    const d = this.data;
    d.roadWork ||= new Map();
    d.roadWork.set(i, this.vehicles.time + sec);
    this.invalidateTile(i);
  }

  roadsChanged() {
    const d = this.data;
    this.vehicles.roadsChanged();
    const list = [];
    for (let i = 0; i < d.road.length; i++) if (d.road[i] > 0) list.push(i);
    d.roadTiles = list;
    this.vehicles.retarget(); // транспорт не сбрасываем: машины с исчезнувших дорог растворятся сами
  }

  invalidateTile(i) {
    this.streetView=null;
    const d = this.data;
    const x = i % d.w, y = (i / d.w) | 0;
    for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
      if (xx < 0 || yy < 0 || xx >= d.w || yy >= d.h) continue;
      this.chunks.delete(((yy / CH) | 0) * 1000 + ((xx / CH) | 0));
    }
  }

  // Связаны ли дорогой клетка i и её сосед в сторону k (магистраль — только вдоль оси и на развязках)
  linked(i, k) {
    const d = this.data, x = i % d.w + PDX[k], y = ((i / d.w) | 0) + PDY[k];
    if (x < 0 || y < 0 || x >= d.w || y >= d.h) return false;
    const j = y * d.w + x;
    return d.road[j] > 0 && conn(d.kind[i], k) && conn(d.kind[j], (k + 2) & 3);
  }
  hw(i) { return isHighway(this.data.kind[i]); }

  // ------------------------------------------------------------------ камера

  worldToScreen(wx, wy) {
    return [(wx - this.camX) * this.zoom + this.cw / 2, (wy - this.camY) * this.zoom + this.ch / 2];
  }
  screenToWorld(sx, sy) {
    return [(sx - this.cw / 2) / this.zoom + this.camX, (sy - this.ch / 2) / this.zoom + this.camY];
  }
  tileTop(x, y) { return [(x - y) * TW / 2, (x + y) * TH / 2]; }
  tileAt(sx, sy) {
    const [wx, wy] = this.screenToWorld(sx, sy);
    const fx = (wy / (TH / 2) + wx / (TW / 2)) / 2;
    const fy = (wy / (TH / 2) - wx / (TW / 2)) / 2;
    return [Math.floor(fx), Math.floor(fy)];
  }
  centerOn(tx, ty, zoom = this.zoom) {
    const [wx, wy] = this.tileTop(tx, ty);
    this.camX = wx; this.camY = wy; this.setZoom(zoom);
    this.dirty = true;
  }
  setZoom(z) {
    const nz = Math.max(0.18, Math.min(2.6, z));
    if (nz !== this.zoom) {
      this.zoom = nz;
      this.zoomSettling = true;
      clearTimeout(this.zoomTimer);
      this.zoomTimer = setTimeout(() => { this.zoomSettling = false; this.dirty = true; }, 180);
    }
    this.dirty = true;
  }

  bindInput() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: this.camX, cy: this.camY, moved: false }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        this.camX = drag.cx - dx / this.zoom; this.camY = drag.cy - dy / this.zoom; this.dirty = true;
      } else if (this.data) {
        const t = this.tileAt(e.clientX - r.left, e.clientY - r.top);
        if (!this.hover || this.hover[0] !== t[0] || this.hover[1] !== t[1]) { this.hover = t; this.dirty = true; }
        const [wx, wy] = this.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        this.emit('hover', { x: t[0], y: t[1], cx: e.clientX, cy: e.clientY, wx, wy });
      }
    });
    c.addEventListener('pointerup', (e) => {
      const r = c.getBoundingClientRect();
      if (drag && !drag.moved && this.data) {
        const [x, y] = this.tileAt(e.clientX - r.left, e.clientY - r.top);
        if (x >= 0 && y >= 0 && x < this.data.w && y < this.data.h) {
          this.selected = [x, y]; this.dirty = true; this.emit('select', { x, y, building: this.buildingAt(x, y) });
        }
      }
      drag = null;
    });
    c.addEventListener('pointerleave', () => { this.hover = null; this.dirty = true; this.emit('hover', null); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      const [wx, wy] = this.screenToWorld(sx, sy);
      this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.0015));
      this.camX = wx - (sx - this.cw / 2) / this.zoom; this.camY = wy - (sy - this.ch / 2) / this.zoom;
    }, { passive: false });
    c.tabIndex = 0;
    c.addEventListener('keydown', (e) => {
      const step = 80 / this.zoom;
      if (e.key === 'ArrowLeft') this.camX -= step; else if (e.key === 'ArrowRight') this.camX += step;
      else if (e.key === 'ArrowUp') this.camY -= step; else if (e.key === 'ArrowDown') this.camY += step;
      else if (e.key === '+' || e.key === '=') this.setZoom(this.zoom * 1.2); else if (e.key === '-') this.setZoom(this.zoom / 1.2);
      else return;
      e.preventDefault(); this.dirty = true;
    });
  }

  buildingAt(x, y) {
    const d = this.data;
    if (!d || x < 0 || y < 0 || x >= d.w || y >= d.h) return null;
    const id = d.at[y * d.w + x];
    return id >= 0 ? d.buildings.get(id) : null;
  }

  // ------------------------------------------------------------------ отрисовка

  loop(now) {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    if(this.covered||document.hidden)return;
    // Анимация транспорта — не чаще 30 кадров/с; ввод пользователя рисуется сразу
    const animate = this.data && this.playing && now - this.last >= 32;
    if (animate) {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.vehicles.update(dt);
      if (this.roadsDirty) { this.roadsDirty = false; this.roadsChanged(); }
      const rw = this.data.roadWork;
      if (rw) for (const [i, until] of rw) if (until < this.vehicles.time) { rw.delete(i); this.invalidateTile(i); }
      this.dirty = true;
    }
    if (this.dirty) { this.dirty = false; this.draw(); } // draw может снова пометить кадр (догрузка чанков)
  }

  chunkCanvas(cx, cy) {
    const key = cy * 1000 + cx;
    let ch = this.chunks.get(key);
    // Разрешение чанка квантуется и ограничено: огромные холсты при сильном зуме тормозят
    const scale = Math.min(2, Math.pow(2, Math.round(Math.log2(this.zoom * this.dpr) * 2) / 2));
    if (ch && ch.scale === scale) return ch;
    if (ch && this.zoomSettling) return ch; // пока крутится колесо — масштабируем старый чанк
    // Не больше нескольких перестроек за кадр, остальные — в следующих кадрах
    if (this.rebuilt >= 4 && (ch || this.rebuilt >= 12)) { this.dirty = true; return ch || null; }
    this.rebuilt++;
    const d = this.data;
    const x0 = cx * CH, y0 = cy * CH, x1 = Math.min(d.w, x0 + CH) - 1, y1 = Math.min(d.h, y0 + CH) - 1;
    const left = (x0 - y1) * TW / 2 - TW / 2, right = (x1 - y0) * TW / 2 + TW / 2;
    const top = (x0 + y0) * TH / 2 - PAD_TOP, bottom = (x1 + y1) * TH / 2 + TH;
    const cv = ch && ch.cv ? ch.cv : document.createElement('canvas');
    cv.width = Math.ceil((right - left) * scale); cv.height = Math.ceil((bottom - top) * scale);
    const g = cv.getContext('2d');
    g.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.drawGround(g, x, y);
    ch = { cv, left, top, scale };
    this.chunks.set(key, ch);
    if (this.chunks.size > 220) this.chunks.delete(this.chunks.keys().next().value);
    return ch;
  }

  drawGround(g, x, y) {
    const d = this.data;
    const i = y * d.w + x;
    const [tx, ty] = this.tileTop(x, y);
    const ter = d.terrain[i], road = d.road[i];
    let spr,ramp=0;
    const work = d.roadWork && d.roadWork.has(i);
    if (work && road === 0) {
      const base = ter === 1 ? terrainSprite('water', (x + y) & 1) : terrainSprite('grass', (x * 7 + y * 13) % 3); if (base.ready) blit(g, base, tx, ty);
      spr = roadWorkSprite(d.pending && d.pending.has(i) ? d.pending.get(i) : 3);
    } else if (road > 0) {
      if (ter !== 1) { const base = terrainSprite('grass', (x * 7 + y * 13) % 3); if (base.ready) blit(g, base, tx, ty); }
      let mask = 0;
      for (let k = 0; k < 4; k++) if (this.linked(i, k)) mask |= 1 << k;
      const kind = d.kind[i];
      if(kind===6)ramp=mask;
      if (isHighway(kind)) {
        const axis = kind === RK.HW_X || kind === RK.EXIT_X ? 0 : 1;
        // съезды на поперечную улицу: 1 — к +, 2 — к −
        const plus = axis === 0 ? 2 : 1, minus = axis === 0 ? 8 : 4;
        const cross = kind >= RK.EXIT_X ? ((mask & plus) ? 1 : 0) | ((mask & minus) ? 2 : 0) : 0;
        spr = highwaySprite(Math.max(3, road), axis, cross, ter === 1);
      } else if (kind === RK.RING) spr = roundaboutSprite(road, mask || 15);
      else spr = roadSprite(road, mask || 15, ter === 1);
    } else if (ter === 1) spr = terrainSprite('water', (x + y) & 1);
    else if (ter === 3) spr = terrainSprite('hill', (x * 3 + y) % 4);
    else if (ter === 2 && d.at[i] < 0) spr = terrainSprite(d.woods?'grass':'forest', (x * 31 + y * 17) % 6);
    else spr = terrainSprite(d.resource[i] === 1 ? 'fertile' : 'grass', (x * 7 + y * 13) % 3);
    if(spr.rails)d.barriers.set(i,spr.rails);
    else d.barriers.delete(i);
    if (spr.ready&&!(ramp&&[3,6,9,12].includes(ramp))) blit(g, spr, tx, ty);
    if(railAt(d,i))railTile(g,d.railAxis,tx,ty,road,ter===1);
    if(ramp)rampTile(g,ramp,tx,ty);
    if (work && road > 0) { const w = roadWorkSprite(road); if (w.ready) blit(g, w, tx, ty); }
    const res = d.resource[i];
    const showRes = res === 3 || (res === 2 && (x * 13 + y * 7) % 4 === 0);
    if (showRes && road === 0 && d.at[i] < 0 && !railAt(d,i)) { const r = resourceSprite(res); if (r.ready) blit(g, r, tx, ty); }
  }

  draw() {
    this.rebuilt = 0;
    // Изменение размера холста стирает карту. Меняем буфер только вместе
    // с отрисовкой, иначе между ResizeObserver и следующим кадром виден один HUD.
    if(this.canvas.width!==this.bufferWidth)this.canvas.width=this.bufferWidth;
    if(this.canvas.height!==this.bufferHeight)this.canvas.height=this.bufferHeight;
    const g = this.ctx;
    const z = this.zoom, dpr = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const W = this.canvas.width, H = this.canvas.height;
    if (!this.bg || this.bg.w !== W || this.bg.h !== H) {
      // Фон за краем карты и мягкая виньетка по краям экрана
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#2b3b57'); bg.addColorStop(1, '#1d2738');
      const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.78);
      vg.addColorStop(0, 'rgba(10,16,28,0)'); vg.addColorStop(1, 'rgba(10,16,28,0.28)');
      this.bg = { w: W, h: H, bg, vg };
    }
    const d = this.data;
    if (!d) return;
    const scale=z*dpr, x0=(this.cw/2-this.camX*z)*dpr, y0=(this.ch/2-this.camY*z)*dpr;
    const fixed=this.actors&&this.vehicles.lockdown&&!this.finale&&!this.zoomSettling;
    const base=this.streetView;
    const same=fixed&&base?.map===d&&base.width===W&&base.height===H&&base.scale===scale&&
      base.x===x0&&base.y===y0&&this.chunks.size===base.chunks;
    if(same)g.drawImage(base.canvas,0,0);
    else {
      g.fillStyle = this.bg.bg;
      g.fillRect(0, 0, W, H);
    }
    g.setTransform(scale, 0, 0, scale, x0, y0);
    g.imageSmoothingEnabled = true;

    // Видимая область в мировых координатах
    const [vx0, vy0] = this.screenToWorld(0, 0), [vx1, vy1] = this.screenToWorld(this.cw, this.ch);
    const ncx = Math.ceil(d.w / CH), ncy = Math.ceil(d.h / CH);
    if(!same)for (let cy = 0; cy < ncy; cy++) for (let cx = 0; cx < ncx; cx++) {
      const x0 = cx * CH, y0 = cy * CH, x1 = Math.min(d.w, x0 + CH) - 1, y1 = Math.min(d.h, y0 + CH) - 1;
      const left = (x0 - y1) * TW / 2 - TW / 2, right = (x1 - y0) * TW / 2 + TW / 2;
      const top = (x0 + y0) * TH / 2 - PAD_TOP, bottom = (x1 + y1) * TH / 2 + TH;
      if (right < vx0 || left > vx1 || bottom < vy0 || top > vy1) continue;
      const ch = this.chunkCanvas(cx, cy);
      if (!ch) continue;
      g.drawImage(ch.cv, ch.left, ch.top, ch.cv.width / ch.scale, ch.cv.height / ch.scale);
    }

    // В штабе рельеф — неподвижный снимок. Копируем только после остановки
    // камеры и загрузки чанков. Здания остаются в общей очереди с персонажами.
    if(fixed&&!same&&!this.dirty&&W*H<9000000&&this.lastViewX===x0&&this.lastViewY===y0) {
      const canvas=base?.canvas||document.createElement('canvas');
      if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
      canvas.getContext('2d').drawImage(this.canvas,0,0);
      this.streetView={canvas,map:d,width:W,height:H,x:x0,y:y0,scale,chunks:this.chunks.size};
    }
    this.lastViewX=x0;this.lastViewY=y0;

    this.drawOverlay(g, vx0, vy0, vx1, vy1);
    this.finale?.ground(g);

    // Объекты: здания и транспорт по глубине
    // Здания отсортированы заранее (пересортировка только при изменениях), транспорт — сливаем
    if (!d.sorted) d.sorted = this.sortBuildings();
    const vs = this.finale?.age>=0?[]:this.vehicles.visible(vx0, vy0, vx1, vy1);
    this.actors?.collect(vs);
    if(d.woods)for(const tree of d.woods){
      if(tree.tx>=vx0-32&&tree.tx<=vx1+32&&tree.ty>=vy0-32&&tree.ty<=vy1+50)vs.push(tree);
    }
    vs.sort((a, c) => a.depth - c.depth);
    const drawActor = v => v.paint ? v.paint(g) : this.vehicles.draw(g, v);
    let vi = 0;
    let ground = this.actors?.ground;
    for (const b of d.sorted) {
      // Парковки в начале списка образуют наземный слой. Их глубина не
      // должна отправлять людей, машины и крышу под следующие за ними дома.
      if(!FLAT.has(this.types[b.type].id)){
        // Разметка лежит на асфальте, включая парковки, под всеми объёмными объектами.
        if(ground){ground(g);ground=null;}
        while (vi < vs.length && vs[vi].depth < b.depth) drawActor(vs[vi++]);
      }
      const tx = (b.x - b.y) * TW / 2, ty = (b.x + b.y) * TH / 2;
      if (tx + b.w * TW < vx0 || tx - b.h * TW > vx1 || ty - 140 > vy1 || ty + (b.w + b.h) * TH < vy0) continue;
      const type = this.types[b.type];
      if(this.finale?.collapse(g,b,tx,ty))continue;
      const spr = this.vehicles.isPlot(b.id) ? plotSprite(b.w, b.h)
        : spriteFor(type, b,this.vehicles.lockdown);
      if (spr.ready) {
        const view=this.blackout?.has(b.id) ? darkSprite(spr) : spr;
        const opacity=this.actors?.focus?this.actors.opacity(b,tx,ty,spr.hz||40):1;
        if(opacity<1){g.save();g.globalAlpha*=opacity;}
        if(fixed&&scale<2.25){
          if(this.spriteScale!==scale){this.spriteScale=scale;this.scaled=new WeakMap();}
          let img=this.scaled.get(view);
          if(!img){
            img=document.createElement('canvas');
            img.width=Math.max(1,Math.round(view.width*scale));
            img.height=Math.max(1,Math.round(view.height*scale));
            img.getContext('2d').drawImage(view.img,0,0,img.width,img.height);
            this.scaled.set(view,img);
          }
          g.setTransform(1,0,0,1,0,0);
          g.drawImage(img,Math.round(x0+(tx-view.ox)*scale),Math.round(y0+(ty-view.oy)*scale));
          g.setTransform(scale,0,0,scale,x0,y0);
        }else blit(g,view,tx,ty);
        this.actors?.damage?.(g,b,tx,ty);
        if(opacity<1)g.restore();
      }
    }
    ground?.(g);
    while (vi < vs.length) drawActor(vs[vi++]);

    // Выделение и наведение
    const mark = (t, color, wdt) => {
      if (!t) return;
      const b = this.buildingAt(t[0], t[1]);
      const [x, y, w, h] = b ? [b.x, b.y, b.w, b.h] : [t[0], t[1], 1, 1];
      const p = (px, py) => this.tileTop(px, py);
      g.beginPath();
      const a = p(x, y), bb = p(x + w, y), c = p(x + w, y + h), e = p(x, y + h);
      g.moveTo(a[0], a[1]); g.lineTo(bb[0], bb[1]); g.lineTo(c[0], c[1]); g.lineTo(e[0], e[1]); g.closePath();
      g.strokeStyle = color; g.lineWidth = wdt / z; g.stroke();
    };
    // Маршрут жителя или машины под курсором: куда он направляется
    const hv = this.hoverVehicle;
    if (hv && !hv.dying && hv.mode !== 'gone') {
      const pts = [[hv.fx, hv.fy]];
      for (const i of hv.route || []) pts.push([i % d.w + 0.5, ((i / d.w) | 0) + 0.5]);
      const S = ([x, y]) => [(x - y) * TW / 2, (x + y) * TH / 2];
      if (pts.length > 1 && hv.mode === 'drive') {
        g.beginPath(); pts.forEach((p, k) => { const [sx, sy] = S(p); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
        g.strokeStyle = 'rgba(242,181,68,0.9)'; g.lineWidth = 2.2 / z; g.setLineDash([6 / z, 5 / z]); g.stroke(); g.setLineDash([]);
        const [ex, ey] = S(pts[pts.length - 1]);
        g.fillStyle = '#f2b544'; g.beginPath(); g.arc(ex, ey, 4.5 / z + 2, 0, Math.PI * 2); g.fill();
      }
      const [hx, hy] = S([hv.fx, hv.fy]);
      g.strokeStyle = '#f2b544'; g.lineWidth = 2 / z; g.beginPath(); g.ellipse(hx, hy, 13, 7, 0, 0, Math.PI * 2); g.stroke();
    }
    mark(this.hover, 'rgba(255,255,255,0.55)', 1.5);
    mark(this.selected, '#e8b34b', 2.5);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // Эпидемия — зеленоватая дымка, революция — красноватая
    const st = this.vehicles.status;
    if (st && (st.epidemic || st.riot === 2)) { g.fillStyle = st.riot === 2 ? 'rgba(200,40,30,0.07)' : 'rgba(110,190,70,0.07)'; g.fillRect(0, 0, W, H); }
    if(fixed&&W*H<6000000){
      // Прозрачная виньетка зависит только от размера экрана.
      if(!this.bg.shade){
        const shade=this.bg.shade=document.createElement('canvas');
        shade.width=W;shade.height=H;
        const ctx=shade.getContext('2d');
        ctx.fillStyle=this.bg.vg;ctx.fillRect(0,0,W,H);
      }
      g.drawImage(this.bg.shade,0,0);
    }else{
      g.fillStyle = this.bg.vg;
      g.fillRect(0, 0, W, H);
    }
    if(this.finale){
      g.save();g.scale(dpr,dpr);
      this.finale.draw(g);
      g.restore();
    }
  }

  // Порядок отрисовки зданий. Сортировка по одному углу ошибается у соседей разного размера
  // (высокое 1×1 рядом с 2×2 «залезает» на него), поэтому для пар, чьи картинки пересекаются,
  // строим отношение «стоит позади» по участкам и делаем топологическую сортировку.
  sortBuildings() {
    const d = this.data;
    const flats = [], solid = [];
    for (const b of d.buildings.values()) {
      const flat = FLAT.has(this.types[b.type].id);
      b.depth = flat ? b.x + b.y - 0.6 : b.x + b.w - 1 + b.y + b.h - 1 + 0.5;
      (flat ? flats : solid).push(b);
    }
    flats.sort((a, c) => a.depth - c.depth);
    solid.sort((a, c) => a.depth - c.depth);
    const n = solid.length;
    const rect = solid.map((b) => {
      const spr = spriteFor(this.types[b.type], b,this.vehicles.lockdown);
      const hgt = (spr.hz || 40) + 30;
      return [(b.x - b.y - b.h) * TW / 2, (b.x + b.y) * TH / 2 - hgt, (b.x + b.w - b.y) * TW / 2, (b.x + b.w + b.y + b.h) * TH / 2];
    });
    const after = Array.from({ length: n }, () => []);
    const indeg = new Int32Array(n);
    // пары перебираем по возрастанию глубины: дальше определённого расстояния картинки уже не пересекаются
    for (let i = 0; i < n; i++) {
      const A = solid[i], ra = rect[i];
      for (let j = i + 1; j < n; j++) {
        const B = solid[j], rb = rect[j];
        if (B.depth - A.depth > 12) break;
        if (ra[2] <= rb[0] || rb[2] <= ra[0] || ra[3] <= rb[1] || rb[3] <= ra[1]) continue;
        const aBehind = A.x + A.w <= B.x || A.y + A.h <= B.y;
        const bBehind = B.x + B.w <= A.x || B.y + B.h <= A.y;
        if (aBehind && !bBehind) { after[i].push(j); indeg[j]++; }
        else if (bBehind && !aBehind) { after[j].push(i); indeg[i]++; }
      }
    }
    // Кан: из готовых к выводу берём самый дальний по глубине — порядок остаётся близким к прежнему
    const out = [], done = new Uint8Array(n);
    let next = 0;
    const ready = [];
    for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);
    while (out.length < n) {
      if (!ready.length) { while (done[next]) next++; ready.push(next); } // цикл — берём по глубине
      let k = 0;
      for (let q = 1; q < ready.length; q++) if (ready[q] < ready[k]) k = q;
      const i = ready[k]; ready.splice(k, 1);
      if (done[i]) continue;
      done[i] = 1; out.push(solid[i]);
      for (const j of after[i]) if (--indeg[j] === 0 && !done[j]) ready.push(j);
    }
    return flats.concat(out);
  }

  drawOverlay(g, vx0, vy0, vx1, vy1) {
    const d = this.data, ov = this.overlay;
    if (ov === 'none') return;
    if (ov === 'traffic') {
      for (const i of d.roadTiles || []) {
        const x = i % d.w, y = (i / d.w) | 0;
        const [tx, ty] = this.tileTop(x, y);
        if (tx < vx0 - TW || tx > vx1 + TW || ty < vy0 - TH || ty > vy1) continue;
        // расчётная загрузка из симуляции и реальные заторы машин на экране — что хуже
        const v = Math.max(d.traffic[i] / 100, this.vehicles.jamAt(i));
        g.fillStyle = trafficColor(v);
        diamond(g, tx, ty, 1, 1, 0.82);
      }
      return;
    }
    if (ov === 'zones') {
      // Функциональные зоны города по кварталам, поверх — здания по категориям
      const land = d.overlays && d.overlays.land, ds = d.ds || 8;
      if (land) for (let k = 0; k < land.length; k++) {
        const x = (k % d.dw) * ds, y = ((k / d.dw) | 0) * ds;
        g.fillStyle = LAND_COLORS[land[k]] || 'transparent';
        diamond(g, ...this.tileTop(x, y), Math.min(ds, d.w - x), Math.min(ds, d.h - y), 1);
      }
      g.globalAlpha = 0.55;
      for (const b of d.buildings.values()) {
        g.fillStyle = CATEGORY_COLORS[this.types[b.type].category] || '#fff';
        const [tx, ty] = this.tileTop(b.x, b.y);
        diamond(g, tx, ty, b.w, b.h, 1);
      }
      g.globalAlpha = 1;
      return;
    }
    const o = d.overlays;
    if (!o) return;
    const arr = o[ov];
    if (!arr) return;
    const ds = d.ds || 8;
    const bad = ov === 'crime' || ov === 'pollution' || ov === 'noise';
    for (let k = 0; k < arr.length; k++) {
      const pop = o.population[k];
      if (pop === 0 && ov !== 'pollution' && ov !== 'noise') continue;
      const v = arr[k];
      if (bad && v < 0.02) continue;
      const x = (k % d.dw) * ds, y = ((k / d.dw) | 0) * ds;
      const w = Math.min(ds, d.w - x), h = Math.min(ds, d.h - y);
      const [tx, ty] = this.tileTop(x, y);
      g.fillStyle = bad ? `rgba(224,97,77,${Math.min(0.65, v * 0.9)})` : coverageColor(v);
      diamond(g, tx, ty, w, h, 1);
    }
  }
}

function blit(g, spr, tx, ty) {
  g.drawImage(spr.img, tx - spr.ox, ty - spr.oy, spr.width, spr.height);
}

function diamond(g, tx, ty, w, h, shrink) {
  const hw = TW / 2, hh = TH / 2;
  const s = (1 - shrink) / 2;
  const P = (x, y) => [tx + (x - y) * hw, ty + (x + y) * hh];
  const a = P(s * w, s * h), b = P(w - s * w, s * h), c = P(w - s * w, h - s * h), e = P(s * w, h - s * h);
  g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(e[0], e[1]); g.closePath(); g.fill();
}

export function trafficColor(v) {
  if (v < 0.5) return 'rgba(92,197,173,0.75)';
  if (v < 1.0) return 'rgba(232,179,75,0.85)';
  if (v < 1.6) return 'rgba(236,128,60,0.9)';
  return 'rgba(214,64,52,0.95)';
}

export function coverageColor(v) {
  if (v >= 0.85) return 'rgba(92,197,173,0.45)';
  if (v >= 0.5) return 'rgba(232,179,75,0.45)';
  if (v > 0.05) return 'rgba(236,128,60,0.45)';
  return 'rgba(214,64,52,0.5)';
}

export { CATEGORY_COLORS };

// Для привязки размеров рендера спрайтов
export const SPRITE_RES = RES;
