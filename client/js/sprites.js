// Вся графика города — SVG, нарисованный кодом в едином стиле:
// изометрия 2:1, свет слева сверху, мягкая обводка, общая палитра материалов по эпохам.
// Спрайты растеризуются в canvas один раз и кэшируются.

export const TW = 64;          // ширина клетки
export const TH = 32;          // высота клетки
const HW = TW / 2, HH = TH / 2;
export const RES = 2;          // растеризация с запасом для чёткости при зуме

// ------------------------------------------------------------------ цвет

function hex2rgb(h) {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function rgb2hex(r, g, b) {
  const c = (x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
export function shade(h, k) {
  const [r, g, b] = hex2rgb(h);
  if (k >= 1) return rgb2hex(r + (255 - r) * (k - 1), g + (255 - g) * (k - 1), b + (255 - b) * (k - 1));
  return rgb2hex(r * k, g * k, b * k);
}
export function mix(a, b, t) {
  const x = hex2rgb(a), y = hex2rgb(b);
  return rgb2hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

// Палитра материалов
const C = {
  grass: '#8cbd61', grass2: '#88b95d', grass3: '#90c065', fertile: '#9dc15e', dirt: '#c7a878', path: '#d2b98c',
  water: '#4f9fd1', water2: '#6bb6e0', hill: '#b8a77f', rock: '#9b9a94', ore: '#c9773a',
  leaf: '#5f9a45', leaf2: '#4f8a3c', pine: '#3f7a4a', trunk: '#7a5235',
  hide: '#caa47a', hide2: '#b88f63', straw: '#dcbc6c', wood: '#8d5c3c', wood2: '#a8724c', log: '#9b6a45',
  plaster: '#f1e6cc', beam: '#6b4a33', stone: '#bdb5a5', stone2: '#a59d8e', tile: '#bf5a3f', thatch: '#c9a45b',
  brick: '#b85a43', brick2: '#93432f', slate: '#566170', metal: '#8a95a1', soot: '#5b5249',
  concrete: '#cfccc3', panel: '#b8c2c9', panel2: '#d9d4c7', glass: '#8fbad3', asphalt: '#5d6168',
  glass2: '#7fc6e6', white: '#f0f3f5', steel: '#9fadba', green: '#76b257', solar: '#3b5a86',
  red: '#d5533f', gold: '#e8b34b', blue: '#4a7fc1', cream: '#f4ead2', flag: '#d84b3a', canvas: '#efe6d2',
};

// ------------------------------------------------------------------ геометрия

class Sprite {
  constructor(w, h, height) {
    this.w = w; this.h = h;
    this.top = height + 16;                   // запас над участком
    this.width = (w + h) * HW;
    this.height = (w + h) * HH + this.top;
    this.ox = h * HW;                         // экранная позиция верхнего угла участка
    this.oy = this.top;
    // Каждая деталь — элемент со своей 3D-рамкой; перед выводом элементы сортируются по глубине,
    // поэтому порядок вызовов в коде моделей не влияет на то, что окажется сверху
    this.items = [];
    this.cur = null;
    this.depth = 0;
  }
  get parts() { if (!this.cur) this.item([0, 0, 0, 0, 0, 0]); return this.cur.parts; }
  item(b) { this.cur = { b, parts: [], i: this.items.length }; this.items.push(this.cur); return this.cur; }
  // Высота постройки (по объёмным деталям: коробкам, крышам, цилиндрам)
  maxZ() { let z = 0; for (const it of this.items) if (it.g) z = Math.max(z, it.b[5]); return z; }
  // Рамка основного объёма (деталей выше половины высоты здания)
  mainBox() {
    const H = this.maxZ();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const it of this.items) if (it.g && it.b[5] >= H * 0.5) { x0 = Math.min(x0, it.b[0]); y0 = Math.min(y0, it.b[1]); x1 = Math.max(x1, it.b[2]); y1 = Math.max(y1, it.b[3]); }
    return x0 > x1 ? [0.1, 0.1, this.w - 0.1, this.h - 0.1] : [Math.max(0.03, x0), Math.max(0.03, y0), Math.min(this.w - 0.03, x1), Math.min(this.h - 0.03, y1)];
  }
  group(b, fn) {
    if (this.depth === 0) { this.item(b); this.cur.g = true; }
    this.depth++; fn(); this.depth--;
    return this;
  }
  p(x, y, z = 0) { return [this.ox + (x - y) * HW, this.oy + (x + y) * HH - z]; }
  pts(list) { return list.map(([x, y, z]) => this.p(x, y, z).map((v) => v.toFixed(1)).join(',')).join(' '); }
  poly(list, fill, stroke = shade(fill, 0.62), sw = 0.8) {
    if (this.depth === 0) {
      let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (const [x, y, z = 0] of list) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      this.item([x0, y0, x1, y1, z0, z1]);
    }
    this.parts.push(`<polygon points="${this.pts(list)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`);
    return this;
  }
  // Произвольный SVG: с рамкой — отдельный элемент, без рамки — дополнение к предыдущей детали
  raw(str, b = null) { if (b && this.depth === 0) this.item(b); this.parts.push(str); return this; }

  // Тень и площадка
  shadow(pad = 0.05, alpha = 0.18) {
    if(this.noShadow)return this;
    const { w, h } = this;
    if (this.depth === 0) this.item([0, 0, w + 0.25, h + 0.2, 0, 0]);
    this.parts.push(`<polygon points="${this.pts([[pad, pad, 0], [w + 0.25, pad + 0.1, 0], [w + 0.25, h + 0.2, 0], [pad, h - pad, 0]])}" fill="rgba(30,40,30,${alpha})"/>`);
    return this;
  }
  ground(fill, pad = 0.04) {
    const { w, h } = this;
    return this.poly([[pad, pad], [w - pad, pad], [w - pad, h - pad], [pad, h - pad]], fill, shade(fill, 0.8), 0.6);
  }

  // Параллелепипед: стены (передняя левая — светлее, правая — темнее) и крыша
  box(x0, y0, x1, y1, z0, z1, wall, top = null) {
    return this.group([x0, y0, x1, y1, z0, z1], () => this.boxFaces(x0, y0, x1, y1, z0, z1, wall, top));
  }
  boxFaces(x0, y0, x1, y1, z0, z1, wall, top) {
    this.poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(wall, 0.98));
    this.poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(wall, 0.76));
    this.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top || shade(wall, 1.12));
    return this;
  }

  // Двускатная крыша; конёк вдоль оси x (axis='x') или y
  gable(x0, y0, x1, y1, z, rise, roof, wall, axis = 'x', over = 0.08) {
    return this.group([x0 - over, y0 - over, x1 + over, y1 + over, z, z + rise], () => this.gableFaces(x0, y0, x1, y1, z, rise, roof, wall, axis, over));
  }
  gableFaces(x0, y0, x1, y1, z, rise, roof, wall, axis, over) {
    if (axis === 'x') {
      const ym = (y0 + y1) / 2;
      const a = x0 - over, b = x1 + over;
      this.poly([[a, y0 - over, z], [b, y0 - over, z], [b, ym, z + rise], [a, ym, z + rise]], shade(roof, 0.82));
      this.poly([[x1, y0, z], [x1, y1, z], [x1, ym, z + rise]], shade(wall, 0.78));
      this.poly([[a, y1 + over, z], [b, y1 + over, z], [b, ym, z + rise], [a, ym, z + rise]], roof);
      if (rise >= 7 && x1-x0 > .8) {
        for (let k=1;k<5;k++) {
          const y=ym+(y1+over-ym)*k/5, h=z+rise*(1-k/5);
          this.poly([[a,y,h],[b,y,h],[b,y-.016,h+.36],[a,y-.016,h+.36]],shade(roof,1.22),'none');
        }
      }
    } else {
      const xm = (x0 + x1) / 2;
      const a = y0 - over, b = y1 + over;
      this.poly([[x0 - over, a, z], [x0 - over, b, z], [xm, b, z + rise], [xm, a, z + rise]], shade(roof, 0.82));
      this.poly([[x0, y1, z], [x1, y1, z], [xm, y1, z + rise]], shade(wall, 0.96));
      this.poly([[x1 + over, a, z], [x1 + over, b, z], [xm, b, z + rise], [xm, a, z + rise]], shade(roof, 0.9));
    }
    return this;
  }

  // Шатровая (пирамидальная) крыша
  hip(x0, y0, x1, y1, z, rise, roof, over = 0.08) {
    return this.group([x0 - over, y0 - over, x1 + over, y1 + over, z, z + rise], () => this.hipFaces(x0, y0, x1, y1, z, rise, roof, over));
  }
  hipFaces(x0, y0, x1, y1, z, rise, roof, over) {
    const a = [x0 - over, y0 - over], b = [x1 + over, y0 - over], c = [x1 + over, y1 + over], d = [x0 - over, y1 + over];
    const apex = [(x0 + x1) / 2, (y0 + y1) / 2, z + rise];
    this.poly([[...a, z], [...b, z], apex], shade(roof, 0.8));
    this.poly([[...a, z], [...d, z], apex], shade(roof, 0.86));
    this.poly([[...d, z], [...c, z], apex], roof);
    this.poly([[...b, z], [...c, z], apex], shade(roof, 0.78));
    return this;
  }

  // Конус (шатёр, шалаш, ель)
  cone(cx, cy, r, z0, hgt, color, seg = 14) {
    return this.group([cx - r, cy - r, cx + r, cy + r, z0, z0 + hgt], () => this.coneFaces(cx, cy, r, z0, hgt, color, seg));
  }
  coneFaces(cx, cy, r, z0, hgt, color, seg) {
    const apex = [cx, cy, z0 + hgt];
    const tris = [];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z0];
      const p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z0];
      const am = (a0 + a1) / 2;
      const nx = Math.cos(am), ny = Math.sin(am);
      tris.push({ depth: nx + ny, light: 0.78 + 0.22 * ((ny - nx) * 0.5 + 0.5), p0, p1 });
    }
    tris.sort((u, v) => u.depth - v.depth);
    for (const t of tris) this.poly([t.p0, t.p1, apex], shade(color, t.light), shade(color, 0.7), 0.5);
    return this;
  }

  // Цилиндр (башня, силос, бочка)
  cylinder(cx, cy, r, z0, z1, color, top = null, seg = 16) {
    return this.group([cx - r, cy - r, cx + r, cy + r, z0, z1], () => this.cylFaces(cx, cy, r, z0, z1, color, top, seg));
  }
  cylFaces(cx, cy, r, z0, z1, color, top, seg) {
    const ring = (z) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
    });
    const lo = ring(z0), hi = ring(z1);
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      const am = ((i + 0.5) / seg) * Math.PI * 2;
      const nx = Math.cos(am), ny = Math.sin(am);
      if (nx + ny < -0.2) continue;
      this.poly([lo[i], lo[j], hi[j], hi[i]], shade(color, 0.72 + 0.28 * ((ny - nx) * 0.5 + 0.5)), shade(color, 0.72), 0.3);
    }
    this.poly(hi, top || shade(color, 1.12));
    return this;
  }

  // Окна на передней левой стене (плоскость y = yy) и правой (x = xx)
  windowsLeft(x0, x1, yy, z0, z1, cols, rows, color = '#3d5266', frame = null) {
    const dx = (x1 - x0) / cols, dz = (z1 - z0) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = x0 + dx * (i + 0.25), b = x0 + dx * (i + 0.75);
      const c = z0 + dz * (j + 0.22), d = z0 + dz * (j + 0.78);
      this.poly([[a, yy + 0.01, c], [b, yy + 0.01, c], [b, yy + 0.01, d], [a, yy + 0.01, d]], color, frame || shade(color, 0.6), 0.4);
    }
    return this;
  }
  windowsRight(y0, y1, xx, z0, z1, cols, rows, color = '#33465a', frame = null) {
    const dy = (y1 - y0) / cols, dz = (z1 - z0) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = y0 + dy * (i + 0.25), b = y0 + dy * (i + 0.75);
      const c = z0 + dz * (j + 0.22), d = z0 + dz * (j + 0.78);
      this.poly([[xx + 0.01, a, c], [xx + 0.01, b, c], [xx + 0.01, b, d], [xx + 0.01, a, d]], color, frame || shade(color, 0.6), 0.4);
    }
    return this;
  }
  doorLeft(x, yy, wdt, hgt, color = C.wood) {
    return this.poly([[x, yy + 0.01, 0], [x + wdt, yy + 0.01, 0], [x + wdt, yy + 0.01, hgt], [x, yy + 0.01, hgt]], color);
  }

  // Деревья, люди, флаги, дым
  tree(x, y, s = 1, color = C.leaf) {
    if (this.depth === 0) this.item([x - 0.06, y - 0.06, x + 0.06, y + 0.06, 0, 22 * s]);
    const [px, py] = this.p(x, y);
    this.parts.push(`<rect x="${(px - 1.6 * s).toFixed(1)}" y="${(py - 9 * s).toFixed(1)}" width="${(3.2 * s).toFixed(1)}" height="${(9 * s).toFixed(1)}" fill="${C.trunk}"/>`);
    this.parts.push(`<ellipse cx="${px.toFixed(1)}" cy="${(py - 14 * s).toFixed(1)}" rx="${(8 * s).toFixed(1)}" ry="${(7.5 * s).toFixed(1)}" fill="${color}" stroke="${shade(color, 0.7)}" stroke-width="0.7"/>`);
    this.parts.push(`<ellipse cx="${(px - 2.6 * s).toFixed(1)}" cy="${(py - 16.5 * s).toFixed(1)}" rx="${(3.6 * s).toFixed(1)}" ry="${(3 * s).toFixed(1)}" fill="${shade(color, 1.18)}"/>`);
    return this;
  }
  pine(x, y, s = 1, color = C.pine) {
    if (this.depth === 0) this.item([x - 0.06, y - 0.06, x + 0.06, y + 0.06, 0, 22 * s]);
    const [px, py] = this.p(x, y);
    this.parts.push(`<rect x="${(px - 1.3 * s).toFixed(1)}" y="${(py - 5 * s).toFixed(1)}" width="${(2.6 * s).toFixed(1)}" height="${(5 * s).toFixed(1)}" fill="${C.trunk}"/>`);
    for (let k = 0; k < 3; k++) {
      const yb = py - (4 + k * 5.5) * s, wdt = (8 - k * 2) * s, hh = 9 * s;
      this.parts.push(`<polygon points="${(px - wdt).toFixed(1)},${yb.toFixed(1)} ${(px + wdt).toFixed(1)},${yb.toFixed(1)} ${px.toFixed(1)},${(yb - hh).toFixed(1)}" fill="${shade(color, 1 + k * 0.06)}" stroke="${shade(color, 0.7)}" stroke-width="0.6"/>`);
    }
    return this;
  }
  person(x, y, color = C.red, s = 1, dir = 0, stride = 0, look = 0) {
    if (this.depth === 0) this.item([x - 0.03, y - 0.03, x + 0.03, y + 0.03, 0, 11 * s]);
    const [px, py] = this.p(x, y);
    const facing=dir===0||dir===3?1:-1, back=dir>=2;
    const skin=['#f1c195','#b97b56','#e7ab7c','#da966d'][look%4];
    const hair=['#71452c','#332e2b','#bf823d','#4d3e32'][look%4];
    this.parts.push(`<g transform="translate(${px} ${py}) scale(${s*facing} ${s})">
      <path d="M.36 -3L${.43-stride} ${-.89-Math.max(0,stride)*.48}" fill="none" stroke="#222e36" stroke-width="1.29" stroke-linecap="round"/>
      <path d="M-.62 -3.2L${-.52+stride} ${-.55-Math.max(0,-stride)*.52}" fill="none" stroke="#415064" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M-1.6 -6.4L.45 -7.3 1.86 -6.45 1.65 -3.1 .2 -2.72 -1.62 -3.3Z" fill="${color}"/>
      <path d="M-1.6 -6.4L.2 -6 .2 -2.72 -1.62 -3.3Z" fill="${shade(color,.74)}"/>
      <path d="M-1.32 -5.8l${-stride*.84-.33} 2.45" stroke="${shade(color,1.12)}" stroke-width="1.32" stroke-linecap="round"/>
      <circle cx="${-stride*.84-1.65}" cy="-3.24" r=".61" fill="${skin}"/>
      <rect x="-1.56" y="-10" width="3.42" height="3.55" rx="1.3" fill="${back?hair:skin}"/>
      <path d="M-1.66 -7.65Q-2.33 -10.6 .1 -10.6Q2 -10.5 2 -9.05L-.4 -9.2 -.65 -7.6Z" fill="${hair}"/>
      ${look%3===1?'<path d="M-1.9 -9.25Q-.9 -12.1 1.6 -10L2.6 -9.1Z" fill="#e1ae53"/>':''}
      ${look%3===2?'<path d="M-2.12 -5.85L-.7 -5.38 -.72 -3.18 -2.44 -3.6Z" fill="#774c35"/>':''}
    </g>`);
    return this;
  }
  flag(x, y, z, color = C.flag, pole = 18) {
    if (this.depth === 0) this.item([x - 0.01, y - 0.01, x + 0.01, y + 0.01, z, z + pole]);
    const [px, py] = this.p(x, y, z);
    this.parts.push(`<line x1="${px}" y1="${py}" x2="${px}" y2="${py - pole}" stroke="#555" stroke-width="1.2"/>`);
    this.parts.push(`<path d="M${px} ${py - pole} l9 2.5 l-9 3 z" fill="${color}"/>`);
    return this;
  }
  smoke(x, y, z) {
    if (this.depth === 0) this.item([x - 0.04, y - 0.04, x + 0.04, y + 0.04, z, z + 22]);
    const [px, py] = this.p(x, y, z);
    for (let k = 0; k < 3; k++) {
      this.parts.push(`<circle cx="${(px + k * 3).toFixed(1)}" cy="${(py - 4 - k * 6).toFixed(1)}" r="${(3 + k * 1.4).toFixed(1)}" fill="rgba(220,220,220,${0.55 - k * 0.14})"/>`);
    }
    return this;
  }
  fire(x, y, z = 0, s = 1) {
    if (this.depth === 0) this.item([x - 0.08, y - 0.08, x + 0.08, y + 0.08, z, z + 14 * s]);
    const [px, py] = this.p(x, y, z);
    this.parts.push(`<path d="M${px - 4 * s} ${py} q${4 * s} ${-14 * s} ${8 * s} 0 z" fill="#f08a2c"/>`);
    this.parts.push(`<path d="M${px - 2 * s} ${py} q${2 * s} ${-8 * s} ${4 * s} 0 z" fill="#ffd25a"/>`);
    return this;
  }
  icon(x, y, z, sym, bg = '#fff', fg = C.red) {
    // Знак выступает за стекло и рамы фасада, но остаётся позади соседних корпусов.
    // Учитываем весь диск (7 пикселей с обводкой), включая наклон оси x.
    const front = y + .04, half = 7 / HW, height = 7 + half * HH;
    if (this.depth === 0) this.item([x-half, front, x+half, front, z-height, z+height]);
    const [px, py] = this.p(x, front, z);
    this.parts.push(`<circle cx="${px}" cy="${py}" r="6.5" fill="${bg}" stroke="${shade(fg, 0.7)}" stroke-width="0.8"/>`);
    if (sym === 'cross') this.parts.push(`<path d="M${px - 1.6} ${py - 4.2}h3.2v2.6h2.6v3.2h-2.6v2.6h-3.2v-2.6h-2.6v-3.2h2.6z" fill="${fg}"/>`);
    if (sym === 'star') this.parts.push(`<path d="M${px} ${py - 4.5}l1.3 3 3.2.3-2.4 2.1.7 3.2L${px} ${py + 2.4}l-2.8 1.7.7-3.2-2.4-2.1 3.2-.3z" fill="${fg}"/>`);
    if (sym === 'coin') this.parts.push(`<text x="${px}" y="${py + 3}" font-size="8" font-weight="700" text-anchor="middle" fill="${fg}" font-family="sans-serif">$</text>`);
    if (sym === 'book') this.parts.push(`<path d="M${px - 4} ${py - 3}h3.5q.5 0 .5 .5v6q-.5-.5-1-.5h-3zM${px + 4} ${py - 3}h-3.5q-.5 0-.5 .5v6q.5-.5 1-.5h3z" fill="${fg}"/>`);
    if (sym === 'drop') this.parts.push(`<path d="M${px} ${py - 4.5}q4 5 0 8q-4-3 0-8z" fill="${fg}"/>`);
    return this;
  }

  svg() {
    const body = isoSort(this.items, (b) => this.screenBox(b)).map((it) => it.parts.join('')).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width * RES}" height="${this.height * RES}" viewBox="0 0 ${this.width} ${this.height}">${body}</svg>`;
  }
  screenBox([x0, y0, x1, y1, z0, z1]) {
    // Экранная рамка 3D-рамки (с запасом на обводку и деревья)
    const xs = [this.p(x0, y1)[0], this.p(x1, y0)[0]];
    const top = this.p(x0, y0, z1)[1], bottom = this.p(x1, y1, z0)[1];
    return [Math.min(...xs) - 2, top - 3, Math.max(...xs) + 2, bottom + 2];
  }
}

// Сортировка деталей для изометрии: деталь A рисуется раньше B, если A целиком позади B
// хотя бы по одной оси (меньше x, меньше y или ниже по z) и их изображения пересекаются.
// Если по рамкам порядок не определить (детали вложены друг в друга), остаётся порядок из кода.
function isoSort(items, scr) {
  const n = items.length;
  if (n < 2) return items;
  const E = 1e-6;
  const sb = items.map((it) => scr(it.b));
  const rel = (A, B) => {
    let order = 0;
    for (let ax = 0; ax < 3; ax++) {
      const a0 = A[ax === 2 ? 4 : ax], a1 = A[ax === 2 ? 5 : ax + 2], b0 = B[ax === 2 ? 4 : ax], b1 = B[ax === 2 ? 5 : ax + 2];
      const ab = a1 <= b0 + E, ba = b1 <= a0 + E;
      if (ab === ba) continue;
      const direction = ab ? -1 : 1;
      // Противоположные разделяющие оси: через оба объёма не проходит
      // ни один луч камеры. Лишнее ребро здесь создаёт циклы сортировки.
      if (order && order !== direction) return null;
      order = direction;
    }
    return order;
  };
  // Детали проникают друг в друга. Если одна лежит внутри площади другой (окно на стене, полоса на борту,
  // колесо на боку), её задумали поверх — порядок из кода. Иначе ближе к зрителю та, чей центр
  // дальше по x+y и выше (так бампер спереди виден, а сзади — скрыт кузовом).
  const inside = (A, B) => A[0] >= B[0] - E && A[2] <= B[2] + E && A[1] >= B[1] - E && A[3] <= B[3] + E;
  const tie = (A, B) => {
    // плоские детали (полотно дороги, разметка, газон) лежат слоями — как задумано в коде
    if (A[5] - A[4] < 0.5 || B[5] - B[4] < 0.5) return -1;
    if (inside(A, B) || inside(B, A)) return -1;
    const da = (A[0] + A[2] + A[1] + A[3]) / 2 + (A[4] + A[5]) / 32, db = (B[0] + B[2] + B[1] + B[3]) / 2 + (B[4] + B[5]) / 32;
    return Math.abs(da - db) < 1e-4 ? -1 : da < db ? -1 : 1;
  };
  const after = Array.from({ length: n }, () => []);
  const indeg = new Int32Array(n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = sb[i], b = sb[j];
    if (a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]) continue;
    let r = rel(items[i].b, items[j].b);
    if (r === null) continue;
    if (r === 0) r = tie(items[i].b, items[j].b);
    if (r < 0) { after[i].push(j); indeg[j]++; } else { after[j].push(i); indeg[i]++; }
  }
  const out = [], done = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0) { pick = i; break; }
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i]) { pick = i; break; } // цикл — берём самую раннюю
    done[pick] = 1; out.push(items[pick]);
    for (const j of after[pick]) indeg[j]--;
  }
  return out;
}

// ------------------------------------------------------------------ здания

// Общие заготовки
// Ограда из четырёх стен: сплошной короб закрыл бы то, что стоит внутри двора
function walls(s, x0, y0, x1, y1, h, col, t = 0.06) {
  const top = shade(col, 1.12);
  s.box(x0, y0, x1, y0 + t, 0, h, col, top);
  s.box(x0, y0 + t, x0 + t, y1 - t, 0, h, col, top);
  s.box(x1 - t, y0 + t, x1, y1 - t, 0, h, col, top);
  s.box(x0, y1 - t, x1, y1, 0, h, col, top);
}
function house(s, x0, y0, x1, y1, h, wall, roof, rise = 10, axis = 'x', win = '#46607a') {
  s.box(x0, y0, x1, y1, 0, h, wall);
  if (h > 8) {
    s.windowsLeft(x0, x1, y1, 2, h - 2, Math.max(1, Math.round((x1 - x0) * 2.5)), Math.max(1, Math.round(h / 11)), win);
    s.windowsRight(y0, y1, x1, 2, h - 2, Math.max(1, Math.round((y1 - y0) * 2.5)), Math.max(1, Math.round(h / 11)), shade(win, 0.85));
  }
  s.gable(x0, y0, x1, y1, h, rise, roof, wall, axis);
}
function fieldRows(s, x0, y0, x1, y1, color) {
  s.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], color);
  const n = 6;
  for (let k = 1; k < n; k++) {
    const t = x0 + ((x1 - x0) * k) / n;
    s.poly([[t - 0.03, y0 + 0.05], [t + 0.03, y0 + 0.05], [t + 0.03, y1 - 0.05], [t - 0.03, y1 - 0.05]], shade(color, 0.82), 'none', 0);
  }
}
function fence(s, x0, y0, x1, y1, color = C.wood) {
  s.box(x0,y1-.02,x1,y1+.02,2,4,color);
  s.box(x1-.02,y0,x1+.02,y1,2,4,color);
  const posts = [];
  for (let t = 0; t <= 1.001; t += 0.25) posts.push([x0 + (x1 - x0) * t, y1], [x1, y0 + (y1 - y0) * t]);
  for (const [x, y] of posts) s.box(x - 0.03, y - 0.03, x + 0.03, y + 0.03, 0, 6, color);
}
function tower(s, x, y, r, h, color, roof) {
  s.cylinder(x, y, r, 0, h, color);
  s.cone(x, y, r + 0.06, h, 12, roof);
}

// Мелкие архитектурные элементы в координатах участка.
function porch(s, x, y, w, h, color) {
  const a = x - w / 2, b = x + w / 2;
  s.group([a,y,b,y+.14,0,h+2], () => {
    s.box(a,y,b,y+.05,0,h,'#233e48');
    s.windowsLeft(a,b,y+.05,1,h,2,1,'#83bdc1','#c4ded3');
    s.box(a-.02,y,b+.02,y+.14,0,1.3,'#b7b2a1');
    s.box(a-.03,y,b+.03,y+.14,h,h+1.6,color);
    for (const edge of [a,b]) s.box(edge-.014,y+.08,edge+.014,y+.11,1,h,C.cream);
  });
}

