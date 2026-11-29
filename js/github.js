// github.js — talks to the GitHub REST API straight from the browser.
// The token never leaves the browser except in requests to api.github.com.

const API = 'https://api.github.com';
const KEY = 'stubmanager.dashboard.token';

export const tokenStore = {
  get() {
    try {
      return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || '';
    } catch {
      return '';
    }
  },
  remembered() {
    try {
      return !!localStorage.getItem(KEY);
    } catch {
      return false;
    }
  },
  set(token, remember) {
    this.clear();
    try {
      (remember ? localStorage : sessionStorage).setItem(KEY, token);
    } catch {
      /* storage blocked: token only lives until reload */
    }
  },
  clear() {
    try {
      sessionStorage.removeItem(KEY);
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};

export class GhError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function friendly(status, body, what) {
  const detail = body && body.message ? ` (${body.message})` : '';
  if (status === 401) return `GitHub rejected the token${detail}. It may be wrong or expired.`;
  if (status === 403) return `GitHub refused ${what}${detail}. The token needs "Actions: Read and write" on this repository, or the rate limit was hit.`;
  if (status === 404) return `Not found${detail}. Check that the token can access this repository and the workflow file exists.`;
  if (status === 422) return `GitHub could not start that workflow${detail}. It needs a workflow_dispatch trigger.`;
  return `GitHub returned ${status}${detail}.`;
}

async function gh(path, { method = 'GET', body, token, what = 'the request' } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new GhError(0, 'Could not reach GitHub. Check your internet connection.');
  }
  let json = null;
  if (res.status !== 204) {
    try {
      json = await res.json();
    } catch {
      json = null;
    }
  }
  if (!res.ok) throw new GhError(res.status, friendly(res.status, json, what));
  return json;
}

export const getRepo = (repo, token) => gh(`/repos/${repo}`, { token, what: 'reading the repository' });

export async function listRuns(repo, workflow, token, perPage = 5) {
  const j = await gh(`/repos/${repo}/actions/workflows/${workflow}/runs?per_page=${perPage}`, { token, what: 'listing runs' });
  return (j && j.workflow_runs) || [];
}

export async function dispatch(repo, workflow, ref, inputs, token) {
  await gh(`/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: 'POST',
    body: { ref, inputs },
    token,
    what: 'starting the run',
  });
}

export async function cancelRun(repo, runId, token) {
  await gh(`/repos/${repo}/actions/runs/${runId}/cancel`, { method: 'POST', token, what: 'cancelling the run' });
}

// Normalise GitHub's run object to what the UI needs.
export function simplifyRun(r) {
  const status = r.status === 'completed' ? (r.conclusion === 'success' ? 'ok' : r.conclusion === 'cancelled' ? 'cancelled' : 'error') : r.status === 'in_progress' ? 'running' : 'queued';
  return {
    id: r.id,
    status,
    event: r.event,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    url: r.html_url,
    live: r.status !== 'completed',
  };
}
