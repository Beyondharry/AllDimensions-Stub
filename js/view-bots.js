// view-bots.js — detail pages for the stub, redirect/self-link and reports bots.
import { h, fmtNum, relTime, fmtDate, fmtDuration } from './util.js';
import { card, chip, statusChip, kpi, kpiRow, note, link, dataTable, settingsTable, empty, wikiLink, wikiEditLink } from './components.js';
import { lineChart } from './charts.js';
import { botData, headline, trend } from './shared.js';

function header(ctx, bot, data) {
  const d = botData(ctx.state, bot.id);
  const last = d.history[0];
  const cfgUrl = ctx.state.meta && ctx.state.meta.wikiBase ? `${ctx.state.meta.wikiBase}wiki/${encodeURIComponent(bot.configPage.replace(/ /g, '_'))}?action=edit` : null;
  return card(bot.name, [
    h('p', { class: 'muted' }, bot.desc),
    h(
      'div',
      { class: 'row wrap' },
      last ? statusChip(last.status) : chip('no data yet', 'mute'),
      last ? chip(`last run ${relTime(last.finishedAt)}`, 'mute') : null,
      last ? chip(`took ${fmtDuration(last.durationSec)}`, 'mute') : null,
      last && last.dryRun ? chip('dry run', 'info') : null,
      h('button', { class: 'btn primary', onclick: () => ctx.openRun(bot) }, 'Run now'),
      link('Edit settings on the wiki', cfgUrl, { class: 'btn ghost' }),
      last && last.runUrl ? link('Open the log', last.runUrl, { class: 'btn ghost' }) : null
    ),
    last && last.status === 'error' ? note('bad', `The last run failed${last.error ? `: ${last.error}` : '.'} Open the log for details.`) : null,
    last && last.status === 'disabled' ? note('info', 'This bot is switched off by its enabled setting on the wiki, so it exited without doing anything.') : null,
    data && data.dryRun ? note('info', 'These numbers come from a dry run. The bot read the wiki and worked out what it would do, but changed nothing.') : null,
  ]);
}

function bandBar(settings) {
  const min = Number(settings.min_size);
  const sup = Number(settings.super_stub_max);
  const stub = Number(settings.stub_max);
  if (![min, sup, stub].every(Number.isFinite)) return null;
  const total = stub * 1.25;
  const seg = (from, to, cls, label) => h('div', { class: `seg ${cls}`, style: `flex:${(to - from) / total}`, title: `${fmtNum(from)}–${fmtNum(to)} bytes` }, h('span', null, label));
  return h(
    'div',
    { class: 'bands' },
    h('div', { class: 'band-bar' }, seg(0, min, 'human', 'Human judgement'), seg(min, sup, 'super', 'Super Stub'), seg(sup, stub, 'stub', 'Stub'), seg(stub, total, 'human', 'Human judgement')),
    h('div', { class: 'band-scale' }, h('span', null, '0'), h('span', null, fmtNum(min)), h('span', null, fmtNum(sup)), h('span', null, fmtNum(stub)), h('span', null, 'larger')),
    h('p', { class: 'muted small' }, 'Sizes are in bytes of the article without its banner, so adding a banner never moves a page into another band.')
  );
}

function pageList(ctx, data, { showKind } = {}) {
  const dry = data.dryRun;
  const rows = (dry ? data.plannedList : data.editedList) || [];
  const title = dry ? 'Edits it would make' : 'Edits made in the last run';
  const meta = ctx.state.meta;
  const columns = [
    { label: 'Page', render: (r) => [wikiLink(meta, r.title), ' ', wikiEditLink(meta, r.title)], sortValue: (r) => r.title },
    ...(showKind ? [{ label: 'Type', render: (r) => chip(r.kind === 'double_redirect' ? 'Double redirect' : 'Self-link', r.kind === 'double_redirect' ? 'info' : 'warn'), sortValue: (r) => r.kind }] : []),
    { label: 'Edit summary', render: (r) => r.summary, sortValue: (r) => r.summary },
  ];
  return card(title, dataTable({ rows, columns, emptyText: dry ? 'Nothing needs to be edited.' : 'The last run made no edits.' }));
}

function trendCard(bot, history, getter, label) {
  const pts = trend(history, getter);
  return card(label, pts.length > 1 ? lineChart(pts, { label }) : empty('The trend appears after a few live runs.'));
}

function noData(bot) {
  return card(bot.name, empty('No run has been published yet. Use "Run now" on the overview to start a dry run.'));
}

export function renderStub(ctx, bot) {
  const d = botData(ctx.state, bot.id);
  const data = d.latest;
  if (!data) return noData(bot);
  const t = data.totals || {};
  return h(
    'div',
    { class: 'stack-lg' },
    header(ctx, bot, data),
    card('Latest numbers', kpiRow(kpi('Articles', t.articles), kpi('Need an update', t.needUpdates), kpi('Skipped as exempt', t.exempt), kpi(data.dryRun ? 'Would edit' : 'Edited', data.dryRun ? t.wouldEdit : t.edited), kpi('Failed', t.failed, null, t.failed ? 'bad' : ''), kpi('Rate-limit hits', t.rateLimitHits))),
    card('Size bands', bandBar(data.settings || {}) || empty('The size settings were not reported.')),
    pageList(ctx, data),
    trendCard(bot, d.history, (x) => x.edited, 'Pages edited per live run'),
    card('Settings in effect', [h('p', { class: 'muted small' }, 'Read only. Change them on the wiki or in GitHub secrets.'), settingsTable(data.settings)])
  );
}