function awning(s, x, y, z, width, color, n = 7) {
  s.group([x,y,x+width,y+.18,z-4,z], () => {
    for (let k=0;k<n;k++) {
      const a=x+k*width/n, b=a+width/n, c=k%2?C.cream:color;
      s.poly([[a,y,z],[b,y,z],[b,y+.18,z-2],[a,y+.18,z-2]],c,'none');
      s.poly([[a,y+.18,z-2],[b,y+.18,z-2],[b,y+.18,z-4],[a,y+.18,z-4]],shade(c,.84),'none');
    }
  });
}

function canopy(s, x, y, w, h, color) {
  for (const a of [x,x+w]) {
    s.box(a-.024,y-.03,a+.024,y+.03,0,h,C.wood);
    s.box(a-.024,y+.36,a+.024,y+.42,0,h-2,C.wood);
  }
  s.gable(x,y-.05,x+w,y+.42,h,5,color,C.hide,'x',.025);
  awning(s,x,y+.43,h,w,color,5);
}

function bed(s,x,y,w,color=C.red,z=0) {
  s.group([x,y,x+w,y+.13,z,z+6],()=>{
    s.box(x,y,x+w,y+.13,z,z+2,'#ac7650');
    s.box(x,y,x+w,y+.13,z+2,z+4,'#42784b','#73a94e');
    for(let i=0;i<4;i++) {
      const a=x+w*(i+.5)/4;
      s.box(a-.025,y+.06,a+.025,y+.11,z+4,z+5.4,i%2?color:'#ffe19b');
    }
  });
}

function clockFace(s,x,y,z) {
  const [a,b]=s.p(x,y,z);
  s.raw(`<g transform="translate(${a} ${b}) skewY(26.56) scale(.8 1)"><circle r="5.6" fill="#fff1bc" stroke="#553b2c" stroke-width="1.3"/><path d="M-3 -1L0 0V-4" fill="none" stroke="#46342b" stroke-width="1.2"/></g>`,[x,y,x,y,z-6,z+6]);
}

function lantern(s,x,y,h) {
  s.box(x-.025,y-.025,x+.025,y+.025,0,h,C.beam);
  s.box(x-.07,y-.07,x+.07,y+.07,h,h+5,'#ffb243','#ffefbc');
  s.hip(x-.07,y-.07,x+.07,y+.07,h+5,3,C.slate,.02);
}

function crates(s,x,y,color=C.wood2) {
  // Поддон, ящики и планки образуют один объект на земле.
  s.group([x-.02,y-.02,x+.44,y+.2,0,13], () => {
    s.box(x-.02,y-.02,x+.44,y+.2,0,1,C.beam);
    for (const [a,z] of [[x,1],[x+.22,1],[x+.11,7]]) {
      s.box(a,y,a+.2,y+.18,z,z+6,color);
      s.poly([[a,y+.185,z],[a+.04,y+.185,z],[a+.2,y+.185,z+6],[a+.16,y+.185,z+6]],'#edc78d','none');
    }
  });
}

function tentFlap(s,x,y,r,h) {
  const a = y+r;
  s.poly([[x-r*.41,a,0],[x+r*.41,a,0],[x,a-r*.42,h*.46]],'#462e22','#edbf84',1.2);
  s.cone(x,y,r*.54,h*.53,h*.49,'#c27b46',10);
}

function skylight(s,x,y,z,w,d) {
  s.group([x,y,x+w,y+d,z,z+6],()=>{
    s.box(x,y,x+w,y+d,z,z+2,'#476070');
    s.gable(x,y,x+w,y+d,z+2,4,'#69afbc','#427b8c','x',.01);
    for(let a=x+.1;a<x+w;a+=.14)
      s.poly([[a,y,z+2],[a+.02,y,z+2],[a+.02,y+d/2,z+6],[a+.02,y+d,z+2],[a,y+d,z+2],[a,y+d/2,z+6]],'#e4eee6','none');
  });
}

function drum(s,x,y,r,z,color) {
  s.group([x-r,y-r,x+r,y+r,z,z+9],()=>{
    s.cylinder(x,y,r,z,z+6,color);
    s.cylinder(x,y,r+.015,z+5,z+6,C.cream);
    s.cone(x,y,r+.02,z+6,3,C.slate);
  });
}

function floodlight(s,x,y,h) {
  s.box(x-.02,y-.02,x+.02,y+.02,0,h,C.steel);
  s.box(x-.12,y-.04,x+.12,y+.04,h,h+6,'#354658');
  s.windowsLeft(x-.12,x+.12,y+.04,h,h+6,3,2,'#fff6bf','#fff6bf');
}

function depot(s,x,y,w,z,count,color) {
  for(let i=0;i<count;i++) {
    const a=x+i*w/count+.035, b=x+(i+1)*w/count-.035;
    s.group([a,y,b,y+.05,0,z],()=>{
      s.box(a,y,b,y+.03,0,z,color);
      s.windowsLeft(a,b,y+.03,z*.42,z*.88,3,1,'#233e48','#a3ccdc');
      for(let k=2;k<z*.45;k+=2) s.box(a,y+.03,b,y+.04,k,k+.45,shade(color,.76));
    });
  }
}

function sunDeck(s,x,y,z,cols,rows) {
  for(let i=0;i<cols;i++) for(let j=0;j<rows;j++){
    const a=x+i*.27,b=y+j*.22;
    s.poly([[a,b,z+3],[a+.25,b,z+3],[a+.25,b+.19,z+.6],[a,b+.19,z+.6]],'#28547b','#a5d6e5',.6);
  }
}

function fountain(s,x,y,z) {
  const [a,b]=s.p(x,y,z);
  s.raw(`<g transform="translate(${a} ${b})" fill="none" stroke-linecap="round"><path d="M-9 0Q-7 -18 0 -7Q7 -18 9 0M0 0V-16" stroke="#4aa9d1" stroke-width="2.4"/><path d="M-9 0Q-7 -18 0 -7Q7 -18 9 0M0 0V-16" stroke="#d7faff" stroke-width=".9"/></g>`,[x,y,x,y,z,z+16]);
}


const B = {};

// --- Первобытная эпоха
B.fire_pit = (s) => {
  s.ground('#a6ae69');
  for(const [x,y,r] of [[1,1,.8],[.54,.48,.41],[1.28,1.56,.39]]){
    const points=[];
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,rr=r*(1+Math.sin(i*7)*.09);
      points.push([x+rr*Math.cos(a),y+rr*Math.sin(a)]);
    }
    s.poly(points,'#ceac77','none');
  }
  s.cylinder(1,1,.42,0,1.2,'#695141');
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; s.box(1 + Math.cos(a) * 0.38 - 0.06, 1 + Math.sin(a) * 0.38 - 0.06, 1 + Math.cos(a) * 0.38 + 0.06, 1 + Math.sin(a) * 0.38 + 0.06, 0, 3, C.rock); }
  s.fire(1, 1, 2, 1.3);
  s.cone(0.45, 0.45, 0.32, 0, 22, C.hide);
  s.box(1.55, 0.2, 1.85, 0.6, 0, 5, C.wood);
  s.person(1.6, 1.5, '#8c5a3a'); s.person(1.4, 1.7, '#b0763f'); s.person(0.6, 1.6, '#7d4f33');
  for(const x of [.21,.51])s.box(x,1.65,x+.042,1.69,0,18,C.beam);
  s.box(.16,1.63,.65,1.7,16,18,C.log);
  s.poly([[.24,1.7,16],[.52,1.7,16],[.52,1.7,8],[.39,1.7,5],[.24,1.7,8]],'#ae5036');
  s.poly([[.29,1.71,12],[.38,1.71,15],[.47,1.71,12],[.38,1.71,9]],'#efd594','none');
  tentFlap(s,.45,.45,.32,22);
  lantern(s,1.8,.85,16);
  crates(s,.28,1.14);
};
B.hut = (s, v = 0) => {
  const hide = ['#d69854', '#dea968', '#c6794d'][v];
  s.shadow();
  if(v===1){
    s.box(.14,.16,.82,.8,0,7,'#88603f');
    s.gable(.14,.16,.82,.8,7,16,C.thatch,C.wood2,'y',.07);
    for(const y of [.12,.42,.76])s.poly([[.5,y,24],[.89,y,7],[.89,y+.038,7],[.5,y+.038,24]],C.beam,'none');
    s.doorLeft(.34,.81,.24,7,'#49362d');
    for(const x of [.17,.7])s.box(x,.8,x+.062,.84,0,9,C.log);
    s.box(.45,.11,.5,.9,22,24,'#8e653a');
    s.cylinder(.73,.88,.087,0,4,'#a75238','#72442d');
    return;
  }
  if(v===2){
    s.cylinder(.48,.47,.35,0,11,'#cc9661');
    for(const z of [1,8,10])s.cylinder(.48,.47,.36,z,z+1,'#75513a');
    s.cone(.48,.47,.435,10,12,'#946335',12);
    s.cone(.48,.47,.39,13,12,'#dfaf62',12);
    s.doorLeft(.36,.82,.21,9,'#432f27');
    for(const x of [.3,.57])s.box(x,.81,x+.052,.92,0,10,C.wood);
    s.box(.27,.75,.66,.97,9,10.6,'#ae6038');
    s.pine(.1,.61,.53);
    return;
  }
  s.cylinder(.48,.48,.41,0,2,'#90734c');
  s.group([.1,.1,.86,.86,2,31], () => {
    s.cylinder(.48,.48,.34,2,7,'#98613c');
    s.cone(.48,.48,.4,6,19 + v,hide,12);
    s.cone(.48,.48,.27,14,12 + v,shade(hide,1.18),12);
    for (const dir of [-1,1]) {
      s.poly([[.46,.48,23],[.5,.48,23],[.5+dir*.1,.48,31]],C.beam);
    }
    s.poly([[.34,.83,1],[.63,.83,1],[.49,.72,15]],'#39281f','#f4c679',1.2);
  });
  s.box(.71,.74,.87,.85,0,3,C.log);
  s.box(.74,.76,.83,.84,3,5,C.wood2);
  s.pine(.13,.82,.6);
};
B.hunting_grounds = (s) => {
  s.ground(mix(C.grass, C.dirt, 0.35));
  s.pine(0.4, 0.4, 1.2); s.tree(0.4, 1.5, 1.1); s.pine(1.6, 0.35, 1);
  s.box(1.2, 1.1, 1.8, 1.7, 0, 3, C.wood2);
  s.box(1.3, 1.2, 1.7, 1.6, 3, 4, '#c08a5c');
  s.person(1.0, 1.3, '#7a5233'); s.person(1.4, 0.8, '#94643f');
  canopy(s,1.18,1.12,.62,15,C.hide2);
  s.pine(1.7,.32,1.15);
};
B.craft_camp = (s) => {
  s.ground(C.dirt);
  for (let k = 0; k < 4; k++) s.cylinder(0.4 + k * 0.12, 0.45, 0.07, 0, 6 + k, C.log);
  s.box(0.2, 1.1, 1.0, 1.4, 0, 6, C.log);
  s.cone(1.45, 0.6, 0.35, 0, 20, C.hide2);
  s.box(1.2, 1.3, 1.6, 1.7, 0, 5, C.rock);
  s.person(1.0, 0.9, '#8a5b3a');
  tentFlap(s,1.45,.6,.35,20);
  canopy(s,.2,1.04,.78,15,C.thatch);
};
B.barter_ground = (s) => {
  s.ground(C.path);
  for (const [x, y, c] of [[0.5, 0.5, '#d4a24c'], [1.4, 0.6, '#b8603e'], [0.6, 1.4, '#8aa14a']]) { s.box(x - 0.25, y - 0.2, x + 0.25, y + 0.2, 0, 3, C.hide); s.box(x - 0.18, y - 0.14, x + 0.18, y + 0.14, 3, 5, c); }
  s.person(1.2, 1.3, '#a05d3a'); s.person(1.5, 1.2, '#7b4f30');
  canopy(s,.22,.24,.56,14,C.tile);
  canopy(s,1.08,.34,.64,14,'#43867e');
  crates(s,1.25,1.62);
};
B.healer_tent = (s) => {
  s.ground(mix(C.grass, C.fertile, 0.5));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) s.tree(1.25 + i * 0.25, 1.35 + j * 0.3, 0.35, ['#7cad4f', '#c8b45a', '#a6c46b'][i]);
  s.cone(0.75, 0.7, 0.55, 0, 26, '#e7dcc2');
  s.icon(0.75, 0.7, 34, 'drop', '#fff', '#5b9b4e');
  tentFlap(s,.75,.7,.55,26);
  bed(s,.25,1.62,.65,'#84569b');
  lantern(s,1.52,.62,14);
};
B.watch_post = (s) => {
  s.shadow();
  for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) s.box(x - 0.04, y - 0.04, x + 0.04, y + 0.04, 0, 26, C.wood);
  s.box(0.18, 0.18, 0.82, 0.82, 26, 29, C.wood2);
  s.cone(0.5, 0.5, 0.42, 29, 12, C.thatch);
  for(let z=4;z<26;z+=5) s.box(.26,.76,.73,.81,z,z+1.4,C.wood2);
  s.flag(.5,.5,40,C.tile,10);
};
B.hunter_band = (s) => {
  s.ground(mix(C.grass, C.dirt, 0.5));
  s.cone(0.6, 0.6, 0.38, 0, 22, C.hide2); s.cone(1.45, 0.65, 0.34, 0, 20, C.hide);
  for (let k = 0; k < 4; k++) s.box(0.5 + k * 0.25, 1.5, 0.55 + k * 0.25, 1.55, 0, 16, C.wood);
  s.fire(1.2, 1.25, 0, 0.8); s.person(0.8, 1.4, '#6d4a30'); s.person(1.6, 1.4, '#6d4a30');
  tentFlap(s,.6,.6,.38,22); tentFlap(s,1.45,.65,.34,20);
  s.pine(.2,1.42,.85);
};
B.pit_prison = (s) => {
  s.ground(C.dirt);
  s.poly([[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [0.5, 1.5]], '#5a4532');
  for (let k = 0; k < 5; k++) s.box(0.5 + k * 0.25 - 0.03, 0.5, 0.5 + k * 0.25 + 0.03, 1.5, 0, 2, C.wood);
  s.person(1.7, 1.2, '#7a4f33');
  for(const y of [.42,1.5]) s.box(.38,y,1.62,y+.08,0,4,C.log);
  canopy(s,.22,.08,.51,16,C.hide2);
  lantern(s,1.72,1.64,12);
};
B.bonfire_glade = (s) => {
  s.ground(C.grass3);
  s.fire(1, 1, 0, 1.8);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; s.person(1 + Math.cos(a) * 0.55, 1 + Math.sin(a) * 0.55, ['#c96b3c', '#7d4f33', '#d6a24c', '#8a5a3a', '#a65a3a'][k]); }
  s.tree(0.25, 1.75, 0.9); s.tree(1.75, 0.25, 0.9);
  s.pine(.38,.38,1.3);
  s.pine(.75,.24,.95);
  for(const x of [.27,1.35]) s.box(x,1.7,x+.42,1.8,0,4,C.log);
};

// --- Средние века
B.town_hall_m = (s) => {
  s.ground(C.stone2);
  s.box(0.2, 0.3, 1.8, 1.6, 0, 22, C.stone);
  s.windowsLeft(0.2, 1.8, 1.6, 4, 20, 4, 2, '#3c4b5c');
  s.windowsRight(0.3, 1.6, 1.8, 4, 20, 3, 2, '#34404e');
  for(const x of [.21,.57,.99,1.38,1.74])s.box(x,1.59,x+.045,1.64,1,22,C.beam);
  for(const z of [2,12,21]){
    s.box(.17,1.59,1.83,1.635,z-1,z,C.beam);
    s.box(1.794,.3,1.83,1.63,z-1,z,C.beam);
  }
  s.gable(0.2, 0.3, 1.8, 1.6, 22, 14, C.tile, C.stone, 'x');
  s.box(1.3, 1.1, 1.7, 1.5, 0, 40, C.stone2);
  s.box(1.23,1.03,1.77,1.57,39,41,'#654830','#d2a966');
  s.hip(1.26,1.06,1.74,1.54,41,17,'#3f5964');
  clockFace(s,1.5,1.53,34);
  s.flag(1.5, 1.3, 58, C.red, 12);
  s.box(1.37,1.51,1.62,1.54,8,22,C.beam);
  s.windowsRight(1.11,1.48,1.71,23,37,2,1,'#584838');
  porch(s,.84,1.61,.42,11,C.tile);
  for(const a of [.28,1.17]) bed(s,a,1.76,.36);
  lantern(s,1.79,1.76,18);
};
// Коттеджи и городские дома используют одну геометрию фасада.
function streetHouse(s, v, brick) {
  const roof = (brick ? ['#445568','#844439','#3b685f'] : ['#ce9546','#ac5032','#697956'])[v];
  const wall = (brick ? ['#bb5941','#cc8051','#a74738'] : ['#a96639','#915432','#b77a48'])[v];
  const trim = brick ? '#ffe2b1' : '#f6ca83';
  const h = (brick ? 26 : 14) + (v === 1 ? 3 : 0);
  s.shadow();
  s.group([.08,.08,.91,.92,0,h+19], () => {
    s.box(.09,.1,.87,.81,0,3,'#69615c');
    s.box(.12,.13,.84,.78,3,h,wall);
    if (!brick) {
      for (let z=5;z<h;z+=2.6) s.box(.1,.11,.86,.8,z,z+.45,wall);
    } else {
      s.box(.1,.78,.86,.8,13,14.4,trim);
      s.box(.84,.12,.86,.78,13,14.4,trim);
      s.windowsLeft(.13,.83,.79,15,h-1,3,1,'#34465b',trim);
    }
    s.windowsRight(.13,.77,.86,3,h-1,2,brick?2:1,'#334453',trim);
    s.windowsLeft(.13,.58,.8,3,13,2,1,'#ffcc6d','#44332b');
    s.doorLeft(.59,.805,.17,10,'#343f44');
    s.box(.55,.79,.8,.93,10,11,roof);
    s.box(.53,.8,.82,.96,0,1.5,'#b7ac97');
    s.box(.08,.78,.88,.82,h-1.6,h,trim);
    s.box(.84,.09,.88,.78,h-1.6,h,trim);
    if (v === 1) s.hip(.1,.11,.86,.8,h,15,roof,.06);
    else s.gable(.1,.11,.86,.8,h,12,roof,wall,'x',.06);
    for (let i=1;v !== 1 && i<5;i++) {
      const y=.86-.405*i/5, z=h+12*i/5;
      s.poly([[.04,y,z],[.92,y,z],[.92,y-.01,z+.35],[.04,y-.01,z+.35]],shade(roof,1.24),'none');
    }
    if (v !== 1) s.windowsRight(.38,.54,.865,h,h+8,1,1,'#ffce87',trim);
    if(v===2){
      s.box(.47,.52,.71,.76,h+3,h+11,trim);
      s.gable(.47,.52,.71,.76,h+11,5,roof,trim,'y',.028);
      s.windowsLeft(.48,.7,.77,h+4,h+10,1,1,'#314251');
    }
    const x = v === 2 ? .18 : .61;
    s.box(x,.33,x+.12,.46,h+8,h+17,'#804532');
    s.box(x-.02,.31,x+.14,.48,h+16,h+18,trim,'#493830');
  });
  s.tree(.23,.94,.62,v===1?'#cf7030':'#65913e');
}
B.log_house = (s, v = 0) => streetHouse(s, v, false);
B.mill_farm = (s) => {
  fieldRows(s, 0.05, 0.05, 1.95, 1.95, '#d7bf62');
  s.box(1.15, 0.2, 1.75, 0.8, 0, 12, C.plaster); s.gable(1.15, 0.2, 1.75, 0.8, 12, 9, C.thatch, C.plaster, 'y');
  s.cylinder(0.55, 0.55, 0.28, 0, 26, C.stone);
  for(const z of [2,13,24])s.cylinder(.55,.55,.3,z,z+1.6,'#825336');
  s.doorLeft(.455,.84,.19,10,C.beam);
  s.windowsRight(.45,.65,.835,14,23,1,1,'#3f5460','#fff0c1');
  s.cone(0.55, 0.55, 0.32, 26, 12, C.tile);
  const [mx, my] = s.p(0.55, 0.83, 28);
  for (const angle of [37,127,217,307]) {
    s.raw(`<g transform="translate(${mx} ${my}) rotate(${angle}) skewX(-12)"><path d="M5 0L22 0 22 5 6 3Z" fill="#fff1ca" stroke="#996747" stroke-width=".7"/><path d="M9 0v3.5M13 0v4M17 0v4.5" stroke="#b48b55" stroke-width=".75"/><path d="M0 0H23" stroke="#69432b" stroke-width="1.6"/></g>`);
  }
  s.raw(`<circle cx="${mx}" cy="${my}" r="2.6" fill="#543b2a"/>`);
  crates(s,1.36,1.55);
  s.doorLeft(1.32,.81,.2,9,C.beam);
  fence(s,.1,1.2,1.05,1.91);
};
B.smithy = (s) => {
  s.ground(C.dirt);
  s.box(0.15, 0.2, 1.1, 1.0, 0, 14, C.stone); s.gable(0.15, 0.2, 1.1, 1.0, 14, 9, C.slate, C.stone, 'x');
  s.box(0.75, 0.3, 0.95, 0.5, 14, 30, C.stone2); s.smoke(0.85, 0.4, 32);
  s.box(1.2, 1.1, 1.85, 1.8, 0, 9, C.wood2); s.gable(1.2, 1.1, 1.85, 1.8, 9, 7, C.thatch, C.wood2, 'y');
  for (let k = 0; k < 3; k++) s.cylinder(0.5 + k * 0.15, 1.6, 0.07, 0, 5, C.log);
  s.fire(0.6, 1.02, 0, 0.6);
  s.fire(.5,1.04,1,1.25);
  s.box(.72,.27,.98,.53,29,32,C.brick2);
  crates(s,1.34,.4);
};
B.market = (s) => {
  s.ground(C.stone);
  const stalls = [[0.25, 0.25, '#c9573f'], [1.05, 0.25, '#e0b14a'], [0.25, 1.05, '#4f86b8'], [1.05, 1.05, '#7aa84c']];
  for (const [x, y, c] of stalls) {
    s.box(x + 0.05, y + 0.05, x + 0.65, y + 0.65, 0, 6, C.wood2);
    for (const [a, b] of [[x, y], [x + 0.7, y], [x, y + 0.7], [x + 0.7, y + 0.7]]) s.box(a - 0.02, b - 0.02, a + 0.02, b + 0.02, 0, 13, C.wood);
    s.gable(x, y, x + 0.7, y + 0.7, 13, 6, c, C.wood, 'x', 0.02);
    for(let i=0;i<4;i++){
      const a=x+i*.18;
      s.poly([[a,y+.34,19.1],[a+.08,y+.34,19.1],[a+.08,y+.72,13.2],[a,y+.72,13.2]],'#fbe3b6','none');
      s.cylinder(a+.09,y+.59,.056,6,8,['#e8bb50','#86a145','#ac4e32','#e8bb50'][i]);
    }
  }
  s.person(0.95, 0.95, '#6c4b9a'); s.person(0.8, 1.9, '#b8433a');
  for(const x of [.15,1.1]) for(const y of [.82,1.77]) awning(s,x,y,13,.7,x<1?C.tile:'#247a76');
  lantern(s,.97,.99,21);
};
B.infirmary = (s) => {
  s.ground(mix(C.grass, C.fertile, 0.4));
  house(s, 0.15, 0.2, 1.35, 1.0, 16, C.plaster, C.tile, 12, 'x', '#4b5f73');
  s.box(0.2, 1.15, 0.9, 1.85, 0, 10, C.stone); s.gable(0.2, 1.15, 0.9, 1.85, 10, 8, C.tile, C.stone, 'y');
  for (let i = 0; i < 3; i++) s.tree(1.35 + i * 0.2, 1.5, 0.4, '#7cb257');
  s.box(1.59,1.04,1.65,1.1,0,20,C.beam);
  s.icon(1.62, 1.1, 18, 'cross', '#fff', C.red);
  bed(s,1.07,1.78,.7,'#ad66a8');
  porch(s,.56,1.85,.29,7,C.tile);
  s.box(.24,.35,.37,.48,21,32,C.brick);
};
B.guard_house = (s) => {
  s.shadow(); s.box(0.15, 0.15, 0.85, 0.85, 0, 22, C.stone);
  s.windowsLeft(0.15, 0.85, 0.85, 8, 20, 2, 1, '#2f3a46'); s.windowsRight(0.15, 0.85, 0.85, 8, 20, 2, 1, '#2a333e');
  for (let k = 0; k < 4; k++) s.box(0.15 + k * 0.2, 0.75, 0.25 + k * 0.2, 0.85, 22, 26, C.stone2);
  s.flag(0.5, 0.5, 22, '#2f5fa8', 16); s.person(0.95, 0.5, '#2f5fa8');
  porch(s,.48,.85,.3,10,C.slate);
  s.box(.12,.12,.88,.88,19,21,C.cream);
  s.flag(.35,.38,22,C.gold,17);
};
B.garrison = (s) => {
  s.ground(C.stone2);
  walls(s, 0.1, 0.1, 1.9, 1.9, 9, C.stone);
  s.box(0.35, 0.35, 1.65, 1.65, 0, 2, C.stone2, '#b1a893');
  s.box(0.5, 0.5, 1.3, 1.1, 0, 18, C.stone); s.gable(0.5, 0.5, 1.3, 1.1, 18, 9, C.slate, C.stone);
  tower(s, 1.7, 1.7, 0.22, 26, C.stone, C.slate); tower(s, 0.3, 1.7, 0.2, 22, C.stone, C.slate);
  s.flag(1.7, 1.7, 38, C.red, 14);
  porch(s,.93,1.91,.4,10,C.slate);
  s.windowsLeft(.51,1.29,1.1,9,17,3,1,'#344556');
  s.flag(.86,.78,27,C.gold,15);
};
B.dungeon = (s) => {
  s.ground(C.stone2);
  s.box(0.3, 0.3, 1.7, 1.7, 0, 16, '#8c867b');
  s.windowsLeft(0.3, 1.7, 1.7, 6, 13, 4, 1, '#2b2b2b'); s.windowsRight(0.3, 1.7, 1.7, 6, 13, 4, 1, '#222');
  for (let k = 0; k < 7; k++) s.box(0.3 + k * 0.2, 1.6, 0.4 + k * 0.2, 1.7, 16, 20, '#8c867b');
  tower(s, 0.4, 0.4, 0.22, 26, '#8c867b', C.slate);
  s.box(.28,.28,1.72,1.72,14,16,'#524e52');
  porch(s,1.12,1.71,.39,10,C.beam);
  lantern(s,1.56,1.8,14);
};
B.temple_school = (s) => {
  s.ground(C.stone);
  s.box(0.2, 0.4, 1.8, 1.4, 0, 18, C.plaster);
  s.windowsLeft(0.2, 1.8, 1.4, 5, 15, 5, 1, '#5d7590'); s.windowsRight(0.4, 1.4, 1.8, 5, 15, 3, 1, '#4d627a');
  s.gable(0.2, 0.4, 1.8, 1.4, 18, 12, C.tile, C.plaster);
  s.box(1.45, 1.45, 1.8, 1.8, 0, 36, C.plaster); s.cone(1.625, 1.625, 0.24, 36, 16, C.tile);
  s.icon(.4, 1.4, 11, 'book', C.cream, '#4b6a96');
  clockFace(s,1.62,1.81,29);
  porch(s,.92,1.41,.4,10,C.tile);
  bed(s,.25,1.78,.52);
};
B.fair_square = (s) => {
  s.ground(C.path);
  s.cylinder(0.65, 0.65, 0.42, 0, 4, '#c79a5a');
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; s.box(0.65 + Math.cos(a) * 0.32 - 0.03, 0.65 + Math.sin(a) * 0.32 - 0.03, 0.65 + Math.cos(a) * 0.32 + 0.03, 0.65 + Math.sin(a) * 0.32 + 0.03, 4, 14, ['#d84b3a', '#e8b34b', '#4a7fc1'][k % 3]); }
  s.cone(0.65, 0.65, 0.48, 14, 12, '#d84b3a');
  s.box(1.2, 1.2, 1.8, 1.7, 0, 8, '#e8d6b0'); s.gable(1.2, 1.2, 1.8, 1.7, 8, 8, '#e8b34b', '#e8d6b0', 'x', 0.04);
  s.person(0.4, 1.5, '#7a3f8a'); s.person(1.0, 1.4, '#3d7a5a');
  s.flag(.65,.65,26,C.gold,13);
  awning(s,1.18,1.75,8,.64,C.red);
  lantern(s,1.7,.36,16);
};

