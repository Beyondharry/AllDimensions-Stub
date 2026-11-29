// view-grammar.js — Grammar bot page: rules, spot-check helper, findings, pages, fixes.
import { h, append, clear, fmtNum, fmtDate, relTime, copyText, reviewLine } from './util.js';
import { card, chip, statusChip, kpi, kpiRow, note, link, dataTable, settingsTable, empty, toast, wikiLink, wikiEditLink } from './components.js';
import { lineChart } from './charts.js';
import { botData, trend } from './shared.js';

const CONF = { high: ['High', 'ok'], medium: ['Medium', 'warn'], low: ['Low', 'bad'] };
const STATUS_CLS = { off: 'mute', report: 'info', never: 'bad', blocked: 'warn', auto: 'ok', preview: 'ok', approved_wait: 'ok' };

// ---------- how a finding is shown ----------
function ctxView(c, which) {
  const mid = which === 'after' ? c.replacement : c.found;
  return h(
    'span',
    { class: 'ctx' },
    c.before,
    which === 'after' && !c.replacement ? h('mark', { class: 'removed' }, '(removed)') : h('mark', null, mid || ' '),
    c.after
  );
}

// ---------- spot-check storage (per rule + version, kept in this browser) ----------
const keyOf = (rule) => `stubmanager.spot.${rule.id}@${rule.version}`;
function loadSpot(rule) {
  try {
    return JSON.parse(localStorage.getItem(keyOf(rule)) || '{}');
  } catch {
    return {};
  }
}
function saveSpot(rule, data) {
  try {
    localStorage.setItem(keyOf(rule), JSON.stringify(data));
  } catch {
    /* storage blocked */
  }
}
const sig = (item) => `${item.title}|${item.ctx.found}|${item.ctx.replacement}|${item.ctx.before.slice(-24)}`;
export const spotTotals = (spot) => {
  const v = Object.values(spot);
  return { checked: v.length, wrong: v.filter((x) => x === 'bad').length };
};

function spotHelper(ctx, data, rule) {
  const box = h('div', { class: 'stack' });
  const need = (data.settings && data.settings.autofix_min_reviewed) || 50;
  const minP = (data.settings && data.settings.autofix_min_precision) || 98;
  const recorded = rule.review && !rule.review.stale ? rule.review : { reviewed: 0, incorrect: 0 };

  function draw() {
    clear(box);
    if (!rule.autofixable) {
      box.appendChild(note('info', 'This rule only makes suggestions and can never edit pages, so it does not need spot-checks.'));
      return;
    }
    const spot = loadSpot(rule);
    const mine = spotTotals(spot);
    const totalChecked = recorded.reviewed + mine.checked;
    const totalWrong = recorded.incorrect + mine.wrong;
    const acc = totalChecked ? (100 * (totalChecked - totalWrong)) / totalChecked : null;
    const ready = totalChecked >= need && acc !== null && acc >= minP;

    box.appendChild(
      kpiRow(
        kpi('Recorded on the wiki', `${recorded.reviewed} / ${recorded.incorrect} wrong`, rule.review && rule.review.stale ? 'outdated, ignored' : null),
        kpi('Checked here', `${mine.checked} / ${mine.wrong} wrong`),
        kpi('Needed', `${need} checked, ${minP}% correct`),
        kpi('Accuracy so far', acc === null ? '–' : `${acc.toFixed(1)}%`, ready ? 'Ready to approve' : 'Not there yet', ready ? 'ok' : '')
      )
    );

    const line = reviewLine(rule.id, rule.version, totalChecked, totalWrong);
    box.appendChild(
      h(
        'div',
        { class: 'copybox' },
        h('div', { class: 'muted small' }, 'Paste this line into the ', h('b', null, 'reviews'), ' box on the Grammar configuration page (replace the old line for this rule):'),
        h('code', { class: 'mono big' }, line),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn primary', onclick: async () => toast((await copyText(line)) ? 'Copied.' : 'Copy failed: select the text and copy it manually.', 'ok') }, 'Copy line'),
          h(
            'button',
            {
              class: 'btn ghost',
              onclick: () => {
                if (confirm('Clear the checks stored in this browser? Do this only after you have saved the line on the wiki.')) {
                  saveSpot(rule, {});
                  draw();
                }
              },
            },
            'I saved it on the wiki: clear my checks'
          )
        )
      )
    );

    if (!rule.sample.length) {
      box.appendChild(empty('There are no findings to check for this rule yet.'));
      return;
    }
    box.appendChild(h('p', { class: 'muted small' }, 'Open the page if you need more context. Judge only whether the suggested change is right. Your answers are remembered in this browser, and new samples appear each day.'));
    const list = h('div', { class: 'spot-list' });
    rule.sample.forEach((item) => {
      const s = sig(item);
      const state = spot[s];
      const set = (v) => {
        const cur = loadSpot(rule);
        if (cur[s] === v) delete cur[s];
        else cur[s] = v;
        saveSpot(rule, cur);
        draw();
      };
      list.appendChild(
        h(
          'div',
          { class: `spot ${state || ''}` },
          h('div', { class: 'spot-head' }, wikiLink(ctx.state.meta, item.title), ' ', wikiEditLink(ctx.state.meta, item.title)),
          h('div', { class: 'spot-cols' }, h('div', null, h('div', { class: 'label' }, 'As written'), ctxView(item.ctx, 'before')), h('div', null, h('div', { class: 'label' }, 'Would become'), ctxView(item.ctx, 'after'))),
          h(
            'div',
            { class: 'row' },
            h('button', { class: `btn ${state === 'ok' ? 'ok' : 'ghost'}`, onclick: () => set('ok') }, '✔ Correct'),
            h('button', { class: `btn ${state === 'bad' ? 'danger' : 'ghost'}`, onclick: () => set('bad') }, '✘ Wrong')
          )
        )
      );
    });
    box.appendChild(list);
  }
  draw();
  return box;
}

