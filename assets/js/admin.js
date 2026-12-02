(() => {
  'use strict';
  const { api, el, t, lang } = window.Wimo;
  const $ = id => document.getElementById(id);
  const form = $('key-form');
  const settings = $('settings-form');
  const search = $('search-form');
  const endSessions = $('end-sessions');
  const revokeApi = $('revoke-api');
  const remove = $('remove-key');
  const flags = ['suspended', 'published', 'allow_public', 'allow_api', 'allow_team', 'allow_gemini'];
  const number = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  let selected = null, ready = false, busy = true;

  function feedback(text, error = false) {
    const node = $('feedback');
    node.className = `feedback ${error ? 'failure' : 'success'}`;
    node.textContent = text;
    node.hidden = !text;
  }
  function errorMessage(error) {
    if (error.status === 401) location.replace('/account#login');
    else feedback(error.message, true);
  }
  function renderSelection() {
    $('workspace-detail').hidden = !selected;
    $('choose-workspace').hidden = Boolean(selected);
    search.querySelector('button').disabled = busy;
    $('workspace-list').querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.slug === selected?.slug));
      button.disabled = busy;
    });
    if (!selected) return;
    $('workspace-name').textContent = selected.name;
    $('workspace-info').textContent = `${selected.email} · ${selected.slug}`;
    $('key-status').textContent = t(selected.has_google_key ? 'admin.configured' : 'admin.notConfigured');
    $('key-status').classList.toggle('live', Boolean(selected.has_google_key));
    $('vault-warning').hidden = ready;
    $('suspend-option').hidden = selected.is_admin;
    endSessions.disabled = busy || selected.is_admin;
    revokeApi.disabled = busy || !selected.has_api_key;
    remove.hidden = !selected.has_google_key;
    remove.disabled = busy;
    form.querySelector('[type="submit"]').disabled = !ready || busy;
    form.elements.key.disabled = !ready || busy;
    for (const control of settings.elements) control.disabled = busy;
  }
  function fillSettings() {
    if (!selected) return;
    settings.elements.plan.value = selected.plan;
    settings.elements.expires_on.value = selected.expires_on;
    for (const key of flags) settings.elements[key].checked = selected[key];
  }
  async function loadHistory() {
    const slug = selected?.slug;
    const list = $('admin-history');
    list.replaceChildren();
    if (!slug) return;
    const { events } = await api(`/api/admin/workspaces/${slug}/history`);
    if (selected?.slug !== slug) return;
    list.replaceChildren(...events.map(event => {
      const item = el('li');
      const meta = el('small', 'muted', `${date.format(new Date(event.created * 1000))} · ${event.actor}`);
      meta.dir = 'auto';
      item.append(el('b', '', t(`admin.event.${event.action}`)), meta);
      return item;
    }));
    if (!events.length) list.append(el('li', 'muted', t('admin.noHistory')));
  }
  function renderMetrics(totals) {
    $('admin-metrics').replaceChildren(...['total', 'active', 'soon', 'expired', 'suspended'].map(key => {
      const metric = el('article', 'card metric');
      metric.append(el('small', '', t(`admin.state.${key}`)), el('strong', '', number.format(totals[key])));
      return metric;
    }));
  }
  async function load() {
    const query = new URLSearchParams({ q: search.elements.query.value.trim(), status: search.elements.status.value });
    const result = await api(`/api/admin/workspaces?${query}`);
    ready = result.vault_ready;
    selected = result.workspaces.find(item => item.slug === selected?.slug) || null;
    renderMetrics(result.totals);
    $('workspace-list').replaceChildren(...result.workspaces.map(item => {
      const button = el('button', 'ticket-row');
      button.type = 'button'; button.dataset.slug = item.slug;
      const info = el('span', 'ticket-summary');
      const end = item.expires_on || t('admin.noExpiry');
      info.append(el('b', '', item.name), el('small', '', item.email), el('small', '', `${t(`admin.plan.${item.plan}`)} · ${end}`));
      const state = item.suspended ? 'suspended' : item.expired ? 'expired' : 'active';
      button.append(info, el('span', state === 'active' ? 'badge live' : 'badge status-working', t(`admin.state.${state}`)));
      button.addEventListener('click', () => {
        if (busy || selected?.slug === item.slug) return;
        form.reset();
        $('key-section').open = false;
        selected = item;
        fillSettings();
        feedback('');
        renderSelection();
        loadHistory().catch(errorMessage);
      });
      return button;
    }));
    $('list-status').textContent = t(!result.workspaces.length ? 'admin.empty' : result.truncated ? 'admin.limit' : 'admin.list');
    fillSettings();
    renderSelection();
  }
  async function run(task) {
    if (busy) return;
    busy = true;
    renderSelection();
    try { await task(); } catch (error) { errorMessage(error); }
    finally { busy = false; renderSelection(); }
  }
  async function update(action, method, data, message) {
    const slug = selected?.slug;
    if (!slug) return;
    await run(async () => {
      feedback('');
      await api(`/api/admin/workspaces/${slug}/${action}`, method, data);
      feedback(t(message));
      await load();
      await loadHistory();
    });
  }
  search.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => { feedback(''); await load(); await loadHistory(); });
  });
  settings.addEventListener('submit', event => {
    event.preventDefault();
    if (!selected || busy) return;
    const data = { plan: settings.elements.plan.value, expires_on: settings.elements.expires_on.value };
    for (const key of flags) data[key] = settings.elements[key].checked;
    if (data.suspended && !selected.suspended && !confirm(t('admin.confirmSuspend', { name: selected.name }))) return;
    update('settings', 'PATCH', data, 'admin.settingsSaved');
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!ready || busy) return;
    const key = form.elements.key.value.trim();
    form.elements.key.value = '';
    update('google-key', 'PATCH', { key }, 'admin.saved');
  });
  for (const [button, action, method, confirmKey, doneKey] of [
    [remove, 'google-key', 'DELETE', 'admin.confirm', 'admin.removed'],
    [endSessions, 'sessions', 'POST', 'admin.confirmSessions', 'admin.sessionsDone'],
    [revokeApi, 'api-key', 'POST', 'admin.confirmApi', 'admin.apiDone'],
  ]) button.addEventListener('click', () => {
    if (selected && !busy && confirm(t(confirmKey, { name: selected.name }))) update(action, method, {}, doneKey);
  });
  renderSelection();
  load().catch(errorMessage).finally(() => { busy = false; renderSelection(); });
})();
