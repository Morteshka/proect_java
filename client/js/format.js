// Форматирование чисел и подписей

const nf = new Intl.NumberFormat('ru-RU');
export function num(v, digits = 0) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (Math.abs(v) >= 1e6) return (v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' млн';
  if (Math.abs(v) >= 1e4 && digits === 0) return (v / 1e3).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' тыс.';
  return digits ? v.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : nf.format(Math.round(v));
}
export const pct = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Math.round(v * 100) + '%');
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a >= 11 && a <= 14) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
export const years = (n) => `${n} ${plural(n, 'год', 'года', 'лет')}`;
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
export const EPOCH_IDS = ['PRIMITIVE', 'MEDIEVAL', 'INDUSTRIAL', 'POST_INDUSTRIAL', 'MODERN'];
export function toast(text, kind = 'info') {
  const t = el('div', { class: 'toast ' + kind, role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.classList.add('gone'), 3500);
  setTimeout(() => t.remove(), 4200);
}