function findingsTable(ctx, rule) {
  if (rule.id === 'rare_word_suggestion') {
    return dataTable({
      rows: rule.findings,
      emptyText: 'No suggestions.',
      columns: [
        { label: 'Rare word', render: (r) => h('code', null, r.word), sortValue: (r) => r.word },
        { label: 'Times seen', render: (r) => r.count, num: true, sortValue: (r) => r.count },
        { label: 'Looks like', render: (r) => h('code', null, r.suggestion), sortValue: (r) => r.suggestion },
        { label: 'That word seen', render: (r) => fmtNum(r.suggestionCount), num: true, sortValue: (r) => r.suggestionCount },
        { label: 'Pages', render: (r) => h('span', null, r.pages.map((p, i) => [i ? ', ' : '', wikiLink(ctx.state.meta, p)])), search: (r) => r.pages.join(' ') },
      ],
    });
  }
  return dataTable({
    rows: rule.findings,
    emptyText: 'No findings for this rule.',
    columns: [
      { label: 'Page', render: (r) => [wikiLink(ctx.state.meta, r.title), ' ', wikiEditLink(ctx.state.meta, r.title)], sortValue: (r) => r.title },
      { label: 'As written', render: (r) => ctxView(r.ctx, 'before'), search: (r) => r.ctx.before + r.ctx.found + r.ctx.after },
      { label: 'Would become', render: (r) => ctxView(r.ctx, 'after') },
    ],
  });
}