// --- Индустриальная эпоха
B.city_hall = (s) => {
  s.ground(C.stone);
  s.box(0.15, 0.25, 1.85, 1.7, 0, 28, C.cream);
  s.windowsLeft(0.15, 1.85, 1.7, 4, 26, 6, 2, '#4b6177'); s.windowsRight(0.25, 1.7, 1.85, 4, 26, 4, 2, '#3f5164');
  for (let k = 0; k < 5; k++) s.cylinder(0.55 + k * 0.22, 1.82, 0.05, 0, 22, C.white);
  s.box(0.45, 1.72, 1.55, 1.9, 22, 26, C.cream);
  s.hip(0.15, 0.25, 1.85, 1.7, 28, 10, C.slate);
  s.cylinder(1.0, 0.95, 0.28, 34, 44, C.cream); s.cone(1.0, 0.95, 0.32, 44, 14, '#6f8f8a');
  s.flag(1.0, 0.95, 58, C.red, 14);
  clockFace(s,1,1.25,40);
  s.flag(1,.95,58,C.gold,13);
  for(const x of [.14,1.56]) bed(s,x,1.8,.29);
};
B.brick_house = (s, v = 0) => streetHouse(s, v, true);
B.farm = (s) => {
  fieldRows(s, 0.05, 0.05, 1.95, 1.2, '#e3c75a'); fieldRows(s, 0.05, 1.25, 1.0, 1.95, '#8dbb50');
  s.box(1.15, 1.25, 1.8, 1.85, 0, 13, '#b4473a'); s.gable(1.15, 1.25, 1.8, 1.85, 13, 9, C.slate, '#b4473a', 'y');
  s.cylinder(1.55, 0.6, 0.2, 0, 30, '#c8ccd0', '#9aa3ad'); s.cone(1.55, 0.6, 0.22, 30, 6, '#9aa3ad');
  s.box(0.5, 0.6, 0.75, 0.8, 0, 6, '#3c7a3a'); s.cylinder(0.45, 0.85, 0.08, 0, 4, '#222');
  s.doorLeft(1.36,1.86,.24,10,C.cream);
  crates(s,.42,1.5);
  s.cylinder(1.55,.6,.21,21,24,C.brick);
};
B.factory = (s) => {
  s.ground(C.asphalt);
  s.box(0.1, 0.4, 1.7, 1.85, 0, 18, C.brick);
  for (let k = 0; k < 4; k++) s.gable(0.1 + k * 0.4, 0.4, 0.5 + k * 0.4, 1.85, 18, 8, C.slate, C.brick, 'y', 0.02);
  s.windowsLeft(0.1, 1.7, 1.85, 3, 15, 6, 1, '#5d6f80');
  s.windowsRight(.42,1.83,1.7,3,16,6,1,'#435567',C.cream);
  for(let i=0;i<4;i++){
    const x=.3+i*.4;
    s.poly([[x,.49,26.2],[x+.15,.49,20.7],[x+.15,1.61,20.7],[x,1.61,26.2]],'#85a7b3','#3d515c',.7);
    for(const y of [.84,1.22])s.poly([[x,y,26.3],[x+.16,y,20.6],[x+.16,y+.038,20.6],[x,y+.038,26.3]],'#355462','none');
    s.box(x+.15,1.84,x+.21,1.89,0,18,C.brick2);
  }
  for(const [x,y,z] of [[.45,.2,54],[1.6,.25,46]]) {
    s.group([x-.13,y-.13,x+.13,y+.13,0,z],()=>{
      s.cylinder(x,y,.13,0,z-18,C.brick2);
      for(let h=z-18;h<z;h+=6) {
        s.cylinder(x,y,.13,h,h+2,C.cream);
        s.cylinder(x,y,.13,h+2,h+6,C.brick2,'#483631');
      }
      s.smoke(x,y,z+2);
    });
  }
  depot(s,.13,1.86,.79,13,2,C.brick2);
};
B.shops = (s) => {
  s.ground(C.stone);
  const cols = ['#c9573f', '#3f78a8', '#d9a441'];
  for (let k = 0; k < 3; k++) {
    const x0 = 0.1 + k * 0.6;
    s.box(x0, 0.6, x0 + 0.55, 1.6, 0, 20 + k * 3, [C.brick, C.plaster, '#d7c19e'][k]);
    s.windowsLeft(x0, x0 + 0.55, 1.6, 10, 18 + k * 3, 2, 1, '#4b6177');
    s.poly([[x0 + 0.03, 1.6, 9], [x0 + 0.52, 1.6, 9], [x0 + 0.52, 1.82, 6], [x0 + 0.03, 1.82, 6]], cols[k]);
    s.poly([[x0 + 0.06, 1.61, 1], [x0 + 0.49, 1.61, 1], [x0 + 0.49, 1.61, 6], [x0 + 0.06, 1.61, 6]], '#a7c6da');
  }
  s.windowsRight(0.6, 1.6, 1.9, 8, 26, 3, 2, '#3f5164');
  for (let i=0;i<3;i++) {
    const x=.1+i*.6;
    s.hip(x,.6,x+.55,1.6,20+i*3,8,C.slate,.02);
    awning(s,x,1.63,10,.55,cols[i],5);
  }
};
B.bank = (s) => {
  s.ground(C.stone);
  s.box(0.2, 0.3, 1.8, 1.6, 0, 26, C.cream, '#d9cfb8');
  for (let k = 0; k < 6; k++) s.cylinder(0.32 + k * 0.28, 1.72, 0.06, 0, 22, C.white);
  s.box(0.2, 1.6, 1.8, 1.85, 0, 2, C.white);
  s.poly([[0.2, 1.85, 22], [1.8, 1.85, 22], [1.0, 1.85, 32]], C.cream);
  s.box(0.2, 1.6, 1.8, 1.85, 22, 24, C.cream);
  s.windowsRight(0.3, 1.6, 1.8, 6, 22, 4, 2, '#4a5c70');
  s.icon(1.0, 1.85, 27, 'coin', C.gold, '#7a5a10');
  s.cylinder(1,.85,.33,26,32,C.cream);
  s.cone(1,.85,.38,32,12,'#44887f');
  for(const x of [.22,1.8]) lantern(s,x,1.78,16);
};
B.hospital = (s) => {
  s.ground(C.stone);
  s.box(0.15, 0.2, 1.85, 1.1, 0, 30, C.white); s.windowsLeft(0.15, 1.85, 1.1, 4, 28, 7, 3, '#6b8fae'); s.windowsRight(0.2, 1.1, 1.85, 4, 28, 3, 3, '#5a7c99');
  s.box(0.2, 1.2, 1.1, 1.85, 0, 18, C.white); s.windowsLeft(0.2, 1.1, 1.85, 4, 16, 3, 2, '#6b8fae');
  s.hip(0.15, 0.2, 1.85, 1.1, 30, 6, '#8d97a3'); s.box(0.2, 1.2, 1.1, 1.85, 18, 19, '#c9cfd5');
  s.icon(1.34, 1.1, 21, 'cross', '#fff', C.red);
  s.box(1.3, 1.4, 1.75, 1.75, 0, 7, '#f2f2f2'); s.box(1.3, 1.4, 1.45, 1.75, 7, 9, C.red);
  porch(s,.63,1.85,.4,10,C.red);
  s.windowsRight(1.22,1.81,1.11,4,16,3,1,'#487780');
  bed(s,1.27,1.8,.56);
};
B.police_station = (s) => {
  s.shadow(); s.box(0.1, 0.1, 0.9, 0.9, 0, 24, '#c9c2b3');
  s.windowsLeft(0.1, 0.9, 0.9, 4, 22, 3, 2, '#3c4f63'); s.windowsRight(0.1, 0.9, 0.9, 4, 22, 3, 2, '#34465a');
  s.box(0.08, 0.08, 0.92, 0.92, 24, 27, '#2f5fa8');
  s.icon(0.5, 0.9, 18, 'star', '#fff', '#2f5fa8');
  porch(s,.45,.9,.29,9,'#285582');
  s.hip(.12,.12,.88,.88,27,9,C.slate,.035);
  s.flag(.5,.5,36,C.blue,12);
};
B.fire_station = (s) => {
  s.ground(C.asphalt);
  s.box(0.2, 0.4, 1.5, 1.8, 0, 20, C.brick);
  for (let k = 0; k < 3; k++) s.poly([[0.32 + k * 0.4, 1.81, 0], [0.62 + k * 0.4, 1.81, 0], [0.62 + k * 0.4, 1.81, 13], [0.32 + k * 0.4, 1.81, 13]], '#b13328');
  s.windowsRight(0.4, 1.8, 1.5, 6, 18, 4, 1, '#3e5266');
  s.hip(0.2, 0.4, 1.5, 1.8, 20, 6, C.slate);
  s.box(1.5, 0.2, 1.85, 0.55, 0, 44, C.brick2); s.hip(1.5, 0.2, 1.85, 0.55, 44, 8, C.slate);
  depot(s,.2,1.81,1.3,14,3,'#b53e2b'); clockFace(s,1.67,.56,36);
  s.windowsRight(.47,1.69,1.51,6,18,5,1,'#454e5c');
};
B.barracks = (s) => {
  s.ground('#a8a293');
  s.box(0.1, 0.15, 1.9, 0.75, 0, 16, '#9a8f6e'); s.windowsLeft(0.1, 1.9, 0.75, 4, 14, 7, 1, '#3d4a37'); s.gable(0.1, 0.15, 1.9, 0.75, 16, 8, '#5d6b4a', '#9a8f6e');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) s.person(0.4 + i * 0.35, 1.2 + j * 0.3, '#5d6b4a', 0.9);
  s.flag(1.8, 1.8, 0, C.red, 30);
  porch(s,.98,.76,.39,9,'#627446');
  s.pine(.18,1.66,1.03);
  s.pine(1.8,1.7,.9);
};
B.prison = (s) => {
  s.ground('#9a978f');
  walls(s, 0.05, 0.05, 1.95, 1.95, 9, '#8f8a80');
  s.box(0.4, 0.4, 1.6, 1.6, 0, 24, '#b1aca1'); s.windowsLeft(0.4, 1.6, 1.6, 4, 22, 6, 2, '#2d2d2d'); s.windowsRight(0.4, 1.6, 1.6, 4, 22, 6, 2, '#262626');
  s.box(1.65, 1.65, 1.95, 1.95, 0, 34, '#8f8a80'); s.hip(1.6, 1.6, 2.0, 2.0, 34, 8, C.slate);
  s.hip(.4,.4,1.6,1.6,24,7,C.slate,.03);
  porch(s,.85,1.96,.5,10,C.slate);
};
B.school = (s) => {
  s.ground(C.stone);
  house(s, 0.15, 0.3, 1.85, 1.3, 22, C.brick, C.slate, 11, 'x', '#617a92');
  s.box(0.8, 1.3, 1.2, 1.6, 0, 16, C.brick);
  s.box(0.85, 0.65, 1.15, 0.95, 32, 40, C.white); s.hip(0.85, 0.65, 1.15, 0.95, 40, 8, C.slate);
  s.icon(1.0, 1.6, 20, 'book', C.cream, '#4b6a96');
  s.person(0.4, 1.7, '#3a6fb0', 0.8); s.person(1.5, 1.7, '#c84b3a', 0.8);
  clockFace(s,1,.97,37);
  porch(s,1,1.61,.34,11,C.tile);
  for(const x of [.18,1.35]) bed(s,x,1.74,.45);
};
B.park_theatre = (s) => {
  s.ground(C.grass3);
  s.tree(0.3, 0.3, 1); s.tree(0.3, 1.0, 0.9); s.tree(1.0, 0.25, 0.9);
  s.cylinder(0.75, 1.4, 0.3, 0, 3, C.stone); s.cylinder(0.75, 1.4, 0.22, 3, 4, '#6ab6dd'); s.cylinder(0.75, 1.4, 0.04, 4, 12, C.stone);
  s.box(1.15, 0.7, 1.85, 1.75, 0, 24, C.cream);
  for (let k = 0; k < 4; k++) s.cylinder(1.25 + k * 0.17, 1.82, 0.04, 0, 20, C.white);
  s.box(1.15, 1.75, 1.85, 1.9, 20, 23, C.cream);
  s.gable(1.15, 0.7, 1.85, 1.75, 24, 10, '#8a5b8c', C.cream, 'y');
  fountain(s,.75,1.4,5);
  awning(s,1.16,1.84,16,.68,'#92384c');
  lantern(s,1,.65,15);
};

// --- Постиндустриальная эпоха
function panelBlock(s, x0, y0, x1, y1, h, color, win = '#5d7f9c') {
  s.box(x0, y0, x1, y1, 0, h, color, shade(color, 0.9));
  for(let z=9;z<h-3;z+=9) {
    s.box(x0,y1,x1,y1+.016,z,z+.8,shade(color,.82));
    s.box(x1,y0,x1+.016,y1,z,z+.8,shade(color,.82));
  }
  s.box(x0-.025,y0-.025,x1+.025,y1+.025,h-1,h,shade(color,.72));
  const rows = Math.round(h / 8);
  s.windowsLeft(x0, x1, y1, 2, h - 2, Math.max(2, Math.round((x1 - x0) * 4)), rows, win);
  s.windowsRight(y0, y1, x1, 2, h - 2, Math.max(2, Math.round((y1 - y0) * 4)), rows, shade(win, 0.85));
}
B.admin_center = (s) => {
  s.ground(C.concrete);
  panelBlock(s, 0.2, 0.2, 1.4, 1.4, 52, C.panel, '#6f9cbf');
  s.box(0.2, 0.2, 1.4, 1.4, 52, 55, '#7b8792');
  s.box(1.0, 1.4, 1.8, 1.8, 0, 14, C.panel2);
  s.flag(1.6, 1.0, 0, C.red, 34);
  porch(s,1.39,1.81,.59,11,C.blue);
  skylight(s,.36,.38,55,.82,.4); clockFace(s,.65,1.42,44);
  bed(s,.25,1.72,.54);
};
const apartmentFloors=(v,modern)=>(modern ? [9,7,10] : [5,6,4])[v];
export const apartmentRoof=(v,modern)=>11+apartmentFloors(v,modern)*9;
function apartments(s, v, modern) {
  const floors = apartmentFloors(v,modern);
  const accent = (modern ? ['#297f79','#b96837','#395575'] : ['#be623d','#48868e','#bb8936'])[v];
  const wall = modern ? '#f5f2e7' : '#decfbb';
  const top = apartmentRoof(v,modern)-1;
  s.shadow(.04,.25);
  s.group([.08,.08,.94,.94,0,top+6], () => {
    s.box(.08,.08,.9,.88,0,9,'#354b59');
    s.windowsLeft(.1,.85,.89,0,9,4,1,'#ffd58c');
    s.windowsRight(.1,.83,.91,0,9,3,1,'#6795a3');
    s.box(.49,.85,.86,.99,7,9,accent);
    for(let i=0;i<floors;i++) {
      const z=9+i*9, setback=modern && i>=floors-2 ? .12 : 0;
      const x=.84-setback, y=.79-setback;
      s.box(.13,.12,x,y,z,z+9,modern?'#43879b':wall);
      s.windowsLeft(.14,x,y,z,z+9,3,1,i%4===1?'#ffcd79':'#254a62');
      s.windowsRight(.12,y,x,z,z+9,3,1,'#24394d');
      s.box(x,.16,x+.025,.32,z,z+9,accent);
      s.box(.13,y,.21,y+.02,z,z+9,accent);
      const a = i%2 && modern ? .32 : .22;
      s.box(a,y,a+.35,y+.13,z,z+1.6,wall);
      s.box(a,y+.11,a+.35,y+.13,z+1.6,z+3.8,modern?'#92d5db':accent);
      if (modern) s.box(.11,.1,x+.035,y+.035,z+8,z+9,wall);
    }
    const e = modern ? .74 : .87;
    s.box(.1,.1,e,e,top-1,top+1,wall,modern?'#80a75e':'#64727c');
    s.box(.17,.18,.44,.47,top+1,top+6,wall,'#88939b');
    if(modern) {
      s.box(.53,.17,.67,.59,top+1,top+3,'#315a44','#4a8547');
      s.box(.18,.53,.42,.67,top+1,top+2,C.solar);
    }
  });
  s.tree(.19,.94,.62,'#5d9649');
  lamp(s,.91,.85,11);
}
B.panel_block = (s, v = 0) => apartments(s,v,false);
B.plant = (s) => {
  s.ground(C.asphalt);
  s.box(0.1, 0.3, 1.9, 1.8, 0, 20, '#9fa8b0', '#7f8a94');
  s.windowsLeft(0.1, 1.9, 1.8, 6, 16, 8, 1, '#4c6378');
  s.box(0.3, 0.5, 1.0, 1.1, 20, 30, '#b8c0c6');
  s.cylinder(1.5, 0.3, 0.14, 0, 58, '#c4c9ce'); s.box(1.42, 0.22, 1.58, 0.38, 50, 53, C.red); s.smoke(1.5, 0.3, 60);
  s.cylinder(0.3, 1.6, 0.18, 0, 16, '#e3e3df');
  depot(s,.63,1.81,.8,13,2,'#456679');
  s.windowsLeft(.31,.98,1.11,21,30,3,1,'#305167');
  for(const z of [38,49]) s.cylinder(1.5,.3,.15,z,z+5,C.red);
};
B.mall = (s) => {
  s.ground(C.asphalt);
  for (let i = 0; i < 4; i++) s.poly([[0.1 + i * 0.45, 1.75, 0], [0.12 + i * 0.45, 1.75, 0], [0.12 + i * 0.45, 1.95, 0], [0.1 + i * 0.45, 1.95, 0]], '#e8e8e8', 'none', 0);
  s.box(0.15, 0.15, 1.85, 1.5, 0, 26, '#d8d2c4', '#bdb7a8');
  s.poly([[0.2, 1.51, 3], [1.8, 1.51, 3], [1.8, 1.51, 14], [0.2, 1.51, 14]], C.glass);
  s.windowsRight(0.15, 1.5, 1.85, 4, 24, 5, 2, '#7aa4c4');
  s.poly([[0.5, 1.5, 17], [1.5, 1.5, 17], [1.5, 1.5, 23], [0.5, 1.5, 23]], '#d84b3a');
  skylight(s,.39,.45,26,1.19,.56);
  porch(s,1,1.52,.68,13,C.red);
  for(const x of [.2,1.53]) bed(s,x,1.7,.28);
};
B.bank_office = (s) => {
  s.ground(C.concrete);
  glassTower(s,.35,.35,1.45,1.45,74,'#85b9c9');
  s.box(1.5, 1.2, 1.85, 1.85, 0, 10, C.concrete);
  s.icon(0.9, 1.45, 66, 'coin', C.gold, '#7a5a10');
  porch(s,.9,1.47,.56,12,C.gold);
  s.box(.5,.5,1.3,1.3,74,79,C.steel);
  s.box(.65,.65,1.15,1.15,79,84,C.slate);
  lamp(s,.21,1.71,21);
};
B.polyclinic = (s) => {
  s.ground(C.concrete);
  panelBlock(s, 0.15, 0.15, 1.85, 0.85, 40, C.white, '#7fa3c0');
  panelBlock(s, 0.2, 1.0, 1.0, 1.85, 22, '#e9eef0', '#7fa3c0');
  s.box(1.2, 1.2, 1.8, 1.8, 0, 6, C.asphalt); s.poly([[1.35, 1.35, 6.1], [1.65, 1.35, 6.1], [1.65, 1.65, 6.1], [1.35, 1.65, 6.1]], '#fff');
  s.icon(1.18, 0.85, 30, 'cross', '#fff', C.red);
  porch(s,.59,1.86,.47,10,'#25968d');
  bed(s,1.15,1.82,.64);
  skylight(s,.31,.3,40,1.32,.37);
};
B.police_dept = (s) => {
  s.shadow(); panelBlock(s, 0.1, 0.1, 0.9, 0.9, 36, '#cfd3d6', '#3d5d86');
  s.box(0.1, 0.1, 0.9, 0.9, 36, 40, '#2f5fa8');
  s.icon(0.5, 0.9, 32, 'star', '#fff', '#2f5fa8');
  porch(s,.5,.91,.33,10,C.blue);
  s.box(.17,.18,.56,.45,40,45,C.steel);
  s.flag(.69,.61,40,C.blue,14);
};
B.emergency_service = (s) => {
  s.ground(C.asphalt);
  s.box(0.2, 0.3, 1.6, 1.8, 0, 22, '#e3e0d9');
  for (let k = 0; k < 3; k++) s.poly([[0.3 + k * 0.42, 1.81, 0], [0.62 + k * 0.42, 1.81, 0], [0.62 + k * 0.42, 1.81, 15], [0.3 + k * 0.42, 1.81, 15]], '#e0612f');
  s.box(0.2, 0.3, 1.6, 1.8, 22, 25, '#e0612f');
  s.box(1.6, 0.25, 1.9, 0.55, 0, 48, '#d0ccc4'); s.box(1.6, 0.25, 1.9, 0.55, 48, 52, '#e0612f');
  depot(s,.2,1.81,1.4,15,3,'#da552a');
  s.windowsRight(.6,1.8,1.61,4,20,5,2,'#37596a');
  s.windowsLeft(1.61,1.89,.56,30,47,2,2,C.slate);
};
B.military_unit = (s) => {
  s.ground('#9c9a7c');
  panelBlock(s, 0.15, 0.15, 1.85, 0.7, 22, '#a39c78', '#4b5640');
  for (let k = 0; k < 3; k++) { s.box(0.3 + k * 0.5, 1.1, 0.65 + k * 0.5, 1.45, 0, 7, '#5d6b4a'); s.box(0.4 + k * 0.5, 1.2, 0.55 + k * 0.5, 1.35, 7, 10, '#4e5b3e'); }
  s.flag(1.85, 1.85, 0, C.red, 30);
  porch(s,.97,.72,.36,9,'#516440');
  for(const x of [.25,.52,1.68]) s.pine(x,1.78,.78);
};
B.detention = (s) => {
  s.ground('#9a978f');
  walls(s, 0.05, 0.05, 1.95, 1.95, 10, '#8a857c');
  panelBlock(s, 0.35, 0.35, 1.65, 1.65, 34, '#c1bdb5', '#2d2d2d');
  s.box(1.7, 0.1, 1.95, 0.35, 0, 40, '#8a857c');
  skylight(s,.54,.56,34,.95,.46);
  s.box(1.67,.07,1.98,.38,40,43,C.slate);
  porch(s,1,1.95,.44,11,C.steel);
};
B.university = (s) => {
  s.ground(C.stone);
  panelBlock(s, 0.15, 0.2, 1.85, 1.0, 40, '#d9cdb5', '#5c7c9b');
  s.box(0.6, 1.0, 1.4, 1.75, 0, 18, '#d9cdb5');
  for (let k = 0; k < 4; k++) s.cylinder(0.7 + k * 0.22, 1.82, 0.05, 0, 16, C.white);
  s.gable(0.6, 1.0, 1.4, 1.85, 18, 8, '#7b8a96', '#d9cdb5', 'y');
  s.icon(1.0, 1.85, 22, 'book', C.cream, '#4b6a96');
  clockFace(s,1,1.02,33);
  skylight(s,.25,.35,40,.74,.45);
  for(const x of [.18,1.48]) bed(s,x,1.6,.31,C.gold);
};
B.park_cinema = (s) => {
  s.ground(C.grass3);
  s.poly([[0.15, 0.15], [0.95, 0.15], [0.95, 0.95], [0.15, 0.95]], '#6fb4d8');
  s.tree(1.2, 0.3, 1.1); s.tree(0.3, 1.25, 1); s.tree(0.6, 1.7, 0.9);
  panelBlock(s, 1.1, 1.0, 1.85, 1.85, 24, '#3d4a63', '#e8b34b');
  s.poly([[1.15, 1.86, 17], [1.8, 1.86, 17], [1.8, 1.86, 22], [1.15, 1.86, 22]], '#e8b34b');
  fountain(s,.54,.54,1);
  porch(s,1.48,1.86,.56,11,C.gold);
  lamp(s,1.72,.55,19);
  bed(s,.28,1.81,.53);
};

