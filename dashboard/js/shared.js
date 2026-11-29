// shared.js — helpers used by several views.
import { fmtNum, nextCron, describeCron } from './util.js';

export function botData(state, id) {
  return state.data[id] || { latest: null, latestLive: null, history: [] };
}

export function lastRun(state, id) {
  return botData(state, id).history[0] || null;
}

// Short human sentence for a run's result.
export function headline(botId, totals = {}, dryRun) {
  const t = totals;
  const n = (v) => fmtNum(v || 0);
  switch (botId) {
    case 'stub':
    case 'selflink':
      if (t.planned === undefined && t.needUpdates === undefined) return '';
      return dryRun ? `${n(t.wouldEdit ?? t.planned)} would be edited` : `${n(t.edited)} edited${t.failed ? `, ${n(t.failed)} failed` : ''}`;
    case 'reports':
      return `${n(t.wantedListed)} wanted pages · ${n(t.orphansWithMentions)} orphans with mentions`;
    case 'grammar':
      return `${n(t.findings)} findings${t.edited ? ` · ${n(t.edited)} pages fixed` : ''}`;
    default:
      return '';
  }
}

// Key numbers shown on an overview card.
export function cardStats(botId, latest) {
  const t = (latest && latest.totals) || {};
  const dry = latest && latest.dryRun;
  switch (botId) {
    case 'stub':
      return [
        ['Need updates', t.needUpdates],
        [dry ? 'Would edit' : 'Edited', dry ? t.wouldEdit : t.edited],
        ['Exempt', t.exempt],
      ];
    case 'selflink':
      return [
        ['Double redirects', t.plannedDoubleRedirects],
        ['Self-links', t.plannedSelfLinks],
        [dry ? 'Would edit' : 'Edited', dry ? t.wouldEdit : t.edited],
      ];
    case 'reports':
      return [
        ['Wanted pages', t.wantedQualifying],
        ['Orphans', t.orphans],
        ['With mentions', t.orphansWithMentions],
      ];
    case 'grammar':
      return [
        ['Findings', t.findings],
        ['Pages affected', t.pagesWithFindings],
        [dry ? 'Planned' : 'Fixed', dry ? t.planned : t.edited],
      ];
    default:
      return [];
  }
}

export function scheduleInfo(bot, now = new Date()) {
  const crons = bot.schedule || [];
  if (!crons.length) return { text: 'Manual runs only', next: null };
  const c = crons[0];
  const n = nextCron(c, now);
  let interval = null;
  if (n) {
    const n2 = nextCron(c, n);
    if (n2) interval = n2 - n;
  }
  return { text: describeCron(c), next: n, interval, cron: c };
}

export function dailyEdits(state, days = 14) {
  const out = new Map();
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    out.set(d.toISOString().slice(0, 10), 0);
  }
  for (const b of state.bots) {
    for (const r of botData(state, b.id).history) {
      if (r.dryRun || !r.finishedAt) continue;
      const day = r.finishedAt.slice(0, 10);
      if (out.has(day)) out.set(day, out.get(day) + ((r.totals && r.totals.edited) || 0));
    }
  }
  return [...out].map(([day, value]) => ({ label: day.slice(5), value }));
}

export function trend(history, getter, max = 30) {
  return history
    .filter((r) => !r.dryRun && !['error', 'cancelled', 'disabled'].includes(r.status))
    .slice(0, max)
    .reverse()
    .map((r) => ({ label: (r.finishedAt || '').slice(5, 10), value: getter(r.totals || {}) }))
    .filter((p) => typeof p.value === 'number');
}