export function renderGrammar(ctx) {
  const { state } = ctx;
  const bot = state.bots.find((b) => b.id === 'grammar');
  const d = botData(state, 'grammar');
  const data = d.latest;
  if (!data) return card('Grammar', empty('No grammar run has been published yet. Use "Run now" on the overview to start a dry run.'));

  const meta = state.meta;
  const ruleTitle = Object.fromEntries(data.rules.map((r) => [r.id, r.title]));
  const t = data.totals;
  const sel = { id: (data.rules.find((r) => r.autofixable && r.count > 0) || data.rules[0]).id };
  const detailHost = h('div', { class: 'stack' });

  function showRule(id) {
    sel.id = id;
    const rule = data.rules.find((r) => r.id === id);
    clear(detailHost);
    append(detailHost, [
      h('div', { class: 'row wrap' }, h('h3', null, rule.title), chip(`${CONF[rule.confidence][0]} confidence`, CONF[rule.confidence][1]), chip(rule.status.label, STATUS_CLS[rule.status.key] || 'mute'), chip(`rule version ${rule.version}`, 'mute')),
      h('p', null, rule.explain.replace(/''/g, '')),
      h('p', { class: 'muted' }, rule.status.detail),
      h('h4', null, 'Spot-check helper'),
      spotHelper(ctx, data, rule),
      h('h4', null, `Findings (${fmtNum(rule.count)} in total, showing up to ${fmtNum(rule.findings.length)})`),
      findingsTable(ctx, rule),
    ]);
  }

  const ruleRows = dataTable({
    search: false,
    pageSize: 20,
    rows: data.rules,
    columns: [
      { label: 'Rule', render: (r) => h('div', null, h('b', null, r.title), h('div', { class: 'muted small' }, r.summary)), sortValue: (r) => r.title },
      { label: 'Confidence', render: (r) => chip(CONF[r.confidence][0], CONF[r.confidence][1]), sortValue: (r) => ['low', 'medium', 'high'].indexOf(r.confidence) },
      { label: 'Findings', render: (r) => fmtNum(r.count), num: true, sortValue: (r) => r.count },
      { label: 'Pages', render: (r) => fmtNum(r.pages), num: true, sortValue: (r) => r.pages },
      { label: 'Status', render: (r) => chip(r.status.label, STATUS_CLS[r.status.key] || 'mute', r.status.detail), sortValue: (r) => r.status.label },
      {
        label: 'Spot-checks',
        render: (r) => {
          if (!r.autofixable) return h('span', { class: 'muted' }, 'n/a');
          const rec = r.review && !r.review.stale ? r.review.reviewed : 0;
          const mine = spotTotals(loadSpot(r)).checked;
          return `${rec + mine} / ${data.settings.autofix_min_reviewed}`;
        },
        num: true,
      },
      { label: '', render: (r) => h('button', { class: 'btn ghost', onclick: () => { showRule(r.id); document.getElementById('rule-detail') && document.getElementById('rule-detail').scrollIntoView({ behavior: 'smooth' }); } }, 'Review →') },
    ],
  });

  const flagged = data.topWords || [];
  const approved = data.approval;

  const page = h(
    'div',
    { class: 'stack-lg' },
    card(
      'Grammar bot',
      [
        h(
          'div',
          { class: 'row wrap' },
          chip(`mode: ${data.mode}`, data.mode === 'apply' ? 'warn' : 'info'),
          chip(`last run ${relTime(d.history[0] && d.history[0].finishedAt)}`, 'mute'),
          d.history[0] && d.history[0].dryRun ? chip('last run was a dry run', 'info') : null,
          data.stoppedEarly ? chip('stopped early', 'warn') : null
        ),
        kpiRow(kpi('Pages checked', t.scanned, `of ${fmtNum(t.articles)}`), kpi('Words analysed', t.words), kpi('Findings', t.findings, `${fmtNum(t.pagesWithFindings)} pages`), kpi('Planned fixes', t.planned), kpi('Pages fixed', t.edited), kpi('Left for a human', t.leftForHuman)),
        h(
          'div',
          { class: 'row wrap' },
          link('Edit settings on the wiki', meta && data.configPage ? (meta.wikiBase ? `${meta.wikiBase}wiki/${encodeURIComponent(data.configPage.replace(/ /g, '_'))}?action=edit` : null) : null, { class: 'btn ghost' }),
          link('Open the full wiki report', meta && data.base && meta.wikiBase ? `${meta.wikiBase}wiki/${encodeURIComponent(data.base.replace(/ /g, '_'))}` : null, { class: 'btn ghost' }),
          approved ? h('span', { class: 'muted small' }, 'Config last saved by ', h('b', null, approved.user), ' (revision ', String(approved.revid), ')') : null
        ),
        note('info', 'Settings and approvals are changed on the wiki, so the trusted-editor protection still applies. This page only shows results and helps you prepare the text to paste.'),
      ],
      { id: 'summary' }
    ),
    card('Rules', [h('p', { class: 'muted small' }, 'Pick a rule to read its explanation, spot-check its sample and browse its findings.'), ruleRows]),
    card('Review a rule', detailHost, { id: 'rule-detail' }),
    card('Findings over time', (() => {
      const pts = trend(d.history, (x) => x.findings);
      return pts.length > 1 ? lineChart(pts, { label: 'Findings per run' }) : empty('The trend appears after a few live runs.');
    })()),
    card(
      'Worst pages',
      dataTable({
        rows: data.worstPages,
        emptyText: 'No problems found.',
        defaultSort: { index: 1, dir: 'desc' },
        columns: [
          { label: 'Page', render: (r) => [wikiLink(meta, r.title), ' ', wikiEditLink(meta, r.title)], sortValue: (r) => r.title },
          { label: 'Findings', render: (r) => r.total, num: true, sortValue: (r) => r.total },
          { label: 'Words', render: (r) => fmtNum(r.words), num: true, sortValue: (r) => r.words },
          { label: 'Per 1,000 words', render: (r) => ((r.total * 1000) / Math.max(1, r.words)).toFixed(1), num: true, sortValue: (r) => (r.total * 1000) / Math.max(1, r.words) },
          { label: 'Mostly', render: (r) => Object.entries(r.counts || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${ruleTitle[k] || k} ×${v}`).join(', '), search: (r) => Object.keys(r.counts || {}).join(' ') },
        ],
      })
    ),
    card(
      'Words flagged most often',
      [
        h('p', { class: 'muted small' }, 'If a flagged word is really a name or deliberate spelling, add it to the ignore list on the wiki configuration page.'),
        dataTable({
          rows: flagged,
          emptyText: 'Nothing flagged yet.',
          columns: [
            { label: 'Word', render: (r) => h('code', null, r.word), sortValue: (r) => r.word },
            { label: 'Rule', render: (r) => r.ruleTitle, sortValue: (r) => r.ruleTitle },
            { label: 'Times', render: (r) => r.count, num: true, sortValue: (r) => r.count },
            { label: 'On pages', render: (r) => r.pages, num: true, sortValue: (r) => r.pages },
            { label: 'Suggested', render: (r) => (r.suggestion ? h('code', null, r.suggestion) : '–') },
          ],
        }),
      ]
    ),
    card(
      d.history[0] && d.history[0].dryRun || data.mode !== 'apply' ? 'Planned fixes' : 'Fixes in the last run',
      [
        data.mode === 'report' ? note('info', 'Mode is "report", so no fixes are planned. Switch the wiki setting to "preview" to see what approved rules would change.') : null,
        data.mode === 'apply' && data.applied.length
          ? [
              h('h4', null, 'Edited'),
              dataTable({
                rows: data.applied,
                columns: [
                  { label: 'Page', render: (r) => wikiLink(meta, r.title), sortValue: (r) => r.title },
                  { label: 'Fixes', render: (r) => r.count, num: true, sortValue: (r) => r.count },
                  { label: 'Rules', render: (r) => r.rules.map((id) => ruleTitle[id] || id).join(', ') },
                  { label: 'Change', render: (r) => (r.newRevid && meta && meta.wikiBase ? link('diff', `${meta.wikiBase}wiki/Special:Diff/${r.newRevid}`, { class: 'ext small' }) : '–') },
                ],
              }),
            ]
          : null,
        h('h4', null, 'Planned'),
        dataTable({
          rows: data.planned,
          emptyText: 'No fixes planned.',
          columns: [
            { label: 'Page', render: (r) => wikiLink(meta, r.title), sortValue: (r) => r.title },
            { label: 'Fixes', render: (r) => r.count, num: true, sortValue: (r) => r.count },
            { label: 'Example', render: (r) => (r.examples[0] ? [ctxView(r.examples[0].ctx, 'before'), ' → ', ctxView(r.examples[0].ctx, 'after')] : '–') },
          ],
        }),
        h('h4', null, 'Left for a human'),
        dataTable({
          rows: data.plannedSkipped,
          emptyText: 'None.',
          columns: [
            { label: 'Page', render: (r) => wikiLink(meta, r.title), sortValue: (r) => r.title },
            { label: 'Why', render: (r) => r.reason, sortValue: (r) => r.reason },
          ],
        }),
      ]
    ),
    card('Settings in effect', [h('p', { class: 'muted small' }, 'Read only. Change them on the wiki.'), settingsTable(data.settings, data.settingSources)])
  );
  showRule(sel.id);
  return page;
}
