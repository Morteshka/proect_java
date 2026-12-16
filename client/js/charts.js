// Лёгкие графики на canvas: несколько рядов, пороговая линия, вертикальные метки, подсказка.

export class LineChart {
  constructor(parent, { height = 130, series = [], yMin = null, yMax = null, format = (v) => v.toFixed(0), xLabel = null } = {}) {
    this.wrap = document.createElement('div');
    this.wrap.className = 'chart';
    this.canvas = document.createElement('canvas');
    this.canvas.style.height = height + 'px';
    this.tip = document.createElement('div');
    this.tip.className = 'chart-tip';
    this.wrap.append(this.canvas, this.tip);
    parent.append(this.wrap);
    this.height = height;
    this.series = series; // [{name, color, values: [], dash}]
    this.x = [];
    this.marks = [];      // [{index, label, color}]
    this.bands = [];      // [{from, to, color}]
    this.thresholds = []; // [{values|value, color, label}]
    this.yMin = yMin; this.yMax = yMax; this.format = format; this.xLabel = xLabel;
    this.canvas.addEventListener('mousemove', (e) => this.hover(e));
    this.canvas.addEventListener('mouseleave', () => { this.hoverIndex = null; this.tip.style.display = 'none'; this.draw(); });
    new ResizeObserver(() => this.draw()).observe(this.wrap);
  }

  set(x, seriesValues) { this.x = x; seriesValues.forEach((v, k) => { this.series[k].values = v; }); this.draw(); }

  range() {
    let lo = Infinity, hi = -Infinity;
    for (const s of this.series) for (const v of s.values) if (v !== null && !Number.isNaN(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (const t of this.thresholds) for (const v of t.values || [t.value]) if (v !== null && v !== undefined) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (this.yMin !== null) lo = this.yMin;
    if (this.yMax !== null) hi = Math.max(hi, this.yMax);
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < 1e-9) { hi = lo + 1; }
    return [lo, this.yMax !== null && hi <= this.yMax ? this.yMax : hi + (hi - lo) * 0.06];
  }

  draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.wrap.clientWidth || 300, h = this.height;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr; this.canvas.style.width = w + 'px';
    const g = this.canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const L = 54, R = 8, T = 8, B = 18;
    const n = Math.max(...this.series.map((s) => s.values.length), 0);
    const [lo, hi] = this.range();
    const X = (i) => L + (n <= 1 ? 0 : (i / (n - 1)) * (w - L - R));
    const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (h - T - B);
    this.geom = { L, R, n, X, w };
    g.font = '10.5px Manrope, system-ui, sans-serif';
    g.fillStyle = 'rgba(233,238,246,0.55)';
    g.strokeStyle = 'rgba(233,238,246,0.08)';
    g.lineWidth = 1;
    for (let k = 0; k <= 3; k++) {
      const v = lo + ((hi - lo) * k) / 3;
      const y = Y(v);
      g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke();
      g.textAlign = 'right'; g.fillText(this.format(v), L - 6, y + 3.5);
    }
    for (const b of this.bands) {
      g.fillStyle = b.color;
      g.fillRect(X(b.from), T, Math.max(1, X(b.to) - X(b.from)), h - T - B);
    }
    let lastLabel = -1e9;
    for (const m of this.marks) {
      const x = X(m.index);
      const showLabel = m.label && x - lastLabel > 74 && x < w - R - 90;
      if (showLabel) lastLabel = x;
      g.strokeStyle = m.color || 'rgba(232,179,75,0.6)';
      g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, T); g.lineTo(x, h - B); g.stroke(); g.setLineDash([]);
      if (showLabel) { g.fillStyle = m.color || 'rgba(232,179,75,0.9)'; g.textAlign = 'left'; g.fillText(m.label, x + 3, h - 5); }
    }
    for (const t of this.thresholds) {
      g.strokeStyle = t.color || 'rgba(232,179,75,0.8)';
      g.setLineDash([5, 4]);
      g.beginPath();
      if (t.values) { t.values.forEach((v, i) => { if (v === null) return; const x = X(i), y = Y(v); if (i === 0 || t.values[i - 1] === null) g.moveTo(x, y); else g.lineTo(x, y); }); }
      else { g.moveTo(L, Y(t.value)); g.lineTo(w - R, Y(t.value)); }
      g.stroke(); g.setLineDash([]);
    }
    for (const s of this.series) {
      if (!s.values.length) continue;
      g.strokeStyle = s.color; g.lineWidth = s.width || 1.8;
      if (s.dash) g.setLineDash(s.dash);
      g.beginPath();
      let started = false;
      s.values.forEach((v, i) => { if (v === null || Number.isNaN(v)) { started = false; return; } const x = X(i), y = Y(v); if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y); });
      g.stroke(); g.setLineDash([]);
      if (s.fill) {
        g.lineTo(X(s.values.length - 1), h - B); g.lineTo(X(0), h - B); g.closePath();
        g.fillStyle = s.fill; g.fill();
      }
    }
    if (this.hoverIndex !== null && this.hoverIndex !== undefined && n > 0) {
      const x = X(this.hoverIndex);
      g.strokeStyle = 'rgba(233,238,246,0.35)'; g.beginPath(); g.moveTo(x, T); g.lineTo(x, h - B); g.stroke();
    }
    if (this.xLabel && n > 1) {
      g.fillStyle = 'rgba(233,238,246,0.45)'; g.textAlign = 'left';
      g.fillText(this.xLabel(0), L, h - 4); g.textAlign = 'right'; g.fillText(this.xLabel(n - 1), w - R, h - 4);
    }
  }

  hover(e) {
    if (!this.geom || this.geom.n === 0) return;
    const r = this.canvas.getBoundingClientRect();
    const { L, R, n, w } = this.geom;
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - L) / (w - L - R)) * (n - 1))));
    this.hoverIndex = i;
    const rows = this.series.filter((s) => s.values[i] !== undefined && s.values[i] !== null)
      .map((s) => `<span style="color:${s.color}">●</span> ${s.name}: <b>${this.format(s.values[i])}</b>`);
    const head = this.xLabel ? `<div class="tip-head">${this.xLabel(i)}</div>` : '';
    this.tip.innerHTML = head + rows.join('<br>');
    this.tip.style.display = 'block';
    const tx = Math.min(e.clientX - r.left + 12, r.width - 170);
    this.tip.style.left = tx + 'px';
    this.tip.style.top = '6px';
    this.draw();
  }
}