export function renderSelflink(ctx, bot) {
  const d = botData(ctx.state, bot.id);
  const data = d.latest;
  if (!data) return noData(bot);
  const t = data.totals || {};
  return h(
    'div',
    { class: 'stack-lg' },
    header(ctx, bot, data),
    card('Latest numbers', kpiRow(kpi('Double redirects found', t.plannedDoubleRedirects), kpi('Self-links found', t.plannedSelfLinks), kpi(data.dryRun ? 'Would edit' : 'Edited', data.dryRun ? t.wouldEdit : t.edited), kpi('Failed', t.failed, null, t.failed ? 'bad' : ''), kpi('Rate-limit hits', t.rateLimitHits))),
    pageList(ctx, data, { showKind: true }),
    trendCard(bot, d.history, (x) => x.edited, 'Pages edited per live run'),
    card('Settings in effect', [h('p', { class: 'muted small' }, 'Read only. Most of these come from GitHub secrets and variables.'), settingsTable(data.settings)])
  );
}

export function renderReports(ctx, bot) {
  const d = botData(ctx.state, bot.id);
  const data = d.latest;
  if (!data) return noData(bot);
  const t = data.totals || {};
  const meta = ctx.state.meta;
  const prefix = (data.settings && data.settings.reports_prefix) || 'User:StubManager/Reports/';
  const wikiPage = (name) => (meta && meta.wikiBase ? `${meta.wikiBase}wiki/${encodeURIComponent((prefix + name).replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':')}` : null);
  return h(
    'div',
    { class: 'stack-lg' },
    header(ctx, bot, data),
    card('Latest numbers', kpiRow(kpi('Articles', t.articles), kpi('Red-linked titles', t.redlinks), kpi('Listed as wanted', t.wantedListed), kpi('Orphans', t.orphans), kpi('Orphans with mentions', t.orphansWithMentions), kpi('Orphans nobody mentions', t.orphansWithoutMentions))),
    card(
      'Wanted pages',
      [
        h('p', { class: 'muted small' }, 'Titles that several pages link to but that do not exist. A hint means a very similar page already exists (capital letters or plural). ', link('Open the full report on the wiki', wikiPage('Wanted pages'))),
        dataTable({
          rows: data.wanted || [],
          emptyText: 'No wanted pages.',
          defaultSort: { index: 1, dir: 'desc' },
          columns: [
            { label: 'Missing page', render: (r) => h('code', null, r.title), sortValue: (r) => r.title },
            { label: 'Linked from', render: (r) => r.total, num: true, sortValue: (r) => r.total },
            { label: 'Hint', render: (r) => (r.hint ? wikiLink(meta, r.hint) : '–'), sortValue: (r) => r.hint || '' },
            { label: 'Example pages', render: (r) => h('span', null, r.sources.map((s, i) => [i ? ', ' : '', wikiLink(meta, s)])), search: (r) => r.sources.join(' ') },
          ],
        }),
      ]
    ),
    card(
      'Orphaned pages that are mentioned in plain text',
      [
        h('p', { class: 'muted small' }, 'Each orphan with the pages that write its name without linking it. Adding a link on one of those pages fixes the orphan. ', link('Open the full report on the wiki', wikiPage('Unlinked mentions of orphaned pages'))),
        dataTable({
          rows: data.mentions || [],
          emptyText: 'No unlinked mentions found.',
          columns: [
            { label: 'Orphaned page', render: (r) => wikiLink(meta, r.title), sortValue: (r) => r.title },
            { label: 'Also known as', render: (r) => (r.aliases.length ? r.aliases.join(', ') : '–'), search: (r) => r.aliases.join(' ') },
            { label: 'Mentions', render: (r) => [fmtNum(r.total), r.generic ? chip(' common word', 'warn') : null], num: true, sortValue: (r) => r.total },
            { label: 'Where', render: (r) => h('span', null, r.sources.map((s, i) => [i ? ', ' : '', wikiLink(meta, s.title), s.count > 1 ? ` ×${s.count}` : ''])), search: (r) => r.sources.map((s) => s.title).join(' ') },
          ],
        }),
      ]
    ),
    card('Orphans nobody mentions', dataTable({ rows: data.orphansWithoutMentionsList || [], emptyText: 'None.', columns: [{ label: 'Page', render: (r) => [wikiLink(meta, r.title), ' ', wikiEditLink(meta, r.title)], sortValue: (r) => r.title }, { label: 'Size', render: (r) => `${fmtNum(r.length)} bytes`, num: true, sortValue: (r) => r.length }] })),
    trendCard(bot, d.history, (x) => x.wantedQualifying, 'Wanted pages over time'),
    card('Settings in effect', [h('p', { class: 'muted small' }, 'Read only. Change them on the wiki.'), settingsTable(data.settings)])
  );
}
