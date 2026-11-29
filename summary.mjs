// summary.mjs — lets every bot leave a small JSON "run report" for the dashboard.
// Standalone (only Node built-ins), so it works for bots that don't use core.mjs.
//
//   import { initSummary, summary } from './summary.mjs';
//   initSummary('stub');                       // once, at the top of the bot
//   summary.set({ totals: { edited: 3 } });    // any time; objects are merged one level deep
//
// When the process exits (normally or after an error) the report is written to
// site-data/<bot>.json. The workflow's "Publish dashboard" step picks it up from there.
// Nothing here can ever make a bot fail: every write is wrapped in try/catch.

import fs from 'node:fs';
import path from 'node:path';

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);

export const summary = {
  data: {},
  errors: [],
  set(obj) {
    for (const [k, v] of Object.entries(obj)) {
      this.data[k] = isPlain(v) && isPlain(this.data[k]) ? { ...this.data[k], ...v } : v;
    }
  },
};

let started = Date.now();
let installed = false;

export function initSummary(bot, base = {}) {
  started = Date.now();
  summary.data = {
    bot,
    startedAt: new Date(started).toISOString(),
    dryRun: process.env.DRY_RUN === '1',
    ...base,
  };
  if (installed) return;
  installed = true;

  // Remember the last few error messages so a crash shows up on the dashboard.
  const originalError = console.error;
  console.error = (...args) => {
    try {
      summary.errors.push(args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ').slice(0, 400));
      if (summary.errors.length > 5) summary.errors.shift();
    } catch {
      /* ignore */
    }
    originalError.apply(console, args);
  };

  process.on('exit', (code) => {
    try {
      const d = summary.data;
      const finished = Date.now();
      const out = {
        ...d,
        finishedAt: new Date(finished).toISOString(),
        durationSec: Math.round((finished - started) / 1000),
        exitCode: code,
        event: process.env.GITHUB_EVENT_NAME || null,
        runId: process.env.GITHUB_RUN_ID || null,
        runUrl:
          process.env.GITHUB_RUN_ID && process.env.GITHUB_REPOSITORY
            ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
            : null,
      };
      if (!out.status) out.status = code === 0 ? 'ok' : 'error';
      if (out.status === 'error' && !out.error) out.error = summary.errors.slice(-1)[0] || `Exited with code ${code}`;
      const dir = process.env.SUMMARY_DIR || 'site-data';
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${d.bot}.json`), JSON.stringify(out));
    } catch {
      /* never break the bot */
    }
  });
}
