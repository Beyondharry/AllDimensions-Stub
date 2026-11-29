// components.js — reusable UI pieces.
import { h, append, clear, fmtNum, statusInfo, wikiUrl } from './util.js';

export const chip = (text, cls = 'mute', title) => h('span', { class: `chip ${cls}`, title }, text);
export const statusChip = (status, extra) => {
  const s = statusInfo(status);
  return chip(extra || s.label, s.cls);
};

export const link = (label, url, opts = {}) =>
  url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: opts.class || 'ext' }, label) : h('span', { class: 'muted' }, label);

export const wikiLink = (meta, title, label) => link(label || title, wikiUrl(meta, title));
export const wikiEditLink = (meta, title) => link('edit', wikiUrl(meta, title, 'action=edit'), { class: 'ext small' });

export function card(title, body, { actions, id, cls } = {}) {
  return h(
    'section',
    { class: `card ${cls || ''}`, id },
    title || actions ? h('header', { class: 'card-head' }, h('h2', null, title), actions ? h('div', { class: 'card-actions' }, actions) : null) : null,
    h('div', { class: 'card-body' }, body)
  );
}

export function kpi(label, value, hint, cls) {
  return h('div', { class: `kpi ${cls || ''}` }, h('div', { class: 'kpi-value' }, typeof value === 'number' ? fmtNum(value) : value ?? '–'), h('div', { class: 'kpi-label' }, label), hint ? h('div', { class: 'kpi-hint' }, hint) : null);
}

export const kpiRow = (...items) => h('div', { class: 'kpis' }, items);

export function note(kind, ...children) {
  return h('div', { class: `note ${kind}` }, children);
}

export function empty(text) {
  return h('div', { class: 'empty' }, text);
}

// Searchable, sortable table with a "show more" button.
// columns: [{ label, render(row) -> node|string, sortValue(row), num, class, search(row) }]
export function dataTable({ columns, rows, search = true, pageSize = 25, emptyText = 'Nothing to show.', defaultSort }) {
  const state = { q: '', sortIdx: defaultSort ? defaultSort.index : -1, dir: defaultSort ? defaultSort.dir : 'desc', shown: pageSize };
  const wrap = h('div', { class: 'table-wrap' });
  const tools = h('div', { class: 'toolbar' });
  const body = h('div');
  let input = null;
  if (search && rows.length > 8) {
    input = h('input', { type: 'search', placeholder: 'Search…', 'aria-label': 'Search table', class: 'search' });
    input.addEventListener('input', () => {
      state.q = input.value.trim().toLowerCase();
      state.shown = pageSize;
      draw();
    });
    tools.appendChild(input);
  }
  const count = h('span', { class: 'muted small' });
  tools.appendChild(count);

  function draw() {
    let list = rows;
    if (state.q) {
      list = list.filter((r) =>
        columns.some((c) => {
          const v = c.search ? c.search(r) : c.sortValue ? c.sortValue(r) : '';
          return String(v ?? '').toLowerCase().includes(state.q);
        })
      );
    }
    if (state.sortIdx >= 0 && columns[state.sortIdx].sortValue) {
      const sv = columns[state.sortIdx].sortValue;
      const mult = state.dir === 'asc' ? 1 : -1;
      list = [...list].sort((a, b) => {
        const x = sv(a);
        const y = sv(b);
        if (typeof x === 'number' && typeof y === 'number') return (x - y) * mult;
        return String(x ?? '').localeCompare(String(y ?? '')) * mult;
      });
    }
    clear(body);
    count.textContent = list.length === rows.length ? `${fmtNum(rows.length)} rows` : `${fmtNum(list.length)} of ${fmtNum(rows.length)} rows`;
    if (!list.length) {
      body.appendChild(empty(rows.length ? 'No rows match your search.' : emptyText));
      return;
    }
    const thead = h(
      'tr',
      null,
      columns.map((c, i) =>
        h(
          'th',
          {
            class: `${c.num ? 'num' : ''} ${c.sortValue ? 'sortable' : ''} ${state.sortIdx === i ? 'sorted' : ''}`,
            onclick: c.sortValue
              ? () => {
                  if (state.sortIdx === i) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
                  else {
                    state.sortIdx = i;
                    state.dir = c.num ? 'desc' : 'asc';
                  }
                  draw();
                }
              : null,
            'aria-sort': state.sortIdx === i ? (state.dir === 'asc' ? 'ascending' : 'descending') : null,
          },
          c.label,
          state.sortIdx === i ? (state.dir === 'asc' ? ' ▲' : ' ▼') : ''
        )
      )
    );
    const tbody = h('tbody');
    for (const r of list.slice(0, state.shown)) {
      tbody.appendChild(h('tr', null, columns.map((c) => h('td', { class: `${c.num ? 'num' : ''} ${c.class || ''}` }, c.render(r)))));
    }
    body.appendChild(h('table', { class: 'data' }, h('thead', null, thead), tbody));
    if (list.length > state.shown) {
      body.appendChild(
        h(
          'button',
          {
            class: 'btn ghost',
            onclick: () => {
              state.shown += pageSize * 2;
              draw();
            },
          },
          `Show more (${fmtNum(list.length - state.shown)} left)`
        )
      );
    }
  }
  append(wrap, [tools, body]);
  draw();
  return wrap;
}

// Key/value table for settings; sources: { key: 'wiki'|'secret'|'default' }
export function settingsTable(settings, sources = {}) {
  const rows = Object.entries(settings || {});
  if (!rows.length) return empty('No settings were reported yet.');
  const show = (v) => (Array.isArray(v) ? (v.length ? v.join(', ') : '(none)') : v === '' ? '(empty)' : String(v));
  const srcChip = (k) => (sources[k] ? chip(sources[k] === 'wiki' ? 'Wiki' : sources[k] === 'secret' ? 'Secret' : 'Default', sources[k] === 'wiki' ? 'ok' : sources[k] === 'secret' ? 'warn' : 'mute') : null);
  return h(
    'table',
    { class: 'data compact' },
    h('thead', null, h('tr', null, h('th', null, 'Setting'), h('th', null, 'Value'), sources && Object.keys(sources).length ? h('th', null, 'Comes from') : null)),
    h('tbody', null, rows.map(([k, v]) => h('tr', null, h('td', { class: 'mono' }, k), h('td', { class: 'mono wrap' }, show(v)), Object.keys(sources).length ? h('td', null, srcChip(k)) : null)))
  );
}

// ---------- toast & modal ----------

let toastHost = null;
export function toast(message, kind = 'info', ms = 5000) {
  if (!toastHost) {
    toastHost = h('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.appendChild(toastHost);
  }
  const t = h('div', { class: `toast ${kind}` }, message);
  toastHost.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function modal(title, content) {
  const close = () => overlay.remove();
  const overlay = h(
    'div',
    { class: 'overlay', onclick: (e) => e.target === overlay && close() },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', null, h('h2', null, title), h('button', { class: 'btn ghost', onclick: close, 'aria-label': 'Close' }, '✕')), h('div', { class: 'modal-body' }, content))
  );
  document.body.appendChild(overlay);
  return { close, overlay };
}