// --- Современная эпоха
function glassTower(s, x0, y0, x1, y1, h, color = C.glass2) {
  const glass=mix(color,'#154863',.58);
  s.group([x0,y0,x1,y1,0,h],()=>{
    s.box(x0,y0,x1,y1,0,h,glass,'#638294');
    for(let z=1;z<h-4;z+=8) {
      const tint=mix(glass,color,.12+.59*z/h);
      s.poly([[x0,y1,z],[x1,y1,z],[x1,y1,z+6],[x0,y1,z+6]],tint,'none');
      s.poly([[x1,y0,z],[x1,y1,z],[x1,y1,z+6],[x1,y0,z+6]],shade(tint,.72),'none');
    }
    for (let k=0;k<5;k++) {
      const x=x0+(x1-x0)*k/5,y=y0+(y1-y0)*k/5;
      s.box(x,y1,x+.022,y1+.018,0,h,C.white);
      s.box(x1,y,x1+.018,y+.022,0,h,C.steel);
    }
    s.box(x0-.025,y0-.025,x1+.025,y1+.025,h-2,h,C.white,'#597b88');
  });
}
B.civic_tower = (s) => {
  s.ground('#d9dcd6');
  glassTower(s, 0.4, 0.3, 1.4, 1.3, 82);
  s.box(0.2, 1.3, 1.8, 1.85, 0, 16, C.white, C.green);
  s.tree(1.6, 0.5, 0.9, '#5fa645');
  s.flag(1.6, 1.7, 16, C.red, 22);
  s.windowsRight(1.31,1.84,1.8,2,14,3,1,'#30657a');
  for(const a of [.22,1.37]) s.windowsLeft(a,a+.39,1.85,3,13,2,1,'#447a86');
  porch(s,.94,1.86,.72,12,'#268b83');
  s.box(.54,.44,1.26,1.16,82,89,C.white);
  s.box(.67,.57,1.13,1.03,89,95,'#398785');
  s.flag(.9,.8,95,C.gold,16);
  bed(s,.26,1.61,.3,C.gold,16);
};
B.residential_tower = (s, v = 0) => apartments(s,v,true);
B.technopark = (s) => {
  s.ground('#cfd4d6');
  glassTower(s, 0.15, 0.15, 1.0, 1.0, 46, '#8ec9e0');
  s.box(1.1, 0.4, 1.85, 1.8, 0, 22, C.white, C.green);
  s.windowsLeft(1.1, 1.85, 1.8, 3, 20, 4, 2, C.glass2);
  s.cylinder(0.55, 1.45, 0.3, 0, 12, C.steel, '#b8c4cf');
  sunDeck(s,1.23,.54,22,2,4);
  porch(s,1.45,1.81,.41,10,'#327e7b');
  drum(s,.55,1.45,.29,12,'#357884');
};
B.business_complex = (s) => {
  s.ground('#cfd4d6');
  glassTower(s, 0.15, 0.15, 0.95, 0.95, 92, '#79b9db');
  glassTower(s, 1.1, 0.2, 1.8, 0.9, 64, '#8fcce6');
  s.box(0.15, 1.1, 1.85, 1.85, 0, 18, C.white, C.green);
  s.windowsRight(1.12,1.81,1.85,3,15,4,1,'#357084');
  s.poly([[0.2, 1.86, 2], [1.8, 1.86, 2], [1.8, 1.86, 12], [0.2, 1.86, 12]], C.glass2);
  s.box(.87,.41,1.17,.72,45,51,'#40778a',C.white);
  s.box(.25,.25,.85,.85,92,98,C.steel);
  porch(s,.98,1.86,.66,12,'#ac733b');
  bed(s,.31,1.44,.78,C.gold,18);
};
B.fintech_center = (s) => {
  s.ground('#cfd4d6');
  for(let k=0;k<9;k++) {
    s.cylinder(1,1,.7,k*7.75,k*7.75+6.6,mix('#1e566e','#77b6c3',k/9));
    s.cylinder(1,1,.71,k*7.75+6.6,(k+1)*7.75,C.cream);
  }
  s.icon(1.0, 1.7, 40, 'coin', C.gold, '#7a5a10');
  s.cylinder(1,1,.54,70,78,'#29546a',C.white);
  s.cylinder(1,1,.37,78,83,C.gold,'#366775');
  porch(s,1,1.71,.56,11,C.gold);
  for(const x of [.28,1.73]) lamp(s,x,1.65,23);
};
B.medical_center = (s) => {
  s.ground('#d9dcd6');
  s.box(0.15, 0.15, 1.85, 1.2, 0, 44, C.white, '#e2e6e8');
  s.windowsLeft(0.15, 1.85, 1.2, 4, 42, 8, 5, C.glass2); s.windowsRight(0.15, 1.2, 1.85, 4, 42, 5, 5, shade(C.glass2, 0.85));
  s.cylinder(1.0, 0.7, 0.34, 44, 45, '#59606a'); s.raw(`<text x="${s.p(1.0, 0.7, 45)[0]}" y="${s.p(1.0, 0.7, 45)[1] + 3}" font-size="8" font-weight="700" text-anchor="middle" fill="#fff" font-family="sans-serif">H</text>`);
  s.box(0.2, 1.3, 1.8, 1.85, 0, 12, C.white, C.green);
  s.icon(1.0, 1.2, 30, 'cross', '#fff', C.red);
  porch(s,.96,1.86,.62,10,'#16968c');
  s.windowsLeft(.22,.62,1.86,3,10,2,1,'#39798c');
  s.windowsLeft(1.31,1.77,1.86,3,10,2,1,'#39798c');
  bed(s,.29,1.45,.95,C.red,12);
};
B.police_hq = (s) => {
  s.shadow(); glassTower(s, 0.12, 0.12, 0.88, 0.88, 54, '#5b7fae');
  s.box(0.12, 0.12, 0.88, 0.88, 54, 56, '#2f5fa8');
  s.icon(0.5, 0.88, 46, 'star', '#fff', '#2f5fa8');
  porch(s,.49,.89,.35,11,'#194875');
  s.box(.21,.21,.6,.61,56,62,C.white,C.slate);
  s.flag(.4,.4,62,C.blue,13);
};
B.rescue_center = (s) => {
  s.ground('#cfd4d6');
  s.box(0.2, 0.3, 1.6, 1.8, 0, 26, C.white);
  for (let k = 0; k < 3; k++) s.poly([[0.3 + k * 0.42, 1.81, 0], [0.62 + k * 0.42, 1.81, 0], [0.62 + k * 0.42, 1.81, 16], [0.3 + k * 0.42, 1.81, 16]], '#e0612f');
  s.box(0.2, 0.3, 1.6, 1.8, 26, 28, '#e0612f');
  s.cylinder(0.9, 1.0, 0.3, 28, 29, '#59606a');
  s.box(1.6, 0.2, 1.9, 0.5, 0, 58, C.white); s.cylinder(1.75, 0.35, 0.08, 58, 66, '#e0612f');
  depot(s,.2,1.82,1.4,16,3,'#d34521');
  s.windowsRight(.52,1.79,1.61,5,24,5,2,'#315767');
  s.windowsLeft(1.61,1.89,.51,32,55,2,3,C.slate);
};
B.military_base = (s) => {
  s.ground('#a5a58a');
  s.box(0.15, 0.15, 1.3, 0.8, 0, 18, '#8e9a74', '#7b8763');
  s.cylinder(1.6, 0.5, 0.25, 0, 30, '#c9cdc4'); s.cylinder(1.6, 0.5, 0.35, 30, 32, '#e7ebe2');
  for (let k = 0; k < 3; k++) s.box(0.3 + k * 0.45, 1.2, 0.65 + k * 0.45, 1.6, 0, 8, '#5d6b4a');
  s.flag(1.85, 1.85, 0, C.red, 32);
  s.windowsLeft(.17,1.28,.81,4,16,5,1,'#354949'); sunDeck(s,.28,.2,18,3,2);
  for(const x of [.23,.52]) s.pine(x,1.78,.84);
};
B.modern_prison = (s) => {
  s.ground('#b8b6b0');
  walls(s, 0.05, 0.05, 1.95, 1.95, 10, '#c8c6bf');
  s.box(0.35, 0.35, 1.65, 1.65, 0, 30, '#e3e1db', '#8fbad3');
  s.windowsLeft(0.35, 1.65, 1.65, 4, 28, 8, 3, '#47515c'); s.windowsRight(0.35, 1.65, 1.65, 4, 28, 8, 3, '#3f4852');
  sunDeck(s,.45,.54,30,4,4);
  porch(s,1,1.95,.5,11,C.slate);
  s.box(.29,.29,1.71,1.71,27,30,'#49647b');
};
B.university_labs = (s) => {
  s.ground('#d6dbd2');
  s.box(0.15, 0.15, 1.85, 0.95, 0, 34, '#e7e2d4', C.green);
  s.windowsLeft(0.15, 1.85, 0.95, 4, 32, 9, 3, C.glass2);
  s.cylinder(0.55, 1.4, 0.38, 0, 26, C.white); s.cylinder(0.55, 1.4, 0.38, 26, 30, '#cfd8de');
  s.raw(`<path d="M${s.p(0.55, 1.4, 30)[0] - 16} ${s.p(0.55, 1.4, 30)[1]} a16 12 0 0 1 32 0z" fill="#dfe6ea" stroke="#9aa5ad"/>`);
  glassTower(s, 1.25, 1.1, 1.8, 1.8, 30, '#8fcce6');
  s.icon(1.525, 1.8, 20, 'book', C.cream, '#4b6a96');
  skylight(s,.28,.31,34,1.4,.44);
  s.windowsRight(.18,.93,1.86,3,31,4,3,'#32647a');
  // Окна обсерватории идут по дуге, иначе крайние висят в воздухе.
  for (let i=0;i<5;i++) {
    const angle = Math.PI * (.2 + i * .12);
    const point = (a,z) => [.55+.385*Math.cos(a),1.4+.385*Math.sin(a),z];
    for (const z of [5,15]) {
      s.poly([point(angle-.09,z),point(angle+.09,z),point(angle+.09,z+6),point(angle-.09,z+6)],'#356478');
    }
  }
  bed(s,.83,1.79,.4);
};
B.park_stadium = (s) => {
  s.ground(C.grass3);
  s.group([.32,.32,1.96,1.96,0,17],()=>{
    s.cylinder(1.14,1.14,.78,0,8,C.white);
    s.cylinder(1.14,1.14,.8,8,12,'#277a91');
    s.cylinder(1.14,1.14,.82,12,16,C.white,'#d7e2e5');
    s.cylinder(1.14,1.14,.69,16,16.3,C.slate,'#c45d47');
    s.poly([[.64,.8,17],[1.64,.8,17],[1.64,1.48,17],[.64,1.48,17]],'#62b45a','#fff',.8);
    s.poly([[1.13,.8,17],[1.15,.8,17],[1.15,1.48,17],[1.13,1.48,17]],C.white,'none');
  });
  s.tree(0.2, 0.25, 0.9, '#5fa645'); s.tree(0.25, 1.75, 0.8, '#5fa645'); s.tree(1.8, 0.2, 0.8, '#5fa645');
  for(const x of [.31,1.72]) floodlight(s,x,.38,32);
  floodlight(s,.39,1.86,32);
};

// ------------------------------------------------------------------ транспорт (общая отрисовка)
// Рисует транспорт в точке (cx, cy) клетки спрайта: и для движущихся машин, и для стоящих в зданиях.
// dir: 0 (+x), 1 (+y), 2 (−x), 3 (−y); u — вдоль движения (вперёд +), v — поперёк.
const PERSON_KINDS = new Set(['worker', 'bandit', 'guard', 'soldier', 'porter', 'medic', 'rioter', 'infected', 'police', 'stars', 'sniper']);
const EARLY_SPECIAL = new Set(['flatbed', 'fire_early', 'ambulance_early', 'police_early', 'army_early']);
const TRUCK_KINDS = new Set(['dump_truck', 'dump_modern', 'fire_truck', 'fire_modern', 'army_truck', 'semi', 'ambulance', 'ambulance_modern']);
export function isPersonKind(k) { return k === 'walker' || PERSON_KINDS.has(k); }
const EARLY_COLORS = ['#1f2a24', '#5a1f22', '#1c1c22', '#203050', '#3b3a2a', '#2c3d2c', '#4a2a1a', '#262626'];
function drawVehicle(s, cx, cy, dir, kind, color) {
  const along = dir % 2 === 0, f = dir === 0 || dir === 1 ? 1 : -1;
  const rect = (u0, u1, v0, v1) => {
    const a = Math.min(u0 * f, u1 * f), b = Math.max(u0 * f, u1 * f);
    return along ? [cx + a, cy + v0, cx + b, cy + v1] : [cx + v0, cy + a, cx + v1, cy + b];
  };
  // Детали сортирует сам спрайт по 3D-рамкам, порядок вызовов не важен
  const box = (u0, u1, v0, v1, z0, z1, col, top) => { const r = rect(u0, u1, v0, v1); s.box(r[0], r[1], r[2], r[3], z0, z1, col, top); };
  const wheel = (u, rad = 2, col = '#1e1e1e', hub = '#9a9a9a') => {
    const v = 0.5 * W + 0.004;
    const [x, y] = along ? [cx + u * f, cy + v] : [cx + v, cy + u * f];
    const [px, py] = s.p(x, y, rad);
    const bb = along ? [x - 0.03, y, x + 0.03, y, 0, rad * 2] : [x, y - 0.03, x, y + 0.03, 0, rad * 2];
    s.raw(`<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${(rad * 0.82).toFixed(1)}" ry="${rad.toFixed(1)}" fill="${col}"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${(rad * 0.35).toFixed(1)}" fill="${hub}"/>`, bb);
  };
  // Полоса только на видимых гранях кузова (борт и торец)
  const band = (u0, u1, v, z0, z1, col) => {
    const P = (u, vv, z) => (along ? [cx + u * f, cy + vv, z] : [cx + vv, cy + u * f, z]);
    const ue = f > 0 ? u1 : u0;
    s.poly([P(u0, v + 0.002, z0), P(u1, v + 0.002, z0), P(u1, v + 0.002, z1), P(u0, v + 0.002, z1)], col, 'none', 0);
    s.poly([P(ue + 0.002 * f, -v, z0), P(ue + 0.002 * f, v, z0), P(ue + 0.002 * f, v, z1), P(ue + 0.002 * f, -v, z1)], shade(col, 0.85), 'none', 0);
  };
  // Окна кабины: боковое стекло и лобовое (лобовое видно, только когда машина едет «к зрителю»)
  const win = (u0, u1, v, z0, z1, col = '#8fb4c9') => {
    const P = (u, vv, z) => (along ? [cx + u * f, cy + vv, z] : [cx + vv, cy + u * f, z]);
    s.poly([P(u0 + 0.01, v + 0.002, z0), P(u1 - 0.01, v + 0.002, z0), P(u1 - 0.01, v + 0.002, z1), P(u0 + 0.01, v + 0.002, z1)], col, shade(col, 0.7), 0.4);
    if (f > 0) s.poly([P(u1 + 0.002, -v + 0.012, z0), P(u1 + 0.002, v - 0.012, z0), P(u1 + 0.002, v - 0.012, z1), P(u1 + 0.002, -v + 0.012, z1)], shade(col, 1.08), shade(col, 0.7), 0.4);
  };
  const run = () => {};
  const c = VEH_COLORS[color % VEH_COLORS.length];
  let W = 0.13;
  if (kind === 'walker') {
    const palette=['#618ea2','#c27d4e','#8d665a','#698252','#bb655e','#e6bc62','#7f748f','#587682'];
    const look=color%8;
    s.person(cx,cy,palette[look],look===5?.78:.91,dir,.96*Math.sin(Math.floor(color/8)*Math.PI/4),look);
    return;
  }
  if(kind==='worker'){
    const [x,y]=s.p(cx,cy),frame=Math.floor(color/8);
    const working=frame>=8,angle=Math.sin(frame*Math.PI/4);
    const lean=working?(1+angle)*.42:0,step=working?.4:angle;
    s.raw(`<g transform="translate(${x} ${y}) scale(${dir===0||dir===3?1:-1} 1)" stroke-linejoin="round">
      <path d="M-.55 -3.8L${-.6-step} -.7 M.55 -3.6L${.65+step} -1" stroke="#313a42" stroke-width="1.55" stroke-linecap="round"/>
      <g transform="translate(${lean} ${lean}) rotate(${lean*13})">
        <path d="M-1.85 -6.7L0 -7.3 2 -6.5 1.8 -3 -1.7 -3Z" fill="#db7532" stroke="#874e2a" stroke-width=".34"/>
        <path d="M-1.72 -4.7L0 -4.3 1.95 -4.6M-.8 -6.9L-.8 -4.6" stroke="#ffed96" fill="none" stroke-width=".67"/>
        <path d="M-1.85 -3.7h3.65v1h-3.65Z" fill="#433e36"/>
        <rect x="-1.7" y="-10" width="3.45" height="3.3" rx="1.2" fill="${dir<2?'#e1ac79':'#69503a'}"/>
        <path d="M-2.2 -9Q-2.4 -11.9 .1 -11.7Q2.2 -11.6 2 -9.55L2.8 -9.17 2.45 -8.65Z" fill="#f3bf37" stroke="#986329" stroke-width=".44"/>
        <path d="M-.64 -11.4L-.4 -9.6" stroke="#ffeb90" stroke-width=".64"/>
        <path d="M-1.47 -5.93L${working?1.37:-1.85+step} ${working?-5.25+lean*2:-3.24}" stroke="#476276" stroke-width="1.44" stroke-linecap="round"/>
        ${working?'<path d="M1 -5l2 -.35v.88H1Z" fill="#e1ae76"/>':''}
      </g></g>`);
    return;
  }
  if(kind==='bus'||kind==='railcar'||kind==='locomotive'){
    const rail=kind!=='bus',cab=kind==='locomotive';
    W=rail?.245:.193;
    const L=rail?.43:.34,H=rail?12:10;
    const paint=rail?(cab?'#b65235':'#286674'):['#c6653d','#287b84','#ba8a31'][color%3];
    if(rail)box(-.456,.456,-.075,.075,.72,2.7,'#313e46');
    box(-L,L,-W/2,W/2,1.55,H,paint,cab?'#58666a':'#ece8d9');
    band(-L,L,W/2,3.8,5.25,'#f1e4c4');
    band(-L,L,W/2,5.3,H-.86,'#28404b');
    for(let i=0;i<6;i++){
      const u=-L+i*L/3;
      box(u+.014,u+L/3-.01,W/2,W/2+.006,5.8,H-1.32,cab&&i<4?'#b55236':'#84b2be');
    }
    box(-L*.54,-L*.04,-.055,.055,H,H+1.1,'#a5b1ac');
    if(cab){
      for(let j=0;j<4;j++)box(-.33+j*.085,-.29+j*.085,.129,.135,6,9.5,'#4e4b46');
      box(.13,.33,-.105,.105,H,H+1.55,'#98513b','#ebc18e');
      box(-.18,-.1,-.04,.04,H+1,H+3.3,'#454e54');
      box(.405,.46,-.13,.13,1.3,3.8,'#b65138');
      for(const v of [-.094,.055])box(.454,.462,v,v+.039,2,3.3,'#ffeaa4');
    }
    for(const u of [-L*.72,L*.7])wheel(u,1.67,'#25323a','#a7afad');
    if(!rail)for(const u of [-.135,.19])box(u,u+.063,W/2+.01,W/2+.022,2,H-1,'#304c56');
    if(f>0)box(L,L+.008,-.064,.064,3,4.2,'#fff0ab');
    return;
  }
  if (kind === 'infected' || kind === 'police' || kind === 'stars' || kind === 'sniper') {
    const x = cx - 0.02, [px, py] = s.p(x, cy);
    if (kind === 'infected') {
      // Ноги и ближнюю руку добавляет Crowd в текущей фазе шага.
      s.raw(`<g transform="translate(${px} ${py})">
        <path d="M.6-5.8l1.5.38 1.57-.54" fill="none" stroke="#748769" stroke-width="1.05" stroke-linecap="round"/>
        <path d="M-1.96-5.5L-.68-6.57 1.55-6l.17 3.72-1-.35-.67.95-.73-.76-1.27.49z" fill="#764845"/>
        <path d="M-1.96-5.5l1.28-1.07 2.23.57-.89.92z" fill="#b16a56"/>
        <path d="M.66-5.08l.89-.92.17 3.72-1-.35z" fill="#533b3d"/>
        <path d="M-1.42-4.9l1.25.43-.45.56-1.03-.38z" fill="#bb8262"/>
        <path d="M-1.24-8.8Q-.52-10.1 1.52-9.54L2.27-8.51l-.23 2-1.48.77-1.56-.7z" fill="#91aa7f"/>
        <path d="M.6-8.31l1.67-.2-.23 2-1.48.77z" fill="#b3bc89"/>
        <path d="M-1.24-8.8Q-.52-10.1 1.52-9.54l.75 1.03-1.67.2-1.1-.22-.31.97-.38-.19z" fill="#465447"/>
        <path d="M-.31-7.97l.78.13-.08.49-.74-.15zM1.46-7.87l.62-.15-.03.53-.6.07z" fill="#374237"/>
        <path d="M.74-6.82l1.12-.06-.32.42-.75.06z" fill="#603f36"/>
      </g>`);
    } else if (kind === 'stars' || kind === 'sniper') {
      // Общая форма, у бойца на крыше мягкая кепка с длинным козырьком.
      s.raw(`<g transform="translate(${px} ${py})">
        <rect x="-2.14" y="-7.1" width="4.25" height="5.45" rx="1.25" fill="#263e41"/>
        <path d="M-1.9-6.4L.4-5.8l1.5-.55v3.44L.4-2.45l-2.3-.6z" fill="#526957"/>
        <path d="M.4-5.8l1.5-.55v3.44l-1.5.46z" fill="#394f49"/>
        <path d="M-1.94-5.85l1.28.28v.95l-1.28-.28z" fill="#edb853"/>
        <rect x="-1.85" y="-9.42" width="3.85" height="3.65" rx="1.5" fill="#192d34"/>
      </g>`);
      if(kind==='sniper'){
        s.raw(`<g transform="translate(${px} ${py})">
          <path d="M-2-8.8v-.85Q-1.74-10.83.37-10.7q1.63.09 1.8 1.42v.73l-1.47.21z" fill="#7d8656"/>
          <path d="M-2-8.85l.03-.82q.42-1.12 2.36-1.03l-.94.93-.05 1.16z" fill="#abb07a"/>
          <path d="M-.72-8.69l2.86-.43 1.86.64q.23.43-.78.59l-1.58.06z" fill="#3c5044"/>
          <path d="M-1-8.77l3.13-.5 1.8.72-1.71.29z" fill="#98a267"/>
          <path d="M.89-10.2l.78.13v.54l-.78-.13z" fill="#ffce71"/>
        </g>`);
      }else s.raw(`<g transform="translate(${px} ${py})">
          <path d="M-2.27-7.9q-.31-3.1 2.2-3.1 2.18 0 2.51 2.27l-3.3.27-.18.98z" fill="#708468"/>
          <path d="M-2-9.38q.58-1.84 2.73-1.43l-.85 1.04z" fill="#a5b88b"/>
        </g>`);
    } else {
      s.raw(`<g transform="translate(${px} ${py})">
        <path d="M1.1-5.7l.86.64.06 1.62" fill="none" stroke="#285480" stroke-width="1.06" stroke-linecap="round"/>
        <rect x="1.53" y="-3.66" width=".98" height="1" rx=".36" fill="#192e36"/>
        <rect x="-1.7" y="-9.16" width="3.52" height="3.38" rx="1.24" fill="#1b3146"/>
        <path d="M-1.76-6.2l.8-.52.84.86.91-.81.84.37v3.55l-1.55.43-1.84-.5z" fill="#223d5b"/>
        <path d="M.08-5.58l1.41-.4v2.48l-1.41.36z" fill="#344e68"/>
        <path d="M.28-5.5h.96v.8l-.48.35-.48-.35z" fill="#ffd16a"/>
        <rect x="-1.84" y="-3.08" width="3.65" height=".86" rx=".18" fill="#14293b"/>
        <rect x="-.08" y="-3.01" width=".86" height=".69" rx=".11" fill="#a6b3b8"/>
        <rect x="-1.96" y="-3.23" width=".92" height="1.45" rx=".2" fill="#1a3041"/>
        <ellipse cy="-9.12" rx="1.94" ry="1.07" fill="#295387"/>
        <path d="M-1.77-8.97L.48-8.6l1.32-.34.71.52-1.96.5-2.32-.37z" fill="#19344d"/>
        <circle cx=".56" cy="-9.08" r=".37" fill="#efc263"/>
      </g>`);
    }
    if(kind!=='infected'){
      const visor=kind==='police'?'#9acadf':'#9bd2be';
      s.raw(`<g transform="translate(${px} ${py})">
        <path d="M-1.76-8.08l1.65.14L1.86-8.3l.25 1.6-.61 1.24-1.12.12-1.74-1.19z" fill="#1a2b33"/>
        <path d="M-.86-7.9l1.37.1.13.79-.38.24-1.08-.32zM.93-7.84l.96-.19.07.83-.85.31z" fill="${visor}"/>
        <path d="M.6-7.11l.5-.06.68 1.13-.83.66-.94-.54z" fill="#48575a"/>
        <circle cx="-.38" cy="-6.16" r=".67" fill="#12242c"/>
        <circle cx="-.48" cy="-6.23" r=".45" fill="#768682"/>
        <circle cx="-.45" cy="-6.17" r=".25" fill="#293d42"/>
        <path d="M1.48-6.37l.7-.14v.9l-.69.18z" fill="#344850"/>
        <path d="M.7-5.87l.62-.16" stroke="#aab5a6" stroke-width=".2"/>
      </g>`);
    }
    return;
  }
  if(kind==='medic'){
    const [px,py]=s.p(cx-.02,cy);
    s.raw(`<g transform="translate(${px} ${py})">
      <rect x="-1.93" y="-7.25" width="3.86" height="5.98" rx="1.16" fill="#f3bf36"/>
      <path d="M-1.87-5.9l.84.34v3.88l-.84-.3z" fill="#db9225"/>
      <path d="M-1.84-2.99l2.18.25 1.58-.31v.63l-1.58.36-2.18-.32z" fill="#f7e7aa"/>
      <circle cy="-8.28" r="2.29" fill="#f8cb46"/>
      <path d="M-1.38-9.56Q-.55-10.72.86-10l-.51.44z" fill="#fff1a7"/>
      <rect x="-.99" y="-9.29" width="3.02" height="2.46" rx=".9" fill="#354955"/>
      <path d="M-.58-8.92l2.25-.05-.12 1.04-1.97.12z" fill="#a6d9d4"/>
      <rect x="-.73" y="-5.94" width="2.2" height="2.27" rx=".3" fill="#fff7df"/>
      <path d="M.04-5.69h.68v.52h.52v.68H.72v.52H.04v-.52h-.52v-.68h.52z" fill="#cf4836"/>
    </g>`);
    return;
  }
  // --- Люди с ролью
  if (PERSON_KINDS.has(kind)) {
    const x = cx - 0.02, y = cy;
    const col = { bandit: '#2a2a30', guard: '#2f5fa8', soldier: '#5a6a3a', porter: '#8a5b3a', rioter: ['#b8433a', '#6c4b9a', '#3d6a8a', '#8a6a3a'][color % 4] }[kind];
    s.person(x, y, col, 0.95);
    const [px, py] = s.p(x, y);
    const bb = [x, y + 0.03, x, y + 0.03, 0, 12];
    if (kind === 'bandit') s.raw(`<rect x="${px - 1.9}" y="${py - 9.8}" width="3.8" height="1.6" fill="#111"/>`, bb);
    if (kind === 'guard' || kind === 'soldier') s.raw(`<line x1="${px + 2.4}" y1="${py - 1}" x2="${px + 2.4}" y2="${py - 14}" stroke="#6b5a40" stroke-width="0.9"/>`, bb);
    if (kind === 'porter') s.raw(`<rect x="${px - 3.2}" y="${py - 10.5}" width="4.5" height="3.6" rx="1" fill="#c9a35a" stroke="#8a6a3a" stroke-width="0.4"/>`, bb);
    if (kind === 'rioter') {
      // поднятая рука, у каждого третьего — флаг
      s.raw(`<line x1="${px + 1.5}" y1="${py - 6}" x2="${px + 3.4}" y2="${py - 11}" stroke="#f0c9a0" stroke-width="1.1"/>`, bb);
      if (color % 3 === 0) s.raw(`<line x1="${px + 3.4}" y1="${py - 11}" x2="${px + 3.4}" y2="${py - 19}" stroke="#555" stroke-width="0.8"/><path d="M${px + 3.4} ${py - 19}l7 2 -7 2.5z" fill="#d23a2e"/>`, bb);
    }
    return;
  }
  // --- Повозки с ролью: стройматериалы, пожарная бочка, санитарная, грузовая
  if (kind === 'builder_cart' || kind === 'fire_cart' || kind === 'ambulance_cart') {
    W = 0.14;
    const horse = ['#7a5232', '#5a3a24', '#a0703f'][color % 3];
    box(-0.21, 0.02, -0.07, 0.07, 3, 6, '#8d5c3c', '#a8724c');
    if (kind === 'builder_cart') { for (let k = 0; k < 3; k++) box(-0.2, 0.0, -0.06 + k * 0.04, -0.03 + k * 0.04, 6, 8 + (k % 2), '#b98a55'); }
    if (kind === 'fire_cart') { box(-0.18, -0.02, -0.055, 0.055, 6, 11, '#b23c2f', '#c84a3a'); }
    if (kind === 'ambulance_cart') { box(-0.2, 0.01, -0.07, 0.07, 6, 12, '#efe9dc', '#e2dccd'); band(-0.13, -0.06, 0.07, 7.5, 10.5, '#d23a2e'); }
    box(0.02, 0.1, -0.05, -0.04, 4, 4.8, '#6d4a2e'); box(0.02, 0.1, 0.04, 0.05, 4, 4.8, '#6d4a2e');
    box(0.13, 0.15, -0.01, 0.02, 0, 4.5, shade(horse, 0.8)); box(0.22, 0.24, -0.01, 0.02, 0, 4.5, shade(horse, 0.8));
    box(0.1, 0.25, -0.03, 0.03, 4.5, 8.5, horse);
    box(0.23, 0.28, -0.022, 0.022, 7.5, 12, horse);
    box(0.27, 0.32, -0.02, 0.02, 9.5, 11.8, shade(horse, 1.1));
    wheel(-0.09, 3.1, '#5a3a24', '#c9a35a');
    return;
  }
  // --- Ранние грузовики и спецмашины (капот, кабина, кузов)
  if (EARLY_SPECIAL.has(kind)) {
    W = 0.14;
    const cab = { flatbed: '#3f4f3a', fire_early: '#b23c2f', ambulance_early: '#efe9dc', police_early: '#1c1c22', army_early: '#4f5a3a' }[kind];
    box(-0.23, 0.23, -0.065, 0.065, 1.6, 3, '#1a1a1a');
    box(0.12, 0.23, -0.05, 0.05, 3, 6, cab);
    box(0.225, 0.233, -0.04, 0.04, 3, 6.1, '#8f8058');
    box(0.0, 0.12, -0.065, 0.065, 3, 9.5, cab, '#151515');
    win(0.03, 0.12, 0.065, 6, 8.6, '#9db3c2');
    if (kind === 'flatbed') { box(-0.23, 0.0, -0.07, 0.07, 3, 4.2, '#6d4a2e'); for (let k = 0; k < 3; k++) box(-0.21 + k * 0.07, -0.15 + k * 0.07, -0.05, 0.05, 4.2, 7 - k, ['#b98a55', '#9a9a9a', '#c0573f'][k]); }
    if (kind === 'fire_early') { box(-0.23, 0.0, -0.07, 0.07, 3, 7, '#b23c2f'); box(-0.24, 0.05, -0.02, 0.02, 7, 8.2, '#d9d4c7'); }
    if (kind === 'ambulance_early') { box(-0.23, 0.0, -0.075, 0.075, 3, 11, '#efe9dc', '#e2dccd'); band(-0.16, -0.06, 0.075, 6, 9, '#d23a2e'); }
    if (kind === 'police_early') { box(-0.18, 0.0, -0.065, 0.065, 3, 6, '#1c1c22'); box(-0.12, 0.0, -0.06, 0.06, 6, 8.6, '#9db3c2'); box(-0.13, 0.01, -0.062, 0.062, 8.6, 9.4, '#f2f2f2'); box(-0.04, 0.0, -0.02, 0.02, 9.4, 11, '#3f78c1'); }
    if (kind === 'army_early') { box(-0.23, 0.0, -0.075, 0.075, 3, 11, '#6b7a4a', '#7d8c5a'); }
    wheel(-0.15, 2.5, '#151515', '#d8d0b0'); wheel(0.15, 2.5, '#151515', '#d8d0b0');
    return;
  }
  // --- Грузовики 80-х и современные: самосвал, пожарная, скорая, армия, фура
  if (TRUCK_KINDS.has(kind)) {
    W = 0.15;
    const T = {
      dump_truck: ['#e07a2a', '#e8b34b'], dump_modern: ['#f0c23a', '#e9e4da'], fire_truck: ['#c8352a', '#c8352a'], fire_modern: ['#d63a2e', '#d63a2e'],
      army_truck: ['#4f5a3a', '#6b7a4a'], semi: ['#3f78c1', '#f2f2f0'], ambulance: ['#f2f2f2', '#f2f2f2'], ambulance_modern: ['#f4f0d8', '#f4f0d8'],
    }[kind];
    const long = kind === 'semi' ? 0.32 : 0.24;
    box(-long, 0.24, -0.07, 0.07, 1.5, 2.6, '#2a2a2a');
    if (kind === 'dump_truck' || kind === 'dump_modern') {
      // открытый кузов-самосвал: борта, внутри — щебень горкой
      box(-long + 0.01, 0.06, -0.075, 0.075, 2.6, 8.5, T[1], shade(T[1], 0.62));
      const [hx, hy] = along ? [cx + (-long + 0.035 + 0.06) / 2 * f, cy] : [cx, cy + (-long + 0.035 + 0.06) / 2 * f];
      const [px, py] = s.p(hx, hy, 8.5);
      s.raw(`<ellipse cx="${px.toFixed(1)}" cy="${(py - 0.5).toFixed(1)}" rx="5.5" ry="2.6" fill="#9a8f80" stroke="#7d7366" stroke-width="0.4"/>`, along ? [hx - 0.1, hy - 0.06, hx + 0.1, hy + 0.06, 8.5, 10] : [hx - 0.06, hy - 0.1, hx + 0.06, hy + 0.1, 8.5, 10]);
    }
    else if (kind === 'ambulance' || kind === 'ambulance_modern') { box(-long + 0.01, 0.07, -0.076, 0.076, 2.6, 11.5, T[1], shade(T[1], 0.96)); band(-long + 0.01, 0.07, 0.076, 6, 7.6, '#d23a2e'); box(-0.04, 0.0, -0.025, 0.025, 11.5, 13, '#d23a2e'); }
    else if (kind === 'army_truck') { box(-long + 0.01, 0.07, -0.076, 0.076, 2.6, 11.5, T[1], shade(T[1], 1.08)); }
    else if (kind === 'semi') {
      // полуприцеп отдельно от тягача, с зазором и сцепкой
      box(-long, 0.05, -0.076, 0.076, 3.2, 13.5, T[1], '#e2e2de'); band(-long, 0.05, 0.076, 8, 9.5, '#3f78c1');
      box(0.05, 0.08, -0.03, 0.03, 2.6, 3.4, '#3a3a3a');
    }
    else { box(-long + 0.01, 0.07, -0.075, 0.075, 2.6, 10, T[1]); box(-long - 0.02, 0.1, -0.02, 0.02, 10, 11.2, '#d9d4c7'); band(-long + 0.01, 0.07, 0.075, 4, 5.2, '#f2f2f2'); }
    box(0.08, 0.235, -0.07, 0.07, 2.6, 10, T[0], shade(T[0], 0.9));
    win(0.1, 0.235, 0.07, 6, 9);
    if (kind === 'fire_truck' || kind === 'fire_modern' || kind === 'ambulance' || kind === 'ambulance_modern') box(0.12, 0.17, -0.04, 0.04, 10, 11.4, '#3f78c1');
    wheel(-long + 0.07, 2.2); if (kind === 'semi') wheel(-long + 0.16, 2.2); wheel(-0.06, 2.2); wheel(0.17, 2.2);
    return;
  }
  if(kind==='patrol_4x4'){
    W=.22;
    box(-.23,.24,-.11,.11,2,6,'#626845','#868961');
    box(-.2,.11,-.1,.1,6,10,'#37494d','#5f6748');
    box(-.21,.12,-.11,.11,10,11,'#575d44','#93956c');
    box(-.075,-.05,-.105,.105,6,10,'#697253');
    box(.22,.24,-.085,.085,3,5,'#303734');
    wheel(-.16,2.7);wheel(.16,2.7);
    return;
  }
  // --- Полиция 80-х и современная: легковая с мигалкой
  if (kind === 'police80' || kind === 'police_modern') {
    W = kind === 'police80' ? 0.15 : 0.155;
    const body = kind === 'police80' ? '#f2f2f2' : '#f4f6f8';
    box(-0.19, 0.19, -0.075, 0.075, 1.4, kind === 'police80' ? 4.8 : 4.2, body);
    band(-0.19, 0.19, 0.075, 2.6, 3.8, '#2f5fa8');
    box(-0.1, 0.07, -0.066, 0.066, kind === 'police80' ? 4.8 : 4.2, kind === 'police80' ? 8 : 7.3, '#8fb4c9', '#e9eef0');
    box(-0.03, 0.0, -0.05, 0.0, kind === 'police80' ? 8 : 7.3, (kind === 'police80' ? 8 : 7.3) + 1.6, '#d23a2e');
    box(-0.03, 0.0, 0.0, 0.05, kind === 'police80' ? 8 : 7.3, (kind === 'police80' ? 8 : 7.3) + 1.6, '#3f78c1');
    wheel(-0.12, 1.9); wheel(0.12, 1.9);
    return;
  }
  if (kind === 'cart' || kind === 'garbage_cart') {
    // Лошадь впереди, двухколёсная телега сзади
    W = 0.14;
    const horse = ['#7a5232', '#5a3a24', '#a0703f', '#3a2a20'][color % 4];
    box(-0.21, 0.02, -0.07, 0.07, 3, 6, '#8d5c3c', '#a8724c');
    if (kind === 'garbage_cart') box(-0.19, 0.0, -0.06, 0.06, 6, 10, '#6c7560', '#7f8a70');
    else box(-0.18, -0.02, -0.05, 0.05, 6, 8, ['#d9c08a', '#c9a55a', '#b98c5a'][color % 3]);
    box(0.02, 0.1, -0.05, -0.04, 4, 4.8, '#6d4a2e'); box(0.02, 0.1, 0.04, 0.05, 4, 4.8, '#6d4a2e');
    box(0.13, 0.15, -0.01, 0.02, 0, 4.5, shade(horse, 0.8)); box(0.22, 0.24, -0.01, 0.02, 0, 4.5, shade(horse, 0.8));
    box(0.1, 0.25, -0.03, 0.03, 4.5, 8.5, horse);
    box(0.23, 0.28, -0.022, 0.022, 7.5, 12, horse);
    box(0.27, 0.32, -0.02, 0.02, 9.5, 11.8, shade(horse, 1.1));
    wheel(-0.09, 3.1, '#5a3a24', '#c9a35a');
    run(); return;
  }
  if (kind === 'early_car' || kind === 'garbage_early') {
    W = 0.13;
    const body = kind === 'garbage_early' ? '#3f5a3a' : EARLY_COLORS[color % EARLY_COLORS.length];
    if (kind === 'garbage_early') {
      box(-0.24, 0.24, -0.065, 0.065, 1.6, 3, '#222');
      box(-0.22, 0.06, -0.07, 0.07, 3, 10.5, '#5f7d4f', '#6f8d5f');
      box(0.06, 0.14, -0.06, 0.06, 3, 9, body, '#222');
      box(0.14, 0.24, -0.05, 0.05, 3, 5.6, body);
      wheel(-0.15, 2.4); wheel(0.17, 2.4);
      run(); return;
    }
    box(-0.19, 0.19, -0.065, 0.065, 1.6, 2.8, '#1a1a1a');                 // рама и подножки
    box(0.04, 0.19, -0.048, 0.048, 2.8, 5.6, body);                        // длинный капот
    box(0.185, 0.197, -0.04, 0.04, 2.8, 6.0, '#8f8058');                   // радиатор
    box(-0.16, 0.04, -0.06, 0.06, 2.8, 5.8, body);                         // кузов
    box(-0.12, 0.03, -0.055, 0.055, 5.8, 8.4, '#9db3c2');                  // стёкла
    box(-0.15, 0.04, -0.062, 0.062, 8.4, 9.2, '#151515');                  // мягкая крыша
    wheel(-0.12, 2.5, '#151515', '#d8d0b0'); wheel(0.13, 2.5, '#151515', '#d8d0b0');
    run(); return;
  }
  if (kind === 'garbage' || kind === 'garbage_modern') {
    W = 0.15;
    const cab = kind === 'garbage' ? '#e07a2a' : '#f2f4f2', bodyC = kind === 'garbage' ? '#e8913a' : '#e9efe9', stripe = kind === 'garbage' ? '#3a3a3a' : '#3f9a52';
    box(-0.24, 0.24, -0.07, 0.07, 1.5, 2.6, '#2a2a2a');
    box(-0.23, 0.07, -0.075, 0.075, 2.6, 11.5, bodyC, shade(bodyC, 0.92));
    band(-0.23, 0.07, 0.075, 6, 7.2, stripe);
    box(0.08, 0.235, -0.07, 0.07, 2.6, 9.8, cab, shade(cab, 0.9));
    win(0.1, 0.235, 0.07, 6, 9);
    wheel(-0.16, 2.2); wheel(-0.06, 2.2); wheel(0.17, 2.2);
    run(); return;
  }
  if (kind === 'tractor') {
    W = 0.13;
    const tc = ['#3f8a3a', '#c9473a', '#3f5a8a'][color % 3];
    box(-0.11, 0.15, -0.055, 0.055, 2.2, 6, tc);
    box(-0.11, 0.02, -0.06, 0.06, 6, 11.5, '#a9c4d6', shade(tc, 1.1));
    wheel(-0.06, 3.6); wheel(0.11, 2.2);
    run(); return;
  }
  if (kind === 'combine') {
    W = 0.2;
    box(-0.16, 0.14, -0.09, 0.09, 2.5, 13, '#e8c23a', '#f0d05a');
    box(0.14, 0.24, -0.13, 0.13, 1, 4, '#c9a530');
    box(0.04, 0.14, -0.06, 0.06, 13, 19, '#a9c4d6', '#e8c23a');
    wheel(-0.1, 3); wheel(0.08, 3.6);
    run(); return;
  }
  if (kind === 'truck') {
    W = 0.15;
    box(-0.25, 0.25, -0.07, 0.07, 1.6, 2.8, '#2a2a2a');
    box(-0.25, 0.08, -0.076, 0.076, 2.8, 13, '#f2f2f0', '#e2e2de');
    band(-0.25, 0.08, 0.076, 8, 9.5, ['#c9473a', '#3f78c1', '#3f9a52', '#e8913a'][color % 4]);
    box(0.09, 0.24, -0.07, 0.07, 2.8, 10.5, VEH_COLORS[color % VEH_COLORS.length]);
    win(0.11, 0.24, 0.07, 6.5, 9.8);
    wheel(-0.19, 2.2); wheel(-0.09, 2.2); wheel(0.16, 2.2);
    run(); return;
  }
  if (kind === 'car80') {
    W = 0.15;
    box(-0.19, 0.19, -0.072, 0.072, 1.5, 4.8, c);
    box(-0.195, -0.185, -0.07, 0.07, 1.5, 2.8, '#2a2a2a'); box(0.185, 0.195, -0.07, 0.07, 1.5, 2.8, '#2a2a2a');
    box(-0.09, 0.07, -0.064, 0.064, 4.8, 8, '#a9c4d6', shade(c, 1.08));
    wheel(-0.12, 1.9); wheel(0.12, 1.9);
    run(); return;
  }
  // Современная машина: ниже и обтекаемее
  W = 0.155;
  box(-0.19, 0.19, -0.075, 0.075, 1.3, 4.2, c);
  box(0.12, 0.19, -0.07, 0.07, 4.2, 4.6, shade(c, 0.95));
  box(-0.12, 0.08, -0.066, 0.066, 4.2, 7.3, '#5f9fc2', shade(c, 1.05));
  box(-0.198, -0.19, -0.06, 0.06, 2.5, 3.6, '#c83a2e');
  wheel(-0.12, 1.8); wheel(0.12, 1.8);
  run();
}

