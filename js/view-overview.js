// view-overview.js — landing page: bot cards, alerts, activity, edits chart.
import { h, relTime, fmtDate, fmtDuration, fmtNum, statusInfo, wikiUrl } from './util.js';
import { card, chip, statusChip, kpi, note, link, dataTable, empty } from './components.js';
import { barChart } from './charts.js';
import { botData, lastRun, headline, cardStats, scheduleInfo, dailyEdits } from './shared.js';

function alertsFor(ctx) {
  const { state } = ctx;
  const out = [];
  const now = new Date();
  for (const bot of state.bots) {
    const d = botData(state, bot.id);
    const last = d.history[0];
    if (!last) {
      out.push({ kind: 'info', text: `${bot.name}: no run has been published yet. Start a dry run to see its results here.`, route: bot.id });
      continue;
    }
    if (last.status === 'error') out.push({ kind: 'bad', text: `${bot.name} failed on its last run${last.error ? `: ${last.error}` : '.'}`, route: 'runs' });
    if (last.status === 'disabled') out.push({ kind: 'info', text: `${bot.name} is switched off on the wiki (enabled = false).`, route: bot.id });
    const sch = scheduleInfo(bot, now);
    if (sch.interval && last.finishedAt && now - new Date(last.finishedAt) > sch.interval * 2.6) {
      out.push({ kind: 'warn', text: `${bot.name} has not run for ${relTime(last.finishedAt).replace(' ago', '')}, which is longer than its schedule (${sch.text}).`, route: 'runs' });
    }
    const l = d.latest;
    if (l && bot.id === 'grammar' && l.rules) {
      const blocked = l.rules.filter((r) => r.status.key === 'blocked');
      if (blocked.length) out.push({ kind: 'warn', text: `Grammar: ${blocked.length} rule${blocked.length > 1 ? 's are' : ' is'} approved but blocked until enough spot-checks are recorded.`, route: 'grammar' });
      const waiting = l.rules.filter((r) => r.status.key === 'approved_wait' || r.status.key === 'preview');
      if (waiting.length) out.push({ kind: 'info', text: `Grammar: ${waiting.length} approved rule${waiting.length > 1 ? 's are' : ' is'} not editing yet (mode is ${l.mode}).`, route: 'grammar' });
      if (l.totals && l.totals.leftForHuman) out.push({ kind: 'info', text: `Grammar: ${fmtNum(l.totals.leftForHuman)} pages need a human (too many fixes or recently edited).`, route: 'grammar' });
    }
    if (last.dryRun && !d.latestLive) out.push({ kind: 'info', text: `${bot.name}: only dry runs so far, so nothing has been changed on the wiki yet.`, route: bot.id });
  }
  return out;
}

function botCard(ctx, bot) {
  const { state } = ctx;
  const d = botData(state, bot.id);
  const last = d.history[0];
  const liveRun = (state.live[bot.id] || []).find((r) => r.live);
  const status = liveRun ? liveRun.status : last ? last.status : 'none';
  const sch = scheduleInfo(bot);
  const stats = cardStats(bot.id, d.latest);
  const headRight = liveRun ? chip(liveRun.status === 'queued' ? 'Queued' : 'Running now', 'info') : statusChip(status);

  return h(
    'article',
    { class: `bot-card ${status}` },
    h('header', null, h('h3', null, bot.name), headRight),
    h('p', { class: 'muted small' }, bot.desc),
    h(
      'dl',
      { class: 'facts' },
      h('dt', null, 'Last run'),
      h('dd', { title: last ? fmtDate(last.finishedAt) : '' }, last ? `${relTime(last.finishedAt)}${last.dryRun ? ' · dry run' : ''}` : 'never'),
      h('dt', null, 'Mode'),
      h('dd', null, last ? (bot.id === 'grammar' && d.latest && d.latest.mode ? d.latest.mode : last.dryRun ? 'dry run' : 'live') : '–'),
      h('dt', null, 'Took'),
      h('dd', null, last ? fmtDuration(last.durationSec) : '–'),
      h('dt', null, 'Schedule'),
      h('dd', null, sch.next ? `${sch.text} · next ${relTime(sch.next.toISOString())}` : sch.text)
    ),
    h('div', { class: 'mini-kpis' }, stats.map(([label, value]) => kpi(label, typeof value === 'number' ? value : '–'))),
    h(
      'footer',
      null,
      h('button', { class: 'btn primary', onclick: () => ctx.openRun(bot) }, liveRun ? 'Run again' : 'Run now'),
      liveRun ? h('a', { class: 'btn ghost', href: liveRun.url, target: '_blank', rel: 'noopener noreferrer' }, 'Watch log') : null,
      h('a', { class: 'btn ghost', href: `#/${bot.id}` }, 'Details →')
    )
  );
}

export function renderOverview(ctx) {
  const { state } = ctx;
  const alerts = alertsFor(ctx);
  const activity = state.bots
    .flatMap((b) => botData(state, b.id).history.map((r) => ({ ...r, botId: b.id, botName: b.name })))
    .sort((a, b) => String(b.finishedAt).localeCompare(String(a.finishedAt)))
    .slice(0, 40);

  const total30 = dailyEdits(state, 14).reduce((s, p) => s + p.value, 0);

  return h(
    'div',
    { class: 'stack-lg' },
    h('div', { class: 'bot-grid' }, state.bots.map((b) => botCard(ctx, b))),
    card(
      'Needs your attention',
      alerts.length
        ? h('ul', { class: 'alerts' }, alerts.map((a) => h('li', { class: a.kind }, chip(a.kind === 'bad' ? 'Problem' : a.kind === 'warn' ? 'Check' : 'Info', a.kind === 'bad' ? 'bad' : a.kind === 'warn' ? 'warn' : 'info'), ' ', a.text, ' ', h('a', { href: `#/${a.route}` }, 'Open →'))))
        : note('ok', 'Everything looks fine. No problems were found in the latest runs.')
    ),
    card(
      'Live edits in the last 14 days',
      [h('p', { class: 'muted small' }, `${fmtNum(total30)} page edits made by all bots (dry runs are not counted).`), barChart(dailyEdits(state, 14), { label: 'Edits per day' })]
    ),
    card(
      'Recent activity',
      dataTable({
        pageSize: 12,
        search: false,
        emptyText: 'No runs have been published yet.',
        rows: activity,
        columns: [
          { label: 'When', render: (r) => h('span', { title: fmtDate(r.finishedAt) }, relTime(r.finishedAt)), sortValue: (r) => String(r.finishedAt) },
          { label: 'Bot', render: (r) => h('a', { href: `#/${r.botId}` }, r.botName), sortValue: (r) => r.botName },
          { label: 'Started by', render: (r) => (r.event === 'schedule' ? 'Schedule' : r.event === 'workflow_dispatch' ? 'Manual' : r.event || '–') },
          { label: 'Mode', render: (r) => (r.dryRun ? chip('dry run', 'info') : chip('live', 'mute')) },
          { label: 'Result', render: (r) => statusChip(r.status) },
          { label: 'What happened', render: (r) => headline(r.botId, r.totals, r.dryRun) || (r.error ? h('span', { class: 'muted' }, r.error) : '–') },
          { label: 'Took', render: (r) => fmtDuration(r.durationSec), num: true },
          { label: 'Log', render: (r) => (r.runUrl ? link('open', r.runUrl, { class: 'ext small' }) : '–') },
        ],
      })
    )
  );
}
