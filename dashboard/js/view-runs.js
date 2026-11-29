// view-runs.js — full run history plus live runs from GitHub.
import { h, clear, fmtDate, fmtDuration, relTime } from './util.js';
import { card, chip, statusChip, link, dataTable, note, empty, toast } from './components.js';
import { botData, headline } from './shared.js';
import { tokenStore, cancelRun, GhError } from './github.js';

export function renderRuns(ctx) {
  const { state } = ctx;
  const all = state.bots
    .flatMap((b) => botData(state, b.id).history.map((r) => ({ ...r, botId: b.id, botName: b.name })))
    .sort((a, b) => String(b.finishedAt).localeCompare(String(a.finishedAt)));

  const live = state.bots.flatMap((b) => (state.live[b.id] || []).filter((r) => r.live).map((r) => ({ ...r, botName: b.name, botId: b.id })));

  const cancel = async (run) => {
    const token = tokenStore.get();
    if (!token) return toast('Add a token on the Settings page to cancel runs.', 'warn');
    if (!confirm('Cancel this run? Edits already made stay; the rest will not happen.')) return;
    try {
      await cancelRun(state.repo, run.id, token);
      toast('Cancel requested.', 'ok');
      ctx.watch(run.botId);
    } catch (e) {
      toast(e instanceof GhError ? e.message : 'Could not cancel.', 'bad');
    }
  };

  const liveCard = card(
    'Running now',
    live.length
      ? dataTable({
          search: false,
          rows: live,
          columns: [
            { label: 'Bot', render: (r) => r.botName },
            { label: 'State', render: (r) => statusChip(r.status) },
            { label: 'Started', render: (r) => relTime(r.createdAt) },
            { label: 'Log', render: (r) => link('open', r.url, { class: 'ext small' }) },
            { label: '', render: (r) => h('button', { class: 'btn danger', onclick: () => cancel(r) }, 'Cancel run') },
          ],
        })
      : empty(state.liveError ? 'Live status is unavailable right now (GitHub rate limit?). Reload in a minute.' : 'No bot is running at the moment.')
  );

  return h(
    'div',
    { class: 'stack-lg' },
    liveCard,
    card(
      'All runs',
      [
        note('info', 'Each run is recorded when it finishes. Failed and cancelled runs appear here too, but keep the previous good details on each bot page.'),
        dataTable({
          rows: all,
          pageSize: 30,
          emptyText: 'No runs have been published yet.',
          columns: [
            { label: 'Finished', render: (r) => h('span', { title: fmtDate(r.finishedAt) }, relTime(r.finishedAt)), sortValue: (r) => String(r.finishedAt), search: (r) => r.finishedAt },
            { label: 'Bot', render: (r) => h('a', { href: `#/${r.botId}` }, r.botName), sortValue: (r) => r.botName },
            { label: 'Started by', render: (r) => (r.event === 'schedule' ? 'Schedule' : r.event === 'workflow_dispatch' ? 'Manual' : r.event || '–'), search: (r) => r.event || '' },
            { label: 'Mode', render: (r) => (r.dryRun ? chip('dry run', 'info') : chip('live', 'mute')), sortValue: (r) => (r.dryRun ? 'dry' : 'live') },
            { label: 'Result', render: (r) => statusChip(r.status), sortValue: (r) => r.status, search: (r) => r.status },
            { label: 'What happened', render: (r) => headline(r.botId, r.totals, r.dryRun) || (r.error ? h('span', { class: 'muted' }, r.error) : '–'), search: (r) => headline(r.botId, r.totals, r.dryRun) + (r.error || '') },
            { label: 'Took', render: (r) => fmtDuration(r.durationSec), num: true, sortValue: (r) => r.durationSec || 0 },
            { label: 'Log', render: (r) => (r.runUrl ? link('open', r.runUrl, { class: 'ext small' }) : '–') },
          ],
        }),
      ]
    )
  );
}