// ------------------------------------------------------------------ новые заготовки зданий
function cropRows(s, x0, y0, x1, y1, base, plant, axis = 'x', n = 7) {
  s.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], base, shade(base, 0.85), 0.5);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    if (axis === 'x') { const y = y0 + (y1 - y0) * t; s.poly([[x0 + 0.04, y - 0.025, 0], [x1 - 0.04, y - 0.025, 0], [x1 - 0.04, y + 0.025, 0], [x0 + 0.04, y + 0.025, 0]], plant, 'none', 0); }
    else { const x = x0 + (x1 - x0) * t; s.poly([[x - 0.025, y0 + 0.04, 0], [x + 0.025, y0 + 0.04, 0], [x + 0.025, y1 - 0.04, 0], [x - 0.025, y1 - 0.04, 0]], plant, 'none', 0); }
  }
}
function greenhouse(s, x0, y0, x1, y1, h = 7) {
  s.group([x0,y0,x1,y1,0,h+6], () => {
    s.box(x0, y0, x1, y1, 0, h, '#5f99a0', '#e3f3f7');
    for (let t = x0 + 0.12; t < x1; t += 0.14) s.poly([[t, y1 + 0.004, 0], [t + 0.012, y1 + 0.004, 0], [t + 0.012, y1 + 0.004, h], [t, y1 + 0.004, h]], '#9fc3cf', 'none', 0);
    skylight(s,x0,y0,h,x1-x0,y1-y0);
  });
}
function cow(s, x, y, col = '#f2efe8') {
  s.box(x - 0.08, y - 0.035, x + 0.06, y + 0.035, 2.5, 6, col);
  s.box(x + 0.06, y - 0.025, x + 0.1, y + 0.025, 4, 7, col);
  const [px, py] = s.p(x - 0.02, y + 0.036, 5);
  s.raw(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="1.3" fill="#2a2a2a"/>`);
}
function sheep(s, x, y) {
  const [px, py] = s.p(x, y, 4);
  s.raw(`<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="3.4" ry="2.4" fill="#f4f1e8" stroke="#c9c3b3" stroke-width="0.5"/><circle cx="${(px + 3).toFixed(1)}" cy="${(py - 1).toFixed(1)}" r="1.2" fill="#3a3a3a"/>`);
}
function fruitTree(s, x, y, k = 1, fruit = '#d8453a', leaf = '#5f9a45') {
  s.tree(x, y, k, leaf);
  const [px, py] = s.p(x, y);
  for (const [dx, dy] of [[-3, -15], [2, -12], [4, -17], [-1, -19]]) s.raw(`<circle cx="${(px + dx * k).toFixed(1)}" cy="${(py + dy * k).toFixed(1)}" r="${(1.1 * k).toFixed(1)}" fill="${fruit}"/>`);
}
function bench(s, x, y) { s.box(x - 0.08, y - 0.02, x + 0.08, y + 0.02, 2, 3, C.wood2); }
function lamp(s, x, y, h = 18) { s.box(x - 0.012, y - 0.012, x + 0.012, y + 0.012, 0, h, '#4b4f55'); const [px, py] = s.p(x, y, h + 1); s.raw(`<circle cx="${px}" cy="${py}" r="1.8" fill="#ffe9a6"/>`); }
function heap(s, x, y, r, h, col) {
  s.cone(x, y, r, 0, h, col, 10);
  const rnd = mulberry(Math.round(x * 100 + y * 7));
  for (let k = 0; k < 5; k++) {
    const [px, py] = s.p(x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r, h * 0.4 * rnd());
    s.raw(`<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="2" height="1.6" fill="${['#c94b3a', '#3f78c1', '#e8b34b', '#eee', '#4f9a6a'][k]}"/>`);
  }
}
function stalls(s, x0, y0, cols, rows, dx, dy, along) {
  for (let i = 0; i <= cols; i++) {
    const x = x0 + i * dx;
    if (along) s.poly([[x - 0.006, y0, 0], [x + 0.006, y0, 0], [x + 0.006, y0 + dy * rows, 0], [x - 0.006, y0 + dy * rows, 0]], '#eef0ea', 'none', 0);
  }
}
function parkedRow(s, x0, y, n, step, dir, kinds, seed = 1) {
  const rnd = mulberry(seed);
  for (let k = 0; k < n; k++) if (rnd() < 0.75) drawVehicle(s, x0 + k * step, y, dir, kinds[(rnd() * kinds.length) | 0], (rnd() * 8) | 0);
}
function lotLines(s, x0, x1, y0, y1, step) {
  for (let x = x0; x <= x1 + 1e-6; x += step) s.poly([[x - 0.006, y0, 0], [x + 0.006, y0, 0], [x + 0.006, y1, 0], [x - 0.006, y1, 0]], '#eef0ea', 'none', 0);
}

// --- Первобытные варианты
B.dugout = (s) => {
  s.shadow();
  s.box(0.15, 0.2, 0.85, 0.85, 0, 4, '#8a6a48');
  s.hip(0.15, 0.2, 0.85, 0.85, 4, 9, '#7f9a4e', 0.06);
  s.poly([[0.42, 0.91, 0], [0.6, 0.91, 0], [0.6, 0.91, 6], [0.42, 0.91, 6]], '#3a2a1c');
  s.box(0.65, 0.35, 0.72, 0.42, 9, 14, C.rock); s.smoke(0.68, 0.38, 15);
  s.box(.37,.84,.65,.94,6,8,C.log);
  s.pine(.14,.68,.67);
  s.box(.12,.85,.32,.94,0,3,C.log);
};
B.hide_tent = (s) => {
  s.shadow();
  s.cone(0.5, 0.5, 0.33, 0, 26, C.hide2);
  const [px, py] = s.p(0.5, 0.5, 26);
  s.raw(`<g stroke="#5a3d26" stroke-width="1.3"><line x1="${px}" y1="${py}" x2="${px - 4}" y2="${py - 7}"/><line x1="${px}" y1="${py}" x2="${px + 4}" y2="${py - 7}"/><line x1="${px}" y1="${py}" x2="${px + 1}" y2="${py - 8}"/></g>`);
  s.poly([[0.58, 0.82, 0], [0.42, 0.82, 0], [0.5, 0.82, 9]], '#3a2a1c');
  s.box(0.8, 0.15, 0.84, 0.19, 0, 9, C.wood); s.box(0.8, 0.45, 0.84, 0.49, 0, 9, C.wood); s.box(0.79, 0.15, 0.85, 0.49, 9, 10, C.wood);
  s.cone(.5,.5,.18,13,13,C.straw,10);
  s.cone(.5,.5,.12,18,8,C.tile,10);
  s.pine(.12,.68,.68);
};
B.gathering_grove = (s) => {
  s.ground(mix(C.grass, C.fertile, 0.6));
  for (const [x, y] of [[0.35, 0.35], [0.8, 0.3], [0.3, 0.85], [0.75, 0.8], [1.25, 0.35], [1.7, 0.5]]) fruitTree(s, x, y, 0.55, '#7a2a5a', '#4f8a3c');
  s.box(1.15, 1.15, 1.55, 1.25, 0, 10, C.wood); s.box(1.15, 1.15, 1.55, 1.25, 10, 11, C.wood2);
  for (let k = 0; k < 3; k++) s.cylinder(1.3 + k * 0.15, 1.65, 0.07, 0, 4, '#b88f50', '#c9a35a');
  s.person(0.9, 1.4, '#8c5a3a'); s.person(1.6, 1.2, '#a06a40');
  canopy(s,1.13,.77,.55,14,'#b67e50');
  bed(s,.24,1.78,.6,'#ad3f74');
};

// --- Средневековые
B.timber_house = (s) => {
  s.shadow();
  s.box(0.12, 0.18, 0.88, 0.85, 0, 16, '#f1e8d2');
  // фахверк: тёмные балки на светлых стенах
  for (const t of [0.12, 0.36, 0.6, 0.835]) s.poly([[t, 0.855, 0], [t + 0.045, 0.855, 0], [t + 0.045, 0.855, 16], [t, 0.855, 16]], C.beam, 'none', 0);
  s.poly([[0.12, 0.855, 7.2], [0.88, 0.855, 7.2], [0.88, 0.855, 9.2], [0.12, 0.855, 9.2]], C.beam, 'none', 0);
  for (const t of [0.18, 0.48, 0.79]) s.poly([[0.885, t, 0], [0.885, t + 0.045, 0], [0.885, t + 0.045, 16], [0.885, t, 16]], C.beam, 'none', 0);
  s.windowsLeft(0.15, 0.85, 0.85, 9.5, 15.5, 3, 1, '#3d5266'); s.windowsRight(0.2, 0.83, 0.88, 9.5, 15.5, 2, 1, '#34465a');
  s.doorLeft(0.45, 0.85, 0.12, 7, C.wood);
  s.gable(0.12, 0.18, 0.88, 0.85, 16, 11, C.tile, '#f1e8d2', 'x');
  s.box(.63,.28,.76,.42,22,32,C.brick);
  bed(s,.12,.86,.27);
  awning(s,.39,.85,9,.27,C.tile,3);
};
B.stone_cottage = (s) => {
  s.shadow();
  s.poly([[0.05, 0.6], [0.4, 0.6], [0.4, 0.95], [0.05, 0.95]], '#6f9a45', 'none', 0);
  s.box(0.38, 0.15, 0.88, 0.88, 0, 12, C.stone);
  s.windowsLeft(0.4, 0.86, 0.88, 3, 10, 2, 1, '#3c4b5c'); s.windowsRight(0.2, 0.84, 0.88, 3, 10, 2, 1, '#323f4d');
  s.gable(0.38, 0.15, 0.88, 0.88, 12, 10, C.tile, C.stone, 'y');
  s.box(0.45, 0.25, 0.55, 0.35, 16, 25, C.stone2); s.smoke(0.5, 0.3, 26);
  for (const [x, y] of [[0.12, 0.7], [0.25, 0.85], [0.3, 0.68]]) { const [px, py] = s.p(x, y, 2); s.raw(`<circle cx="${px}" cy="${py}" r="2" fill="#e8b34b"/>`); }
  s.pine(.2,.3,.85);
  bed(s,.09,.79,.27);
  s.doorLeft(.56,.89,.16,8,C.wood);
};
B.orchard = (s) => {
  s.ground(mix(C.grass, C.fertile, 0.5));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!(i === 2 && j === 2)) fruitTree(s, 0.3 + i * 0.5, 0.3 + j * 0.5, 0.6, (i + j) % 2 ? '#d8453a' : '#e8b34b');
  for (let k = 0; k < 3; k++) { s.box(1.45 + k * 0.15, 1.55, 1.55 + k * 0.15, 1.65, 0, 5, '#e3c27a'); s.box(1.44 + k * 0.15, 1.54, 1.56 + k * 0.15, 1.66, 5, 6, '#9b6a45'); }
  canopy(s,1.34,1.15,.52,16,C.thatch);
  bed(s,.21,1.77,.76);
};
B.pasture = (s) => {
  s.ground('#8fbf5e');
  fence(s, 0.08, 0.08, 1.92, 1.92);
  s.box(0.2, 0.2, 0.9, 0.7, 0, 11, C.wood2); s.gable(0.2, 0.2, 0.9, 0.7, 11, 8, C.thatch, C.wood2, 'x');
  for (const [x, y] of [[1.2, 0.5], [1.5, 0.8], [1.1, 1.0], [0.6, 1.4]]) sheep(s, x, y);
  cow(s, 1.4, 1.4, '#a4774a'); cow(s, 0.9, 1.65, '#f2efe8');
  s.doorLeft(.45,.71,.22,9,C.beam);
  s.pine(.23,1.24,.87);
  s.box(1.23,.13,1.78,.27,0,4,C.log,'#77c1d9');
};
B.sawmill = (s) => {
  s.ground(C.dirt);
  for (const [x, y] of [[0.3, 0.3], [0.3, 1.7], [1.4, 0.3], [1.4, 1.7]]) s.box(x - 0.04, y - 0.04, x + 0.04, y + 0.04, 0, 14, C.wood);
  s.gable(0.26, 0.26, 1.44, 1.74, 14, 8, C.thatch, C.wood, 'y', 0.04);
  s.box(0.6, 0.5, 1.1, 1.5, 0, 4, '#6d4a2e');
  s.cylinder(0.85, 1.0, 0.09, 4, 7, C.log);
  for (let k = 0; k < 4; k++) s.box(1.55, 0.3 + k * 0.08, 1.9, 0.36 + k * 0.08, 0, 3 + k * 0.5, '#d9b27a');
  for (let k = 0; k < 3; k++) s.box(1.55 + k * 0.12, 1.2, 1.65 + k * 0.12, 1.85, 0, 5, C.log);
  s.person(1.3, 1.1, '#7a4f33');
  s.cylinder(.79,1.74,.19,6,9,C.metal);
  s.box(.22,1.7,1.47,1.79,12,14,C.beam);
  s.pine(1.68,.78,1.1);
};
B.pottery = (s) => {
  s.ground(C.dirt);
  house(s, 0.15, 0.2, 1.05, 0.9, 11, C.plaster, C.tile, 8, 'x', '#4b3524');
  s.cylinder(1.45, 0.55, 0.3, 0, 10, '#b86b47'); s.cone(1.45, 0.55, 0.31, 10, 9, '#a85e3c'); s.smoke(1.45, 0.55, 20);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) s.cylinder(0.35 + i * 0.22, 1.35 + j * 0.25, 0.06, 0, 4 + (i % 2) * 2, ['#c96b3c', '#d9a05a', '#b0583a'][(i + j) % 3]);
  s.box(1.2, 1.2, 1.8, 1.3, 0, 6, C.wood2); s.person(1.35, 1.6, '#8a5b3a');
  awning(s,.16,.92,11,.87,C.tile);
  s.cylinder(1.46,.56,.11,15,24,C.brick2);
  s.fire(1.45,.87,0,.8);
};
B.tavern = (s) => {
  s.ground(C.stone);
  s.box(0.2, 0.2, 1.4, 1.2, 0, 24, '#ece2c8');
  for (const t of [0.2, 0.6, 1.0, 1.355]) s.poly([[t, 1.205, 0], [t + 0.045, 1.205, 0], [t + 0.045, 1.205, 24], [t, 1.205, 24]], C.beam, 'none', 0);
  s.poly([[0.2, 1.205, 11], [1.4, 1.205, 11], [1.4, 1.205, 12.5], [0.2, 1.205, 12.5]], C.beam, 'none', 0);
  s.windowsLeft(0.25, 1.35, 1.2, 13, 22, 4, 1, '#f2c96a'); s.windowsRight(0.25, 1.15, 1.4, 13, 22, 3, 1, '#d9b25a');
  s.doorLeft(0.7, 1.2, 0.18, 9, C.wood);
  s.gable(0.2, 0.2, 1.4, 1.2, 24, 12, C.thatch, '#ece2c8', 'x');
  s.box(1.15, 0.45, 1.25, 0.55, 30, 40, C.stone2);
  const [px, py] = s.p(1.42, 1.0, 18); s.raw(`<rect x="${px}" y="${py - 4}" width="8" height="6" rx="1" fill="#8d5c3c" stroke="#5a3d26" stroke-width="0.6"/><circle cx="${px + 4}" cy="${py - 1}" r="1.6" fill="#e8b34b"/>`);
  for (const [x, y] of [[1.6, 1.45], [0.6, 1.65]]) { s.cylinder(x, y, 0.1, 0, 5, C.wood2); s.box(x - 0.2, y - 0.03, x - 0.14, y + 0.03, 0, 4, C.wood); }
  s.cylinder(1.75, 0.5, 0.08, 0, 7, '#8a5b3a'); s.cylinder(1.75, 0.7, 0.08, 0, 7, '#8a5b3a');
  s.person(1.0, 1.5, '#6c4b9a'); s.person(1.4, 1.75, '#b8433a');
  awning(s,.26,1.21,12,1.06,'#397864');
  lantern(s,1.76,1.72,15);
  bed(s,.25,1.78,.37);
};
B.dump_yard = (s) => {
  s.ground('#a99a7a');
  fence(s, 0.06, 0.06, 1.94, 1.94, '#7a5a3a');
  heap(s, 0.6, 0.6, 0.38, 14, '#8a7a5a'); heap(s, 1.3, 0.5, 0.3, 10, '#7f7462');
  s.box(1.3, 1.2, 1.8, 1.7, 0, 9, C.wood2); s.gable(1.3, 1.2, 1.8, 1.7, 9, 6, C.thatch, C.wood2, 'y');
  drawVehicle(s, 0.75, 1.45, 0, 'garbage_cart', 1);
  s.doorLeft(1.45,1.71,.16,7,C.beam);
  crates(s,.18,.98);
  s.pine(1.82,.38,.95);
};

// --- Индустриальные
B.tenement = (s) => {
  s.shadow(0.05, 0.22);
  s.box(0.1, 0.12, 0.9, 0.9, 0, 34, '#e3cf9a');
  s.windowsLeft(0.12, 0.88, 0.9, 3, 32, 3, 3, '#405569'); s.windowsRight(0.14, 0.88, 0.9, 3, 32, 3, 3, '#384b5e');
  s.poly([[0.1, 0.905, 23], [0.9, 0.905, 23], [0.9, 0.905, 24.5], [0.1, 0.905, 24.5]], '#c9b07a', 'none', 0);
  s.box(0.08, 0.1, 0.92, 0.92, 34, 37, '#c9b07a');
  s.box(0.1, 0.12, 0.9, 0.9, 37, 39, '#6a6f76');
  s.box(0.7, 0.2, 0.8, 0.3, 39, 46, C.brick2);
  s.hip(.12,.14,.88,.88,39,9,'#48566a',.02);
  for(const z of [12,22]) bed(s,.33,.91,.34,C.red,z);
};
B.workers_cottage = (s) => {
  s.shadow();
  s.poly([[0.05, 0.7], [0.95, 0.7], [0.95, 0.97], [0.05, 0.97]], '#79ad55', 'none', 0);
  for (let k = 0; k < 5; k++) s.box(0.06 + k * 0.22, 0.95, 0.09 + k * 0.22, 0.97, 0, 4, C.white);
  house(s, 0.15, 0.12, 0.85, 0.65, 20, '#c46a4c', '#5a6470', 9, 'y', '#3e5368');
  s.box(0.25, 0.25, 0.35, 0.35, 26, 33, C.brick2);
  porch(s,.55,.66,.23,8,C.slate);
  bed(s,.12,.8,.27);
  s.tree(.85,.76,.57);
};
B.dairy_farm = (s) => {
  s.ground('#8fbf5e');
  s.box(0.15, 0.15, 1.35, 0.65, 0, 11, '#b4473a'); s.gable(0.15, 0.15, 1.35, 0.65, 11, 8, '#5a6470', '#b4473a', 'x');
  s.windowsLeft(0.2, 1.3, 0.65, 4, 8, 6, 1, '#f3efe6');
  s.cylinder(1.65, 0.45, 0.2, 0, 34, '#cfd3d6', '#9aa3ad'); s.cone(1.65, 0.45, 0.22, 34, 7, '#9aa3ad');
  fence(s, 0.15, 0.85, 1.85, 1.9);
  for (const [x, y, c] of [[0.5, 1.2, '#f2efe8'], [0.9, 1.5, '#a4774a'], [1.3, 1.15, '#f2efe8'], [1.5, 1.6, '#2a2a2a']]) cow(s, x, y, c);
  for(const z of [12,24,31]) s.cylinder(1.65,.45,.207,z,z+2,C.tile);
  s.box(.2,.76,.7,.91,0,4,C.wood,'#80bfce');
};
B.wheat_fields = (s) => {
  cropRows(s, 0.04, 0.04, 1.96, 1.1, '#d9bb55', '#c4a43f', 'x', 6);
  cropRows(s, 0.04, 1.16, 1.2, 1.96, '#8a6a44', '#7aa84c', 'y', 6);
  s.box(1.3, 1.25, 1.85, 1.85, 0, 13, '#a4553e'); s.gable(1.3, 1.25, 1.85, 1.85, 13, 9, '#5a6470', '#a4553e', 'y');
  for (const [x, y] of [[0.4, 0.45], [0.9, 0.7], [1.5, 0.4]]) s.cone(x, y, 0.1, 0, 8, '#e8cf7a', 8);
  drawVehicle(s, 0.7, 1.4, 1, 'tractor', 1);
  s.doorLeft(1.47,1.86,.23,10,C.cream);
  crates(s,1.42,.82);
  s.tree(.22,.3,.8);
};
B.brickworks = (s) => {
  s.ground('#b9a68a');
  s.box(0.15, 0.2, 1.4, 0.9, 0, 14, C.brick); s.hip(0.15, 0.2, 1.4, 0.9, 14, 6, C.slate, 0.04);
  s.windowsLeft(0.2, 1.35, 0.9, 3, 11, 5, 1, '#5d6f80');
  s.cylinder(1.65, 0.45, 0.13, 0, 60, C.brick2); s.box(1.53, 0.33, 1.77, 0.57, 56, 60, '#7a3a2a'); s.smoke(1.65, 0.45, 62);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) s.box(0.25 + i * 0.35, 1.2 + j * 0.35, 0.5 + i * 0.35, 1.4 + j * 0.35, 0, 5 + ((i + j) % 2) * 2, i % 2 ? '#c0573f' : '#b04a35');
  for(const z of [36,45,54]) s.cylinder(1.65,.45,.142,z,z+2.5,C.cream);
  awning(s,.18,.92,14,1.18,C.brick2);
};
B.textile_mill = (s) => {
  s.ground(C.asphalt);
  s.box(0.15, 0.3, 1.85, 1.6, 0, 16, '#c9b49a');
  s.windowsLeft(0.18, 1.82, 1.6, 3, 14, 9, 1, '#5d6f80'); s.windowsRight(0.35, 1.55, 1.85, 3, 14, 6, 1, '#4d5f70');
  // пилообразная крыша (шеды)
  for (let k = 0; k < 5; k++) {
    const x0 = 0.15 + k * 0.34, x1 = x0 + 0.34;
    s.poly([[x0, 0.3, 16], [x0, 1.6, 16], [x1, 1.6, 24], [x1, 0.3, 24]], '#7a8590');
    s.poly([[x1, 0.3, 16], [x1, 1.6, 16], [x1, 1.6, 24], [x1, 0.3, 24]], '#a7c4d6');
  }
  s.cylinder(0.4, 1.8, 0.12, 0, 22, '#8a6a4a'); s.cylinder(0.4, 1.8, 0.16, 22, 30, '#7d8790');
  porch(s,1,1.62,.4,11,C.tile);
  drum(s,.4,1.8,.17,30,C.brick);
  lamp(s,1.75,1.8);
};
B.department_store = (s) => {
  s.ground(C.stone);
  s.box(0.15, 0.15, 1.85, 1.75, 0, 34, C.cream);
  s.poly([[0.2, 1.755, 2], [1.8, 1.755, 2], [1.8, 1.755, 11], [0.2, 1.755, 11]], '#8fbad3');
  s.poly([[1.855, 0.2, 2], [1.855, 1.7, 2], [1.855, 1.7, 11], [1.855, 0.2, 11]], '#7fa8c2');
  s.poly([[0.15, 1.75, 12], [1.85, 1.75, 12], [1.85, 1.95, 10], [0.15, 1.95, 10]], '#c9473a');
  s.windowsLeft(0.15, 1.85, 1.75, 14, 32, 7, 2, '#506a82'); s.windowsRight(0.15, 1.75, 1.85, 14, 32, 6, 2, '#455d73');
  s.box(0.12, 0.12, 1.88, 1.78, 34, 37, '#d9cdb0');
  s.cylinder(1.6, 1.5, 0.22, 37, 44, C.cream); s.cone(1.6, 1.5, 0.25, 44, 10, '#6f8f8a');
  awning(s,.15,1.76,12,1.7,C.tile,13);
  skylight(s,.29,.45,37,1.06,.53);
  s.flag(1.6,1.5,54,C.gold,12);
};
B.public_garden = (s) => {
  s.ground(C.grass3);
  s.poly([[0.9, 0.05], [1.1, 0.05], [1.1, 1.95], [0.9, 1.95]], '#d9c9a0', 'none', 0);
  s.poly([[0.05, 0.9], [1.95, 0.9], [1.95, 1.1], [0.05, 1.1]], '#d9c9a0', 'none', 0);
  s.cylinder(1.0, 1.0, 0.3, 0, 3, C.stone, '#6bb6e0'); s.cylinder(1.0, 1.0, 0.06, 3, 9, C.stone);
  const [fx, fy] = s.p(1, 1, 10); s.raw(`<path d="M${fx} ${fy} q-5 -6 -9 3 M${fx} ${fy} q5 -6 9 3" stroke="#a9dcf0" stroke-width="1.4" fill="none"/>`);
  for (const [x, y] of [[0.35, 0.35], [1.6, 0.35], [0.35, 1.6], [1.65, 1.6]]) s.tree(x, y, 0.9, '#5f9a45');
  bench(s, 0.6, 0.8); bench(s, 1.4, 1.25); lamp(s, 0.82, 1.2); lamp(s, 1.2, 0.8);
  s.person(0.7, 1.3, '#4a7fc1'); s.person(1.3, 0.6, '#d84b3a');
  fountain(s,1,1,4);
  for(const x of [.2,1.23]) bed(s,x,1.8,.56,'#c95378');
};
B.garbage_yard = (s) => {
  s.ground(C.asphalt);
  s.box(0.15, 0.15, 1.25, 0.85, 0, 14, C.brick); s.box(0.13, 0.13, 1.27, 0.87, 14, 15.5, '#7a3a2a');
  for (let k = 0; k < 3; k++) s.poly([[0.25 + k * 0.33, 0.855, 0], [0.5 + k * 0.33, 0.855, 0], [0.5 + k * 0.33, 0.855, 10], [0.25 + k * 0.33, 0.855, 10]], '#5a4a3a');
  for (let k = 0; k < 4; k++) s.box(1.45, 0.2 + k * 0.17, 1.6, 0.33 + k * 0.17, 0, 6, ['#4f6b44', '#5a6a72', '#4f6b44', '#6a5a44'][k]);
  drawVehicle(s, 0.6, 1.35, 0, 'garbage_early', 0); drawVehicle(s, 1.3, 1.6, 0, 'garbage_early', 1);
  s.gable(.14,.14,1.26,.86,16,7,C.slate,C.brick);
  depot(s,.18,.87,1.04,10,3,C.wood);
  lantern(s,1.8,1.8,16);
};
// Открытые парковки: разметка зависит от стороны дороги (o: 0 — дорога по оси x, 1 — по оси y),
// места совпадают с теми, куда встают анимированные машины
function lotMarks(s, o, w = 2, h = 2) {
  for (let ti = 0; ti < w; ti++) for (let tj = 0; tj < h; tj++) {
    const cx = ti + 0.5, cy = tj + 0.5;
    for (const k of [-0.45, -0.15, 0.15, 0.45]) {
      if (o === 1) s.poly([[cx + k - 0.007, cy - 0.22, 0], [cx + k + 0.007, cy - 0.22, 0], [cx + k + 0.007, cy + 0.22, 0], [cx + k - 0.007, cy + 0.22, 0]], '#eef0ea', 'none', 0);
      else s.poly([[cx - 0.22, cy + k - 0.007, 0], [cx + 0.22, cy + k - 0.007, 0], [cx + 0.22, cy + k + 0.007, 0], [cx - 0.22, cy + k + 0.007, 0]], '#eef0ea', 'none', 0);
    }
  }
}
// Дальний от дороги ряд — машины, стоящие подолгу (рисуются в модели); rd — сторона дороги
function farRow(s, rd, kinds, seed) {
  const rnd = mulberry(seed + rd * 17);
  const along = rd % 2 === 0; // дорога по оси x → места вдоль y
  for (let ti = 0; ti < 2; ti++) for (let tj = 0; tj < 2; tj++) {
    const far = rd === 0 ? ti === 0 : rd === 2 ? ti === 1 : rd === 1 ? tj === 0 : tj === 1;
    if (!far) continue;
    for (const k of [-0.3, 0, 0.3]) {
      if (rnd() < 0.3) continue;
      const x = ti + 0.5 + (along ? 0 : k), y = tj + 0.5 + (along ? k : 0);
      drawVehicle(s, x, y, (rd + 2) % 4, kinds[(rnd() * kinds.length) | 0], (rnd() * 8) | 0);
    }
  }
}
B.car_park = (s, o = 0) => {
  s.ground('#9a9c98');
  s.poly([[0.05, 0.05], [1.95, 0.05], [1.95, 1.95], [0.05, 1.95]], '#80838a', '#5d6066', 0.6);
  lotMarks(s, o % 2);
  farRow(s, o, ['early_car'], 3);
  lamp(s, 1.0, 1.0, 20);
  lantern(s,.14,.14,19);
  lantern(s,1.86,1.86,19);
  s.flag(1,1,19,C.blue,11);
};
// --- Постиндустриальные
B.khrushchevka = (s) => {
  s.shadow(0.05, 0.25);
  s.box(0.1, 0.1, 0.9, 0.9, 0, 44, '#d6b98f');
  s.windowsLeft(0.12, 0.88, 0.9, 3, 42, 3, 5, '#46607a'); s.windowsRight(0.12, 0.88, 0.9, 3, 42, 3, 5, '#3c5368');
  for (let k = 1; k < 5; k++) s.box(0.32, 0.9, 0.68, 0.97, k * 8.6, k * 8.6 + 3, '#b8a07a');
  s.box(0.1, 0.1, 0.9, 0.9, 44, 46, '#7d7a76');
  porch(s,.22,.91,.18,7,'#387775');
  s.box(.16,.18,.57,.45,46,50,C.panel);
  s.box(.69,.45,.78,.62,46,53,C.brick);
};
B.dormitory_block = (s) => {
  s.shadow(0.05, 0.25);
  s.box(0.08, 0.2, 0.92, 0.8, 0, 52, C.panel2);
  for (let k = 0; k < 6; k++) s.poly([[0.08, 0.805, 2 + k * 8.4], [0.92, 0.805, 2 + k * 8.4], [0.92, 0.805, 3.2 + k * 8.4], [0.08, 0.805, 3.2 + k * 8.4]], ['#c96b4a', '#4a7fc1', '#6fae55'][k % 3], 'none', 0);
  s.windowsLeft(0.1, 0.9, 0.8, 4, 50, 5, 6, '#4c6a86'); s.windowsRight(0.22, 0.78, 0.92, 4, 50, 2, 6, '#41596f');
  s.box(0.08, 0.2, 0.92, 0.8, 52, 54, '#8f9296');
  porch(s,.53,.81,.39,8,C.tile);
  skylight(s,.21,.33,54,.54,.31);
  bed(s,.09,.85,.23);
};
B.greenhouses = (s) => {
  s.ground('#b9c79a');
  for (let k = 0; k < 4; k++) greenhouse(s, 0.12, 0.12 + k * 0.38, 1.45, 0.42 + k * 0.38, 7);
  s.box(1.55, 1.2, 1.9, 1.85, 0, 12, C.concrete); s.cylinder(1.75, 1.4, 0.05, 12, 30, '#b9bec3');
  drum(s,1.75,1.4,.11,30,C.steel);
  crates(s,.27,1.62);
  crates(s,.8,1.62,'#679346');
};
B.grain_fields = (s) => {
  cropRows(s, 0.04, 0.04, 1.96, 1.96, '#dcc35e', '#c8ab45', 'x', 9);
  for (let k = 0; k < 3; k++) s.cylinder(1.45 + k * 0.17, 1.55 - k * 0.05, 0.13, 0, 46, '#dcd8cc', '#bfbab0');
  s.box(1.3, 1.65, 1.9, 1.9, 0, 18, '#c9c3b5');
  drawVehicle(s, 0.55, 1.45, 0, 'combine', 0);
  s.box(1.28,1.4,1.9,1.63,46,51,C.tile);
  s.windowsLeft(1.3,1.9,1.64,46,51,4,1,C.cream);
  depot(s,1.31,1.91,.56,12,2,C.slate);
};
B.warehouse = (s) => {
  s.ground(C.asphalt);
  s.box(0.15, 0.15, 1.85, 1.2, 0, 18, '#b9c0c6', '#9aa3ab');
  for (let k = 0; k < 5; k++) s.poly([[0.25 + k * 0.32, 1.205, 0], [0.47 + k * 0.32, 1.205, 0], [0.47 + k * 0.32, 1.205, 11], [0.25 + k * 0.32, 1.205, 11]], '#6f7880');
  s.poly([[0.15, 1.205, 14], [1.85, 1.205, 14], [1.85, 1.205, 16], [0.15, 1.205, 16]], '#e8913a', 'none', 0);
  drawVehicle(s, 0.5, 1.6, 1, 'truck', 3); drawVehicle(s, 1.15, 1.6, 1, 'truck', 1);
  depot(s,.18,1.21,1.64,12,5,'#54697a');
  for(const y of [.29,.74]) skylight(s,.29,y,18,1.37,.31);
};
B.supermarket = (s) => {
  s.ground(C.asphalt);
  s.box(0.15, 0.15, 1.85, 1.05, 0, 16, '#efe9dc', '#d9d2c3');
  s.poly([[0.5, 1.055, 1], [1.5, 1.055, 1], [1.5, 1.055, 10], [0.5, 1.055, 10]], C.glass);
  s.poly([[0.3, 1.055, 11.5], [1.7, 1.055, 11.5], [1.7, 1.055, 15], [0.3, 1.055, 15]], '#2f8a4a');
  lotLines(s, 0.25, 1.75, 1.3, 1.85, 0.3);
  parkedRow(s, 0.4, 1.58, 5, 0.3, 1, ['car80'], 11);
  lamp(s, 0.15, 1.9, 20); lamp(s, 1.85, 1.9, 20);
  porch(s,1,1.07,.52,10,'#32804e');
  skylight(s,.27,.39,16,.91,.33);
  s.box(1.4,.25,1.72,.76,16,20,C.steel);
};
B.sports_ground = (s) => {
  s.ground('#a8b5a0');
  s.poly([[0.25, 0.25], [1.75, 0.25], [1.75, 1.75], [0.25, 1.75]], '#c26b4a');
  s.poly([[0.35, 0.35], [1.65, 0.35], [1.65, 1.65], [0.35, 1.65]], '#5fae4f', '#fff', 0.8);
  const a = s.p(1.0, 0.35), b = s.p(1.0, 1.65); s.raw(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#fff" stroke-width="0.8"/>`);
  for (let k = 0; k < 3; k++) s.box(1.8, 0.3, 1.95, 1.7, k * 3, k * 3 + 3, '#b9bec3');
  for (let k = 0; k < 3; k++) s.box(0.3, 1.8, 1.7, 1.95, k * 3, k * 3 + 3, '#c9cdd1');
  for (const [x, y] of [[0.1, 0.1], [1.9, 1.9]]) { s.box(x - 0.02, y - 0.02, x + 0.02, y + 0.02, 0, 36, C.steel); s.box(x - 0.06, y - 0.06, x + 0.06, y + 0.06, 36, 39, '#f2f2e0'); }
  for(const x of [.34,1.6]) {
    for(const y of [.81,1.19]) s.box(x,y,x+.03,y+.03,0,8,C.white);
    s.box(x,.81,x+.03,1.22,8,9,C.white);
  }
  floodlight(s,.16,1.8,27);
  floodlight(s,1.79,.16,27);
};
B.waste_depot = (s) => {
  s.ground(C.concrete);
  s.box(0.15, 0.15, 1.85, 0.8, 0, 16, '#c9cdd1', '#9aa3ab');
  for (let k = 0; k < 4; k++) s.poly([[0.25 + k * 0.4, 0.805, 0], [0.55 + k * 0.4, 0.805, 0], [0.55 + k * 0.4, 0.805, 12], [0.25 + k * 0.4, 0.805, 12]], '#e07a2a');
  drawVehicle(s, 0.55, 1.25, 0, 'garbage', 0); drawVehicle(s, 1.35, 1.25, 0, 'garbage', 1); drawVehicle(s, 0.9, 1.7, 2, 'garbage', 2);
  depot(s,.2,.81,1.6,12,4,'#c96932');
  skylight(s,.34,.29,16,1.3,.33);
  floodlight(s,1.84,1.65,19);
};
B.parking_lot = (s, o = 0) => {
  s.ground('#c9c5bb');
  s.poly([[0.04, 0.04], [1.96, 0.04], [1.96, 1.96], [0.04, 1.96]], '#5a5e64', '#8d9196', 0.8);
  lotMarks(s, o % 2);
  farRow(s, o, ['car80', 'car80', 'modern_car'], 5);
  lamp(s, 1.0, 1.0, 24);
  const [px, py] = s.p(1.0, 1.0, 26);
  s.raw(`<rect x="${(px - 3.2).toFixed(1)}" y="${(py - 9).toFixed(1)}" width="6.4" height="6.4" rx="1" fill="#3f78c1"/><text x="${px.toFixed(1)}" y="${(py - 4).toFixed(1)}" font-size="5.2" font-family="Arial,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">P</text>`);
  for(const x of [.14,1.86]) floodlight(s,x,.15,22);
  s.box(.86,.95,1.14,1.05,0,3,C.gold);
};

