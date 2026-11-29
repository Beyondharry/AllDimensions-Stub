# StubManager dashboard

A read-only website for the bots (results, history, trends, a spot-check helper) with a **Run now** button.
Bot settings are **not** changed here. They stay on the wiki, so the trusted-editor protection still applies.

## One-time setup

1. **Add these files to the repository** and commit them (they are already in this folder):
   `dashboard/`, `tools/`, `summary.mjs`, `grammar-summary.mjs`, the updated bot files and the updated workflows.
2. **Run any bot once.** Actions → pick a bot (for example *Stub Bot*) → *Run workflow* (leave the dry run on).
   The new *Publish dashboard* step creates the `gh-pages` branch with the site and the first data.
3. **Turn on Pages.** Settings → Pages → *Build and deployment* → Source: **Deploy from a branch** →
   Branch: **gh-pages** / **(root)** → Save. After a minute the site is at
   `https://<your-user>.github.io/<repository-name>/`.
4. **(Optional) Enable the Run button.** Open the site → *Settings* → follow the token steps.
   The token is a GitHub fine-grained token with only **Actions: Read and write** on this one repository.

## Do I need to rename the repository?

No. The page works out its repository from its own address and from the data the workflows publish
(`data/meta.json`). If you rename the repository later, the address changes to
`https://<user>.github.io/<new-name>/` and the dashboard keeps working. After a rename, run any bot once so
the published data learns the new name, and create a new token if the old one was limited to the old name.

## How it works

```
bot run ──► site-data/<bot>.json ──► tools/publish-dashboard.mjs ──► gh-pages branch ──► GitHub Pages
 (every bot writes a small report at the end of its run, even when it crashes)
```

* Each bot calls `initSummary('<bot>')` (from `summary.mjs`) and adds a few numbers and lists as it works.
* The *Publish dashboard* step (last step of every workflow, runs even if the bot failed) copies the site and
  that bot's report to the `gh-pages` branch and keeps a history of the last 300 runs per bot.
* A failed, cancelled or disabled run is added to the history but does not erase the previous good details.
* `dashboard.yml` refreshes just the website when files in `dashboard/` or `tools/` change.
* All workflows share the concurrency group `stubmanager`, so two publishes never collide.

## The Run button

* It calls GitHub's API directly from your browser: `POST /repos/<repo>/actions/workflows/<file>/dispatches`.
* It starts **dry runs by default**. A live run needs a second tick-box.
* The token is kept in the browser (session storage, or local storage if you tick *Remember*). It is only ever
  sent to `api.github.com`. The page has a strict Content-Security-Policy and loads no third-party scripts.
* For the grammar bot, *which rules may edit pages* is still decided by the wiki configuration page.

## Troubleshooting

| Problem | What to check |
|---|---|
| Site shows "No data yet" | Run a bot once (step 2) and make sure Pages is set to `gh-pages` (step 3). |
| *Publish dashboard* step fails to push | Settings → Actions → General → Workflow permissions: allow read **and write**. |
| Site is a 404 | Pages must be enabled; private repositories need a paid plan for Pages. |
| Run button says "Token rejected" / "refused" | The token needs **Actions: Read and write** and access to this repository. |
| Run button says "could not start that workflow" | The workflow needs a `workflow_dispatch:` trigger (all of them have one). |
| Numbers look a minute old after a run | Data is published when the run finishes; Pages takes up to a minute to update. |
