#!/usr/bin/env node
// publish-dashboard.mjs — publishes the dashboard site and a bot's latest run report to the
// `gh-pages` branch (GitHub Pages serves that branch).
//
//   node tools/publish-dashboard.mjs [botId]
//
// With a botId it also records that bot's run (site-data/<botId>.json); without one it only
// refreshes the site files. Environment (all optional outside GitHub Actions):
//   GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL, GITHUB_EVENT_NAME   (set by Actions)
//   JOB_STATUS   success | failure | cancelled   (pass ${{ job.status }})
//   WIKI_API     used to work out the wiki address for links
//   SUMMARY_DIR  where bots left their reports (default site-data)
//   PAGES_BRANCH branch to publish to (default gh-pages)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const botId = process.argv[2] || null;
const BRANCH = process.env.PAGES_BRANCH || 'gh-pages';
const SUMMARY_DIR = process.env.SUMMARY_DIR || 'site-data';
const WT = '.dashboard-pages';
const HISTORY_MAX = 300;
const DETAIL_STATUSES = ['ok', 'warning'];

const git = (args, opts = {}) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};

function wikiBaseFromApi(api) {
  if (!api) return '';
  const m = /^(https?:\/\/[^?#]*?\/)api\.php/i.exec(api.trim());
  return m ? m[1] : '';
}

function scheduleOf(workflowFile) {
  try {
    const text = fs.readFileSync(path.join('.github', 'workflows', workflowFile), 'utf8');
    return [...text.matchAll(/cron:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  } catch {
    return [];
  }
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function prepareWorktree() {
  fs.rmSync(WT, { recursive: true, force: true });
  try {
    git(['worktree', 'prune']);
  } catch {
    /* ignore */
  }
  let exists = true;
  try {
    git(['fetch', '--no-tags', '--depth=1', 'origin', BRANCH]);
  } catch {
    exists = false;
  }
  if (exists) {
    git(['worktree', 'add', '-f', '-B', BRANCH, WT, 'FETCH_HEAD']);
  } else {
    console.log(`Branch ${BRANCH} does not exist yet; creating it.`);
    git(['worktree', 'add', '--detach', '-f', WT]);
    git(['checkout', '--orphan', BRANCH], { cwd: WT });
    try {
      git(['rm', '-rf', '--quiet', '.'], { cwd: WT });
    } catch {
      /* already empty */
    }
  }
}

// Builds the run record for this bot (from the bot's own report, or a fallback if it never wrote one).
function loadRun() {
  const file = path.join(SUMMARY_DIR, `${botId}.json`);
  const jobStatus = process.env.JOB_STATUS || '';
  const now = new Date().toISOString();
  const repo = process.env.GITHUB_REPOSITORY;
  const runUrl =
    process.env.GITHUB_RUN_ID && repo ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;
  let run = readJson(file, null);
  const mine = run && (!process.env.GITHUB_RUN_ID || String(run.runId) === String(process.env.GITHUB_RUN_ID) || run.runId === null);
  if (!run || !mine) {
    run = {
      bot: botId,
      status: jobStatus === 'cancelled' ? 'cancelled' : 'error',
      error: jobStatus === 'cancelled' ? 'The run was cancelled before it finished.' : 'The bot did not write a run report. It may have crashed on startup. Open the log for details.',
      startedAt: now,
      finishedAt: now,
      durationSec: 0,
      dryRun: false,
      event: process.env.GITHUB_EVENT_NAME || null,
      runId: process.env.GITHUB_RUN_ID || null,
      runUrl,
      totals: {},
    };
  } else if (jobStatus === 'cancelled' && run.status === 'ok') {
    run.status = 'cancelled';
  }
  return run;
}

function applyFiles() {
  const repo = process.env.GITHUB_REPOSITORY || '';
  const manifest = readJson(path.join('dashboard', 'bots.json'), { bots: [] });

  // 1. static site: replace everything except data/ and git internals
  for (const name of fs.readdirSync(WT)) {
    if (name === '.git' || name === 'data') continue;
    fs.rmSync(path.join(WT, name), { recursive: true, force: true });
  }
  copyDir('dashboard', WT);
  fs.writeFileSync(path.join(WT, '.nojekyll'), '');

  // 2. meta
  const meta = {
    repo,
    serverUrl: process.env.GITHUB_SERVER_URL || 'https://github.com',
    wikiBase: wikiBaseFromApi(process.env.WIKI_API) || readJson(path.join(WT, 'data', 'meta.json'), {}).wikiBase || '',
    updatedAt: new Date().toISOString(),
    bots: manifest.bots.map((b) => ({ ...b, schedule: scheduleOf(b.workflow) })),
  };
  writeJson(path.join(WT, 'data', 'meta.json'), meta);

  // 3. this bot's run
  if (!botId) return;
  const run = loadRun();
  const dir = path.join(WT, 'data', botId);
  const historyFile = path.join(dir, 'history.json');
  const history = readJson(historyFile, []).filter((r) => !(run.runId && String(r.runId) === String(run.runId)));
  history.unshift({
    status: run.status,
    error: run.error || null,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    durationSec: run.durationSec,
    mode: run.mode || null,
    dryRun: !!run.dryRun,
    event: run.event || null,
    runId: run.runId || null,
    runUrl: run.runUrl || null,
    totals: run.totals || {},
  });
  writeJson(historyFile, history.slice(0, HISTORY_MAX));

  // Failed / cancelled / disabled runs are recorded in the history but do not wipe the last good details.
  const latestFile = path.join(dir, 'latest.json');
  if (DETAIL_STATUSES.includes(run.status) || !fs.existsSync(latestFile)) writeJson(latestFile, run);
  if (!run.dryRun && DETAIL_STATUSES.includes(run.status)) writeJson(path.join(dir, 'latest-live.json'), run);
}

function commitAndPush(message) {
  git(['add', '-A'], { cwd: WT });
  if (!git(['status', '--porcelain'], { cwd: WT }).trim()) return false;
  git(['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '--quiet', '-m', message], { cwd: WT });
  git(['push', 'origin', `HEAD:${BRANCH}`], { cwd: WT });
  return true;
}

function main() {
  if (!fs.existsSync('dashboard')) {
    console.error('No dashboard/ folder found. Run this from the repository root.');
    process.exit(1);
  }
  const message = `Dashboard${botId ? `: ${botId}` : ''}${process.env.GITHUB_RUN_ID ? ` (run ${process.env.GITHUB_RUN_ID})` : ''} [skip ci]`;
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      prepareWorktree();
      applyFiles();
      const pushed = commitAndPush(message);
      console.log(pushed ? `Published to ${BRANCH}.` : 'Nothing changed; nothing to publish.');
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      console.warn(`Publish attempt ${attempt} failed: ${String(err.stderr || err.message).trim().split('\n').slice(-2).join(' | ')}`);
    } finally {
      try {
        git(['worktree', 'remove', '--force', WT]);
      } catch {
        fs.rmSync(WT, { recursive: true, force: true });
      }
    }
  }
  if (lastError) {
    // Publishing the dashboard must never make a bot run look failed.
    console.warn('Could not publish the dashboard after 3 attempts. The bot run itself is unaffected.');
  }
}

main();
