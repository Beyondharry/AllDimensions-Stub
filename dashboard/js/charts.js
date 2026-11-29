// charts.js — small dependency-free SVG charts.

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  for (const c of children.flat()) if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

const nice = (max) => {
  if (max <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  const n = max / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

// values: array of numbers (oldest first). Returns an <svg>.
export function sparkline(values, { width = 120, height = 32, label = 'trend' } = {}) {
  const v = values.filter((x) => typeof x === 'number');
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': label, class: 'spark' });
  if (v.length < 2) return root;
  const max = Math.max(...v, 1);
  const min = Math.min(...v, 0);
  const x = (i) => (i / (v.length - 1)) * (width - 4) + 2;
  const y = (n) => height - 3 - ((n - min) / (max - min || 1)) * (height - 6);
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
  root.appendChild(svg('path', { d, class: 'spark-line', fill: 'none' }));
  return root;
}

// points: [{ label, value }] oldest first.
export function barChart(points, { width = 640, height = 180, label = 'chart', unit = '' } = {}) {
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': label });
  const pad = { l: 38, r: 8, t: 10, b: 24 };
  const max = nice(Math.max(...points.map((p) => p.value), 1));
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  for (let i = 0; i <= 4; i++) {
    const yy = pad.t + ih - (ih * i) / 4;
    root.appendChild(svg('line', { x1: pad.l, x2: width - pad.r, y1: yy, y2: yy, class: 'grid' }));
    root.appendChild(svg('text', { x: pad.l - 6, y: yy + 4, class: 'axis', 'text-anchor': 'end' }, String(Math.round((max * i) / 4))));
  }
  const bw = points.length ? Math.max(2, (iw / points.length) * 0.7) : 0;
  points.forEach((p, i) => {
    const bh = (p.value / max) * ih;
    const bx = pad.l + (iw / points.length) * i + (iw / points.length - bw) / 2;
    const title = svg('title', {}, `${p.label}: ${p.value}${unit}`);
    root.appendChild(svg('rect', { x: bx, y: pad.t + ih - bh, width: bw, height: Math.max(0, bh), class: 'bar', rx: 2 }, title));
    if (points.length <= 16 || i % Math.ceil(points.length / 12) === 0) {
      root.appendChild(svg('text', { x: bx + bw / 2, y: height - 8, class: 'axis', 'text-anchor': 'middle' }, p.label));
    }
  });
  return root;
}

// series: [{ name, points:[{label,value}] }] (same labels). Draws lines.
export function lineChart(points, { width = 640, height = 180, label = 'chart' } = {}) {
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': label });
  const pad = { l: 44, r: 10, t: 10, b: 24 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const max = nice(Math.max(...points.map((p) => p.value), 1));
  for (let i = 0; i <= 4; i++) {
    const yy = pad.t + ih - (ih * i) / 4;
    root.appendChild(svg('line', { x1: pad.l, x2: width - pad.r, y1: yy, y2: yy, class: 'grid' }));
    root.appendChild(svg('text', { x: pad.l - 6, y: yy + 4, class: 'axis', 'text-anchor': 'end' }, String(Math.round((max * i) / 4))));
  }
  if (points.length) {
    const x = (i) => pad.l + (points.length === 1 ? iw / 2 : (iw * i) / (points.length - 1));
    const y = (v) => pad.t + ih - (v / max) * ih;
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    root.appendChild(svg('path', { d, class: 'line', fill: 'none' }));
    points.forEach((p, i) => {
      root.appendChild(svg('circle', { cx: x(i), cy: y(p.value), r: 3, class: 'dot' }, svg('title', {}, `${p.label}: ${p.value}`)));
      if (points.length <= 12 || i % Math.ceil(points.length / 10) === 0) {
        root.appendChild(svg('text', { x: x(i), y: height - 8, class: 'axis', 'text-anchor': 'middle' }, p.label));
      }
    });
  }
  return root;
}