// --- Современные
B.townhouses = (s) => {
  s.shadow(0.05, 0.2);
  const cols = ['#e9e4da', '#c9d6dc', '#e2cbb4'];
  for (let k = 0; k < 3; k++) {
    const x0 = 0.1 + k * 0.27;
    s.poly([[x0, 0.72], [x0 + 0.25, 0.72], [x0 + 0.25, 0.95], [x0, 0.95]], '#6fae55', 'none', 0);
    s.box(x0, 0.15, x0 + 0.25, 0.7, 0, 22 + k * 2, cols[k]);
    s.poly([[x0 + 0.04, 0.705, 3], [x0 + 0.21, 0.705, 3], [x0 + 0.21, 0.705, 18], [x0 + 0.04, 0.705, 18]], C.glass2);
    s.box(x0, 0.15, x0 + 0.25, 0.7, 22 + k * 2, 23 + k * 2, '#5a5f66');
  }
  s.windowsRight(0.2, 0.65, 0.91, 4, 20, 2, 2, C.glass2);
  for (let i=0;i<3;i++) {
    const x=.1+i*.27;
    porch(s,x+.125,.71,.18,9,['#467973','#b7613a','#34526c'][i]);
    bed(s,x,.24,.25,C.gold,23+i*2);
  }
};
B.glass_condo = (s) => {
  s.shadow(0.05, 0.25);
  glassTower(s, 0.15, 0.15, 0.85, 0.85, 96, '#7fb8d6');
  for (let k=1;k<6;k++) {
    s.box(.18,.88,.82,.97,k*16,k*16+1.5,C.white);
    bed(s,.25,.86,.46,C.gold,k*16+1.5);
  }
  s.poly([[0.15, 0.15, 96.1], [0.85, 0.15, 96.1], [0.85, 0.85, 96.1], [0.15, 0.85, 96.1]], C.green);
  s.box(.24,.23,.69,.65,97,103,C.cream); sunDeck(s,.26,.27,103,1,1);
  porch(s,.48,.86,.37,10,'#267879');
};
B.smart_fields = (s) => {
  cropRows(s, 0.04, 0.04, 1.96, 1.96, '#7fae4a', '#5f9a3a', 'y', 10);
  // круговой полив
  const c = s.p(1.0, 1.0, 6), e = s.p(1.8, 1.0, 6);
  s.raw(`<line x1="${c[0]}" y1="${c[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#d9dee2" stroke-width="2"/>`);
  for (let t = 0.2; t <= 0.81; t += 0.2) { const p = s.p(1 + t, 1.0, 0); s.raw(`<line x1="${p[0]}" y1="${p[1]}" x2="${p[0]}" y2="${p[1] - 6}" stroke="#9aa3ab" stroke-width="1"/>`); }
  s.box(0.15, 1.5, 0.75, 1.9, 0, 12, C.white); s.poly([[0.15, 1.5, 12.1], [0.75, 1.5, 12.1], [0.75, 1.9, 12.1], [0.15, 1.9, 12.1]], C.solar);
  const d = s.p(0.6, 0.5, 34); s.raw(`<g fill="#3a3f46"><rect x="${d[0] - 4}" y="${d[1] - 1}" width="8" height="2"/><circle cx="${d[0] - 5}" cy="${d[1] - 1.5}" r="2" fill="#9aa3ab"/><circle cx="${d[0] + 5}" cy="${d[1] - 1.5}" r="2" fill="#9aa3ab"/></g>`);
  greenhouse(s,.16,.17,1.14,.42,6);
  s.cylinder(1.61,1.61,.2,0,13,C.steel,'#6eb8cb');
  drum(s,1.61,1.61,.2,13,'#478897');
};
B.modern_orchard = (s) => {
  s.ground('#8fbf5e');
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) fruitTree(s, 0.2 + k * 0.22, 0.25 + r * 0.38, 0.45, r % 2 ? '#e8b34b' : '#d8453a');
  s.box(1.45, 1.1, 1.9, 1.9, 0, 14, C.white, '#cfd6da'); s.poly([[1.45, 1.905, 3], [1.9, 1.905, 3], [1.9, 1.905, 9], [1.45, 1.905, 9]], '#3f9a52');
  sunDeck(s,1.52,1.17,14,1,3);
  crates(s,.22,1.67,'#d59b48');
  crates(s,.74,1.67,'#cc6440');
};
B.solar_plant = (s) => {
  s.ground('#b7c09a');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = 0.15 + i * 0.4, y = 0.15 + j * 0.4;
    if (i === 3 && j === 3) continue;
    s.poly([[x, y, 6], [x + 0.32, y, 6], [x + 0.32, y + 0.26, 1.5], [x, y + 0.26, 1.5]], C.solar, '#6f87a8', 0.6);
  }
  s.box(1.4, 1.4, 1.85, 1.85, 0, 10, C.concrete);
  for (const [x, y] of [[1.5, 1.5], [1.75, 1.75]]) s.box(x - 0.02, y - 0.02, x + 0.02, y + 0.02, 10, 26, C.steel);
  s.box(1.4,1.4,1.85,1.85,10,12,'#357b87');
  s.windowsLeft(1.4,1.85,1.86,2,9,3,1,'#274c66');
  s.tree(1.8,.34,.71);
};
B.shopping_street = (s) => {
  s.ground('#e2d6c0');
  const cols = ['#e9b8a4', '#b8d4c9', '#f0d58a', '#c9c2e6'];
  for (let k = 0; k < 4; k++) {
    const x0 = 0.1 + k * 0.45;
    s.box(x0, 0.1, x0 + 0.42, 0.7, 0, 18 + (k % 2) * 6, cols[k]);
    s.poly([[x0 + 0.04, 0.705, 2], [x0 + 0.38, 0.705, 2], [x0 + 0.38, 0.705, 10], [x0 + 0.04, 0.705, 10]], C.glass2);
    s.poly([[x0, 0.7, 11], [x0 + 0.42, 0.7, 11], [x0 + 0.42, 0.82, 9], [x0, 0.82, 9]], ['#c9473a', '#3f9a52', '#e8913a', '#4a7fc1'][k]);
  }
  const cols2 = ['#d8dfe3', '#f0d9b5', '#cde0d0', '#e9c9c0'];
  for (let k = 0; k < 4; k++) {
    const x0 = 0.1 + k * 0.45;
    s.box(x0, 1.35, x0 + 0.42, 1.9, 0, 12 + (k % 2) * 4, cols2[k]);
    s.poly([[x0 + 0.05, 1.905, 2], [x0 + 0.37, 1.905, 2], [x0 + 0.37, 1.905, 9], [x0 + 0.05, 1.905, 9]], C.glass2);
  }
  for (const x of [0.4, 1.0, 1.6]) { s.tree(x, 1.05, 0.55, '#5fa645'); }
  for (const x of [0.7, 1.3]) { s.cylinder(x, 1.05, 0.02, 0, 7, '#666'); s.cone(x, 1.05, 0.13, 7, 3, '#d84b3a'); }
  s.person(0.55, 1.15, '#4a7fc1'); s.person(1.15, 0.95, '#d84b3a'); s.person(1.5, 1.2, '#3f9a52');
  for (let i=0;i<4;i++) {
    const x=.1+i*.45;
    awning(s,x,.71,12,.42,['#bc4a38','#287c71','#d98439','#426499'][i],5);
    bed(s,x,1.53,.39,C.gold,12+(i%2)*4);
  }
};
B.aquapark = (s) => {
  s.ground('#d8e2e6');
  s.poly([[0.15, 0.95], [1.1, 0.95], [1.1, 1.85], [0.15, 1.85]], '#3fa9dc', '#ffffff', 1.5);
  s.poly([[1.25, 1.3], [1.85, 1.3], [1.85, 1.85], [1.25, 1.85]], '#5cc0e8', '#ffffff', 1.5);
  s.box(0.15, 0.15, 1.85, 0.7, 0, 14, C.white, '#dfe5e8'); s.poly([[0.2, 0.705, 3], [1.8, 0.705, 3], [1.8, 0.705, 11], [0.2, 0.705, 11]], C.glass2);
  s.box(1.55, 0.85, 1.7, 1.0, 0, 34, C.steel);
  const top = s.p(1.62, 0.92, 34), m1 = s.p(1.3, 1.2, 20), m2 = s.p(0.8, 1.0, 10), end = s.p(0.6, 1.3, 1);
  s.raw(`<path d="M${top[0]} ${top[1]} C${m1[0] + 20} ${m1[1]} ${m2[0] + 10} ${m2[1] - 10} ${end[0]} ${end[1]}" stroke="#e8913a" stroke-width="4" fill="none" stroke-linecap="round"/>`);
  const top2 = s.p(1.62, 0.92, 28), end2 = s.p(1.4, 1.6, 1);
  s.raw(`<path d="M${top2[0]} ${top2[1]} C${top2[0] + 30} ${top2[1] + 10} ${end2[0] + 20} ${end2[1] - 20} ${end2[0]} ${end2[1]}" stroke="#d84b3a" stroke-width="3.5" fill="none" stroke-linecap="round"/>`);
  for (const [x, y] of [[0.4, 1.3], [0.8, 1.6], [1.5, 1.6]]) { const [px, py] = s.p(x, y, 0); s.raw(`<circle cx="${px}" cy="${py - 1}" r="1.6" fill="#f0c9a0"/>`); }
  fountain(s,.38,1.49,1);
  for(const x of [.24,.76,1.28]) s.cone(x,.46,.2,14,9,x===.76?C.gold:'#168eab');
};
B.recycling_center = (s) => {
  s.ground(C.concrete);
  s.box(0.15, 0.15, 1.5, 1.1, 0, 22, C.white, '#dfe5e8');
  s.poly([[0.15, 0.15, 22.1], [1.5, 0.15, 22.1], [1.5, 1.1, 22.1], [0.15, 1.1, 22.1]], '#6fae55');
  s.poly([[0.3, 1.105, 0], [0.8, 1.105, 0], [0.8, 1.105, 13], [0.3, 1.105, 13]], '#5a6066');
  s.poly([[0.15, 1.105, 16], [1.5, 1.105, 16], [1.5, 1.105, 18], [0.15, 1.105, 18]], '#3f9a52', 'none', 0);
  for (let k = 0; k < 4; k++) s.box(1.62, 0.2 + k * 0.22, 1.85, 0.38 + k * 0.22, 0, 8, ['#3f9a52', '#4a7fc1', '#e8b34b', '#c9473a'][k]);
  drawVehicle(s, 0.9, 1.55, 0, 'garbage_modern', 0);
  s.tree(1.75, 1.75, 0.7, '#5fa645');
  sunDeck(s,.26,.23,22,4,3);
  depot(s,.27,1.13,.58,13,1,'#28765a');
  s.windowsRight(.15,1.1,1.51,7,19,4,1,'#305b6e');
};
B.parking_garage = (s) => {
  s.ground(C.concrete);
  const levels = 4, hh = 9;
  for (let l = 0; l < levels; l++) {
    s.box(0.12, 0.12, 1.88, 1.88, l * hh, l * hh + 1.6, '#c9ccce', '#b4b8bb');
    if (l < levels - 1) for (const [x, y] of [[0.15, 1.85], [0.75, 1.85], [1.3, 1.85], [1.85, 1.85], [1.85, 1.3], [1.85, 0.75], [1.85, 0.15]]) s.box(x - 0.03, y - 0.03, x + 0.03, y + 0.03, l * hh + 1.6, (l + 1) * hh, '#b4b8bb');
  }
  s.box(0.12, 0.12, 1.88, 1.88, levels * hh - 9, levels * hh - 7.4, '#c9ccce', '#7d8790');
  parkedRow(s, 0.35, 1.55, 5, 0.32, 3, ['modern_car', 'car80'], 21);
  s.poly([[0.12, 1.885, 2], [1.88, 1.885, 2], [1.88, 1.885, 5], [0.12, 1.885, 5]], '#4a7fc1', 'none', 0);
  s.box(1.55, 1.55, 1.85, 1.85, levels * hh - 7.4, levels * hh + 2, '#4a7fc1');
  const [px, py] = s.p(1.7, 1.86, levels * hh - 2); s.raw(`<text x="${px}" y="${py + 2}" font-size="7" font-family="Arial,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">P</text>`);
  sunDeck(s,.3,.35,28.6,5,3);
  for(const z of [9,18,27]) s.box(.12,1.87,1.88,1.92,z,z+1.6,'#26788e');
};

