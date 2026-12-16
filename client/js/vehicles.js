// Транспорт и люди на улицах. У каждого — своя цель и маршрут по дорогам:
//  • жители едут или идут из дома на работу, в магазин, школу, на досуг; машины паркуются у цели
//    (на парковке носом внутрь, у обочины широкой дороги) и потом возвращаются домой;
//  • грузовики везут товар с производства в торговлю, мусоровозы объезжают дома и возвращаются в депо;
//  • строительные бригады приезжают на участок: здание начинают возводить, когда бригада на месте,
//    дорога появляется клетка за клеткой там, где проходит бригада;
//  • мелкие происшествия (пожар, бандиты, вызов скорой, набег) — на них выезжают ближайшие службы.
// Вид транспорта зависит от эпохи города и не меняется в пути.

import { TW, TH, vehicleSprite, buildingSprite, isPersonKind } from './sprites.js';
import { PublicTransport, railAt } from './transit.js';

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
// Виды дорожных клеток (как на сервере): магистраль и развязки — 1…4, кольцо — 5
const HWK = (k) => k >= 1 && k <= 4;
const RING = 5;
const HEAVY = /semi|truck|flatbed|garbage|dump|army|bus/;
const SPEED = {
  bus:1.55,
  walker: 0.55, porter: 0.5, worker: 0.6, bandit: 0.6, guard: 0.75, soldier: 0.75, medic: 0.8,
  cart: 0.8, garbage_cart: 0.7, builder_cart: 0.75, fire_cart: 0.9, ambulance_cart: 0.9,
  early_car: 1.3, garbage_early: 1.1, flatbed: 1.1, fire_early: 1.4, ambulance_early: 1.4, police_early: 1.5, army_early: 1.2,
  car80: 1.8, garbage: 1.4, truck: 1.4, dump_truck: 1.4, fire_truck: 1.8, ambulance: 1.9, police80: 2.1, army_truck: 1.5,
  modern_car: 2.1, garbage_modern: 1.5, semi: 1.5, dump_modern: 1.5, fire_modern: 2.0, ambulance_modern: 2.1, police_modern: 2.3,
};
const NATIVE_ROAD = { cart: 2, early_car: 3, car80: 4, modern_car: 5 };
const EPOCH_KIND = (e, list) => list[Math.max(0, Math.min(4, e | 0))];
const GARBAGE = [null, 'garbage_cart', 'garbage_early', 'garbage', 'garbage_modern'];
const FREIGHT = ['porter', 'cart', 'flatbed', 'truck', 'semi'];
const CREW = ['worker', 'builder_cart', 'flatbed', 'dump_truck', 'dump_modern'];
const RESPONDER = {
  fire: { cat: 'FIRE', kinds: [null, 'fire_cart', 'fire_early', 'fire_truck', 'fire_modern'] },
  crime: { cat: 'POLICE', kinds: ['guard', 'guard', 'police_early', 'police80', 'police_modern'] },
  medical: { cat: 'HEALTH', kinds: ['medic', 'ambulance_cart', 'ambulance_early', 'ambulance', 'ambulance_modern'] },
  raid: { cat: 'MILITARY', kinds: ['soldier', 'soldier', 'army_early', 'army_truck', 'army_truck'] },
  riot: { cat: 'MILITARY', kinds: ['soldier', 'soldier', 'army_early', 'army_truck', 'army_truck'], also: { cat: 'POLICE', kinds: ['guard', 'guard', 'police_early', 'police80', 'police_modern'] } },
  accident: { cat: 'POLICE', kinds: [null, null, 'police_early', 'police80', 'police_modern'], also: { cat: 'HEALTH', kinds: [null, null, 'ambulance_early', 'ambulance', 'ambulance_modern'] } },
};
const TITLES = { fire: 'Пожар', crime: 'Бандиты', medical: 'Вызов врача', raid: 'Набег', riot: 'Беспорядки', sick: 'Эпидемия', accident: 'ДТП' };
const CAR_KINDS = [null, null, 'early_car', 'car80', 'modern_car'];
const KIND_NAMES = {
  walker: 'Горожанин', worker: 'Строитель', bandit: 'Бандит', guard: 'Стражник', soldier: 'Солдат', porter: 'Носильщик', medic: 'Лекарь', rioter: 'Бунтующий',
  cart: 'Телега', garbage_cart: 'Мусорная телега', builder_cart: 'Повозка строителей', fire_cart: 'Пожарная повозка', ambulance_cart: 'Санитарная повозка',
  early_car: 'Автомобиль', garbage_early: 'Мусоровоз', flatbed: 'Грузовик', fire_early: 'Пожарная машина', ambulance_early: 'Скорая', police_early: 'Полиция', army_early: 'Армейский грузовик',
  car80: 'Автомобиль', garbage: 'Мусоровоз', truck: 'Фургон', dump_truck: 'Самосвал', fire_truck: 'Пожарная машина', ambulance: 'Скорая', police80: 'Полиция', army_truck: 'Армейский грузовик',
  modern_car: 'Автомобиль', garbage_modern: 'Мусоровоз', semi: 'Фура', dump_modern: 'Самосвал', fire_modern: 'Пожарная машина', ambulance_modern: 'Скорая', police_modern: 'Полиция',
};
const WHY = { WORK: 'на работу', COMMERCE: 'в магазин', LEISURE: 'отдохнуть', EDUCATION: 'на учёбу' };
const SERVICE = { FIRE: 'пожарные', POLICE: 'стража / полиция', HEALTH: 'врачи', MILITARY: 'армия' };
// Эпоха, к которой относится обычный транспорт: устаревший (на две эпохи и старше) не выезжает
const KIND_EPOCH = { cart: 1, early_car: 2, car80: 3, modern_car: 4 };
const SLOTS = [-0.3, 0, 0.3];
const MAX_PARKED = 420;
const OPEN_LOTS = new Set(['car_park', 'parking_lot']);
const WORK_CATS = new Set(['INDUSTRY', 'COMMERCE', 'ADMIN', 'FINANCE', 'HEALTH', 'EDUCATION', 'FOOD', 'POLICE', 'FIRE', 'MILITARY', 'LEISURE', 'SANITATION','AIRPORT','RAIL','BUS']);

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const isCar = (k) => k === 'early_car' || k === 'car80' || k === 'modern_car';

