// runner.js — the "Run now" dialog and the token form.
import { h, clear } from './util.js';
import { modal, toast, note, link } from './components.js';
import { tokenStore, getRepo, dispatch, GhError } from './github.js';

export function tokenForm(ctx, onSaved) {
  const input = h('input', { type: 'password', class: 'search', placeholder: 'github_pat_…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'GitHub token' });
  const remember = h('input', { type: 'checkbox', id: 'remember-token' });
  const msg = h('div', { class: 'muted small' });
  const save = async () => {
    const t = input.value.trim();
    if (!t) return;
    msg.textContent = 'Checking the token…';
    try {
      await getRepo(ctx.state.repo, t);
      tokenStore.set(t, remember.checked);
      toast('Token saved. The Run buttons are now active.', 'ok');
      input.value = '';
      if (onSaved) onSaved();
    } catch (e) {
      msg.textContent = e instanceof GhError ? e.message : 'Could not check the token.';
    }
  };
  return h(
    'div',
    { class: 'stack' },
    h('p', null, 'To start runs from this page, paste a GitHub fine-grained token. It stays in this browser and is only sent to ', h('code', null, 'api.github.com'), '.'),
    h('ol', { class: 'steps' }, 
      h('li', null, 'Open ', link('GitHub → Settings → Developer settings → Fine-grained tokens', 'https://github.com/settings/personal-access-tokens/new'), '.'),
      h('li', null, 'Repository access: ', h('b', null, 'Only select repositories'), ' → this repository (', h('code', null, ctx.state.repo || 'owner/repo'), ').'),
      h('li', null, 'Permissions → Repository permissions → ', h('b', null, 'Actions: Read and write'), '. Nothing else is needed.'),
      h('li', null, 'Set a short expiry (for example 90 days), generate it and paste it below.')
    ),
    h('div', { class: 'row' }, input, h('button', { class: 'btn primary', onclick: save }, 'Save token')),
    h('label', { class: 'check' }, remember, ' Remember on this device (otherwise it is forgotten when the tab closes)'),
    msg
  );
}

export function openRunDialog(ctx, bot) {
  const body = h('div', { class: 'stack' });
  const m = modal(`Run ${bot.name}`, body);

  function render() {
    clear(body);
    const token = tokenStore.get();
    body.appendChild(h('p', { class: 'muted' }, bot.desc));
    if (!ctx.state.repo) {
      body.appendChild(note('bad', 'The dashboard does not know which GitHub repository it belongs to yet. Open it from your GitHub Pages address, or wait for the next bot run to publish.'));
      return;
    }
    if (!token) {
      body.appendChild(tokenForm(ctx, render));
      return;
    }

    const dry = h('input', { type: 'checkbox', id: 'dry', checked: true });
    const confirm = h('input', { type: 'checkbox', id: 'confirm' });
    const confirmRow = h('label', { class: 'check warnbox', style: 'display:none' }, confirm, ' I understand this run can edit the live wiki.');
    const go = h('button', { class: 'btn primary' }, 'Start dry run');
    const msg = h('div', { class: 'muted small' });
    const refresh = () => {
      confirmRow.style.display = dry.checked ? 'none' : '';
      go.textContent = dry.checked ? 'Start dry run' : 'Start live run';
      go.className = dry.checked ? 'btn primary' : 'btn danger';
    };
    dry.addEventListener('change', refresh);
    go.addEventListener('click', async () => {
      if (!dry.checked && !confirm.checked) {
        msg.textContent = 'Tick the confirmation box to run live.';
        return;
      }
      go.disabled = true;
      msg.textContent = 'Starting…';
      try {
        let ref = 'main';
        try {
          ref = (await getRepo(ctx.state.repo, token)).default_branch || 'main';
        } catch {
          /* fall back to main */
        }
        const dr = bot.dryRun || { type: 'boolean' };
        const value = dr.type === 'string' ? (dry.checked ? dr.on : dr.off) : dry.checked ? 'true' : 'false';
        await dispatch(ctx.state.repo, bot.workflow, ref, { dry_run: value }, token);
        toast(`${bot.name} started${dry.checked ? ' as a dry run' : ' (live)'}. This page will show progress.`, 'ok');
        m.close();
        ctx.watch(bot.id);
      } catch (e) {
        go.disabled = false;
        msg.textContent = e instanceof GhError ? e.message : 'Something went wrong starting the run.';
      }
    });
    body.appendChild(
      h(
        'div',
        { class: 'stack' },
        h('label', { class: 'check' }, dry, ' Dry run (recommended): reads the wiki and writes the results to this dashboard, but changes nothing.'),
        confirmRow,
        bot.id === 'grammar' ? note('info', 'Which grammar rules may edit pages is set on the wiki configuration page (mode and approved rules), not here.') : null,
        h('div', { class: 'row' }, go, h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Cancel')),
        msg
      )
    );
    refresh();
  }
  render();
}