// --- Переделанные: поля вместо «вертикальной фермы», понятный пожарный обоз, круг у костра
B.vertical_farm = (s) => {
  cropRows(s, 0.04, 0.04, 1.2, 1.96, '#88b44e', '#6a9a3a', 'y', 7);
  cropRows(s, 1.24, 0.04, 1.96, 0.95, '#d9c45e', '#c4a83f', 'x', 5);
  greenhouse(s, 1.3, 1.05, 1.9, 1.4, 7); greenhouse(s, 1.3, 1.5, 1.9, 1.85, 7);
  for (let k = 0; k < 2; k++) s.cylinder(0.45 + k * 0.25, 1.65, 0.11, 0, 26, '#e3e6e8', '#c4cacf');
  drawVehicle(s, 0.6, 0.6, 1, 'tractor', 0);
  for(const x of [.45,.7]) drum(s,x,1.65,.11,26,'#62996b'); sunDeck(s,1.29,.21,0,2,3);
};
B.agro_complex = (s) => {
  cropRows(s, 0.04, 0.04, 1.96, 0.95, '#cbb456', '#b39a3f', 'x', 6);
  s.poly([[.04,1],[1.46,1],[1.46,1.96],[.04,1.96]],'#bba887');
  for (let k = 0; k < 3; k++) greenhouse(s, 0.12 + k * 0.45, 1.05, 0.52 + k * 0.45, k === 0 ? 1.4 : 1.85, 7);
  s.cylinder(1.65, 1.25, 0.16, 0, 34, '#d6d0c2'); s.cylinder(1.65, 1.65, 0.16, 0, 30, '#d6d0c2');
  drum(s,1.65,1.25,.16,34,C.tile);
  drum(s,1.65,1.65,.16,30,C.tile);
  crates(s,.09,1.68);
};
B.fire_wagon = (s) => {
  s.ground(C.stone2);
  s.box(0.2, 0.2, 1.3, 1.0, 0, 13, C.plaster);
  s.poly([[0.4, 1.005, 0], [0.75, 1.005, 0], [0.75, 1.005, 9], [0.4, 1.005, 9]], '#7a3a2a'); s.poly([[0.85, 1.005, 0], [1.2, 1.005, 0], [1.2, 1.005, 9], [0.85, 1.005, 9]], '#7a3a2a');
  s.gable(0.2, 0.2, 1.3, 1.0, 13, 8, C.tile, C.plaster, 'x');
  s.box(1.35, 0.25, 1.7, 0.6, 0, 30, C.wood2); s.hip(1.35, 0.25, 1.7, 0.6, 30, 6, C.tile);
  const [bx, by] = s.p(1.52, 0.6, 26); s.raw(`<circle cx="${bx}" cy="${by}" r="2.6" fill="#e8b34b" stroke="#8a6a1a" stroke-width="0.6"/>`);
  // водовозная бочка на повозке с лошадью
  s.box(0.45, 1.3, 1.0, 1.55, 3, 5, '#7a3a2a');
  s.cylinder(0.72, 1.42, 0.13, 5, 12, '#b23c2f', '#c84a3a');
  const w1 = s.p(0.55, 1.56, 3), w2 = s.p(0.92, 1.56, 3);
  s.raw(`<circle cx="${w1[0]}" cy="${w1[1]}" r="3" fill="#3a2a1c"/><circle cx="${w2[0]}" cy="${w2[1]}" r="3" fill="#3a2a1c"/>`);
  s.box(1.15, 1.38, 1.4, 1.46, 4.5, 8.5, '#7a5232'); s.box(1.38, 1.39, 1.46, 1.45, 7.5, 12, '#7a5232');
  s.box(1.18, 1.4, 1.2, 1.44, 0, 4.5, '#5a3a24'); s.box(1.35, 1.4, 1.37, 1.44, 0, 4.5, '#5a3a24');
  s.person(1.6, 1.4, '#b23c2f');
  s.windowsRight(.28,.92,1.3,2,12,3,1,'#425665');
  lantern(s,.19,1.58,13);
  s.flag(1.52,.43,35,C.tile,11);
};
B.lore_circle = (s) => {
  s.ground(C.grass3);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; s.box(1 + Math.cos(a) * 0.65 - 0.07, 1 + Math.sin(a) * 0.65 - 0.07, 1 + Math.cos(a) * 0.65 + 0.07, 1 + Math.sin(a) * 0.65 + 0.07, 0, 4, C.log); }
  s.fire(1, 1, 0, 1); s.person(0.6, 1.2, '#7d4f33', 0.9); s.person(1.3, 1.5, '#b07843', 0.8); s.person(1.4, 0.7, '#906040', 1);
  s.tree(0.25, 0.3, 1, '#4f8a3c');
  s.cone(1.75, 0.3, 0.12, 0, 14, C.rock, 6);
  for(const x of [.8,1.1,1.4]) s.box(x,.12,x+.16,.32,0,31-12*x,C.stone);
  lantern(s,.25,1.45,12);
};

// Стройплощадка и леса
function construction(s, w, h, progressHeight = 18) {
  s.ground('#c9b58e');
  s.box(0.2, 0.2, w - 0.2, h - 0.2, 0, progressHeight * 0.5, '#d9c9a5', '#bba984');
  for (const [x, y] of [[0.2, h - 0.2], [w - 0.2, h - 0.2], [w - 0.2, 0.2], [0.2, 0.2]]) s.box(x - 0.03, y - 0.03, x + 0.03, y + 0.03, 0, progressHeight + 8, '#c98a2c');
  s.box(0.17, h - 0.23, w - 0.17, h - 0.17, progressHeight, progressHeight + 1.5, '#d79a3a');
  s.box(w - 0.23, 0.17, w - 0.17, h - 0.17, progressHeight, progressHeight + 1.5, '#d79a3a');
  const [cx, cy] = s.p(w - 0.3, 0.3, 0);
  s.raw(`<g stroke="#e0a32e" stroke-width="2" fill="none"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 52}"/><line x1="${cx - 30}" y1="${cy - 50}" x2="${cx + 12}" y2="${cy - 50}"/><line x1="${cx - 26}" y1="${cy - 50}" x2="${cx - 26}" y2="${cy - 34}" stroke-width="1"/></g>`);
  // Рабочие входят в очередь движущихся объектов вместе с пешеходами.
}

// ------------------------------------------------------------------ кэш

const cache = new Map();
// Первый кадр заказывает нужные ему изображения. Не запускаем часы штаба
// до загрузки именно этой партии, в том числе при открытии из файла.
export function spritesLoaded(){
  const pending=[];
  for(const entry of cache.values()){
    if(entry.ready||entry.img.complete)continue;
    pending.push(new Promise(resolve=>{
      entry.img.addEventListener('load',resolve,{once:true});
      entry.img.addEventListener('error',resolve,{once:true});
    }));
  }
  return Promise.all(pending);
}

function rasterize(key, sprite) {
  const svg = sprite.svg();
  const img = new Image();
  const entry = { img, ready: false, width: sprite.width, height: sprite.height, ox: sprite.ox, oy: sprite.oy };
  img.onload = () => {
    // Растеризуем SVG один раз в битмап: drawImage из SVG-картинки браузер перерисовывает каждый кадр
    try {
      const k = key.startsWith('v:') && isPersonKind(key.split(':')[1]) ? 4 : 2;
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.ceil(sprite.width * k)); cv.height = Math.max(1, Math.ceil(sprite.height * k));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      entry.img = cv;
    } catch (e) { /* остаётся SVG */ }
    entry.ready = true; onReady(/^(t|road|r|rw|park):/.test(key));
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  cache.set(key, entry);
  return entry;
}

let readyListeners = [];
let readyQueued = false, groundReady = false;
function onReady(ground) {
  groundReady ||= ground;
  // Пачка спрайтов, загрузившихся вместе, вызывает одну перерисовку, а не сотни
  if (readyQueued) return;
  readyQueued = true;
  setTimeout(() => { const g = groundReady; readyQueued = false; groundReady = false; for (const f of readyListeners) f(g); }, 120);
}
export function onSpriteReady(f) {
  readyListeners.push(f);
  return () => { readyListeners = readyListeners.filter(listener => listener !== f); };
}

// Транспортные узлы. Высота в пикселях, границы участка в клетках карты.
B.bus_depot=s=>{
  s.ground('#8c9591');
  s.box(.08,.13,1.92,1.03,0,17,'#ceaf7e');
  s.box(.05,.1,1.94,1.06,17,19,'#466363','#70918e');
  depot(s,.11,1.04,1.78,14,3,'#46757c');
  for(const x of [.28,.91,1.53])skylight(s,x,.31,19,.25,.48);
  s.windowsRight(.2,.98,1.926,5,14,4,1,'#33525d','#f4e3bf');
  for(const x of [.18,.78,1.38,1.92])s.poly([[x,1.2],[x+.02,1.2],[x+.02,1.89],[x,1.89]],'#e5d6a9','none');
  drawVehicle(s,.44,1.54,1,'bus',0);
  drawVehicle(s,1.08,1.5,1,'bus',1);
  lantern(s,1.84,1.82,17);
};

B.rail_station=s=>{
  s.ground('#b6ae99');
  s.box(.09,.24,1.9,1.26,0,18,'#c5764d');
  s.windowsLeft(.13,1.86,1.27,3,16,7,1,'#385665','#f6dfaf');
  s.windowsRight(.24,1.26,1.91,3,16,4,1,'#314755','#f0cd94');
  s.hip(.09,.24,1.9,1.26,18,12,'#386862',.07);
  s.group([.71,.78,1.27,1.42,0,39],()=>{
    s.box(.71,.78,1.27,1.42,0,29,'#e1ba7f');
    s.box(.67,.75,1.31,1.46,28,30,'#f8eaca');
    s.hip(.68,.75,1.3,1.45,30,10,'#355257',.03);
    s.doorLeft(.86,1.43,.27,12,'#334352');
    clockFace(s,.99,1.43,22);
  });
  for(const x of [.2,.65,1.35,1.8])s.box(x,1.75,x+.035,1.8,0,11,'#364c50');
  s.box(.09,1.48,1.9,1.88,11,12.4,'#39616a','#77928c');
  s.person(.38,1.9,'#814331');s.person(1.63,1.91,'#5b6d84');
};

B.airport=s=>{
  s.ground('#a6ad99');
  const paint=(x,y,w,h,col)=>s.poly([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],col,'none');
  paint(.09,.09,5.82,1.58,'#969d99');
  paint(.06,1.79,5.88,1.03,'#515961');
  for(const y of [1.84,2.73])paint(.08,y,5.84,.028,'#dfded2');
  for(let i=0;i<11;i++)paint(.55+i*.46,2.275,.21,.038,'#f1ecda');
  for(const x of [.21,5.51])for(let i=0;i<6;i++)paint(x,1.99+i*.11,.26,.055,'#fcf2d5');
  for(let i=0;i<12;i++)for(const y of [1.75,2.845])paint(.22+i*.5,y,.074,.042,'#f5c060');
  for(const x of [1.6,3.8]){paint(x,1.04,.67,.78,'#70797b');paint(x+.32,1.1,.035,.68,'#edc260');}
  s.box(.32,.23,3.63,1.11,0,17,'#d7cdb5');
  s.box(.3,.22,3.65,1.13,5,16,'#3e6776');
  s.windowsLeft(.32,3.62,1.14,5,16,14,1,'#80b3bf','#334f59');
  s.box(.22,.16,3.73,1.24,17,19,'#50717a','#e3e3d8');
  for(let i=0;i<5;i++)skylight(s,.48+i*.63,.38,19,.4,.47);
  for(const x of [.56,1.48,2.37,3.14])s.box(x,1.12,x+.05,1.38,0,10,'#e8e1c8');
  s.box(.47,1.15,3.32,1.42,10,11.3,'#d58c40');
  s.box(4.64,.15,5.77,1.08,0,18,'#72878c');
  s.gable(4.64,.15,5.77,1.08,18,6,'#c1caca','#99a6a6','y');
  depot(s,4.66,1.09,1.09,16,2,'#496873');
  s.cylinder(4.15,.62,.18,0,35,'#dacdb5');
  s.cylinder(4.15,.62,.32,34,37,'#bc6841');
  s.cylinder(4.15,.62,.29,37,44,'#34576a');
  s.cylinder(4.15,.62,.34,44,46,'#e0e0cb');
  s.cylinder(4.15,.62,.021,46,57,'#40505a');
  s.cylinder(4.15,.62,.048,56,58,'#d65639');
  drawVehicle(s,5.23,1.43,2,'bus',1);
};

// Местный пассажирский борт. Нос, обтекатель, плоскости и киль
// спроецированы в той же системе координат, что и полоса.
export function airlinerSprite(){
  const key='airliner';
  if(cache.has(key))return cache.get(key);
  const s=new Sprite(3,3,32);
  const [x,y]=s.p(1.5,1.5);
  // Продольная ось совпадает с изометрической осью полосы. Обшивка,
  // крылья и мотогондолы собраны в одном спрайте с явным порядком граней.
  const windows=Array.from({length:11},(_,i)=>
    '<rect x="'+(i*3.48-19)+'" y="-1.85" width="1.85" height="2.45" rx=".76"/>').join('');
  s.raw(`<g transform="translate(${x} ${y-8}) rotate(26.565)" stroke="#425662" stroke-linejoin="round" stroke-width=".66">
    <path d="M-11 -3L13 -35 19 -35 13 -2Z" fill="#9db3bd"/>
    <path d="M10 -5L18 -34 23 -34 15 -3Z" fill="#d2e0e0"/>
    <path d="M15 -34L23 -34 25 -37 20 -37Z" fill="#d46640"/>
    <path d="M9 -22h9q4 3 0 7H9q-3 -3 0 -7Z" fill="#387785"/>
    <path d="M-40 -2L-30 -15 -25 -15 -29 -3" fill="#a2bcc5"/>
    <path d="M-44 -4Q-33 -8 -20 -8H25Q35 -8 39 -4Q47 -1 46 2Q45 7 28 7H-16Q-35 5 -44 -4Z" fill="#bdcbd0"/>
    <path d="M-44 -4Q-29 -9 -18 -9H26Q35 -9 40 -4L45 0Q35 3 23 3H-21Q-33 2 -44 -4Z" fill="#fff9e9"/>
    <path d="M-36 0Q-7 4 41 2L38 4Q-5 8 -28 3Z" fill="#318090" stroke="none"/>
    <path d="M30 -5L37 -5 42 -2 39 -1 31 -2Z" fill="#2f4757"/>
    <path d="M35 -5L36 -1" stroke="#fef4d4"/>
    <g fill="#365568" stroke="none">${windows}</g>
    <path d="M-25 -3v5h3v-5zM22 -3v5h3v-5z" fill="#e1e4dc" stroke-width=".5"/>
    <path d="M-42 -4L-55 -17 -49 -18 -24 -5Z" fill="#c85e3a"/>
    <path d="M-51 -14L-43 -15 -39 -12 -47 -11Z" fill="#f3c878" stroke="none"/>
    <path d="M-40 -2L-54 9 -49 10 -28 1Z" fill="#e8ece6"/>
    <path d="M-13 2L-43 32 -36 32 10 5Z" fill="#afbec3"/>
    <path d="M-13 2L-43 31 -36 31 12 2Z" fill="#ecf1ea"/>
    <path d="M-31 23L-6 7 -16 16Z" fill="#b9c9ce" stroke="none"/>
    <path d="M-43 31L-45 27 -41 27 -36 31Z" fill="#d35a3d"/>
    <path d="M-19 13h11v8h-11q-5 -3 0 -8Z" fill="#348191"/>
    <path d="M-20 14h12v2h-14Z" fill="#acd0cf" stroke="none"/>
    <ellipse cx="-8" cy="17" rx="2.15" ry="4" fill="#344b55" stroke="#d7ddcf" stroke-width=".97"/>
  </g>`);
  return rasterize(key,s);
}
const HEIGHTS = { HOUSING: 100, default: 100 };

