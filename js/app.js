// app.js — loads the published data, routes between pages and watches live runs.
import { h, clear, relTime } from './util.js';
import { card, chip, note, link, toast, empty } from './components.js';
import { tokenStore, listRuns, simplifyRun } from './github.js';
import { openRunDialog } from './runner.js';
import { renderOverview } from './view-overview.js';
import { renderGrammar } from './view-grammar.js';
import { renderStub, renderSelflink, renderReports } from './view-bots.js';
import { renderRuns } from './view-runs.js';
import { renderSettings } from './view-settings.js';

export const state = {
  meta: null,
  bots: [],
  data: {},
  live: {},
  liveError: false,
  repo: '',
  noData: false,
};

const BOT_VIEWS = { stub: renderStub, selflink: renderSelflink, reports: renderReports, grammar: renderGrammar };

// ---------- loading ----------

async function fetchJson(path, bust) {
  try {
    const res = await fetch(`${path}${bust ? `?t=${Date.now()}` : ''}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function guessRepo() {
  const host = location.hostname;
  const m = /^([^.]+)\.github\.io$/i.exec(host);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? `${m[1]}/${repo}` : '';
}

export async function loadData(bust = false) {
  const meta = await fetchJson('data/meta.json', bust);
  state.meta = meta;
  state.noData = !meta;
  const manifest = meta ? { bots: meta.bots } : await fetchJson('bots.json', bust);
  state.bots = (manifest && manifest.bots) || [];
  state.repo = (meta && meta.repo) || guessRepo();
  await Promise.all(
    state.bots.map(async (b) => {
      const [latest, history] = await Promise.all([fetchJson(`data/${b.id}/latest.json`, bust), fetchJson(`data/${b.id}/history.json`, bust)]);
      let latestLive = latest && !latest.dryRun ? latest : null;
      if (latest && latest.dryRun) latestLive = await fetchJson(`data/${b.id}/latest-live.json`, bust);
      state.data[b.id] = { latest, latestLive, history: history || [] };
    })
  );
}

export async function loadLive() {
  if (!state.repo) return;
  const token = tokenStore.get() || undefined;
  state.liveError = false;
  await Promise.all(
    state.bots.map(async (b) => {
      try {
        state.live[b.id] = (await listRuns(state.repo, b.workflow, token, 5)).map(simplifyRun);
      } catch {
        state.liveError = true;
        state.live[b.id] = state.live[b.id] || [];
      }
    })
  );
}

// ---------- watching a run that was just started ----------

const watching = new Map();
let pollTimer = null;

export function watch(botId) {
  watching.set(botId, { started: Date.now(), sawLive: false });
  if (!pollTimer) pollTimer = setInterval(poll, 8000);
  poll();
}

async function poll() {
  if (!watching.size) {
    clearInterval(pollTimer);
    pollTimer = null;
    return;
  }
  await loadLive();
  for (const [botId, w] of [...watching]) {
    const bot = state.bots.find((b) => b.id === botId);
    const live = (state.live[botId] || []).some((r) => r.live);
    if (live) w.sawLive = true;
    if (w.sawLive && !live) {
      watching.delete(botId);
      toast(`${bot ? bot.name : botId} finished. Fresh results appear here in about a minute.`, 'ok', 8000);
      refreshUntilChanged();
    } else if (!w.sawLive && Date.now() - w.started > 3 * 60 * 1000) {
      watching.delete(botId);
      toast('No new run appeared. Check the Actions tab on GitHub.', 'warn', 8000);
    }
  }
  rerender();
}

function refreshUntilChanged() {
  const before = state.meta && state.meta.updatedAt;
  let tries = 0;
  const t = setInterval(async () => {
    tries++;
    await loadData(true);
    if ((state.meta && state.meta.updatedAt) !== before || tries >= 12) {
      clearInterval(t);
      rerender();
    }
  }, 15000);
}

// ---------- routing & rendering ----------

const ctx = {
  state,
  openRun: (bot) => openRunDialog(ctx, bot),
  watch,
  rerender: () => rerender(),
};

function route() {
  const r = (location.hash || '#/').replace(/^#\/?/, '').split('?')[0];
  return r || 'overview';
}

function onboarding() {
  return card('Welcome', [
    h('p', null, 'Nothing has been published here yet. The first time a bot workflow finishes after the dashboard is set up, its results appear on this page.'),
    h('ol', { class: 'steps' },
      h('li', null, 'Make sure the workflows have the "Publish dashboard" step (see DASHBOARD.md in the repository).'),
      h('li', null, 'In the repository, open Actions, pick a bot (for example Stub Bot), choose Run workflow and leave the dry run ticked.'),
      h('li', null, 'When it finishes, reload this page.')
    ),
    state.repo ? link('Open the Actions tab', `https://github.com/${state.repo}/actions`, { class: 'btn primary' }) : null,
  ]);
}

export function rerender() {
  const host = document.getElementById('app');
  const nav = document.getElementById('nav');
  const meta = document.getElementById('meta');
  if (!host) return;
  const r = route();

  clear(nav);
  const items = [['overview', 'Overview'], ...state.bots.map((b) => [b.id, b.short || b.name]), ['runs', 'Runs'], ['settings', 'Settings']];
  for (const [id, label] of items) nav.appendChild(h('a', { href: `#/${id}`, class: r === id ? 'active' : '' }, label));

  clear(meta);
  const hasToken = !!tokenStore.get();
  meta.appendChild(chip(hasToken ? 'Run buttons on' : 'Run buttons off', hasToken ? 'ok' : 'mute', hasToken ? 'A token is stored in this browser' : 'Add a token on the Settings page'));
  meta.appendChild(h('span', { class: 'muted small', title: state.meta && state.meta.updatedAt }, state.meta ? `Data ${relTime(state.meta.updatedAt)}` : 'No data yet'));
  meta.appendChild(h('button', { class: 'btn ghost', onclick: async () => { await Promise.all([loadData(true), loadLive()]); rerender(); toast('Refreshed.', 'ok', 2000); } }, '↻ Refresh'));

  clear(host);
  try {
    let view;
    if (state.noData && !state.bots.length) view = onboarding();
    else if (r === 'overview') view = renderOverview(ctx);
    else if (r === 'runs') view = renderRuns(ctx);
    else if (r === 'settings') view = renderSettings(ctx);
    else if (BOT_VIEWS[r]) view = BOT_VIEWS[r](ctx, state.bots.find((b) => b.id === r));
    else view = card('Not found', empty('That page does not exist.'));
    if (state.noData && r === 'overview') host.appendChild(note('info', 'No run has been published yet, so the numbers below are empty.'));
    host.appendChild(view);
  } catch (e) {
    console.error(e);
    host.appendChild(card('Something went wrong', note('bad', `This page could not be drawn: ${e.message}. Try Refresh, or reload.`)));
  }
}

export async function start() {
  window.addEventListener('hashchange', () => {
    rerender();
    window.scrollTo(0, 0);
  });
  await loadData();
  rerender();
  loadLive().then(rerender);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('app')) start();