export class Vehicles {
  constructor(map) {
    this.map = map; this.seed = 12345; this.time = 0;
    this.reset();
  }
  // mulberry32: целочисленная арифметика без потери точности
  rnd() {
    let t = (this.seed = (this.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  reset() {
    this.transit=new PublicTransport(this);
    this.jams=new Map();this.grid=new Map();this.ends=null;this.want=null;
    this.list = []; this.parked = []; this.fx = []; this.slots = new Map();
    this.jobs = new Map(); this.incidents = []; this.depotBusy = new Map();
    this.acc = new Map(); this.cats = null; this.nextIncident = 0; this.resv = new Map();
  }
  retarget() { this.want = this.target(); }
  // Состояние города из симуляции: эпидемия, бунт (1) или революция (2)
  cityStatus(m) {
    if (!m) return;
    const before = this.status || {};
    this.status = { epidemic: m.epidemic > 0, riot: m.riot | 0 };
    if (before.riot && !this.status.riot) for (const inc of this.incidents) if (inc.type === 'riot') inc.power = 0;
    if (before.epidemic && !this.status.epidemic) for (const inc of this.incidents) if (inc.type === 'sick') inc.power = Math.min(inc.power, 0.2);
  }
  roadsChanged() { this.acc.clear(); this.ends = null; }
  buildingsChanged() { this.cats = null; this.acc.clear(); }

  target() {
    const d = this.map.data;
    if (!d || !d.roadTiles || d.roadTiles.length === 0) return 0;
    let load = 0;
    for (const i of d.roadTiles) load += Math.min(2.5, d.traffic[i] / 100);
    return Math.min(380, Math.round(d.roadTiles.length * 0.05 + load * 1.4));
  }

  // ------------------------------------------------------------------ здания и доступ к дорогам
  type(b) { return this.map.types[b.type]; }
  byCat(cat) {
    if (!this.cats) {
      this.cats = new Map();
      for (const b of this.map.data.buildings.values()) {
        if (b.state === 0) continue;
        const c = this.type(b).category;
        if (!this.cats.has(c)) this.cats.set(c, []);
        this.cats.get(c).push(b);
      }
    }
    return this.cats.get(cat) || [];
  }
  // Клетка дороги у здания и направление от дороги к зданию
  access(b) {
    let a = this.acc.get(b.id);
    if (a !== undefined) return a;
    const d = this.map.data;
    a = null;
    for (let y = b.y - 1; y <= b.y + b.h && !a; y++) for (let x = b.x - 1; x <= b.x + b.w; x++) {
      if (x < 0 || y < 0 || x >= d.w || y >= d.h) continue;
      const inside = x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
      const corner = (x < b.x || x >= b.x + b.w) && (y < b.y || y >= b.y + b.h);
      if (inside || corner || d.road[y * d.w + x] === 0 || this.map.hw(y * d.w + x)) continue;
      a = { road: y * d.w + x, side: x < b.x ? 0 : x >= b.x + b.w ? 2 : y < b.y ? 1 : 3 };
      break;
    }
    this.acc.set(b.id, a);
    return a;
  }
  buildingNear(tile, test) {
    const d = this.map.data;
    if (this.map.hw(tile)) return null; // с магистрали к зданиям не подъехать
    const x = tile % d.w, y = (tile / d.w) | 0;
    for (let k = 0; k < 4; k++) {
      const xx = x + DX[k], yy = y + DY[k];
      if (xx < 0 || yy < 0 || xx >= d.w || yy >= d.h) continue;
      const id = d.at[yy * d.w + xx];
      if (id < 0) continue;
      const b = d.buildings.get(id);
      if (b && b.state !== 0 && (!test || test(b))) return [b, k];
    }
    return null;
  }

  // ------------------------------------------------------------------ поиск пути (BFS по дорогам)
  search(start, goal, maxN = 6000, minDist = 0, foot = false) {
    const d = this.map.data, n = d.w * d.h;
    if (!this.mark || this.mark.length !== n) { this.mark = new Int32Array(n); this.prev = new Int32Array(n); this.dist = new Int32Array(n); this.q = new Int32Array(n); this.stamp = 0; }
    const st = ++this.stamp, mark = this.mark, prev = this.prev, dist = this.dist, q = this.q;
    mark[start] = st; prev[start] = -1; dist[start] = 0; q[0] = start;
    let h = 0, t = 1;
    while (h < t && t < maxN) {
      const u = q[h++];
      if (dist[u] >= minDist && goal(u)) return u;
      const x = u % d.w, y = (u / d.w) | 0;
      for (let k = 0; k < 4; k++) {
        const xx = x + DX[k], yy = y + DY[k];
        if (xx < 0 || yy < 0 || xx >= d.w || yy >= d.h) continue;
        const v = yy * d.w + xx;
        if (d.road[v] === 0 || mark[v] === st || !this.map.linked(u, k)) continue;
        if (foot && this.map.hw(v)) continue; // пешком по магистрали не ходят
        mark[v] = st; prev[v] = u; dist[v] = dist[u] + 1; q[t++] = v;
      }
    }
    return -1;
  }
  pathTo(goal) { const p = []; for (let u = goal; this.prev[u] !== -1; u = this.prev[u]) p.push(u); return p.reverse(); }
  // Для конкретной поездки выбираем путь по времени, включая очереди на улицах.
  route(a,b,maxN=9000,avoid=-1){
    if(a===b)return [];
    const d=this.map.data,w=d.w,n=w*d.h;
    if(!d.road[a]||!d.road[b])return null;
    if(this.cost?.length!==n){
      this.cost=new Float64Array(n);this.cameFrom=new Int32Array(n);
    }
    const cost=this.cost,prev=this.cameFrom,heap=[[a,0]];
    const bx=b%w,by=Math.floor(b/w);
    cost.fill(Infinity);cost[a]=0;
    while(heap.length&&maxN-->0){
      const u=heap[0][0],last=heap.pop();
      if(heap.length){
        let pos=0;
        while(2*pos+1<heap.length){
          let k=2*pos+1;
          if(k+1<heap.length&&heap[k+1][1]<heap[k][1])k++;
          if(heap[k][1]>=last[1])break;
          heap[pos]=heap[k];pos=k;
        }
        heap[pos]=last;
      }
      if(u===b){
        const path=[];
        for(let v=b;v!==a;v=prev[v])path.push(v);
        return path.reverse();
      }
      if(cost[u]<0)continue;
      const base=cost[u];cost[u]=-1;
      for(let k=0;k<4;k++){
        if(!this.map.linked(u,k))continue;
        const v=u+DX[k]+w*DY[k];
        if(v===avoid||cost[v]<0)continue;
        const traffic=Math.max(d.traffic[v]/100,this.jamAt(v));
        const next=base+(HWK(d.kind[v])?.56:d.kind[v]===6?.84:d.road[v]<3?1.37:1)*(1+traffic*traffic*1.35)
          +(this.transit.crossing(v)?3:0);
        if(next>=cost[v])continue;
        prev[v]=u;cost[v]=next;
        const priority=next+.55*(Math.abs(v%w-bx)+Math.abs(Math.floor(v/w)-by));
        let pos=heap.length;
        while(pos>0&&heap[(pos-1)>>1][1]>priority){
          heap[pos]=heap[(pos-1)>>1];pos=(pos-1)>>1;
        }
        heap[pos]=[v,priority];
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ движение
  // Прямой участок: дорога только с двух противоположных сторон
  straight(i) {
    const L = (k) => this.map.linked(i, k);
    const ex = L(0), wx = L(2), sy = L(1), ny = L(3);
    return (ex && wx && !sy && !ny) || (sy && ny && !ex && !wx);
  }
  // Можно ли встать у обочины: прямой участок улицы (не мост, не магистраль, не кольцо)
  curbable(i) {
    const d = this.map.data;
    return d.road[i] >= 3 && d.kind[i] === 0 && d.terrain[i] !== 1 && !railAt(d,i) && this.straight(i);
  }
  // Есть ли у обочины на клетке tile машина со стороны движения dir
  curbCar(tile, dir, v) { const p = this.slots.get('c' + tile + ':' + dir); return p && p !== v ? p : null; }

  lane(v, tile = v.tile, dir = v.dir) {
    const d = this.map.data;
    const level = d.road[tile] || 1;
    // магистраль: грузовики — в правой полосе, легковые — в левой
    if (HWK(d.kind[tile])) return HEAVY.test(v.kind) ? 0.268 : 0.137;
    if (isPersonKind(v.kind)) {
      if(d.terrain[tile]===1)return level>=4?.158:level===3?.112:.068;
      return (level >= 4 ? 0.31 : level === 3 ? 0.27 : 0.12)+((v.color%3)-1)*.025;
    }
    // у обочины стоит машина — объехать её ближе к осевой
    if (level >= 3 && this.slots.size && this.curbCar(tile, dir, v)) return level >= 4 ? 0.03 : 0.0;
    return level >= 4 ? 0.085 : level === 3 ? 0.09 : 0.08;
  }
  // Внутри клетки: въезд со своей полосы, поворот по дуге Безье, выезд на свою полосу
  drivePos(v, t = v.t) {
    const d = this.map.data;
    const cx = v.tile % d.w + 0.5, cy = ((v.tile / d.w) | 0) + 0.5, l = this.lane(v);
    const di = v.inDir ?? v.dir, dout = v.dir;
    const li = v.laneIn ?? l; // полоса на въезде — как на выезде из прошлой клетки (плавный объезд)
    const ex = cx - DX[di] * 0.5 - DY[di] * li, ey = cy - DY[di] * 0.5 + DX[di] * li;
    const xx = cx + DX[dout] * 0.5 - DY[dout] * l, xy = cy + DY[dout] * 0.5 + DX[dout] * l;
    if (d.kind[v.tile] === RING && !isPersonKind(v.kind)) {
      // Кольцо: въезд, движение против часовой стрелки вокруг островка (островок слева), выезд
      const R = 0.3;
      const ai = Math.atan2(-DY[di] + DX[di] * 0.7, -DX[di] - DY[di] * 0.7);
      const ao = Math.atan2(DY[dout] + DX[dout] * 0.7, DX[dout] - DY[dout] * 0.7);
      let span = ai - ao;
      span = ((span % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (span < 0.3) span += Math.PI * 2;
      if (t < 0.2) { const k = t / 0.2; return [ex + (cx + Math.cos(ai) * R - ex) * k, ey + (cy + Math.sin(ai) * R - ey) * k]; }
      if (t > 0.8) { const k = (t - 0.8) / 0.2; const bx = cx + Math.cos(ao) * R, by = cy + Math.sin(ao) * R; return [bx + (xx - bx) * k, by + (xy - by) * k]; }
      const a = ai - span * (t - 0.2) / 0.6;
      return [cx + Math.cos(a) * R, cy + Math.sin(a) * R];
    }
    if (di === dout) {
      // прямо: смена полосы (объезд) плавно в первой трети клетки
      const k = Math.min(1, t / 0.35), ln = li + (l - li) * (k * k * (3 - 2 * k));
      return [cx + DX[di] * (t - 0.5) - DY[di] * ln, cy + DY[di] * (t - 0.5) + DX[di] * ln];
    }
    let kx, ky;
    if ((di + 2) % 4 === dout) { kx = cx + DX[di] * 0.3; ky = cy + DY[di] * 0.3; }
    else { kx = cx - DY[di] * l - DY[dout] * l; ky = cy + DX[di] * l + DX[dout] * l; }
    const u = 1 - t;
    return [u * u * ex + 2 * u * t * kx + t * t * xx, u * u * ey + 2 * u * t * ky + t * t * xy];
  }
  faceDir(v) {
    if (v.face !== undefined && this.map.data.kind[v.tile] === RING) return v.face;
    return v.t < 0.5 && v.inDir !== undefined ? v.inDir : v.dir;
  }
  dirTo(a, b) {
    const w = this.map.data.w, dx = (b % w) - (a % w), dy = ((b / w) | 0) - ((a / w) | 0);
    return dx === 1 && dy === 0 ? 0 : dy === 1 && dx === 0 ? 1 : dx === -1 && dy === 0 ? 2 : dy === -1 && dx === 0 ? 3 : -1;
  }

  make(kind, tile, role) {
    return { kind, tile, dir: 0, inDir: 0, t: 0.5, a: 0, mode: 'drive', role, route: [], goal: null, color: (this.rnd() * 8) | 0, x: 0, y: 0, fx: 0, fy: 0, depth: 0, born: this.time };
  }
  // Отправить в путь по маршруту route (клетки после текущей); goal — что делать по прибытии
  launch(v, route, goal) {
    v.route = route; v.goal = goal; v.laneIn = undefined;
    v.dir = route.length ? this.dirTo(v.tile, route[0]) : v.dir;
    if (v.dir < 0) v.dir = 0;
    v.inDir = v.dir;
  }
  // Пешеход выходит через дверь, служебный транспорт трогается у тротуара.
  emerge(v, side) {
    const d = this.map.data;
    const [ex, ey] = this.drivePos(v, 0.5);
    const foot=isPersonKind(v.kind),off=foot?.51:.28;
    v.fx = v.tile % d.w + 0.5 + DX[side] * off; v.fy = ((v.tile / d.w) | 0) + 0.5 + DY[side] * off;
    v.fadeIn = true; v.a = 0.05; v.pendingDir = v.dir;
    this.go(v, [{ x: ex, y: ey, dir: foot?(side+2)%4:v.dir, dur: foot?Math.max(.5,Math.hypot(ex-v.fx,ey-v.fy)/.52):1.25 }], 'drive');
    this.place(v);
  }
  go(v, path, after) { v.path = path; v.seg = 0; v.st = 0; v.sx = v.fx; v.sy = v.fy; v.after = after; v.mode = 'path'; }
  enter(v, side) {
    if(isCar(v.kind)){this.findParking(v);return;}
    if(!isPersonKind(v.kind)){v.fadeOut=true;this.curb(v,side,'gone');return;}
    const d = this.map.data;
    const nx = v.tile % d.w, ny = (v.tile / d.w) | 0;
    v.fadeOut = true;
    const [px, py] = this.drivePos(v, 0.5);
    this.go(v, [{ x: px, y: py, dir: v.dir, dur: 0.5 }, { x: nx + 0.5 + DX[side] * 0.6, y: ny + 0.5 + DY[side] * 0.6, dir: side, dur: isPersonKind(v.kind) ? 1.2 : 1.0 }], 'gone');
  }
  // Встать у обочины со стороны side (к зданию) и ждать
  curb(v, side, after) {
    const d = this.map.data;
    const nx = v.tile % d.w + 0.5, ny = ((v.tile / d.w) | 0) + 0.5;
    const off = isPersonKind(v.kind) ? 0.36 : 0.3; // к самому краю, чтобы не перекрывать полосу
    const along = (side + 1) % 4;
    const face = v.dir % 2 === side % 2 ? along : v.dir;
    this.go(v, [{ x: nx + DX[side] * off, y: ny + DY[side] * off, dir: face, dur: 0.9 }], after);
  }

  // ------------------------------------------------------------------ поездки жителей
  pickKind() {
    const e = this.map.data.epoch | 0;
    // в эпидемию на улицах меньше пешеходов: люди сидят по домам
    const r = this.status && this.status.epidemic ? 0.25 + this.rnd() * 0.75 : this.rnd();
    if (e === 0) return 'walker';
    if (e === 1) return r < 0.6 ? 'walker' : 'cart';
    if (e === 2) return r < 0.4 ? 'walker' : r < 0.5 ? 'cart' : 'early_car';
    if (e === 3) return r < 0.3 ? 'walker' : r < 0.36 ? 'early_car' : 'car80';
    return r < 0.3 ? 'walker' : r < 0.42 ? 'car80' : 'modern_car';
  }
  spawnTrip() {
    const d = this.map.data;
    // Выезд одной из давно стоящих машин — домой
    if (this.parked.length && this.rnd() < 0.5) {
      for (let k = 0; k < 3; k++) {
        const p = this.parked[(this.rnd() * this.parked.length) | 0];
        if (!p.atHome && p.mode === 'parked' && !p.dying && p.until < this.time && this.unpark(p)) return true;
      }
    }
    const homes = this.byCat('HOUSING');
    if (!homes.length) return false;
    const home = homes[(this.rnd() * homes.length) | 0];
    const ha = this.access(home);
    if (!ha) return false;
    const kind = this.pickKind();
    const walker = isPersonKind(kind);
    // Для поездки нужна реальная свободная машина. Пока она стоит, её место занято.
    let car;
    if(isCar(kind)){
      car=this.homeCar(home,ha.road,kind);
      if(!car)return false;
    }
    // Поездка в соседний город по магистрали
    if (isCar(kind) && this.rnd() < 0.08) {
      const ends = this.hwEnds();
      if (ends.length) {
        const end = ends[(this.rnd() * ends.length) | 0];
        const r = this.route(car.road, end.tile, 20000);
        if (r && r.length > 4) {
          return this.pullOut(car,r,{type:'leave'});
        }
      }
    }
    // Цель: работа, магазин, досуг или школа — среди зданий вдоль дорог в пределах досягаемости
    const r = this.rnd();
    const want = r < 0.5 ? WORK_CATS : r < 0.75 ? new Set(['COMMERCE']) : r < 0.9 ? new Set(['LEISURE']) : new Set(['EDUCATION']);
    const why = r < 0.5 ? WHY.WORK : r < 0.75 ? WHY.COMMERCE : r < 0.9 ? WHY.LEISURE : WHY.EDUCATION;
    const minD = walker ? 3 : 6, maxN = walker ? 500 : 4000;
    const skip = this.rnd() * 0.85;
    let seen = 0;
    const goalTile = this.search(ha.road, (u) => {
      const f = this.buildingNear(u, (b) => b.id !== home.id && want.has(this.type(b).category));
      if (!f) return false;
      return ++seen > 1 && this.rnd() > skip; // не всегда ближайшее
    }, maxN, minD, walker);
    if (goalTile < 0) return false;
    const [dest, side] = this.buildingNear(goalTile, (b) => b.id !== home.id && want.has(this.type(b).category));
    if(car){
      const path=this.route(car.road,goalTile);
      if(!path?.length)return false;
      car.why=why;
      return this.pullOut(car,path,{type:'visit',b:dest.id,side,home:home.id});
    }
    const v = this.make(kind, ha.road, 'trip');
    const path=this.pathTo(goalTile);
    const reroute=!walker&&path.some(i=>d.traffic[i]>72||this.jamAt(i)>.65);
    this.launch(v,reroute?this.route(ha.road,goalTile)||path:path,{type:'visit', b:dest.id,side,home:home.id});
    v.why = why;
    if (!walker) { const [lx, ly] = this.drivePos(v, 0.5); if (this.busyAt(lx, ly, 0.35)) return false; } // ворота заняты
    this.emerge(v, ha.side);
    this.list.push(v);
    return true;
  }

  // ------------------------------------------------------------------ магистраль: транзит в соседние города
  // Концы магистрали у края карты: клетка и направление внутрь карты
  hwEnds() {
    if (this.ends) return this.ends;
    const d = this.map.data, ends = [];
    let len = 0;
    for (const i of d.roadTiles || []) {
      const k = d.kind[i];
      if (!HWK(k)) continue;
      len++;
      const x = i % d.w, y = (i / d.w) | 0, alongX = k === 1 || k === 3;
      if (alongX && x === 0) ends.push({ tile: i, dir: 0 });
      if (alongX && x === d.w - 1) ends.push({ tile: i, dir: 2 });
      if (!alongX && y === 0) ends.push({ tile: i, dir: 1 });
      if (!alongX && y === d.h - 1) ends.push({ tile: i, dir: 3 });
    }
    this.hwLen = len;
    return (this.ends = ends);
  }
  spawnTransit(dt) {
    const ends = this.hwEnds();
    if (ends.length < 2) return;
    const d = this.map.data, e = d.epoch | 0;
    let n = 0;
    for (const v of this.list) if (v.role === 'transit') n++;
    if (n >= Math.min(46, 6 + this.hwLen * 0.3) || this.rnd() > dt * 2.2) return;
    const from = ends[(this.rnd() * ends.length) | 0];
    const others = ends.filter((x) => x.tile !== from.tile);
    const to = others[(this.rnd() * others.length) | 0];
    const truck = this.rnd() < 0.35;
    const kind = truck ? FREIGHT[Math.max(2, e)] : (e >= 4 && this.rnd() < 0.3 ? 'car80' : CAR_KINDS[Math.max(2, e)]);
    let route = null, goal = null;
    if (!truck && this.rnd() < 0.3) {
      // проезжие заезжают в город: в магазин или на досуг, потом обратно на трассу
      const want = (b) => ['COMMERCE', 'LEISURE'].includes(this.type(b).category);
      const g = this.search(from.tile, (u) => !!this.buildingNear(u, want) && this.rnd() < 0.35, 9000, 8);
      if (g >= 0) { route = this.pathTo(g); const [dest, side] = this.buildingNear(g, want); goal = { type: 'visit', b: dest.id, side }; }
    }
    if (!route) { route = this.route(from.tile, to.tile, 20000); goal = { type: 'leave' }; }
    if (!route || !route.length) return;
    const v = this.make(kind, from.tile, 'transit');
    v.away = true; v.color = (this.rnd() * 8) | 0;
    this.launch(v, route, goal);
    v.inDir = v.dir; v.t = 0; v.a = 0.02;
    [v.fx, v.fy] = this.drivePos(v, 0);
    if (this.busyAt(v.fx, v.fy, 0.45)) return;
    this.place(v);
    this.list.push(v);
  }

  // ------------------------------------------------------------------ грузовики: производство → торговля
  spawnFreight(dt) {
    const ind = this.byCat('INDUSTRY'), shops = this.byCat('COMMERCE');
    if (!ind.length || !shops.length) return;
    const busy = this.list.reduce((n, v) => n + (v.role === 'freight'), 0);
    if (busy >= Math.min(14, 2 + ind.length / 3) || this.rnd() > dt * Math.min(1.2, 0.15 + ind.length * 0.04)) return;
    const from = ind[(this.rnd() * ind.length) | 0];
    const fa = this.access(from);
    if (!fa) return;
    const goalTile = this.search(fa.road, (u) => !!this.buildingNear(u, (b) => this.type(b).category === 'COMMERCE'), 8000, 4);
    if (goalTile < 0) return;
    const [shop, side] = this.buildingNear(goalTile, (b) => this.type(b).category === 'COMMERCE');
    const v = this.make(EPOCH_KIND(this.map.data.epoch, FREIGHT), fa.road, 'freight');
    v.color = (this.rnd() * 4) | 0;
    this.launch(v, this.pathTo(goalTile), { type: 'unload', b: shop.id, side });
    this.emerge(v, fa.side);
    this.list.push(v);
  }

  // ------------------------------------------------------------------ мусоровозы: депо → дома → депо
  spawnGarbage(dt) {
    const kind = GARBAGE[this.map.data.epoch | 0];
    if (!kind) return;
    for (const dep of this.byCat('SANITATION')) {
      if ((this.depotBusy.get(dep.id) || 0) > this.time || this.rnd() > dt * 0.4) continue;
      const da = this.access(dep);
      if (!da) continue;
      // Маршрут: три жилых дома поблизости, затем назад
      // остановки — дальше и дальше от депо, без возврата по своим следам
      const stops = [], used = new Set([da.road]);
      let at = da.road;
      for (let k = 0; k < 3; k++) {
        const g = this.search(at, (u) => !used.has(u) && !!this.buildingNear(u, (b) => this.type(b).category === 'HOUSING') && this.rnd() < 0.3, 2500, 4);
        if (g < 0) break;
        for (const t of this.pathTo(g)) used.add(t);
        stops.push(g); at = g;
      }
      if (!stops.length) continue;
      const v = this.make(kind, da.road, 'garbage');
      v.color = 0; v.stops = stops; v.depot = dep.id;
      const r = this.route(da.road, stops[0]);
      if (!r) continue;
      this.launch(v, r, { type: 'collect' });
      this.emerge(v, da.side);
      this.list.push(v);
      this.depotBusy.set(dep.id, this.time + 1e9);
    }
  }

  // ------------------------------------------------------------------ строительство
  // Здание стоит размеченным участком, пока не приехала бригада
  isPlot(id) { const j = this.jobs.get('b' + id); return !!(j && !j.arrived); }
  // Новое здание в стройке: отправить бригаду
  newBuilding(b, inProgress=false) {
    const key = 'b' + b.id;
    if (this.jobs.has(key)) return;
    const job = { key, kind: 'building', id: b.id, arrived: false, t0: this.time, workers: [] };
    this.jobs.set(key, job);
    if(inProgress){this.arrive(job,b);return;}
    const busy = [...this.jobs.values()].filter((j) => j.crew).length;
    const sa = this.access(b);
    if (!sa || busy >= 10) { this.arrive(job, b); return; }
    this.sendCrew(job, sa.road, { type: 'build', job: key, side: sa.side });
  }
  sendCrew(job, siteRoad, goal) {
    // Бригада выезжает из ближайшего здания (мастерская, контора, жильё) в нескольких кварталах
    const e = this.map.data.epoch | 0;
    const minD = e <= 1 ? 3 : 6;
    const baseTile = this.search(siteRoad, (u) => !!this.buildingNear(u, (b) => ['INDUSTRY', 'ADMIN', 'HOUSING'].includes(this.type(b).category)), 3000, minD);
    if (baseTile < 0) return false;
    const [base, side] = this.buildingNear(baseTile, (b) => ['INDUSTRY', 'ADMIN', 'HOUSING'].includes(this.type(b).category));
    const back = this.pathTo(baseTile).reverse();  // путь от базы к участку
    back.shift(); back.push(siteRoad);
    const v = this.make(EPOCH_KIND(e, CREW), baseTile, 'crew');
    v.base = base.id; v.color = 1;
    this.launch(v, back, goal);
    this.emerge(v, side);
    this.list.push(v);
    job.crew = v;
    return true;
  }
  // Бригада на месте: рабочие на участке
  arrive(job, b) {
    if (job.arrived) return;
    job.arrived = true;
    this.map.dirty = true;
    if (!b) return;
    const pts = [[b.x+b.w*.58,b.y+b.h-.09,3],[b.x+b.w-.08,b.y+b.h*.6,2]];
    if(b.w>1)pts.push([b.x+.4,b.y+b.h-.07,0]);
    for (const [x,y,dir] of pts) {
      const w = this.make('worker', -1, 'fx'); w.fx = x; w.fy = y; w.mode = 'still'; w.dir = dir; w.a = 0.05; w.fadeIn = true; w.bob = this.rnd() * 6;
      this.place(w); job.workers.push(w);
      w.depth=Math.max(w.depth,b.x+b.y+b.w+b.h-1.48);
    }
  }
  // Дорога строится по клетке: tiles — в порядке укладки, anchor — существующая дорога рядом
  newRoad(tiles, anchor, setTile) {
    const key = 'r' + tiles[0] + ':' + this.time.toFixed(2);
    const job = { key, kind: 'road', tiles, idx: 0, next: 0, arrived: false, t0: this.time, setTile, workers: [] };
    this.jobs.set(key, job);
    const roadJobs = [...this.jobs.values()].filter((j) => j.kind === 'road').length;
    if (anchor < 0 || roadJobs > 4 || !this.sendCrew(job, anchor, { type: 'pave', job: key })) job.arrived = true;
  }

  stepJobs(dt) {
    const d = this.map.data;
    for (const job of [...this.jobs.values()]) {
      const age = this.time - job.t0;
      if (job.kind === 'building') {
        const b = d.buildings.get(job.id);
        if (!b) { this.finishJob(job, false); continue; }
        if (!job.arrived && age > 14) this.arrive(job, b);
        if (b.state !== 0) this.finishJob(job, true);
        continue;
      }
      // дорога: клетка в работе (щебень и конусы), потом готовая дорога
      if (!job.arrived && age > 16) job.arrived = true;
      if (!job.arrived) continue;
      const fast = age > 25 || job.tiles.length - job.idx > 30;
      if (this.time < job.next && !fast) continue;
      if (job.idx >= job.tiles.length) { this.finishJob(job, true); continue; }
      const t = job.tiles[job.idx];
      if (job.working !== t) { job.working = t; job.setTile(t, 'work'); job.next = this.time + (job.crew ? 0.45 : 0.2); continue; }
      job.setTile(t, 'done'); job.idx++; job.working = -1; job.next = this.time + (job.crew ? 0.25 : 0.1);
      // бригада продвигается на уложенную клетку
      const v = job.crew;
      if (v && v.mode === 'work') {
        const dir = this.dirTo(v.tile, t);
        if (dir >= 0) { v.tile = t; v.dir = dir; v.inDir = dir; v.t = 0.5; const [px, py] = this.drivePos(v, 0.5); this.go(v, [{ x: px, y: py, dir, dur: 0.3 }], 'work'); }
      }
    }
  }
  finishJob(job, ok) {
    this.jobs.delete(job.key);
    for (const w of job.workers) w.dying = true;
    // Бригада, которая уже на месте, уезжает; та, что ещё в пути, доедет до участка и потом вернётся
    const v = job.crew;
    if (v && this.list.includes(v) && (v.mode === 'work' || v.after === 'work')) this.goHome(v, v.base);
    this.map.dirty = true;
    if (!ok) return;
  }
  // Вернуться к тротуару своего депо или станции.
  goHome(v, id) {
    const b = this.map.data.buildings.get(id);
    const a = b && this.access(b);
    const r = a && this.route(v.tile, a.road);
    v.fadeOut = false;
    if (!r) { v.dying = true; v.mode = 'drive'; v.route = []; return; }
    v.mode = 'drive'; v.t = 0.5; v.siren = false;
    const [px, py] = [v.fx, v.fy];
    this.launch(v, r, { type: 'enter', side: a.side });
    const [ex, ey] = this.drivePos(v, 0.5);
    v.fx = px; v.fy = py;
    this.go(v, [{ x: ex, y: ey, dir: v.dir, dur: 0.8 }], 'drive');
  }

  // ------------------------------------------------------------------ происшествия и службы
  incident(type, b, note = null) {
    if (!b || this.incidents.length >= 10 || this.incidents.some((i) => i.b === b.id)) return;
    const a = this.access(b);
    if (!a) return;
    const inc = { type, b: b.id, road: a.road, side: a.side, t0: this.time, state: 'active', fx: [], name: this.type(b).name, power: 1 };
    this.incidents.push(inc);
    const d = this.map.data;
    if (type === 'fire') inc.fx.push(this.fire(b, inc));
    if (type === 'medical') inc.fx.push(this.marker(b, 'cross'));
    if (type === 'sick') inc.fx.push(this.marker(b, 'bio'));
    if (type === 'riot') {
      inc.persistent = true;
      const n = this.status && this.status.riot === 2 ? 12 : 8;
      const x0 = a.road % d.w + 0.5, y0 = ((a.road / d.w) | 0) + 0.5;
      for (let k = 0; k < n; k++) {
        const w = this.make('rioter', a.road, 'fx');
        w.ax = x0 + (this.rnd() - 0.5) * 0.9; w.ay = y0 + (this.rnd() - 0.5) * 0.9; w.ph = this.rnd() * 6.28; w.color = (this.rnd() * 12) | 0;
        w.fx = w.ax; w.fy = w.ay; w.mode = 'still'; w.wander = true; w.dir = (this.rnd() * 4) | 0; w.a = 0.05; w.fadeIn = true; w.bob = this.rnd() * 6;
        this.place(w); inc.fx.push(w);
      }
      inc.fx.push(this.marker(b, '!'));
    }
    if (type === 'crime' || type === 'raid') {
      const n = type === 'raid' ? 4 : 2;
      for (let k = 0; k < n; k++) {
        const w = this.make('bandit', a.road, 'fx'); const x = a.road % d.w + 0.5, y = ((a.road / d.w) | 0) + 0.5;
        w.fx = x + DX[a.side] * 0.36 + DY[a.side] * (k - (n - 1) / 2) * 0.18; w.fy = y + DY[a.side] * 0.36 + DX[a.side] * (k - (n - 1) / 2) * 0.18;
        w.mode = 'still'; w.dir = (a.side + 2) % 4; w.a = 0.05; w.fadeIn = true; w.bob = k * 2; this.place(w); inc.fx.push(w);
      }
      inc.fx.push(this.marker(b, '!'));
    }
    const text = { fire: `пожар: ${inc.name}`, crime: `бандиты у здания «${inc.name}»`, medical: `вызов врача: ${inc.name}`, raid: note || `набег у здания «${inc.name}»`,
      riot: `толпа бунтующих у здания «${inc.name}»`, sick: `больные в доме «${inc.name}»` }[type];
    this.map.emit('incident', { text, x: b.x, y: b.y });
    this.dispatch(inc);
  }
  // ДТП на клетке дороги: две разбитые машины, знак аварии; едут полиция и скорая
  accident(tile, note = null) {
    const d = this.map.data;
    const e = d.epoch | 0;
    if (e < 2 || !d.road[tile] || this.incidents.length >= 10) return;
    if (this.incidents.filter((i) => i.type === 'accident').length >= 2) return;
    // разбитые машины встают на прямом участке рядом, а не посреди перекрёстка
    if (!this.straight(tile)) {
      let alt = -1;
      for (let k = 0; k < 4 && alt < 0; k++) if (this.map.linked(tile, k)) { const j = tile + DX[k] + DY[k] * d.w; if (this.straight(j)) alt = j; }
      if (alt < 0) return;
      tile = alt;
    }
    if (this.incidents.some((i) => i.road === tile)) return;
    const along = this.map.linked(tile, 0) || this.map.linked(tile, 2) ? 0 : 1;
    const kind = d.kind[tile];
    const name = HWK(kind) ? (kind > 2 ? 'Развязка магистрали' : 'Магистраль') : kind === RING ? 'Кольцевая развязка' : this.isCross(tile) ? 'Перекрёсток' : 'Улица';
    const inc = { type: 'accident', b: -1, road: tile, side: along === 0 ? 1 : 0, t0: this.time, state: 'active', fx: [], name, power: 1, note };
    const x = tile % d.w + 0.5, y = ((tile / d.w) | 0) + 0.5;
    // одна машина въехала в другую под углом
    // у края одной стороны: эту полосу объезжают по очереди, встречная свободна
    const lane = HWK(kind) ? 0.27 : 0.17;
    const cars = [
      [x - DX[along] * 0.13 - DY[along] * lane, y - DY[along] * 0.13 + DX[along] * lane, along],
      [x + DX[along] * 0.13 - DY[along] * (lane + 0.03), y + DY[along] * 0.13 + DX[along] * (lane + 0.03), (along + 1) % 4],
    ];
    for (const [fx, fy, dir] of cars) {
      const w = this.make(e >= 4 && this.rnd() < 0.4 ? 'car80' : CAR_KINDS[e], tile, 'fx');
      w.fx = fx; w.fy = fy; w.dir = dir; w.mode = 'still'; w.wreck = true; w.a = 0.05; w.fadeIn = true; w.color = (this.rnd() * 8) | 0;
      this.place(w); inc.fx.push(w);
    }
    const mk = { effect: 'marker', sym: 'warn', a: 1, x: (x - y) * TW / 2, y: (x + y) * TH / 2, h: 34, depth: x + y + 0.6 };
    inc.fx.push(mk);
    this.incidents.push(inc);
    this.map.emit('incident', { text: `ДТП: ${name.toLowerCase()}`, x: tile % d.w, y: (tile / d.w) | 0 });
    this.dispatch(inc);
  }
  dispatch(inc, R0 = null) {
    const R = R0 || RESPONDER[inc.type === 'sick' ? 'medical' : inc.type];
    if (!R0 && R.also) this.dispatch(inc, R.also);
    const kind = EPOCH_KIND(this.map.data.epoch, R.kinds);
    if (!kind) return;
    const isStation = (b) => this.type(b).category === R.cat;
    const g = this.search(inc.road, (u) => !!this.buildingNear(u, isStation), 12000);
    if (g < 0) return;
    const [st, side] = this.buildingNear(g, isStation);
    const route = this.pathTo(g).reverse();
    route.shift(); route.push(inc.road);
    const n = (inc.type === 'raid' || inc.type === 'riot') && !R0 ? 2 : 1;
    inc.resp ||= [];
    inc.stationNames ||= [];
    inc.stationNames.push([R.cat, st.id]);
    for (let k = 0; k < n; k++) {
      const v = this.make(kind, g, 'service');
      v.station = st.id; v.siren = true; v.inc = inc; v.color = 0;
      this.launch(v, route.slice(), { type: 'respond' });
      this.emerge(v, side);
      if (k) { v.path[0].dur += 1.2; }
      this.list.push(v); inc.resp.push(v);
    }
    inc.state = 'responding';
    inc.station ??= st.id;
  }
  stepIncidents(dt) {
    const d = this.map.data;
    // Новые мелкие происшествия — по показателям города
    if (this.time >= this.nextIncident) {
      this.nextIncident = this.time + 1;
      const all = [...d.buildings.values()].filter((b) => b.state !== 0);
      if (all.length > 8) {
        const o = d.overlays || {};
        let pop = 0, crime = 0;
        if (o.population) for (let k = 0; k < o.population.length; k++) { pop += o.population[k]; crime += (o.crime ? o.crime[k] : 0) * o.population[k]; }
        crime = pop ? crime / pop : 0;
        const pick = (list) => list[(this.rnd() * list.length) | 0];
        // гореть может только постройка с крышей, а не поле, сквер или стоянка
        const burnable = (b) => !['FOOD', 'PARKING', 'LEISURE'].includes(this.type(b).category) && (buildingSprite(this.type(b), b.state).hz || 0) >= 10;
        if (this.rnd() < 0.01 + all.length * 0.00006) { const b = pick(all); if (burnable(b)) this.incident('fire', b); }
        if (this.rnd() < (0.008 + crime * 0.5) * Math.min(1, pop / 150)) this.incident('crime', pick(all.filter((b) => this.type(b).category !== 'POLICE')));
        const homes = this.byCat('HOUSING');
        const st = this.status || {};
        if (homes.length && this.rnd() < Math.min(0.05, 0.006 + pop * 0.000004)) this.incident('medical', pick(homes));
        // ДТП: чаще в пробках и там, где лихачат (преступность)
        if ((d.epoch | 0) >= 2) {
          let jammed = null, jamN = 0;
          for (const [i, j] of this.jams || []) if (j > 0.8) { jamN++; if (this.rnd() < 1 / jamN) jammed = i; }
          const p = 0.002 + crime * 0.04 + Math.min(1, jamN / 10) * 0.012;
          if (this.rnd() < p) {
            let tile = jammed;
            if (tile === null) { const movers = this.list.filter((v) => v.mode === 'drive' && !isPersonKind(v.kind) && !v.siren); if (movers.length) tile = pick(movers).tile; }
            if (tile !== null) this.accident(tile);
          }
        }
        // Эпидемия: больные по всему городу, скорая не успевает
        if (st.epidemic && homes.length && this.incidents.filter((i) => i.type === 'sick').length < 4 && this.rnd() < 0.35) this.incident('sick', pick(homes));
        // Бунт / революция: толпы у администрации, торговли и банков, поджоги
        if (st.riot) {
          const targets = all.filter((b) => ['ADMIN', 'COMMERCE', 'FINANCE'].includes(this.type(b).category));
          const crowds = this.incidents.filter((i) => i.type === 'riot').length;
          if (targets.length && crowds < (st.riot === 2 ? 4 : 2) && this.rnd() < 0.5) this.incident('riot', pick(targets));
          if (crowds && this.rnd() < (st.riot === 2 ? 0.15 : 0.06)) { const b = pick(targets.length ? targets : all); if (burnable(b)) this.incident('fire', b); }
        }
      }
    }
    for (const inc of [...this.incidents]) {
      const age = this.time - inc.t0;
      const working = inc.resp && inc.resp.some((v) => v.mode === 'work');
      if (inc.persistent) {
        if (working && (inc.thin = (inc.thin || 0) + dt) > 3) { inc.thin = 0; const r = inc.fx.find((f) => f.kind === 'rioter' && !f.dying); if (r && inc.fx.filter((f) => f.kind === 'rioter' && !f.dying).length > 3) r.dying = true; }
        if (inc.power > 0) continue;
      } else if (working) inc.power -= dt / (inc.type === 'accident' ? 7 : 4);
      else if (!inc.resp || !inc.resp.length || inc.resp.every((v) => !this.list.includes(v))) { if (age > 12) inc.power -= dt / 3; }
      if (inc.power > 0 && age < 45) continue;
      // Разрешено: эффекты гаснут, службы возвращаются на станцию
      for (const f of inc.fx) f.dying = true;
      for (const v of inc.resp || []) if (this.list.includes(v)) this.goHome(v, v.station);
      if (inc.type === 'riot') for (const f of inc.fx) f.wander = false;
      this.incidents.splice(this.incidents.indexOf(inc), 1);
      const solved = working || (inc.resp && inc.resp.length);
      const text = {
        fire: solved ? `пожарные потушили: ${inc.name}` : `пожар догорел сам: ${inc.name}`,
        crime: solved ? ((this.map.data.epoch | 0) >= 2 ? 'полиция задержала бандитов' : 'стража задержала бандитов') : 'бандиты скрылись',
        medical: solved ? `врач помог больному: ${inc.name}` : `больной поправился сам: ${inc.name}`,
        raid: solved ? 'набег отбит' : 'нападавшие ушли',
        riot: `толпа у здания «${inc.name}» разошлась`,
        sick: solved ? `врачи забрали больных: ${inc.name}` : `больные в доме «${inc.name}» выздоровели`,
        accident: solved ? 'ДТП разобрали: полиция и скорая уехали, движение восстановлено' : 'разбитые машины убрали с дороги',
      }[inc.type];
      this.map.emit('incident', { text, x: 0, y: 0, done: true });
    }
  }
  // События сервера с координатами (пожар, набег) — показать на карте
  serverEvent(e) {
    const d = this.map.data;
    if (e.type === 'accident' && e.x >= 0 && e.y >= 0 && e.x < d.w && e.y < d.h) { this.accident(e.y * d.w + e.x, e.text); return; }
    if (e.type !== 'fire' && e.type !== 'raid') return;
    if (e.x === undefined || e.y === undefined || e.x < 0 || e.y < 0 || e.x >= d.w || e.y >= d.h) return;
    let id = d.at[e.y * d.w + e.x];
    if (id < 0 && e.type === 'raid') { const near = [...d.buildings.values()].find((b) => Math.abs(b.x - e.x) + Math.abs(b.y - e.y) < 6); id = near ? near.id : -1; }
    const b = d.buildings.get(id);
    if (b && (e.type !== 'fire' || !['FOOD', 'PARKING', 'LEISURE'].includes(this.type(b).category))) this.incident(e.type, b, e.type === 'raid' ? e.text : null);
  }
  // Огонь над зданием
  fire(b, inc) {
    const f = { effect: 'fire', inc, b: b.id, a: 1, x: 0, y: 0, depth: 0 };
    const t = this.type(b);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    f.x = (cx - cy) * TW / 2; f.y = (cx + cy) * TH / 2;
    const spr = buildingSprite(t, b.state);
    f.h = (spr.hz || 24) + 2; // пламя — на крыше, по настоящей высоте здания
    f.depth = b.x + b.w + b.y + b.h - 1.4;
    return f;
  }
  marker(b, sym) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    return { effect: 'marker', sym, a: 1, x: (cx - cy) * TW / 2, y: (cx + cy) * TH / 2, h: 40 + 12 * (b.w + b.h), depth: b.x + b.w + b.y + b.h + 0.5 };
  }

  // Что происходит на клетке (для подсказки и инспектора): заголовок и строки
  infoAt(x, y) {
    const d = this.map.data;
    if (!d) return null;
    const bName = (id) => { const b = d.buildings.get(id); return b ? this.type(b).name : '—'; };
    for (const inc of this.incidents) {
      const b = d.buildings.get(inc.b);
      const rx = inc.road % d.w, ry = (inc.road / d.w) | 0;
      const inside = b && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
      if (!inside && Math.abs(rx - x) + Math.abs(ry - y) > 1) continue;
      const age = Math.round(this.time - inc.t0);
      const lines = [];
      const what = {
        fire: 'Горит здание. Пожар распространяется, пока не приедут пожарные.',
        crime: 'Бандиты грабят прохожих и лавки. Нужна стража или полиция.',
        medical: 'Жителю плохо, вызвали врача.',
        sick: 'Эпидемия: в доме больные, болезнь передаётся соседям. Без врачей люди умирают.',
        accident: 'Столкнулись машины, полоса перекрыта. Полиция оформляет аварию, скорая помогает пострадавшим.',
        raid: 'Нападение чужаков на окраину города.',
        riot: this.status && this.status.riot === 2 ? 'Революция: горожане свергают власть, жгут здания и грабят магазины.' : 'Бунт недовольных: толпа громит улицу, требует перемен.',
      }[inc.type];
      lines.push(what, `Длится ${age} с`);
      const resp = (inc.resp || []).filter((v) => this.list.includes(v));
      if (resp.length) {
        for (const [cat, id] of inc.stationNames || []) {
          const vs = resp.filter((v) => v.station === id);
          if (!vs.length) continue;
          const on = vs.some((v) => v.mode === 'work');
          lines.push(`${SERVICE[cat] || 'служба'} из «${bName(id)}»: ${on ? 'на месте, работают' : `в пути, ~${Math.max(1, vs[0].route.length)} кв.`}`);
        }
        if (inc.type === 'riot') lines.push(`В толпе: ${inc.fx.filter((f) => f.kind === 'rioter' && !f.dying).length} чел.`);
        else if (!inc.persistent) lines.push(`Осталось: ${Math.round(Math.max(0, inc.power) * 100)}%`);
      } else {
        const R = RESPONDER[inc.type === 'sick' ? 'medical' : inc.type];
        lines.push(R && EPOCH_KIND(d.epoch, R.kinds) ? `Нет доступной службы (${SERVICE[R.cat]}): до неё не доехать или её нет` : 'Служб в эту эпоху ещё нет — справятся сами');
      }
      if (inc.note) lines.push(inc.note.replace(/^.*? — /, ''));
      return { title: inc.type === 'accident' ? `ДТП: ${inc.name.toLowerCase()}` : `${TITLES[inc.type]}: «${inc.name}»`, lines, kind: inc.type };
    }
    for (const job of this.jobs.values()) {
      if (job.kind === 'building') {
        const b = d.buildings.get(job.id);
        if (!b || x < b.x || x >= b.x + b.w || y < b.y || y >= b.y + b.h) continue;
        return { title: `Стройка: «${this.type(b).name}»`, lines: [job.arrived ? 'Бригада на месте, идёт строительство' : job.crew ? `Бригада в пути, ~${Math.max(1, job.crew.route.length)} кв.` : 'Ждёт бригаду'], kind: 'build' };
      }
      if (job.tiles.includes(y * d.w + x)) return { title: 'Строится дорога', lines: [`Уложено ${job.idx} из ${job.tiles.length} клеток`, job.crew ? (job.arrived ? 'Бригада укладывает покрытие' : 'Бригада едет к началу трассы') : 'Укладывают дорожники'], kind: 'build' };
    }
    const jam = this.jamAt(y * d.w + x);
    if (jam > 0.8) return { title: 'Пробка', lines: ['Машины стоят: узкое место, перекрёсток или машины у обочины. Город построит парковки и дублёры.'], kind: 'jam' };
    return null;
  }

  // ------------------------------------------------------------------ кто это и куда он едет
  // Ближайший к точке мира (в пикселях) человек или машина
  vehicleAt(wx, wy, r = 11) {
    let best = null, bd = r;
    const test = (v) => { if (!v || v.effect || v.dying || v.mode === 'gone') return; const dd = Math.hypot(v.x - wx, v.y - 7 - wy); if (dd < bd) { bd = dd; best = v; } };
    for (const v of this.list) test(v);
    for (const v of this.parked) test(v);
    for (const v of this.fx) test(v);
    return best;
  }
  // Цель конкретного жителя или машины — для подсказки
  describe(v) {
    const d = this.map.data;
    const name = (id) => { const b = d.buildings.get(id); return b ? `«${this.type(b).name}»` : 'здание'; };
    const g = v.goal || {};
    const walk = isPersonKind(v.kind);
    const go = walk ? 'Идёт' : 'Едет';
    const lines = [];
    let title = KIND_NAMES[v.kind] || 'Транспорт';
    if(v.role==='bus')return {title:'Автобус №'+v.number,kind:'bus',lines:[
      name(v.line[1])+' → '+name(v.line[2]), v.mode==='wait'?'Посадка и высадка':g.index===0?'Возвращается в депо':'В пути',
      'В салоне '+v.passengers+' из 42']};
    if (v.wreck) return { title: 'Разбитая машина', lines: ['Попала в ДТП, ждёт, пока полиция оформит аварию'], kind: 'accident' };
    if (v.kind === 'rioter') return { title, lines: ['Вышел на улицу с толпой: требует перемен, громит витрины'], kind: 'riot' };
    if (v.kind === 'bandit') return { title, lines: ['Грабит прохожих, ждёт, пока не приедет стража или полиция'], kind: 'crime' };
    if (v.role === 'fx' && v.kind === 'worker') return { title, lines: ['Работает на стройке'], kind: 'build' };
    if (v.mode === 'parked') {
      lines.push(`Стоит на парковке${v.dest ? ` у «${v.dest}»` : ''}`, v.away ? 'Потом вернётся на магистраль и поедет дальше' : v.atHome?'Ждёт следующей поездки':'Потом поедет домой');
      return { title, lines, kind: 'info' };
    }
    switch (v.role) {
      case 'trip':
        if (g.type === 'visit') lines.push(`${go} ${v.why || 'по делам'}: ${name(g.b)}`);
        else if (g.type === 'leave') lines.push('Едет в соседний город по магистрали');
        else if (g.type === 'park') lines.push('Ищет, где припарковаться');
        else lines.push(walk ? 'Идёт домой' : 'Едет домой');
        break;
      case 'transit':
        title = (KIND_NAMES[v.kind] || 'Машина') + ' из другого города';
        if (g.type === 'visit') lines.push(`Свернул с магистрали: ${name(g.b)}`);
        else if (g.type === 'leave') lines.push(v.dest ? `Заезжал в «${v.dest}», возвращается на трассу` : 'Едет транзитом в соседний город');
        else lines.push('Ищет, где припарковаться');
        break;
      case 'freight':
        lines.push(g.type === 'unload' ? `Везёт товар с производства в ${name(g.b)}` : 'Разгрузился, едет на склад');
        break;
      case 'garbage':
        lines.push(g.type === 'collect' ? `Вывозит мусор: осталось домов — ${v.stops ? v.stops.length : 0}` : `Возвращается в депо ${name(v.depot)}`);
        break;
      case 'crew': {
        const job = g.job && this.jobs.get(g.job);
        if (v.mode === 'work') lines.push(job && job.kind === 'road' ? 'Укладывает дорогу' : 'Строит здание');
        else if (g.type === 'build') lines.push(`Бригада едет на стройку: ${job ? name(job.id) : 'новое здание'}`);
        else if (g.type === 'pave') lines.push('Бригада едет прокладывать дорогу');
        else lines.push(`Возвращается на базу ${name(v.base)}`);
        break;
      }
      case 'service':
        if (v.inc && this.incidents.includes(v.inc)) {
          const what = (TITLES[v.inc.type] || 'вызов').toLowerCase();
          lines.push(v.mode === 'work' ? `На месте, работает: ${what}, ${v.inc.name}` : `Мчится на вызов: ${what}, ${v.inc.name}`);
        } else lines.push(`Возвращается на станцию ${name(v.station)}`);
        break;
      default: lines.push('По своим делам');
    }
    if (v.mode === 'drive' && v.route && v.route.length) lines.push(`До цели: ${v.route.length} кв.`);
    if ((v.jam || 0) > 2) lines.push(v.yielding ? 'Пропускает встречных у машин на обочине' : 'Стоит в пробке');
    return { title, lines, kind: v.role === 'service' ? (v.inc ? v.inc.type : 'info') : 'info' };
  }

  // ------------------------------------------------------------------ парковка
  homeCar(home,road,kind){
    const d=this.map.data;
    let candidate,dist=Infinity;
    for(const p of this.parked){
      if(!p.atHome||p.dying||p.until>this.time||p.a<1)continue;
      const gap=Math.abs(p.fx-home.x)+Math.abs(p.fy-home.y);
      if(gap<dist&&gap<9){candidate=p;dist=gap;}
    }
    if(candidate)return candidate;
    // Запас машин на ещё не обслуживаемых стоянками улицах.
    if(this.parked.length>=Math.min(MAX_PARKED,Math.max(5,this.want*.6)))return;
    const n=this.search(road,u=>this.curbable(u)&&!this.slots.has('c'+u+':0')&&!this.slots.has('c'+u+':1')
      &&!this.slots.has('c'+u+':2')&&!this.slots.has('c'+u+':3'),50);
    if(n<0)return;
    const dir=(this.map.linked(n,0)?0:1)+(this.rnd()<.5?0:2);
    const [fx,fy]=this.curbPosition(n,dir);
    if(this.busyAt(fx,fy,.4))return;
    const p=Object.assign(this.make(kind,n,'trip'),{fx,fy,dir,slot:'c'+n+':'+dir,lot:-1,road:n,home:home.id,
      atHome:true,mode:'parked',until:this.time+1.6+this.rnd()*3,fadeIn:true});
    this.place(p);this.slots.set(p.slot,p);this.parked.push(p);
  }
  curbPosition(n,dir){
    const d=this.map.data,l=d.road[n]>=4?.24:.205;
    return [n%d.w+.5+DX[dir]*.14-DY[dir]*l,Math.floor(n/d.w)+.5+DY[dir]*.14+DX[dir]*l];
  }
  findParking(v){
    if(this.parkAt(v)||this.seekParking(v))return;
    // Все места заняты. Повторяем поиск на следующей остановке.
    v.speed=0;v.mode='wait';v.wait=2;v.next=()=>this.findParking(v);
  }
  parkAt(v) {
    const d = this.map.data;
    const n = v.tile, nx = n % d.w, ny = (n / d.w) | 0;
    // 1) Открытая парковка сбоку от дороги
    if (d.lot) for (const s of this.rnd() < 0.5 ? [1, 3] : [3, 1]) {
      const side = (v.dir + s) % 4;
      const lx = nx + DX[side], ly = ny + DY[side];
      if (lx < 0 || ly < 0 || lx >= d.w || ly >= d.h) continue;
      const j = ly * d.w + lx;
      if (d.lot[j] !== (side + 2) % 4) continue;
      const spot = this.freeSlot(j);
      if (!spot) continue;
      const [key, sx, sy] = spot;
      const ax = DX[v.dir], ay = DY[v.dir];
      const o = (sx - (lx + 0.5)) * ax + (sy - (ly + 0.5)) * ay;
      const rx = nx + 0.5 + ax * o + DX[side] * 0.1, ry = ny + 0.5 + ay * o + DY[side] * 0.1;
      this.slots.set(key, v);
      v.slot = key; v.lot = j; v.side = side; v.road = n; v.rx = rx; v.ry = ry;
      this.go(v, [{ x: rx, y: ry, dir: v.dir, dur: 1.0 }, { x: sx, y: sy, dir: side, dur: 1.1 }], 'parked');
      return true;
    }
    // 2) У обочины асфальтовой дороги — только на прямом участке: не на перекрёстке, не на повороте и не на мосту
    if (this.curbable(n)) {
      const key = 'c' + n + ':' + v.dir;
      if (!this.slots.has(key)) {
        const [cx,cy]=this.curbPosition(n,v.dir);
        this.slots.set(key, v);
        v.slot = key; v.lot = -1; v.road = n;
        this.go(v, [{ x: cx, y: cy, dir: v.dir, dur: 1.05 }], 'parked');
        return true;
      }
    }
    return false;
  }
  // Найти поблизости свободное место (парковка или обочина прямого участка) и поехать туда
  seekParking(v) {
    const d = this.map.data;
    const ok = (u) => {
      if (u === v.tile) return false;
      if (this.curbable(u)) {
        const dir=this.dirTo(this.prev[u],u);
        if(!this.slots.has('c'+u+':'+dir))return true;
      }
      if (d.lot) {
        const x = u % d.w, y = (u / d.w) | 0;
        for (let k = 0; k < 4; k++) {
          const xx = x + DX[k], yy = y + DY[k];
          if (xx < 0 || yy < 0 || xx >= d.w || yy >= d.h) continue;
          const j = yy * d.w + xx;
          if (d.lot[j] === (k + 2) % 4 && this.freeSlot(j)) return true;
        }
      }
      return false;
    };
    const g = this.search(v.tile, ok, 700);
    if (g < 0) return false;
    this.resume(v, this.pathTo(g), { type: 'park' });
    return true;
  }

  freeSlot(j) {
    // Только места напротив этой клетки, чтобы не пересекать соседний ряд.
    const d=this.map.data,rd=d.lot[j];
    for (const k of [1,0,2]) {
      const key = 'l' + j + ':' + k;
      if (this.slots.has(key)) continue;
      return [key,j%d.w+.5+Math.abs(DY[rd])*SLOTS[k],Math.floor(j/d.w)+.5+Math.abs(DX[rd])*SLOTS[k]];
    }
    return null;
  }
  // Заполнить новую парковку стоящими машинами
  fillLot(g) {
    const d = this.map.data;
    const e = d.epoch | 0;
    if (e < 2) return;
    const homes = this.byCat('HOUSING');
    for (const t of g.tiles) for (let k = 0; k < 3; k++) {
      if (d.lot[t] < 0) continue; // дальний ряд нарисован в модели парковки
      if (this.rnd() > 0.55 || this.parked.length >= MAX_PARKED) continue;
      const key = 'l' + t + ':' + k;
      if (this.slots.has(key)) continue;
      const rd = g.rd, side = (rd + 2) % 4;
      const ax = Math.abs(DY[rd]), ay = Math.abs(DX[rd]);
      const tx = t % d.w + 0.5, ty = ((t / d.w) | 0) + 0.5;
      const v = this.make(e === 2 ? 'early_car' : e === 3 ? 'car80' : (this.rnd() < 0.7 ? 'modern_car' : 'car80'), g.road, 'trip');
      v.fx = tx + ax * SLOTS[k]; v.fy = ty + ay * SLOTS[k]; v.dir = side;
      v.mode = 'parked'; v.until = this.time + 5 + this.rnd() * 40; v.a = 0; v.fadeIn = true;
      v.slot = key; v.lot = t; v.side = side; v.road = v.tile = t+DX[rd]+DY[rd]*d.w;
      v.atHome=true;
      v.home = homes.length ? homes[(this.rnd() * homes.length) | 0].id : -1;
      const rx = v.road % d.w + 0.5, ry = ((v.road / d.w) | 0) + 0.5;
      const o = SLOTS[k];
      v.rx = rx + Math.abs(DY[side]) * o + DX[side] * 0.1; v.ry = ry + Math.abs(DX[side]) * o + DY[side] * 0.1;
      this.slots.set(key, v);
      this.place(v);
      this.parked.push(v);
    }
  }
  // Выезд со стоянки домой: с парковки — задним ходом, от обочины — сразу в поток
  unpark(p) {
    const d = this.map.data;
    const n = p.road;
    if (!d.road[n] || (p.lot >= 0 && (!d.lotGroup || !d.lotGroup.has(p.lot)))) return false;
    if (KIND_EPOCH[p.kind] !== undefined && KIND_EPOCH[p.kind] < (d.epoch | 0) - 1) return false;
    let ha = null, r = null;
    if (p.away) {
      // проезжий — обратно на магистраль и дальше в свой город
      const ends = this.hwEnds();
      const end = ends.length ? ends[(this.rnd() * ends.length) | 0] : null;
      r = end && this.route(n, end.tile, 20000);
    } else {
      const home = d.buildings.get(p.home);
      ha = home && this.access(home);
      r = ha && this.route(n, ha.road);
    }
    if(!p.away&&(!r||!r.length)){p.atHome=true;return false;}
    return this.pullOut(p,r,p.away?{type:'leave'}:{type:'enter',side:ha.side});
  }
  pullOut(p,r,goal){
    const d=this.map.data,n=p.road;
    if (!r || !r.length) return false;
    const dir = this.dirTo(n, r[0]);
    const [qx,qy]=this.drivePos({...p,tile:n,dir,inDir:dir,laneIn:undefined},.55);
    if(this.busyAt(qx,qy,.42))return false;
    this.parked.splice(this.parked.indexOf(p), 1);
    this.slots.delete(p.slot); p.slot = null;
    p.tile = n; p.t = 0.55; p.role = p.away ? 'transit' : 'trip';
    p.inDir = dir; p.dir = dir;
    const path = [];
    if (p.lot >= 0) {
      const lx = p.lot % d.w + 0.5, ly = ((p.lot / d.w) | 0) + 0.5;
      const inner = Math.abs((p.fx - lx) * DX[p.side] + (p.fy - ly) * DY[p.side]) > 0.4;
      if (inner) path.push({ x: lx + (p.fx - lx) * Math.abs(DY[p.side]), y: ly + (p.fy - ly) * Math.abs(DX[p.side]), dir: p.side, dur: 1.0 });
      path.push({ x: p.rx, y: p.ry, dir: p.side, dur: 1.2 });
    }
    path.push({ x: qx, y: qy, dir, dur: 1.0 });
    p.route = r; p.goal = goal; p.atHome = goal.type==='enter';
    p.laneIn=undefined;p.speed=0;p.jam=0;p.dest=null;
    p.pendingDir = dir;
    this.go(p, path, 'drive');
    this.list.push(p);
    return true;
  }

  // ------------------------------------------------------------------ прибытие
  arrived(v) {
    const g = v.goal || { type: 'none' };
    const d = this.map.data;
    switch (g.type) {
      case 'stop': this.transit.arrived(v,g.index);return;
      case 'visit': {
        { const b = d.buildings.get(g.b); v.dest = b ? this.type(b).name : null; }
        if (isCar(v.kind)) {
          v.home = g.home;
          this.findParking(v);return;
        }
        this.enter(v, g.side); return;
      }
      case 'park': {
        this.findParking(v);return;
      }
      case 'enter': this.enter(v, g.side); return;
      case 'leave': {
        // уезжает за край карты, в соседний город
        v.fadeOut = true;
        this.go(v, [{ x: v.fx + DX[v.dir] * 0.9, y: v.fy + DY[v.dir] * 0.9, dir: v.dir, dur: 0.6 }], 'gone');
        return;
      }
      case 'unload':
        v.wait = 1.6; v.next = () => this.enter(v, g.side); this.curb(v, g.side, 'wait'); return;
      case 'collect': {
        const [, side] = this.buildingNear(v.tile, (b) => this.type(b).category === 'HOUSING') || [null, (v.dir + 1) % 4];
        v.wait = 1.3;
        v.next = () => {
          v.stops.shift();
          const to = v.stops.length ? v.stops[0] : null;
          if (to !== null) { const r = this.route(v.tile, to); if (r) { this.resume(v, r, { type: 'collect' }); return; } }
          this.depotBusy.set(v.depot, this.time + 8 + this.rnd() * 8);
          this.goHome(v, v.depot);
        };
        this.curb(v, side, 'wait'); return;
      }
      case 'build': {
        const job = this.jobs.get(g.job);
        if (!job) { this.goHome(v, v.base); return; }
        this.arrive(job, d.buildings.get(job.id));
        this.curb(v, g.side, 'work'); return;
      }
      case 'pave': {
        const job = this.jobs.get(g.job);
        if (!job) { this.goHome(v, v.base); return; }
        job.arrived = true;
        v.mode = 'work'; return;
      }
      case 'respond': {
        const inc = v.inc;
        if (!inc || !this.incidents.includes(inc)) { this.goHome(v, v.station); return; }
        this.curb(v, inc.side, 'work'); return;
      }
      default: v.dying = true;
    }
  }
  // Продолжить путь из ожидания у обочины
  resume(v, route, goal) {
    v.t = 0.5; v.fadeOut = false;
    this.launch(v, route, goal);
    const [ex, ey] = this.drivePos(v, 0.5);
    this.go(v, [{ x: ex, y: ey, dir: v.dir, dur: 0.7 }], 'drive');
  }

  // ------------------------------------------------------------------ шаг
  update(dt) {
    if(this.lockdown)return;
    const d = this.map.data;
    if (!d || !d.roadTiles) return;
    this.time += dt;
    this.transit.update(dt);
    const want = this.want ?? (this.want = this.target());
    let trips = 0;
    for (const v of this.list) if (v.role === 'trip') trips++;
    for (let k = 0; k < 3 && trips < want; k++) if (this.spawnTrip()) trips++;
    this.spawnFreight(dt);
    this.spawnTransit(dt);
    this.spawnGarbage(dt);
    this.stepJobs(dt);
    this.stepIncidents(dt);

    // Сетка машин по клеткам для проверки столкновений
    this.grid = new Map();
    for (const v of this.list) if (!isPersonKind(v.kind) && v.mode !== 'gone') {
      const k = Math.floor(v.fy) * d.w + Math.floor(v.fx); const a = this.grid.get(k); if (a) a.push(v); else this.grid.set(k, [v]);
    }
    // Разбитые машины на месте ДТП — препятствие для потока
    for (const inc of this.incidents) if (inc.type === 'accident') for (const f of inc.fx) if (f.wreck && !f.dying) {
      const k = Math.floor(f.fy) * d.w + Math.floor(f.fx); const a = this.grid.get(k); if (a) a.push(f); else this.grid.set(k, [f]);
    }
    // Кто где едет: клетка×направление → машины (для соблюдения дистанции)
    this.occ = new Map();
    for (const v of this.list) if (v.mode === 'drive' && !isPersonKind(v.kind)) {
      const k = v.tile * 4 + v.dir; const a = this.occ.get(k); if (a) a.push(v); else this.occ.set(k, [v]);
    }
    const alive = [];
    for (const v of this.list) {
      if (v.dying) v.a -= dt * 2.2;
      else if (v.mode !== 'path' || !(v.fadeOut || v.fadeIn)) v.a = Math.min(1, v.a + dt * 2.2);
      if (v.a <= 0 && !v.fadeIn) { this.gone(v); continue; }
      if (v.mode === 'path') {
        const r = this.stepPath(v, dt);
        this.place(v);
        if (r === 'parked') { this.parked.push(v); continue; }
        if (r === 'gone') { this.gone(v); continue; }
        alive.push(v); continue;
      }
      if (v.mode === 'wait') {
        v.wait -= dt;
        if (v.wait <= 0) { v.mode = 'drive'; const f = v.next; v.next = null; if (f) f(); }
        alive.push(v); continue;
      }
      if (v.mode === 'work') { alive.push(v); continue; }
      if (v.dying) { alive.push(v); continue; }
      if (!d.road[v.tile]) { v.dying = true; alive.push(v); continue; }
      const cong = d.traffic[v.tile] / 100;
      const kd = d.kind[v.tile];
      const slow = d.road[v.tile] < (NATIVE_ROAD[v.kind] || 1) ? 0.7 : HWK(kd) && kd <= 2 ? 1.8 : kd === RING ? 0.8 : 1;
      const rush = v.siren ? 1.4 : 1;
      const person = isPersonKind(v.kind);
      const heavy=HEAVY.test(v.kind);
      let pace=(SPEED[v.kind]||1)*slow*rush;
      if(person){
        // На короткой внутренней дуге за одинаковую долю такта проходится меньше пути.
        const [ax,ay]=this.drivePos(v,v.t+.025);
        const [bx,by]=this.drivePos(v,v.t-.025);
        pace=(SPEED[v.kind]||.55)*(.87+v.color*.035)/Math.max(.45,Math.hypot(ax-bx,ay-by)*20);
        if(v.route.length&&v.t>.64&&this.isCross(v.route[0])&&v.tile!==v.checked){
          const next=v.route[0];
          if(this.grid.get(next)?.some(o=>!o.dying&&o.mode==='drive'&&o.speed>.1)){
            v.look=(v.look||0)+dt;
            if(v.look<1.6)pace=0;
          }
          if(pace){v.checked=v.tile;v.look=0;}
        }
      }
      if(!person){
        pace/=1+1.6*cong*cong*(v.siren?.4:1);
        const next=v.route[0];
        const turn=v.route.length>1&&this.dirTo(next,v.route[1])!==v.dir;
        if(v.dir!==v.inDir||turn&&v.t>.45)pace*=heavy?.58:.74;
        if(next!=null&&(this.transit.crossing(next)||v.route.length===1))pace=Math.min(pace,.4+1.5*(1-v.t));
        const gap=this.leaderGap(v);
        if(gap!=null)pace=Math.min(pace,Math.max(0,(gap-v.t-(heavy?.51:.37))*3.5));
        const speed=v.speed||0;
        v.speed=Math.max(speed-dt*4.6,Math.min(pace,speed+dt*(heavy?1.05:1.75)));
        pace=v.speed;
      }
      let nt=v.t+dt*pace;
      if(v.route.length&&this.transit.crossing(v.route[0]))nt=Math.min(nt,Math.max(v.t,.61));
      // Держать дистанцию до впереди идущей машины в той же полосе (люди и спецслужбы не ждут)
      if (!isPersonKind(v.kind) && !v.siren) {
        const lead = this.leaderGap(v);
        if (lead !== null) nt = Math.min(nt, Math.max(v.t, lead - (heavy?.5:.36)));
      }
      // Объезд машины у обочины занимает встречную полосу: пропустить встречных
      if (!isPersonKind(v.kind) && !v.siren && this.slots.size) {
        // долго ждать в сплошном встречном потоке не станет: через 6 с проезжает
        const hold = (v.bold || 0) > this.time ? null : this.yieldPoint(v);
        if (hold !== null) {
          nt = Math.min(nt, Math.max(v.t, hold)); v.yielding = true;
          v.waited = (v.waited || 0) + dt;
          if (v.waited > 6) { v.bold = this.time + 2.5; v.waited = 0; }
        } else { v.yielding = false; v.waited = 0; }
      }
      // Перекрёсток: въезжает одна машина за раз, остальные ждут у края своей клетки
      // (вместе можно только не пересекающимся: попутным, встречным прямо, поворотам направо)
      if (!isPersonKind(v.kind) && v.route.length && nt > 0.72 && this.isCross(v.route[0])) {
        const T = v.route[0];
        let hs = (this.resv.get(T) || []).filter((h) => !h.dying && h.mode === 'drive' && (h.tile === T || h.route[0] === T));
        if (!hs.includes(v)) {
          // на кольцо въезжают без светофора — пока на нём есть место; остальные перекрёстки — по очереди
          let ok = d.kind[T] === RING ? hs.length < 4 : hs.every((h) => this.compatible(this.move(v, T), this.move(h, T)));
          // не въезжать на перекрёсток, если за ним некуда выехать (иначе он запирается намертво)
          const X = v.route[1];
          if(X!==undefined&&this.transit.crossing(X))ok=false;
          if (ok && X !== undefined && !v.siren) { const q = this.occ.get(X * 4 + this.dirTo(T, X)); if (q && q.some((o) => o !== v && o.t < 0.4 && (o.jam || 0) > 0.3)) ok = false; }
          if (ok) hs.push(v);
          else nt = Math.min(nt, Math.max(v.t, 0.72));
        }
        this.resv.set(T, hs);
      }
      // Хитбоксы: не въезжать в машину впереди (в том числе на перекрёстке и на манёвре)
      if (!isPersonKind(v.kind) && nt > v.t) {
        if (this.blocked(v, nt)) {
          nt = v.t;
          // в очереди за попутной машиной ждём сколько нужно — это пробка; «нахальство» — только против тупика
          const o = v.blocker, queue = o && o.mode === 'drive' && o.dir === v.dir && (o.tile === v.tile || o.tile === v.route[0]);
          v.stuck = queue ? 0 : (v.stuck || 0) + dt;
          if(v.stuck>5){v.stuck=0;v.reconsider=true;}
        } else v.stuck = 0;
      }
      v.jam = nt - v.t < dt * 0.25 ? (v.jam || 0) + dt : 0;
      if(!person){
        if(nt===v.t)v.speed=0;
        if((v.reconsider||v.jam>4)&&this.time>=(v.replanAt||0)&&v.route.length>3&&!railAt(d,v.tile)){
          v.reconsider=false;v.replanAt=this.time+6;
          // Перестраиваем путь от следующей клетки, сохраняя текущую полосу.
          const alt=this.route(v.route[0],v.route.at(-1),1800,v.tile);
          if(alt&&alt.length<=v.route.length+6)v.route.splice(1,v.route.length-1,...alt);
        }
      }
      v.t = nt;
      if (v.route.length === 0 && v.t >= 0.5) { v.t = 0.5; this.arrived(v); this.place(v); alive.push(v); continue; }
      while (v.t >= 1 && v.mode === 'drive') {
        v.t -= 1;
        const next = v.route[0];
        if (next === undefined || this.dirTo(v.tile, next) !== v.dir || !d.road[next] || !this.map.linked(v.tile,v.dir)) {
          // Дорогу перестроили — проложить путь заново
          const dest = v.route.length ? v.route[v.route.length - 1] : v.tile;
          const r = this.route(v.tile, dest);
          if (!r) { v.dying = true; break; }
          v.route = r; v.inDir = v.dir; v.dir = r.length ? this.dirTo(v.tile, r[0]) : v.dir; v.t = 0;
          continue;
        }
        v.route.shift();
        v.laneIn = this.lane(v, v.tile, v.dir);
        { const hs = this.resv.get(v.tile); if (hs) this.resv.set(v.tile, hs.filter((h) => h !== v)); } // проехал перекрёсток
        v.inDir = v.dir; v.tile = next;
        // При смене эпохи поездка всё равно завершается у назначенной остановки.
        if (v.route.length) { const dd = this.dirTo(next, v.route[0]); if (dd >= 0) v.dir = dd; }
        if (v.route.length === 0 && v.t >= 0.5) { v.t = 0.5; this.arrived(v); break; }
      }
      if (v.mode === 'drive') {
        const [nx, ny] = this.drivePos(v);
        // на кольце смотрим по ходу движения по дуге
        if (d.kind[v.tile] === RING) { const mx = nx - v.fx, my = ny - v.fy; if (Math.abs(mx) + Math.abs(my) > 1e-4) v.face = Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 0 : 2) : (my > 0 ? 1 : 3); }
        if(person)v.stride=(v.stride||0)+Math.hypot(nx-v.fx,ny-v.fy);
        v.fx = nx; v.fy = ny;
      }
      this.place(v);
      alive.push(v);
    }
    this.list = alive;
    // Заторы: машины, стоящие дольше секунды, плавно накапливают «пробку» на клетке
    this.jams ||= new Map();
    for (const [i, j] of this.jams) { const n = j - dt * 0.25; if (n <= 0) this.jams.delete(i); else this.jams.set(i, n); }
    for (const v of alive) if ((v.jam || 0) > 1 && v.mode === 'drive' && !isPersonKind(v.kind)) this.jams.set(v.tile, Math.min(2.4, (this.jams.get(v.tile) || 0) + dt * 0.6));

    // Стоящие машины растворяются, если парковку или дорогу снесли, и при переполнении
    const keep = [];
    const over = this.parked.length - MAX_PARKED;
    for (let k = 0; k < this.parked.length; k++) {
      const p = this.parked[k];
      if (p.fadeIn) { p.a = Math.min(1, p.a + dt * 1.5); if (p.a >= 1) p.fadeIn = false; }
      if (p.lot >= 0 && (!d.lotGroup || !d.lotGroup.has(p.lot))) p.dying = true;
      if (!d.road[p.road]) p.dying = true;
      if (k < over || (KIND_EPOCH[p.kind] !== undefined && KIND_EPOCH[p.kind] < (d.epoch | 0) - 1 && p.until < this.time)) p.dying = true;
      if (p.dying) { p.a -= dt * 1.5; if (p.a <= 0) { this.slots.delete(p.slot); continue; } }
      keep.push(p);
    }
    this.parked = keep;

    // Рабочие, бандиты, огонь, значки
    const fxAll = [];
    for (const j of this.jobs.values()) fxAll.push(...j.workers);
    for (const inc of this.incidents) fxAll.push(...inc.fx);
    for (const f of this.fx) if (!fxAll.includes(f)) fxAll.push(f);
    this.fx = [];
    for (const f of fxAll) {
      if (f.wander && !f.dying) {
        // толпа топчется и размахивает руками
        const t = this.time * 0.8 + f.ph;
        const nx = f.ax + Math.sin(t) * 0.22 + Math.sin(t * 2.3) * 0.08, ny = f.ay + Math.cos(t * 0.9) * 0.22;
        const dx = nx - f.fx, dy = ny - f.fy;
        if (Math.abs(dx) + Math.abs(dy) > 1e-4) f.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
        f.fx = nx; f.fy = ny; this.place(f);
      }
      if (f.dying) f.a -= dt * 1.5; else if (f.fadeIn) { f.a = Math.min(1, f.a + dt * 1.5); if (f.a >= 1) f.fadeIn = false; }
      if (f.a > 0) this.fx.push(f);
    }
  }
  // Где остановиться, пропуская встречных у суженного участка (доля клетки), или null
  yieldPoint(v) {
    const d = this.map.data;
    let T = -1, stop = 0;
    if (this.curbCar(v.tile, v.dir, v) && v.t < 0.3) { T = v.tile; stop = 0.25; }
    else if (v.route.length && this.curbCar(v.route[0], v.route.length > 1 ? this.dirTo(v.route[0], v.route[1]) : v.dir, v)) { T = v.route[0]; stop = 0.62; }
    if (T < 0) return null;
    const od = (v.dir + 2) % 4;
    const beyond = T + DX[v.dir] + DY[v.dir] * d.w;
    // уступаем тем, кто уже на узком месте, и тем, кто подъехал раньше (без взаимной блокировки)
    for (const [tile, minT] of [[T, 0], [beyond, 0.5]]) {
      const list = this.occ.get(tile * 4 + od);
      if (list) for (const o of list) if (o !== v && o.t >= minT && (tile === T || !o.yielding || o.born < v.born)) return stop;
    }
    return null;
  }

  // Манёвр на перекрёстке T: направление въезда и выезда
  move(h, T) {
    if (h.tile === T) return [h.inDir ?? h.dir, h.dir];
    const out = h.route.length > 1 && h.route[0] === T ? this.dirTo(T, h.route[1]) : h.dir;
    return [h.dir, out < 0 ? h.dir : out];
  }
  compatible([ai, ao], [bi, bo]) {
    if (ai === bi) return true;                                   // попутные — друг за другом
    if (ao === bo) return false;                                  // в одну полосу выезда — по очереди
    const opp = ai === (bi + 2) % 4;
    if (opp && ai === ao && bi === bo) return true;               // встречные прямо
    const right = (i, o) => o === (i + 1) % 4;
    return right(ai, ao) || right(bi, bo) ? opp || right(ai, ao) && right(bi, bo) : false;
  }
  // Затор на клетке по стоящим машинам (сглаженно): 0 — свободно, 2 — пробка
  jamAt(i) { const j = this.jams && this.jams.get(i); return j ? Math.min(2.2, j) : 0; }

  // Перекрёсток: дорога с трёх-четырёх сторон
  isCross(i) {
    let n = 0;
    for (let k = 0; k < 4; k++) if (this.map.linked(i, k)) n++;
    return n >= 3;
  }
  ring(i) { return this.map.data.kind[i] === RING; }

  // Есть ли машина прямо впереди по ходу (окно длиной 0,4 и шириной в машину)
  blocked(v, nt) {
    const px = v.fx, py = v.fy;
    let [hx, hy] = this.drivePos(v, Math.min(1, nt + 0.05));
    hx -= px; hy -= py;
    let n = Math.hypot(hx, hy);
    if (n < 1e-6) { hx = DX[v.dir]; hy = DY[v.dir]; n = 1; }
    hx /= n; hy /= n;
    const w = this.map.data.w, cx = Math.floor(px), cy = Math.floor(py);
    const onCross = this.isCross(v.tile);
    for (let yy = cy - 1; yy <= cy + 1; yy++) for (let xx = cx - 1; xx <= cx + 1; xx++) {
      const list = this.grid.get(yy * w + xx);
      if (!list) continue;
      for (const o of list) {
        if (o === v || o.dying) continue;
        // кто ждёт въезда на перекрёсток/кольцо, тот пропускает нас — на него не оглядываемся
        if (onCross && o.mode === 'drive' && o.tile !== v.tile && o.route && o.route[0] === v.tile) continue;
        const rx = o.fx - px, ry = o.fy - py;
        const fwd = rx * hx + ry * hy, lat = Math.abs(rx * hy - ry * hx);
        const oncoming = o.mode === 'drive' && DX[o.dir] * hx + DY[o.dir] * hy < -0.5;
        const clearance=(v.kind==='bus'||o.kind==='bus')?.59:HEAVY.test(v.kind)||HEAVY.test(o.kind)?.48:.4;
        if (fwd <= 0.02 || fwd > clearance || lat > (oncoming ? 0.1 : 0.13)) continue;
        // взаимный конфликт на перекрёстке: проезжает тот, кто раньше выехал
        if (o.mode === 'drive' && o.born > v.born) {
          const oh = DX[o.dir] * -rx + DY[o.dir] * -ry, ol = Math.abs(-rx * DY[o.dir] + ry * DX[o.dir]);
          if (oh > 0.02 && oh < 0.4 && ol < 0.13) continue; // он уступит нам
        }
        v.blocker = o;
        return true;
      }
    }
    return false;
  }
  // Свободна ли точка (для выезда с парковки и из ворот)
  busyAt(x, y, r = 0.3) {
    const w = this.map.data.w, cx = Math.floor(x), cy = Math.floor(y);
    for (let yy = cy - 1; yy <= cy + 1; yy++) for (let xx = cx - 1; xx <= cx + 1; xx++) {
      const list = this.grid && this.grid.get(yy * w + xx);
      if (list) for (const o of list) if (Math.hypot(o.fx - x, o.fy - y) < r) return true;
    }
    return false;
  }

  // Положение ближайшей машины впереди (в долях клетки от начала текущей) или null
  leaderGap(v) {
    let best = null;
    const same = this.occ.get(v.tile * 4 + v.dir);
    if (same) for (const o of same) if (o !== v && o.t > v.t && (o.inDir ?? o.dir) === (v.inDir ?? v.dir) && (best === null || o.t < best)) best = o.t;
    if (best !== null || !v.route.length) return best;
    const nx = v.route[0];
    const ahead = this.occ.get(nx * 4 + (v.route.length > 1 ? this.dirTo(nx, v.route[1]) : v.dir));
    if (ahead) for (const o of ahead) if (o !== v && (o.inDir ?? o.dir) === v.dir && (best === null || 1 + o.t < best)) best = 1 + o.t;
    return best;
  }

  gone(v) {
    if (v.role === 'garbage' && v.depot !== undefined && (this.depotBusy.get(v.depot) || 0) > this.time + 1e6) this.depotBusy.set(v.depot, this.time + 8);
  }

  stepPath(v, dt) {
    const seg = v.path[v.seg];
    v.st += dt / seg.dur;
    const t = Math.min(1, v.st), e = ease(t);
    const x=v.sx+(seg.x-v.sx)*e,y=v.sy+(seg.y-v.sy)*e;
    if(isPersonKind(v.kind))v.stride=(v.stride||0)+Math.hypot(x-v.fx,y-v.fy);
    v.fx=x;v.fy=y;
    v.dir = seg.dir;
    if (v.fadeOut) v.a = Math.min(v.a, v.seg === v.path.length - 1 ? 1 - t : 1);
    if (v.fadeIn) v.a = Math.max(0.05, (v.seg + t) / v.path.length);
    if (t < 1) return null;
    v.sx = seg.x; v.sy = seg.y; v.seg++; v.st = 0;
    if (v.seg < v.path.length) return null;
    v.path = null; v.fadeIn = false;
    if (v.after === 'parked') { v.mode = 'parked'; v.a = 1; v.until = this.time + 12 + this.rnd() * 30; return 'parked'; }
    if (v.after === 'gone') { v.mode = 'gone'; return 'gone'; }
    if (v.after === 'wait') { v.mode = 'wait'; v.a = 1; return 'wait'; }
    if (v.after === 'work') { v.mode = 'work'; v.a = 1; return 'work'; }
    v.mode = 'drive'; v.a = 1;
    if (v.pendingDir !== undefined) { v.dir = v.pendingDir; v.inDir = v.pendingDir; v.pendingDir = undefined; }
    return 'drive';
  }

  place(v) {
    v.x = (v.fx - v.fy) * TW / 2; v.y = (v.fx + v.fy) * TH / 2;
    v.depth = v.fx + v.fy - 0.2;
  }

  visible(x0, y0, x1, y1) {
    const f = (v) => v.x > x0 - 60 && v.x < x1 + 60 && v.y > y0 - 60 && v.y < y1 + 120;
    const result=this.list.filter(f).concat(this.parked.filter(f), this.fx.filter(f));
    if(!this.lockdown)this.transit.collect(result);
    return result;
  }

  // Перила уже нарисованы на земле. Вырезаем их ближние грани из силуэта
  // проезжающей машины. Учитываем соседнюю плитку, пока кузов пересекает стык.
  clipBarriers(g,v){
    const d=this.map.data;
    if(!d.barriers?.size||v.mode==='rail'||v.mode==='parked')return false;
    const x=Math.floor(v.fx),y=Math.floor(v.fy);
    let saved=false;
    for(let j=Math.max(0,y-1);j<=Math.min(d.h-1,y+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(d.w-1,x+1);i++){
      const rails=d.barriers.get(j*d.w+i);
      if(!rails)continue;
      for(const [a,b,c,e,h] of rails){
        const along=c-a>e-b;
        const offset=along?j+b-v.fy:i+a-v.fx;
        if(offset<-.01||offset>.5)continue;
        const x0=(i+a-j-b)*32,y0=(i+a+j+b)*16-h-.4;
        const x1=(i+c-j-e)*32,y1=(i+c+j+e)*16-h-.4;
        if(v.x<Math.min(x0,x1)-20||v.x>Math.max(x0,x1)+20)continue;
        if(!saved){g.save();saved=true;}
        const pad=along?.9:-.9;
        g.beginPath();g.rect(v.x-90,v.y-90,180,180);
        g.moveTo(x0-pad,y0);g.lineTo(x1+pad,y1);
        g.lineTo(x1+pad,y1+h+2);g.lineTo(x0-pad,y0+h+2);g.closePath();
        g.clip('evenodd');
      }
    }
    return saved;
  }

  draw(g, v) {
    if (v.effect) { this.drawEffect(g, v); return; }
    const dir = v.mode === 'drive' ? this.faceDir(v) : v.dir;
    const working=v.kind==='worker'&&v.mode==='still';
    const walking=(v.kind==='walker'||v.kind==='worker')&&['drive','path'].includes(v.mode);
    const step=working?8+Math.floor(this.time*9+(v.bob||0))%8:walking?Math.floor((v.stride||0)*22)%8:0;
    const spr = vehicleSprite(v.kind || 'walker', dir, (v.kind==='worker'?0:v.color||0)+step*8);
    if (!spr.ready) return;
    const bob = walking?.31*Math.abs(Math.sin((v.stride||0)*Math.PI*5.5)):
      !working&&v.bob!==undefined&&v.mode==='still'&&!v.dying?Math.abs(Math.sin(this.time*3+v.bob))*.45:0;
    if (v.a < 1) g.globalAlpha = Math.max(0, v.a);
    const clipped=this.clipBarriers(g,v);
    g.drawImage(spr.img, v.x - spr.ox, v.y - TH / 2 - spr.oy - bob, spr.width, spr.height);
    if(clipped)g.restore();
    // Мигалка у спецслужб на вызове
    if (v.siren && !isPersonKind(v.kind) && !v.kind.endsWith('cart')) {
      const on = Math.floor(this.time * 6) % 2 === 0;
      g.fillStyle = on ? 'rgba(230,60,50,0.9)' : 'rgba(60,120,230,0.9)';
      g.beginPath(); g.arc(v.x, v.y - 15, 2.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = on ? 'rgba(230,60,50,0.25)' : 'rgba(60,120,230,0.25)';
      g.beginPath(); g.arc(v.x, v.y - 15, 7, 0, Math.PI * 2); g.fill();
    }
    if (v.a < 1) g.globalAlpha = 1;
  }
  drawEffect(g, f) {
    g.globalAlpha = Math.max(0, Math.min(1, f.a));
    if (f.effect === 'fire') {
      const p = Math.max(0.2, f.inc ? f.inc.power : f.a);
      const t = this.time;
      // дым
      for (let k = 0; k < 4; k++) {
        const ph = (t * 0.6 + k * 0.25) % 1;
        g.fillStyle = `rgba(70,70,75,${0.35 * (1 - ph) * p})`;
        g.beginPath(); g.arc(f.x + Math.sin(t + k) * 4 + ph * 10, f.y - f.h - 10 - ph * 40, 5 + ph * 10, 0, Math.PI * 2); g.fill();
      }
      // языки пламени
      for (let k = 0; k < 5; k++) {
        const fl = 0.7 + 0.3 * Math.sin(t * 9 + k * 1.7);
        const x = f.x + (k - 2) * 6, h = (12 + 8 * fl) * p;
        g.fillStyle = k % 2 ? 'rgba(240,138,44,0.95)' : 'rgba(214,64,52,0.9)';
        g.beginPath(); g.moveTo(x - 5 * p, f.y - f.h + 6); g.quadraticCurveTo(x, f.y - f.h - h * 1.6, x + 5 * p, f.y - f.h + 6); g.fill();
        g.fillStyle = 'rgba(255,214,90,0.95)';
        g.beginPath(); g.moveTo(x - 2.5 * p, f.y - f.h + 5); g.quadraticCurveTo(x, f.y - f.h - h * 0.8, x + 2.5 * p, f.y - f.h + 5); g.fill();
      }
    } else if (f.effect === 'marker') {
      const yy = f.y - f.h + Math.sin(this.time * 3) * 2;
      if (f.sym === 'warn') {
        // знак аварийной остановки
        g.fillStyle = '#f2c230'; g.strokeStyle = '#d6403a'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(f.x, yy - 8); g.lineTo(f.x + 8, yy + 6); g.lineTo(f.x - 8, yy + 6); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#222'; g.fillRect(f.x - 0.9, yy - 3.5, 1.8, 5); g.fillRect(f.x - 0.9, yy + 2.4, 1.8, 1.8);
        g.globalAlpha = 1; return;
      }
      g.fillStyle = f.sym === 'cross' ? '#ffffff' : f.sym === 'bio' ? '#5fae4f' : '#d6403a';
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
      g.beginPath(); g.arc(f.x, yy, 7.5, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = f.sym === 'cross' ? '#d6403a' : '#ffffff';
      if (f.sym === 'cross') { g.fillRect(f.x - 1.6, yy - 4.5, 3.2, 9); g.fillRect(f.x - 4.5, yy - 1.6, 9, 3.2); }
      else if (f.sym === 'bio') { g.beginPath(); for (let k = 0; k < 3; k++) { const a = k * 2.094 - 1.57; g.moveTo(f.x, yy); g.arc(f.x + Math.cos(a) * 2.6, yy + Math.sin(a) * 2.6, 2.4, 0, 6.29); } g.fill(); g.fillStyle = '#5fae4f'; g.beginPath(); g.arc(f.x, yy, 1.4, 0, 6.29); g.fill(); }
      else { g.fillRect(f.x - 1.3, yy - 5, 2.6, 6.2); g.fillRect(f.x - 1.3, yy + 2.4, 2.6, 2.4); }
    }
    g.globalAlpha = 1;
  }
}

export { OPEN_LOTS };
