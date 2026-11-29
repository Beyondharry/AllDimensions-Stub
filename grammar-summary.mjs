// grammar-summary.mjs — turns a finished Grammar-bot run into the compact JSON the dashboard shows.

import { RULES } from './grammar-rules.mjs';
import { seededSample } from './grammar-reports.mjs';

const CAP_FINDINGS = 100;   // browsable findings per rule
const CAP_WORST = 100;
const CAP_WORDS = 60;
const CAP_PLANNED = 200;

const ctxOf = (f) => ({ before: f.ctx.before, found: f.ctx.found, replacement: f.ctx.replacement, after: f.ctx.after });

export function grammarSummary(run) {
  const settings = { ...run.cfg };
  const rules = RULES.map((rule, i) => {
    const st = run.ruleStats[rule.id];
    const rows = run.ruleRows[rule.id] || [];
    const isFreq = rule.id === 'rare_word_suggestion';
    const sampleRows = seededSample(rows, run.cfg.report_sample_size, run.seed + rule.version * 7919 + i);
    const toItem = (r) =>
      isFreq
        ? { word: r.word, count: r.count, suggestion: r.suggestion, suggestionCount: r.suggestionCount, pages: [...new Set(r.occurrences.map((o) => o.title))].slice(0, 3) }
        : { title: r.title, ctx: ctxOf(r.finding) };
    return {
      id: rule.id,
      title: rule.title,
      version: rule.version,
      confidence: rule.confidence,
      autofixable: rule.autofixable,
      summary: rule.summary,
      explain: rule.explain,
      count: st.count,
      pages: st.pages,
      status: { key: st.status.key, label: st.status.label, detail: st.status.detail },
      review: st.review ? { reviewed: st.review.reviewed, incorrect: st.review.incorrect, stale: !!st.review.stale } : null,
      sample: sampleRows.map(toItem),
      findings: rows.slice(0, CAP_FINDINGS).map(toItem),
    };
  });

  const fixes = (list) =>
    list.slice(0, CAP_PLANNED).map((p) => ({
      title: p.title,
      count: p.fixes.length,
      rules: [...new Set(p.fixes.map((f) => f.rule))],
      examples: p.fixes.slice(0, 3).map((f) => ({ rule: f.rule, ctx: ctxOf(f) })),
    }));

  return {
    mode: run.mode,
    base: run.base,
    configPage: run.configPage,
    settings,
    settingSources: run.sources,
    approval: run.approval || null,
    totals: {
      articles: run.totals.articles,
      scanned: run.totals.scanned,
      words: run.totals.words,
      findings: run.totals.findings,
      pagesWithFindings: run.totals.pagesWithFindings,
      planned: run.planned.length,
      edited: run.applied.length,
      leftForHuman: run.plannedSkipped.length,
    },
    skippedCounts: run.skippedCounts,
    stoppedEarly: !!run.stoppedEarly,
    rules,
    worstPages: run.worstPages.slice(0, CAP_WORST).map((p) => ({ title: p.title, total: p.total, words: p.words, counts: p.counts })),
    topWords: run.topWords.slice(0, CAP_WORDS),
    planned: fixes(run.planned),
    plannedSkipped: run.plannedSkipped.slice(0, 300),
    applied: run.applied.slice(0, CAP_PLANNED).map((a) => ({
      title: a.title,
      newRevid: a.newRevid || null,
      count: a.fixes.length,
      rules: [...new Set(a.fixes.map((f) => f.rule))],
      examples: a.fixes.slice(0, 3).map((f) => ({ rule: f.rule, ctx: ctxOf(f) })),
    })),
  };
}
