// view-settings.js — token, data sources and where to change settings.
import { h, clear, fmtDate, relTime } from './util.js';
import { card, chip, note, link, settingsTable, toast } from './components.js';
import { tokenForm } from './runner.js';
import { tokenStore, getRepo, GhError } from './github.js';
import { botData } from './shared.js';

export function renderSettings(ctx) {
  const { state } = ctx;
  const meta = state.meta || {};
  const tokenHost = h('div', { class: 'stack' });

  function drawToken() {
    clear(tokenHost);
    const token = tokenStore.get();
    if (!token) {
      tokenHost.appendChild(note('info', 'No token is stored in this browser, so the Run and Cancel buttons are disabled. Everything else works without one.'));
      tokenHost.appendChild(tokenForm(ctx, () => {
        drawToken();
        ctx.rerender();
      }));
      return;
    }
    const msg = h('span', { class: 'muted small' });
    tokenHost.appendChild(
      h(
        'div',
        { class: 'stack' },
        h('div', { class: 'row wrap' }, chip('Token stored', 'ok'), h('span', { class: 'muted small' }, tokenStore.remembered() ? 'Remembered on this device.' : 'Forgotten when this tab closes.')),
        h(
          'div',
          { class: 'row wrap' },
          h(
            'button',
            {
              class: 'btn ghost',
              onclick: async () => {
                msg.textContent = 'Testing…';
                try {
                  await getRepo(state.repo, token);
                  msg.textContent = 'The token works for this repository.';
                } catch (e) {
                  msg.textContent = e instanceof GhError ? e.message : 'Test failed.';
                }
              },
            },
            'Test token'
          ),
          h(
            'button',
            {
              class: 'btn danger',
              onclick: () => {
                tokenStore.clear();
                toast('Token removed from this browser.', 'ok');
                drawToken();
                ctx.rerender();
              },
            },
            'Remove token'
          ),
          msg
        ),
        note('warn', 'Treat the token like a password. It can only start and cancel workflows in this one repository, but do not use it on a shared computer. If it ever leaks, delete it on GitHub.')
      )
    );
  }
  drawToken();

  const cfgUrl = (page) => (meta.wikiBase ? `${meta.wikiBase}wiki/${encodeURIComponent(page.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':')}?action=edit` : null);

  return h(
    'div',
    { class: 'stack-lg' },
    card('Run button access', tokenHost),
    card('Where the settings live', [
      h('p', null, 'All bot settings are changed on the wiki, so only sysops, bureaucrats and the owner can change them, and any other edit is reverted. This dashboard only shows them.'),
      h(
        'ul',
        { class: 'plain' },
        h('li', null, link('Main configuration page (stub, redirects, reports, global on/off)', cfgUrl('User:StubManager/Configurations'))),
        h('li', null, link('Grammar configuration page (mode, approved rules, ignore list, reviews)', cfgUrl('User:StubManager/Configurations/Grammar')))
      ),
    ]),
    card('Settings in effect for each bot', state.bots.map((b) => {
      const d = botData(state, b.id).latest;
      return h('div', { class: 'stack' }, h('h3', null, b.name), d && d.settings ? settingsTable(d.settings, d.settingSources) : h('div', { class: 'empty' }, 'No settings reported yet.'));
    })),
    card('About this dashboard', [
      h('dl', { class: 'facts wide' },
        h('dt', null, 'GitHub repository'), h('dd', null, state.repo ? link(state.repo, `https://github.com/${state.repo}`) : 'unknown'),
        h('dt', null, 'Wiki'), h('dd', null, meta.wikiBase ? link(meta.wikiBase, meta.wikiBase) : 'unknown'),
        h('dt', null, 'Data last published'), h('dd', null, meta.updatedAt ? `${relTime(meta.updatedAt)} (${fmtDate(meta.updatedAt)})` : 'never')
      ),
      h('p', { class: 'muted small' }, 'Data is published after every bot run. A run takes effect on the wiki immediately, but this page updates about a minute after the run finishes.'),
    ])
  );
}
