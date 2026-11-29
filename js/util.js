// util.js — tiny helpers: DOM builder (never uses innerHTML), formatting, cron maths, links.

const SAFE_URL = /^(https?:\/\/|#|\/|\.\/|[a-z0-9_-]+\.html)/i;

// h('div', { class: 'x', onclick: fn }, 'text', [child, child]) -> Element
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'href' || k === 'src') {
        if (SAFE_URL.test(String(v))) el.setAttribute(k, v);
      } else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'object' && c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// ---------- formatting ----------

export const fmtNum = (n) => (n === undefined || n === null || Number.isNaN(n) ? '–' : Number(n).toLocaleString('en-US'));

export function fmtDuration(sec) {
  if (sec === undefined || sec === null) return '–';
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (m < 60) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function fmtDate(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function relTime(iso, now = Date.now()) {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'never';
  const diff = Math.round((t - now) / 1000);
  const abs = Math.abs(diff);
  const unit = abs < 60 ? [abs, 's'] : abs < 3600 ? [Math.round(abs / 60), 'm'] : abs < 86400 ? [Math.round(abs / 3600), 'h'] : [Math.round(abs / 86400), 'd'];
  const text = `${unit[0]}${unit[1]}`;
  if (abs < 45) return diff <= 0 ? 'just now' : 'in a moment';
  return diff <= 0 ? `${text} ago` : `in ${text}`;
}

export const STATUS = {
  ok: { label: 'OK', cls: 'ok' },
  warning: { label: 'Finished with problems', cls: 'warn' },
  error: { label: 'Failed', cls: 'bad' },
  disabled: { label: 'Disabled on wiki', cls: 'mute' },
  stopped: { label: 'Stopped early', cls: 'warn' },
  cancelled: { label: 'Cancelled', cls: 'mute' },
  running: { label: 'Running', cls: 'info' },
  queued: { label: 'Queued', cls: 'info' },
  none: { label: 'No data yet', cls: 'mute' },
};
export const statusInfo = (s) => STATUS[s] || STATUS.none;

// ---------- wiki links ----------

export function wikiBase(meta) {
  return (meta && meta.wikiBase) || '';
}

export function wikiUrl(meta, title, query) {
  const base = wikiBase(meta);
  if (!base) return null;
  const path = encodeURIComponent(String(title).replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':');
  return `${base}wiki/${path}${query ? `?${query}` : ''}`;
}

// ---------- cron (just enough for the schedules used here) ----------

function parseField(field, min, max) {
  const out = new Set();
  for (const part of field.split(',')) {
    const m = /^(\*|\d+)(?:\/(\d+))?$/.exec(part.trim());
    if (!m) return null;
    const step = m[2] ? parseInt(m[2], 10) : 1;
    const start = m[1] === '*' ? min : parseInt(m[1], 10);
    const end = m[1] === '*' || m[2] ? max : start;
    for (let v = start; v <= end; v += step) out.add(v);
  }
  return out;
}

export function nextCron(cron, from = new Date()) {
  const f = String(cron).trim().split(/\s+/);
  if (f.length !== 5) return null;
  const min = parseField(f[0], 0, 59);
  const hour = parseField(f[1], 0, 23);
  const dom = parseField(f[2], 1, 31);
  const mon = parseField(f[3], 1, 12);
  const dow = parseField(f[4], 0, 6);
  if (!min || !hour || !dom || !mon || !dow) return null;
  const t = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), from.getUTCHours(), from.getUTCMinutes() + 1));
  for (let i = 0; i < 60 * 24 * 8; i++) {
    const ok =
      min.has(t.getUTCMinutes()) && hour.has(t.getUTCHours()) && dom.has(t.getUTCDate()) && mon.has(t.getUTCMonth() + 1) && dow.has(t.getUTCDay());
    if (ok) return t;
    t.setUTCMinutes(t.getUTCMinutes() + 1);
  }
  return null;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function describeCron(cron) {
  const f = String(cron).trim().split(/\s+/);
  if (f.length !== 5) return cron;
  const [m, hr, dom, mon, dow] = f;
  const pad = (n) => String(n).padStart(2, '0');
  let mm = /^\d+$/.test(m) ? pad(m) : null;
  if (mm !== null && /^\*\/(\d+)$/.test(hr) && dom === '*' && mon === '*' && dow === '*') {
    const n = /^\*\/(\d+)$/.exec(hr)[1];
    return `every ${n} hours at :${mm} UTC`;
  }
  if (mm !== null && /^\d+$/.test(hr) && dom === '*' && mon === '*' && dow === '*') return `daily at ${pad(hr)}:${mm} UTC`;
  if (mm !== null && /^\d+$/.test(hr) && dom === '*' && mon === '*' && /^\d$/.test(dow)) return `every ${DAYS[parseInt(dow, 10) % 7]} at ${pad(hr)}:${mm} UTC`;
  return cron;
}

// ---------- misc ----------

export function groupBy(list, keyFn) {
  const out = new Map();
  for (const item of list) {
    const k = keyFn(item);
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(item);
  }
  return out;
}

export function download(filename, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// The line an admin pastes into the "reviews" box on the Grammar config page.
export function reviewLine(ruleId, version, checked, wrong) {
  return `${ruleId}@${version} = ${checked}, ${wrong}`;
}