const variedHomes = new Set(['hut', 'log_house', 'brick_house', 'panel_block', 'residential_tower']);
export function variantCount(type) { return variedHomes.has(type.id) ? 3 : 1; }
export function buildingVariant(type,b) {
  return variantCount(type)>1 ? (b.x+2*b.y+Math.floor(b.x/5))%3 : 0;
}

// Габариты фасада из тех же объёмов, которые образуют SVG. Для симуляции
// без canvas достаточно посчитать их один раз на каждый вариант дома.
const profiles=new Map();
export function buildingProfile(type,b) {
  const variant=buildingVariant(type,b),key=type.id+':'+variant;
  if(!B[type.id]||!type.w||!type.h)return;
  if(!profiles.has(key)){
    const s=new Sprite(type.w,type.h,100);
    B[type.id](s,variant);
    profiles.set(key,[...s.mainBox(),s.maxZ()]);
  }
  return profiles.get(key);
}

export function buildingSvg(type, variant = 0) {
  const s = new Sprite(type.w, type.h, HEIGHTS[type.category] || HEIGHTS.default);
  B[type.id](s, variant);
  return s.svg();
}

export function buildingSprite(type, state, orient = 0, noShadow=false) {
  const key = 'b:' + type.id + ':' + state + ':' + orient+(noShadow?':flat':'');
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(type.w, type.h, HEIGHTS[type.category] || HEIGHTS.default);
  s.noShadow=noShadow;
  if (state === 0) {
    construction(s, type.w, type.h, type.w > 1 ? 20 : 14);
  } else {
    const f = B[type.id];
    if (f) f(s, orient); else { s.box(0.1, 0.1, type.w - 0.1, type.h - 0.1, 0, 20, '#aaaaaa'); }
    if (state === 2) scaffold(s, s.mainBox(), Math.max(10, s.maxZ()));
  }
  const e2 = rasterize(key, s);
  e2.hz = s.maxZ();
  return e2;
}

// Строительные леса по высоте здания: стойки по углам и настилы вдоль двух видимых фасадов
function scaffold(s, [bx0, by0, bx1, by1], H) {
  // Леса вплотную к двум видимым фасадам основного объёма
  const top = H * 0.85 + 2, pole = '#b8792a', plank = '#e0a84a', o = 0.05;
  const X1 = bx1 + o, Y1 = by1 + o;
  const xm = (bx0 + bx1) / 2, ym = (by0 + by1) / 2;
  for (const [x, y] of [[bx0 - 0.01, Y1], [xm, Y1], [X1, Y1], [X1, ym], [X1, by0 - 0.01]]) s.box(x - 0.016, y - 0.016, x + 0.016, y + 0.016, 0, top, pole);
  for (let z = 8; z < top - 2; z += 9) {
    s.box(bx0, by1 + 0.01, X1, Y1 + 0.02, z, z + 1.3, plank);
    s.box(bx1 + 0.01, by0, X1 + 0.02, Y1, z, z + 1.3, plank);
  }
  const W = s.w, Hh = s.h;
  if (H > 40 && X1 + 0.1 < W) { // кран на крупной стройке — сбоку от здания
    const cx = X1 + 0.06, cy = Math.max(0.08, by0 + 0.06);
    s.box(cx - 0.04, cy - 0.04, cx + 0.04, cy + 0.04, 0, H + 18, '#e8b34b');
    const [ax, ay] = s.p(cx, cy, H + 18), [bx, by] = s.p(cx, cy + (by1 - by0) * 0.8, H + 18);
    s.raw(`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#e8b34b" stroke-width="2"/><line x1="${bx}" y1="${by}" x2="${bx}" y2="${by + 14}" stroke="#555" stroke-width="0.8"/>`);
  }
}

// --- Рельеф

export function terrainSprite(kind, variant = 0) {
  const key = 't:' + kind + ':' + variant;
  let e = cache.get(key);
  if (e) return e;
  const treesOnly=kind==='canopy';
  const s = new Sprite(1, 1, kind === 'forest'||treesOnly ? 34 : 8);
  const dia = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const rnd = mulberry(variant * 977 + kind.length * 31);
  if (kind === 'water') {
    s.poly(dia, variant % 2 ? C.water : shade(C.water, 1.03), variant % 2 ? C.water : shade(C.water, 1.03), 0.5);
    for (let k = 0; k < 2; k++) {
      const x = 0.2 + rnd() * 0.5, y = 0.2 + rnd() * 0.5;
      const [px, py] = s.p(x, y);
      s.raw(`<path d="M${px - 5} ${py} q2.5 -2 5 0 t5 0" stroke="${C.water2}" stroke-width="1" fill="none"/>`);
    }
  } else if (kind === 'hill') {
    const base = shade(C.hill, 0.96 + rnd() * 0.06);
    s.poly(dia, mix(base, C.grass, 0.35), mix(base, C.grass, 0.35), 0.3);
    const top = [0.45 + rnd() * 0.1, 0.45 + rnd() * 0.1, 5 + rnd() * 4];
    s.poly([[0.05, 0.05, 0], [0.95, 0.05, 0], top], shade(base, 0.92), 'none', 0);
    s.poly([[0.05, 0.05, 0], [0.05, 0.95, 0], top], shade(base, 1.06), 'none', 0);
    s.poly([[0.05, 0.95, 0], [0.95, 0.95, 0], top], shade(base, 1.0), 'none', 0);
    s.poly([[0.95, 0.05, 0], [0.95, 0.95, 0], top], shade(base, 0.84), 'none', 0);
  } else {
    const base = kind === 'fertile' ? C.fertile : [C.grass, C.grass2, C.grass3][variant % 3];
    if(!treesOnly)s.poly(dia, base, base, 0.5);
    for (let k = 0; k < 4; k++) {
      const [px, py] = s.p(0.15 + rnd() * 0.7, 0.15 + rnd() * 0.7);
      if(!treesOnly)s.raw(`<path d="M${px} ${py} l-1.2 -3 M${px} ${py} l0 -3.6 M${px} ${py} l1.2 -3" stroke="${shade(base, 0.86)}" stroke-width="0.6"/>`);
    }
    if (kind === 'fertile') {
      for (let k = 0; k < 3; k++) {
        const [px, py] = s.p(0.2 + rnd() * 0.6, 0.2 + rnd() * 0.6);
        s.raw(`<circle cx="${px}" cy="${py - 2}" r="1.3" fill="${['#f2d14b', '#f3f0e6', '#e77d6b'][k]}"/>`);
      }
    }
    if (kind === 'forest'||treesOnly) {
      const trees = [[0.3, 0.3], [0.72, 0.35], [0.35, 0.75], [0.75, 0.78]];
      for (const [x, y] of trees) {
        if (rnd() < 0.55) s.pine(x + (rnd() - 0.5) * 0.1, y, 0.75 + rnd() * 0.3, rnd() < 0.5 ? C.pine : shade(C.pine, 1.1));
        else s.tree(x, y, 0.7 + rnd() * 0.3, rnd() < 0.5 ? C.leaf : C.leaf2);
      }
    }
  }
  return rasterize(key, s);
}

export function resourceSprite(kind) {
  const key = 'r:' + kind;
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 10);
  if (kind === 2 || kind === 3) {
    s.box(0.25, 0.3, 0.5, 0.55, 0, 5, C.rock); s.box(0.55, 0.45, 0.75, 0.65, 0, 3.5, shade(C.rock, 1.1));
    if (kind === 3) { const [px, py] = s.p(0.4, 0.45, 5); s.raw(`<circle cx="${px}" cy="${py}" r="1.6" fill="${C.ore}"/><circle cx="${px + 5}" cy="${py + 4}" r="1.3" fill="${C.ore}"/>`); }
  }
  return rasterize(key, s);
}

// --- Дороги: автотайлинг по маске соседей (+x=1, +y=2, -x=4, -y=8)
const ROAD = {
  1: { base: '#c9ab78', edge: '#a88a5c', w: 0.22 },                       // тропа
  2: { base: '#b8ad9a', edge: '#8d8473', w: 0.3, cobble: true },          // мощёная
  3: { base: '#6a6e74', edge: '#4b4e53', w: 0.34, dash: '#e7e2c8' },      // асфальт
  4: { base: '#5c6067', edge: '#40444a', w: 0.42, dash: '#f2f2f2', walk: '#bfbcb4' }, // многополосная
  5: { base: '#4b4f56', edge: '#33363b', w: 0.42, dash: '#ffffff', walk: '#d6dbd2', green: true }, // современная
};

export function roadSprite(level, mask, water) {
  const key = 'road:' + level + ':' + mask + ':' + (water ? 1 : 0);
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 6);
  const st = ROAD[level];
  const half = st.w / 2;
  if (water) s.poly([[0, 0], [1, 0], [1, 1], [0, 1]], C.water, shade(C.water, 0.9), 0.4);
  if (st.walk) s.poly([[0.5 - half - 0.08, 0.5 - half - 0.08], [0.5 + half + 0.08, 0.5 - half - 0.08], [0.5 + half + 0.08, 0.5 + half + 0.08], [0.5 - half - 0.08, 0.5 + half + 0.08]], st.walk, 'none', 0);
  const arms = [];
  if (mask & 1) arms.push([[0.5, 0.5 - half], [1, 0.5 - half], [1, 0.5 + half], [0.5, 0.5 + half]]);
  if (mask & 4) arms.push([[0, 0.5 - half], [0.5, 0.5 - half], [0.5, 0.5 + half], [0, 0.5 + half]]);
  if (mask & 2) arms.push([[0.5 - half, 0.5], [0.5 + half, 0.5], [0.5 + half, 1], [0.5 - half, 1]]);
  if (mask & 8) arms.push([[0.5 - half, 0], [0.5 + half, 0], [0.5 + half, 0.5], [0.5 - half, 0.5]]);
  if (st.walk) {
    for (const a of arms) {
      const g = a.map(([x, y]) => [x === 0.5 - half ? x - 0.08 : x === 0.5 + half ? x + 0.08 : x, y === 0.5 - half ? y - 0.08 : y === 0.5 + half ? y + 0.08 : y]);
      s.poly(g, st.walk, 'none', 0);
    }
  }
  for (const a of arms) s.poly(a, st.base, st.edge, 0.5);
  s.poly([[0.5 - half, 0.5 - half], [0.5 + half, 0.5 - half], [0.5 + half, 0.5 + half], [0.5 - half, 0.5 + half]], st.base, 'none', 0);
  if (water) {
    // Мост: перила по внешнему контуру проезжей части — на поворотах и перекрёстках не пересекаются
    const a = 0.5 - half, b = 0.5 + half, e = 0.035;
    const rail = level >= 3 ? '#9aa3ab' : '#8a6a4a', rh = level >= 3 ? 3.5 : 4;
    const segs = [];
    if (mask & 1) segs.push([b, a - e, 1, a], [b, b, 1, b + e]);
    if (mask & 4) segs.push([0, a - e, a, a], [0, b, a, b + e]);
    if (mask & 2) segs.push([a - e, b, a, 1], [b, b, b + e, 1]);
    if (mask & 8) segs.push([a - e, 0, a, a], [b, 0, b + e, a]);
    if (!(mask & 1)) segs.push([b, a - e, b + e, b + e]);
    if (!(mask & 4)) segs.push([a - e, a - e, a, b + e]);
    if (!(mask & 2)) segs.push([a - e, b, b + e, b + e]);
    if (!(mask & 8)) segs.push([a - e, a - e, b + e, a]);
    segs.sort((p, q) => (p[0] + p[2] + p[1] + p[3]) - (q[0] + q[2] + q[1] + q[3]));
    for (const [x0, y0, x1, y1] of segs) s.box(x0, y0, x1, y1, 0, rh, rail);
    s.rails=segs.map(seg=>[...seg,rh]);
  }
  if (st.cobble) {
    const rnd = mulberry(mask * 13 + 7);
    for (let k = 0; k < 10; k++) {
      const [px, py] = s.p(0.5 + (rnd() - 0.5) * st.w * 0.9, 0.5 + (rnd() - 0.5) * st.w * 0.9);
      s.raw(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="0.9" fill="#9a8f7c"/>`);
    }
  }
  if (st.dash) {
    const line = (x0, y0, x1, y1) => { const a = s.p(x0, y0), b = s.p(x1, y1); s.raw(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${st.dash}" stroke-width="${level >= 4 ? 1.1 : 0.8}" stroke-dasharray="3 3"/>`); };
    if (mask & 1) line(0.5, 0.5, 1, 0.5);
    if (mask & 4) line(0, 0.5, 0.5, 0.5);
    if (mask & 2) line(0.5, 0.5, 0.5, 1);
    if (mask & 8) line(0.5, 0, 0.5, 0.5);
  }
  if (st.green && !water) {
    for (const [x, y] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) {
      const [px, py] = s.p(x, y);
      s.raw(`<ellipse cx="${px}" cy="${py}" rx="4" ry="2" fill="#7cbf5e"/>`);
    }
  }
  const image=rasterize(key,s);
  image.rails=s.rails;
  return image;
}

// --- Магистраль: две проезжие части по две полосы, разделитель и отбойники по краям.
// axis 0 — вдоль x, 1 — вдоль y; cross — маска съездов на поперечную улицу (1 — к +, 2 — к −)
export function highwaySprite(level, axis, cross, water) {
  const key = 'road:hw:' + level + ':' + axis + ':' + cross + ':' + (water ? 1 : 0);
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 8);
  // Координаты задаём для трассы вдоль x и поворачиваем для оси y
  const P = axis === 0 ? (u, v) => [u, v] : (u, v) => [v, u];
  const q = (list) => list.map(([u, v, z = 0]) => [...P(u, v), z]);
  const asph = level >= 5 ? '#474b52' : level >= 4 ? '#50545b' : '#5a5e65';
  if (water) s.poly([[0, 0], [1, 0], [1, 1], [0, 1]], C.water, shade(C.water, 0.9), 0.4);
  else s.poly(q([[0, 0.02], [1, 0.02], [1, 0.98], [0, 0.98]]), '#a7ab9f', 'none', 0); // обочина
  const a = 0.08, b = 0.92;
  s.poly(q([[0, a], [1, a], [1, b], [0, b]]), asph, shade(asph, 0.8), 0.4);
  const st = ROAD[Math.min(5, level)];
  // Поперечная улица на развязке: проезжая часть насквозь и разрыв в разделителе
  const hw = st.w / 2;
  if (cross) {
    if (cross & 1) s.poly(q([[0.5 - hw, 0.5], [0.5 + hw, 0.5], [0.5 + hw, 1], [0.5 - hw, 1]]), st.base, 'none', 0);
    if (cross & 2) s.poly(q([[0.5 - hw, 0], [0.5 + hw, 0], [0.5 + hw, 0.5], [0.5 - hw, 0.5]]), st.base, 'none', 0);
    // плавные съезды-«уши» по углам
    for (const [u0, v0, u1, v1] of [[0.5 - hw - 0.18, b, 0.5 - hw, b + 0.07], [0.5 + hw, b, 0.5 + hw + 0.18, b + 0.07], [0.5 - hw - 0.18, a - 0.07, 0.5 - hw, a], [0.5 + hw, a - 0.07, 0.5 + hw + 0.18, a]]) {
      if ((v0 > 0.5 && !(cross & 1)) || (v0 < 0.5 && !(cross & 2))) continue;
      s.poly(q([[u0, v0], [u1, v0], [u1, v1], [u0 + 0.08, v1]]), asph, 'none', 0);
    }
  }
  const line = (u0, v0, u1, v1, col, w, dash) => {
    const p0 = s.p(...P(u0, v0)), p1 = s.p(...P(u1, v1));
    s.raw(`<line x1="${p0[0].toFixed(1)}" y1="${p0[1].toFixed(1)}" x2="${p1[0].toFixed(1)}" y2="${p1[1].toFixed(1)}" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  };
  // разметка: края — сплошные, между полосами — пунктир
  line(0, a + 0.03, 1, a + 0.03, '#f2f2ea', 0.7);
  line(0, b - 0.03, 1, b - 0.03, '#f2f2ea', 0.7);
  for (const v of [0.315, 0.685]) {
    if (cross) { line(0, v, 0.5 - hw - 0.04, v, '#f2f2ea', 0.7, '3 3'); line(0.5 + hw + 0.04, v, 1, v, '#f2f2ea', 0.7, '3 3'); }
    else line(0, v, 1, v, '#f2f2ea', 0.7, '3 3');
  }
  if (cross) {
    // стоп-линии перед перекрёстком развязки
    line(0.5 - hw - 0.04, a + 0.03, 0.5 - hw - 0.04, 0.47, '#ffffff', 1.1);
    line(0.5 + hw + 0.04, 0.53, 0.5 + hw + 0.04, b - 0.03, '#ffffff', 1.1);
  }
  // Разделитель — бетонный парапет, на развязке разорван
  const rails=[];
  const barrier=(u0,u1,v,h,color)=>{
    if(u1<=u0)return;
    const rect=[...P(u0,v-.012),...P(u1,v+.012)];
    rails.push([...rect,h]);s.box(...rect,0,h,color);
  };
  const median = (u0, u1) => barrier(u0,u1,.5,2.7,'#c9c6bd');
  const rail = (u0, u1, v) => barrier(u0,u1,v,water?3.7:2.8,water?'#9aa3ab':'#b3b8bd');
  if (cross) { median(0, 0.5 - hw - 0.05); median(0.5 + hw + 0.05, 1); }
  else median(0, 1);
  for (const [v, bit] of [[a - 0.015, 2], [b + 0.015, 1]]) {
    if (cross & bit) { rail(0, 0.5 - hw - 0.2, v); rail(0.5 + hw + 0.2, 1, v); }
    else rail(0, 1, v);
  }
  if (cross) {
    // зелёный указатель съезда
    const [sx, sy] = P(0.5 + hw + 0.24, b + 0.03);
    s.box(sx - 0.012, sy - 0.012, sx + 0.012, sy + 0.012, 0, 14, '#8a9099');
    const [px, py] = s.p(sx, sy, 17);
    s.raw(`<rect x="${(px - 5).toFixed(1)}" y="${(py - 3.5).toFixed(1)}" width="10" height="5.5" rx="0.8" fill="#2f8a4f" stroke="#fff" stroke-width="0.5"/><path d="M${(px - 2.5).toFixed(1)} ${(py + 0.5).toFixed(1)} l2.5 -2.5 l2.5 2.5" stroke="#fff" stroke-width="0.8" fill="none"/>`);
  }
  const image=rasterize(key,s);
  image.rails=rails;
  return image;
}

// --- Кольцевая развязка: круговая проезжая часть вокруг зелёного островка
export function roundaboutSprite(level, mask) {
  const key = 'road:ring:' + level + ':' + mask;
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 10);
  const st = ROAD[Math.max(3, level)];
  const half = st.w / 2;
  const circle = (r, n = 28) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return [0.5 + Math.cos(t) * r, 0.5 + Math.sin(t) * r]; });
  if (st.walk) s.poly(circle(0.47), st.walk, 'none', 0);
  if (mask & 1) s.poly([[0.5, 0.5 - half], [1, 0.5 - half], [1, 0.5 + half], [0.5, 0.5 + half]], st.base, st.edge, 0.5);
  if (mask & 4) s.poly([[0, 0.5 - half], [0.5, 0.5 - half], [0.5, 0.5 + half], [0, 0.5 + half]], st.base, st.edge, 0.5);
  if (mask & 2) s.poly([[0.5 - half, 0.5], [0.5 + half, 0.5], [0.5 + half, 1], [0.5 - half, 1]], st.base, st.edge, 0.5);
  if (mask & 8) s.poly([[0.5 - half, 0], [0.5 + half, 0], [0.5 + half, 0.5], [0.5 - half, 0.5]], st.base, st.edge, 0.5);
  s.poly(circle(0.43), st.base, st.edge, 0.5);
  // пунктир между полосами кольца
  const ring = circle(0.3, 32).map(([x, y]) => s.p(x, y).map((v) => v.toFixed(1)).join(',')).join(' ');
  s.raw(`<polygon points="${ring}" fill="none" stroke="#eeeeea" stroke-width="0.7" stroke-dasharray="2.5 2.5"/>`);
  // островок: бордюр, газон, клумба
  s.poly(circle(0.19), '#d8d4c8', '#a9a59b', 0.6);
  s.poly(circle(0.16), '#7fb85c', '#5f9446', 0.5);
  s.poly(circle(0.07, 16), '#e7c45a', 'none', 0);
  s.tree(0.5, 0.5, 0.55, C.leaf);
  return rasterize(key, s);
}

// --- Транспорт по эпохам. dir: 0 (+x), 1 (+y), 2 (-x), 3 (-y)
const VEH_COLORS = ['#d84b3a', '#3f78c1', '#e8b34b', '#4f9a6a', '#f0f0f0', '#7a5aa8', '#2d2d33', '#c96f2d'];

export function vehicleSprite(kind, dir, color, noShadow=false) {
  const key = 'v:' + kind + ':' + dir + ':' + color+(noShadow?':flat':'');
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 22);
  // Мягкая тень под транспортом
  if (!noShadow&&isPersonKind(kind)) s.raw(`<ellipse cx="${s.p(0.5, 0.52)[0]}" cy="${s.p(0.5, 0.52)[1]}" rx="2.6" ry="1.2" fill="rgba(20,30,20,0.25)"/>`);
  else if(!noShadow){
    const along = dir % 2 === 0, L = kind === 'semi' ? 0.32 : /garbage|truck|ambulance|fire_|army|flatbed|dump/.test(kind) ? 0.25 : 0.2, Wd = 0.08;
    const [x0, x1, y0, y1] = along ? [0.5 - L, 0.5 + L, 0.5 - Wd, 0.5 + Wd] : [0.5 - Wd, 0.5 + Wd, 0.5 - L, 0.5 + L];
    s.poly([[x0 + 0.02, y0 + 0.03, 0], [x1 + 0.04, y0 + 0.03, 0], [x1 + 0.04, y1 + 0.05, 0], [x0 + 0.02, y1 + 0.05, 0]], 'rgba(20,25,30,0.26)', 'none', 0);
  }
  drawVehicle(s, 0.5, 0.5, dir, kind, color);
  return rasterize(key, s);
}

// --- Участок под стройку: колышки и шнур (бригада ещё не приехала)
export function plotSprite(w, h) {
  const key = 'plot:' + w + ':' + h;
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(w, h, 14);
  s.poly([[0.12, 0.12], [w - 0.12, 0.12], [w - 0.12, h - 0.12], [0.12, h - 0.12]], 'rgba(200,170,110,0.35)', '#e8e2d0', 0.9);
  for (const [x, y] of [[0.12, 0.12], [w - 0.12, 0.12], [w - 0.12, h - 0.12], [0.12, h - 0.12]]) s.box(x - 0.02, y - 0.02, x + 0.02, y + 0.02, 0, 7, '#c98a2c');
  return rasterize(key, s);
}

// --- Дорога в работе: щебень, каток не доехал, конусы
export function roadWorkSprite(level) {
  const key = 'rw:' + level;
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 10);
  s.poly([[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], level >= 3 ? '#8d8a84' : '#b9a27a', '#7a7068', 0.5);
  const rnd = mulberry(level * 31 + 7);
  for (let k = 0; k < 12; k++) { const [px, py] = s.p(0.25 + rnd() * 0.5, 0.25 + rnd() * 0.5); s.raw(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="0.8" fill="#6d665e"/>`); }
  for (const [x, y] of [[0.22, 0.22], [0.78, 0.78]]) { s.cone(x, y, 0.04, 0, 6, '#f08a2c', 8); }
  return rasterize(key, s);
}

// --- Парковка: площадка с разметкой на три места. rd — сторона, где дорога (+x=0, +y=1, -x=2, -y=3)
export function parkingSprite(level, rd) {
  const key = 'park:' + level + ':' + rd;
  let e = cache.get(key);
  if (e) return e;
  const s = new Sprite(1, 1, 22);
  const modern = level >= 5;
  const asph = modern ? '#565b62' : level >= 4 ? '#5f636a' : '#6c7075';
  s.poly([[0, 0], [1, 0], [1, 1], [0, 1]], C.grass, C.grass, 0.4);
  s.poly([[0.04, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96]], '#c9c5bb', '#a9a59b', 0.6); // бордюр
  s.poly([[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]], asph, shade(asph, 0.8), 0.5);
  const line = (a, b) => { const p = s.p(...a), q = s.p(...b); s.raw(`<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="#eef0ea" stroke-width="0.9" stroke-linecap="round"/>`); };
  // Разделители мест идут перпендикулярно дороге; со стороны дороги разметки нет (въезд)
  const along = rd % 2 === 0; // дорога по оси x → места вытянуты по x
  const far = rd === 0 || rd === 1 ? 0.12 : 0.88, near = rd === 0 || rd === 1 ? 0.62 : 0.38;
  const back = rd === 0 || rd === 1 ? 0.12 : 0.88;
  for (const o of [0.2, 0.5 - 0.0001, 0.8]) {
    for (const k of [o - 0.15, o + 0.15]) {
      if (k < 0.04 || k > 0.96) continue;
      if (along) line([back, k], [near, k]); else line([k, back], [k, near]);
    }
  }
  if (along) line([far, 0.06], [far, 0.94]); else line([0.06, far], [0.94, far]);
  // Значок P и фонарь/деревце в дальнем углу
  const corner = along ? [rd === 0 ? 0.1 : 0.9, 0.1] : [0.1, rd === 1 ? 0.1 : 0.9];
  if (modern) s.tree(corner[0], corner[1], 0.45, '#6fae55');
  else { s.box(corner[0] - 0.015, corner[1] - 0.015, corner[0] + 0.015, corner[1] + 0.015, 0, 16, '#4b4f55'); const [lx, ly] = s.p(corner[0], corner[1], 17); s.raw(`<circle cx="${lx}" cy="${ly}" r="1.8" fill="#ffe9a6"/>`); }
  // Табличка «P» на столбике у въезда
  const sx = along ? (rd === 0 ? 0.9 : 0.1) : 0.92, sy = along ? 0.92 : (rd === 1 ? 0.9 : 0.1);
  s.box(sx - 0.01, sy - 0.01, sx + 0.01, sy + 0.01, 0, 11, '#8a9099');
  const [px, py] = s.p(sx, sy, 15);
  s.raw(`<rect x="${(px - 3).toFixed(1)}" y="${(py - 3.5).toFixed(1)}" width="6" height="6" rx="1" fill="#3f78c1"/><text x="${px.toFixed(1)}" y="${(py + 1.6).toFixed(1)}" font-size="5" font-family="Arial,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">P</text>`);
  return rasterize(key, s);
}

export function vehicleKindForRoad(level) {
  return ['walker', 'walker', 'cart', 'early_car', 'car80', 'modern_car'][level] || 'walker';
}

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { B as BUILDING_ART };
