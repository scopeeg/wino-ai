(() => {
  'use strict';
  const { api, icon, el, sectors, statuses, setBrand, t, lang } = window.Wimo;
  const $ = id => document.getElementById(id);
  const fmt = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const shortDate = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
  const tabLabels = {
    overview: t('dash.overview'), inbox: t('dash.inbox'), analytics: t('dash.analytics'),
    assistant: t('dash.assistant'), integrations: t('dash.integrations'),
    team: t('dash.team'), settings: t('dash.settings'),
  };
  const ownerTabs = new Set(['assistant', 'integrations', 'team', 'settings']);
  const dialog = $('ticket-dialog');
  let workspace, tickets = [], ticketId = null, ticket = null, team = [], teamOwner = null;
  let toastTimer, activeTab, refreshId = 0;
  let analyticsDays = 30, analyticsRequest = 0;
  const put = (id, text) => { $(id).textContent = text; };
  const glyph = (name, className) => icon(el('span', className), name);
  const number = value => fmt.format(value || 0);
  const formValues = form => Object.fromEntries(new FormData(form));
  const owner = () => workspace && workspace.role === 'owner';

  function toast(text, error = false) {
    clearTimeout(toastTimer);
    put('feedback', text);
    $('feedback').classList.toggle('failure', error);
    $('feedback').hidden = false;
    toastTimer = setTimeout(() => { $('feedback').hidden = true; }, error ? 6500 : 3400);
  }
  function handle(error) {
    if (error.status === 401) location.replace('/account#login');
    else toast(error.message, true);
  }
  async function run(button, operation, onError = handle) {
    if (button.disabled) return;
    button.disabled = true;
    try { await operation(); } catch (error) { onError(error); }
    finally { button.disabled = false; }
  }
  function openTab() {
    const hash = location.hash.slice(1);
    let tab = Object.hasOwn(tabLabels, hash) ? hash : 'overview';
    if (ownerTabs.has(tab) && !owner()) tab = 'overview';
    if (activeTab === 'integrations' && tab !== 'integrations') clearSecret();
    const changed = activeTab !== tab;
    activeTab = tab;
    for (const key of Object.keys(tabLabels)) $('view-' + key).hidden = key !== tab;
    document.querySelectorAll('[data-tab]').forEach(link => {
      if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    put('breadcrumb', tabLabels[tab]);
    $('sidebar').classList.remove('open');
    $('menu').setAttribute('aria-expanded', 'false');
    if (changed) window.scrollTo(0, 0);
    if (tab === 'inbox' && workspace) refresh().catch(handle);
    if (tab === 'analytics' && workspace) loadAnalytics().catch(handle);
    if (tab === 'team' && workspace && owner()) loadTeam().catch(handle);
  }
  function empty(title, description) {
    const box = el('div', 'empty-state');
    box.append(glyph('inbox', 'tile violet'), el('strong', '', title), el('p', '', description));
    return box;
  }
  function paintLogo(node, cfg, fallback) {
    node.classList.toggle('has-logo', Boolean(cfg.logo));
    node.style.backgroundImage = cfg.logo ? `url("${cfg.logo}")` : '';
    node.replaceChildren();
    if (!cfg.logo) node.textContent = fallback;
  }
  function applyRole() {
    const isOwner = owner();
    $('platform-admin').hidden = !workspace.platform_admin;
    document.querySelectorAll('[data-owner]:not(.view)').forEach(node => { node.hidden = !isOwner; });
    put('account-name', workspace.member_name || workspace.config.name);
    const accountAvatar = $('account-avatar');
    accountAvatar.replaceChildren();
    icon(accountAvatar, 'user');
    if (activeTab && ownerTabs.has(activeTab) && !isOwner) location.hash = '#overview';
  }
  const publicLive = () => workspace.config.enabled && workspace.subscription.allow_public && !workspace.subscription.expired;
  function renderSubscription() {
    const subscription = workspace.subscription;
    const notice = $('subscription-notice');
    notice.hidden = false;
    notice.classList.toggle('success', !subscription.expired);
    notice.textContent = t(subscription.expired ? 'dash.subscriptionExpired' : 'dash.subscription', {
      plan: t(`admin.plan.${subscription.plan}`), date: subscription.expires_on || t('admin.noExpiry'),
    });
  }
  function renderHeader() {
    const cfg = workspace.config;
    setBrand(cfg.color);
    put('workspace-name', cfg.name);
    paintLogo($('workspace-avatar'), cfg, Array.from(cfg.name)[0].toUpperCase());
    put('workspace-sector', sectors[cfg.sector]);
    put('login-email', workspace.login_email);
    put('nav-count', number(workspace.stats.new));
    $('nav-count').hidden = !workspace.stats.new;
    const link = $('quick-public');
    link.href = publicLive() ? `/p/${workspace.slug}` : '#integrations';
    link.target = publicLive() ? '_blank' : '_self';
    link.rel = 'noopener';
    link.hidden = !publicLive() && !owner();
    renderSubscription();
    applyRole();
  }
  function renderOverview() {
    const c = workspace.config, status = $('overview-live');
    const live = publicLive();
    status.classList.toggle('live', live);
    status.lastElementChild.textContent = t(live ? 'dash.liveOn' : 'dash.liveOff');
    put('welcome-title', t('dash.welcome', { name: c.name }));
    put('welcome-description', t(live ? 'dash.welcomeOn' : 'dash.welcomeOff'));
    Object.keys(statuses).forEach(key => put('metric-' + key, number(workspace.stats[key])));
    put('metric-chats', number(workspace.chats));
    const steps = [Boolean(c.phone || c.email || c.whatsapp), Boolean(c.faqs.length), live];
    const done = steps.filter(Boolean).length;
    put('steps-progress', t('dash.stepsProgress', { done: number(done), total: number(steps.length) }));
    $('setup-progress').setAttribute('aria-valuenow', done);
    $('setup-progress').dataset.done = done;
    ['settings', 'assistant', 'live'].forEach((step, index) => {
      const dot = $('step-' + step);
      dot.classList.toggle('done', steps[index]);
      dot.setAttribute('aria-label', t(steps[index] ? 'dash.stepDone' : 'dash.stepPending'));
      icon(dot, steps[index] ? 'check' : dot.dataset.icon);
    });
    const recent = $('recent-tickets');
    recent.replaceChildren();
    if (!tickets.length) recent.append(empty(t('dash.emptyRecentT'), t('dash.emptyRecentD')));
    else tickets.slice(0, 4).forEach(item => recent.append(ticketRow(item, false)));
  }
  function ticketRow(item, details) {
    const button = el('button', 'ticket-row');
    button.type = 'button';
    button.addEventListener('click', () => showTicket(item.id));
    const summary = el('span', 'ticket-summary');
    summary.append(el('b', '', item.subject), el('small', '', item.name + (details ? ` · ${date.format(new Date(item.created * 1000))}` : '')));
    button.append(glyph('inbox', 'tile violet'), summary, el('span', `badge status-${item.status}`, statuses[item.status]));
    return button;
  }
  function renderInbox() {
    const term = $('ticket-search').value.trim().toLocaleLowerCase();
    const filter = $('ticket-filter').value;
    const list = $('tickets-list');
    const result = tickets.filter(t => (!filter || filter === t.status) && (!term || [t.name, t.subject, t.id, t.email].some(x => x.toLocaleLowerCase().includes(term))));
    list.replaceChildren();
    if (!result.length) list.append(tickets.length ? empty(t('dash.emptySearchT'), t('dash.emptySearchD')) : empty(t('dash.emptyInboxT'), t('dash.emptyInboxD')));
    else result.forEach(item => list.append(ticketRow(item, true)));
  }
  function metaLine(item) {
    return `${item.name} · ${item.email} · ${date.format(new Date(item.created * 1000))} · ${t(item.source === 'api' ? 'dash.viaApi' : 'dash.viaPage')} · #${item.id}`;
  }
  function fillAssignee(selected) {
    const select = $('ticket-assignee');
    select.replaceChildren(new Option(t('dash.unassigned'), ''));
    team.forEach(member => select.add(new Option(`${member.name} · ${member.email}`, String(member.id))));
    if (selected && !Array.from(select.options).some(option => option.value === String(selected))) {
      select.add(new Option(`#${selected}`, String(selected)));
    }
    select.value = selected ? String(selected) : '';
  }
  function threadMessage(message) {
    const kind = message.author === 'customer' ? 'customer'
      : message.author === 'note' ? 'note'
        : message.author === 'system' ? 'system' : 'agent';
    const label = kind === 'customer' ? t('dash.customer')
      : kind === 'note' ? t('dash.internalTag')
        : kind === 'system' ? t('dash.system') : t('dash.agent');
    const row = el('div', `thread-msg ${kind}`);
    const head = el('div', 'thread-head');
    head.append(el('b', '', label), el('time', '', date.format(new Date(message.created * 1000))));
    row.append(head, el('div', 'thread-bubble', message.body));
    return row;
  }
  function renderTicket() {
    if (!ticket) return;
    put('ticket-subject', ticket.subject);
    put('ticket-meta', metaLine(ticket));
    $('ticket-status').value = ticket.status;
    fillAssignee(ticket.assignee);
    const rating = $('ticket-rating');
    rating.hidden = !ticket.rating;
    rating.textContent = ticket.rating ? t('dash.ratingValue', { n: number(ticket.rating) }) : '';
    const thread = $('ticket-thread');
    thread.replaceChildren();
    if (!ticket.messages.length) thread.append(el('p', 'thread-empty', t('dash.noMessages')));
    else ticket.messages.forEach(message => thread.append(threadMessage(message)));
    thread.scrollTop = thread.scrollHeight;
    $('reply-email').href = 'mailto:' + encodeURIComponent(ticket.email) + '?subject=' + encodeURIComponent('Re: ' + ticket.subject);
    $('ticket-error').hidden = true;
  }
  async function loadTicket(id) {
    const result = await api(`/api/tickets/${id}`);
    if (ticketId !== id) return;
    ticket = result.ticket;
    renderTicket();
    $('reply-form').hidden = false;
    $('save-controls').disabled = false;
  }
  async function showTicket(id) {
    $('reply-form').reset();
    $('reply-form').hidden = true;
    $('save-controls').disabled = true;
    const item = tickets.find(t => t.id === id);
    ticketId = id;
    ticket = null;
    put('ticket-subject', item ? item.subject : '#' + id);
    put('ticket-meta', item ? metaLine(item) : '');
    const thread = $('ticket-thread');
    thread.replaceChildren(el('p', 'thread-empty', t('dash.loadingThread')));
    $('ticket-rating').hidden = true;
    $('ticket-error').hidden = true;
    fillAssignee(item ? item.assignee : null);
    if (!dialog.open) dialog.showModal();
    try {
      const [result] = await Promise.all([api(`/api/tickets/${id}`), loadTeam(false)]);
      if (ticketId !== id) return;
      ticket = result.ticket;
      renderTicket();
      $('reply-form').hidden = false;
      $('save-controls').disabled = false;
    } catch (error) {
      if (error.status === 401) return handle(error);
      if (ticketId === id) {
        put('ticket-error', error.message);
        $('ticket-error').hidden = false;
      }
    }
  }
  function keyState() {
    $('revoke-key').hidden = !workspace.has_key;
    put('rotate-key', t(workspace.has_key ? 'dash.rotateKey' : 'dash.createKey'));
    put('key-status', t(workspace.has_key ? 'dash.keyActive' : 'dash.keyNone'));
  }
  function renderPublication() {
    const toggle = $('toggle-public');
    toggle.classList.toggle('primary', !workspace.config.enabled);
    toggle.textContent = t(workspace.config.enabled ? 'dash.unpublish' : 'dash.publish');
  }
  function renderHelp() {
    const cfg = workspace.config;
    $('help-open').hidden = !publicLive() || !cfg.help_enabled;
    $('help-open').href = `/p/${workspace.slug}/help`;
    const toggle = $('help-toggle');
    toggle.textContent = t(cfg.help_enabled ? 'dash.helpDisable' : 'dash.helpEnable');
    toggle.classList.toggle('primary', !cfg.help_enabled);
  }
  function renderLogo() {
    const cfg = workspace.config, preview = $('logo-preview');
    preview.classList.toggle('has-logo', Boolean(cfg.logo));
    preview.style.backgroundImage = cfg.logo ? `url("${cfg.logo}")` : '';
    preview.textContent = cfg.logo ? '' : Array.from(cfg.name)[0].toUpperCase();
    $('logo-remove').hidden = !cfg.logo;
  }
  function clearSecret() {
    $('api-key').value = '';
    $('key-box').hidden = true;
  }
  function updateDashboard() {
    renderHeader(); renderOverview(); renderInbox(); renderPublication(); keyState(); renderLogo(); renderHelp();
  }
  async function refresh() {
    const request = ++refreshId;
    const [space, result] = await Promise.all([api('/api/workspace'), api('/api/tickets')]);
    if (request !== refreshId) return;
    workspace = space;
    tickets = result.tickets;
    updateDashboard();
  }
  function faqRow(faq = { question: '', answer: '' }) {
    const row = el('div', 'faq-row');
    const question = el('label', '', t('dash.faqQuestion'));
    const input = el('input'); input.dataset.faq = 'question'; input.required = true; input.maxLength = 180; input.value = faq.question; question.append(input);
    const answer = el('label', '', t('dash.faqAnswer'));
    const textarea = el('textarea'); textarea.dataset.faq = 'answer'; textarea.required = true; textarea.maxLength = 650; textarea.rows = 3; textarea.value = faq.answer; answer.append(textarea);
    const remove = el('button', 'button danger', t('dash.removeFaq')); remove.type = 'button';
    remove.addEventListener('click', () => { row.remove(); faqEmpty(); });
    row.append(question, answer, remove);
    return row;
  }
  function faqEmpty() {
    const list = $('faq-list');
    const rows = list.querySelectorAll('.faq-row').length;
    list.querySelector('.faq-hint')?.remove();
    if (!rows) list.append(el('p', 'faq-hint', t('dash.faqHint')));
    $('add-faq').disabled = rows >= 20;
  }
  function fillForms() {
    const c = workspace.config;
    ['settings-form', 'assistant-form'].forEach(id => Array.from($(id).elements).forEach(input => {
      if (input.name && Object.hasOwn(c, input.name)) input.value = c[input.name] ?? '';
    }));
    $('faq-list').replaceChildren(...c.faqs.map(faqRow));
    faqEmpty();
    $('domains-form').elements.domains.value = c.embed_origins.join('\n');
    $('widget-form').elements.embed_position.value = c.embed_position || 'right';
    $('widget-form').elements.embed_label.value = c.embed_label || '';
    $('public-url').value = `${location.origin}/p/${workspace.slug}`;
    $('widget-code').value = `<script src="${location.origin}/assets/js/embed.js" data-workspace="${workspace.slug}" defer></script>`;
    put('api-example', `POST ${location.origin}/api/v1/tickets\nAuthorization: Bearer YOUR_WIMO_KEY\nContent-Type: application/json\n\n${JSON.stringify({ name: t('dash.apiSampleName'), email: 'customer@example.com', subject: t('dash.apiSampleSubject'), message: t('dash.apiSampleMessage') }, null, 2)}`);
    put('ai-mode', t(workspace.ai ? 'dash.aiGemini' : 'dash.aiFaq'));
  }
  async function save(patch, message) {
    refreshId++;
    const result = await api('/api/workspace', 'PATCH', patch);
    refreshId++;
    workspace.config = result.config;
    updateDashboard();
    toast(message);
  }

  /* Analytics */
  function formatDuration(seconds) {
    if (seconds === null || seconds === undefined) return '—';
    if (seconds < 90) return t('dash.unitSeconds', { n: number(seconds) });
    if (seconds < 5400) return t('dash.unitMinutes', { n: number(Math.round(seconds / 60)) });
    return t('dash.unitHours', { n: number(Math.round(seconds / 3600)) });
  }
  function renderAnalytics(data) {
    document.querySelectorAll('#analytics-period button').forEach(button => {
      const on = Number(button.dataset.days) === data.days;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
    });
    const metrics = [
      ['inbox', 'violet', t('dash.aTotal'), number(data.total), t('dash.aTotalSub')],
      ['sparkles', 'violet', t('dash.metric.new'), number(data.counts.new), t('dash.metric.newSub')],
      ['clock', 'amber', t('dash.metric.working'), number(data.counts.working), t('dash.metric.workingSub')],
      ['check', 'mint', t('dash.metric.closed'), number(data.counts.closed), t('dash.metric.closedSub')],
      ['clock', 'blue', t('dash.aResponse'), formatDuration(data.avg_response), t('dash.aResponseSub')],
      ['sparkles', 'mint', t('dash.aCsat'), data.csat === null ? '—' : `${number(data.csat)} / ${number(5)}`,
        data.csat === null ? t('dash.aNoRating') : t('dash.aCsatCount', { n: number(data.csat_count) })],
    ];
    const wrap = $('analytics-metrics');
    wrap.replaceChildren(...metrics.map(([name, tone, label, value, sub]) => {
      const card = el('article', 'card metric');
      card.append(glyph(name, 'tile ' + tone), el('small', '', label), el('strong', '', value), el('span', '', sub));
      return card;
    }));
    const series = data.series;
    const max = Math.max(1, ...series.map(point => point.count));
    const chart = $('analytics-chart');
    chart.replaceChildren(...series.map(point => {
      const bar = el('div', 'bar');
      bar.style.height = `${Math.max(2, (point.count / max) * 100)}%`;
      bar.title = `${shortDate.format(new Date(point.day * 86400000))} · ${number(point.count)}`;
      bar.dataset.value = String(point.count);
      return bar;
    }));
    put('chart-start', series.length ? shortDate.format(new Date(series[0].day * 86400000)) : '');
    put('chart-end', series.length ? shortDate.format(new Date(series[series.length - 1].day * 86400000)) : '');
    const totalSources = Object.values(data.sources).reduce((sum, value) => sum + value, 0);
    const sources = [['page', 'dash.viaPage', 'violet'], ['api', 'dash.viaApi', 'blue']]
      .map(([key, label, tone]) => ({ key, label: t(label), tone, count: data.sources[key] || 0 }));
    const list = $('analytics-sources');
    list.replaceChildren();
    if (!totalSources) list.append(el('p', 'thread-empty', t('dash.aNoData')));
    else sources.forEach(source => {
      const row = el('div', 'source-row');
      const head = el('div', 'source-head');
      head.append(el('span', 'source-dot ' + source.tone), el('b', '', source.label), el('span', '', number(source.count)));
      const track = el('div', 'progress');
      const fill = el('i');
      fill.style.width = `${Math.round((source.count / totalSources) * 100)}%`;
      track.append(fill);
      row.append(head, track);
      list.append(row);
    });
  }
  async function loadAnalytics() {
    const request = ++analyticsRequest;
    const data = await api(`/api/analytics?days=${analyticsDays}`);
    if (request !== analyticsRequest) return;
    renderAnalytics(data);
  }

  /* Team */
  function teamRow(member, isOwner) {
    const row = el('div', 'team-row');
    const avatar = el('span', 'workspace-avatar small', Array.from(member.name || '؟')[0].toUpperCase());
    const info = el('div', 'team-info');
    info.append(el('b', '', member.name), el('small', '', member.email));
    row.append(avatar, info, el('span', 'badge', t(isOwner ? 'dash.teamOwner' : 'dash.teamAgent')));
    if (!isOwner) {
      const remove = el('button', 'button danger icon-only');
      remove.type = 'button';
      remove.title = t('dash.teamRemove');
      remove.setAttribute('aria-label', t('dash.teamRemove'));
      icon(remove, 'trash');
      remove.addEventListener('click', () => {
        if (!confirm(t('confirm.removeMember', { name: member.name }))) return;
        run(remove, async () => {
          await api(`/api/team/${member.id}`, 'DELETE');
          await loadTeam();
          toast(t('toast.memberRemoved'));
        });
      });
      row.append(remove);
    }
    return row;
  }
  function renderTeam() {
    const list = $('team-list');
    list.replaceChildren();
    if (teamOwner) list.append(teamRow({ ...teamOwner, id: 0 }, true));
    team.forEach(member => list.append(teamRow(member, false)));
  }
  async function loadTeam(render = true) {
    const result = await api('/api/team');
    team = result.members;
    teamOwner = result.owner;
    if (render) renderTeam();
  }
  function fileData(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(String(reader.result || '')));
      reader.addEventListener('error', () => reject(new Error(t('dash.logoInvalid'))));
      reader.readAsDataURL(file);
    });
  }

  $('menu').addEventListener('click', () => $('menu').setAttribute('aria-expanded', $('sidebar').classList.toggle('open')));
  $('logout').addEventListener('click', event => run(event.currentTarget, async () => { await api('/api/logout', 'POST'); location.replace('/account#login'); }));
  $('refresh').addEventListener('click', event => run(event.currentTarget, async () => { await refresh(); toast(t('toast.refreshed')); }));
  $('ticket-search').addEventListener('input', renderInbox);
  $('ticket-filter').addEventListener('change', renderInbox);
  $('close-ticket').addEventListener('click', () => dialog.close());
  $('save-controls').addEventListener('click', event => {
    const id = ticketId;
    run(event.currentTarget, async () => {
      await api(`/api/tickets/${id}`, 'PATCH', {
        status: $('ticket-status').value,
        assignee: $('ticket-assignee').value ? Number($('ticket-assignee').value) : null,
      });
      await refresh();
      await loadTicket(id);
      toast(t('toast.controls'));
    }, error => {
      if (error.status === 401) return handle(error);
      put('ticket-error', error.message); $('ticket-error').hidden = false;
    });
  });
  $('reply-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget, id = ticketId;
    const internal = form.elements.internal.checked;
    $('ticket-error').hidden = true;
    run(form.querySelector('[type="submit"]'), async () => {
      await api(`/api/tickets/${id}/messages`, 'POST', { body: form.elements.body.value, internal });
      form.elements.body.value = '';
      form.elements.internal.checked = false;
      await refresh();
      await loadTicket(id);
      toast(t(internal ? 'toast.noteSaved' : 'toast.replied'));
    }, error => {
      if (error.status === 401) return handle(error);
      put('ticket-error', error.message); $('ticket-error').hidden = false;
    });
  });
  $('add-faq').addEventListener('click', () => {
    const row = faqRow(); $('faq-list').append(row); faqEmpty(); row.querySelector('input').focus();
  });
  $('settings-form').addEventListener('submit', event => {
    event.preventDefault(); const form = event.currentTarget;
    run(form.querySelector('[type="submit"]'), () => save(formValues(form), t('toast.settings')));
  });
  $('assistant-form').addEventListener('submit', event => {
    event.preventDefault(); const form = event.currentTarget;
    const faqs = Array.from(form.querySelectorAll('.faq-row'), row => ({ question: row.querySelector('input').value, answer: row.querySelector('textarea').value }));
    run(form.querySelector('[type="submit"]'), () => save({ ...formValues(form), faqs }, t('toast.assistant')));
  });
  $('domains-form').addEventListener('submit', event => {
    event.preventDefault(); const form = event.currentTarget;
    run(form.querySelector('button'), async () => {
      await save({ embed_origins: form.elements.domains.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean) }, t('toast.domains'));
      form.elements.domains.value = workspace.config.embed_origins.join('\n');
    });
  });
  $('widget-form').addEventListener('submit', event => {
    event.preventDefault(); const form = event.currentTarget;
    run(form.querySelector('[type="submit"]'), () => save(formValues(form), t('toast.widget')));
  });
  $('logo-input').addEventListener('change', async event => {
    const input = event.currentTarget, file = input.files && input.files[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 110000) {
      input.value = '';
      return toast(t('dash.logoInvalid'), true);
    }
    try {
      const dataUrl = await fileData(file);
      if (dataUrl.length > 160000) { input.value = ''; return toast(t('dash.logoInvalid'), true); }
      await save({ logo: dataUrl }, t('toast.logo'));
    } catch (error) { handle(error); }
    input.value = '';
  });
  $('logo-remove').addEventListener('click', event => run(event.currentTarget, () => save({ logo: '' }, t('toast.logoRemoved'))));
  $('help-toggle').addEventListener('click', event => {
    const enabled = !workspace.config.help_enabled;
    run(event.currentTarget, () => save({ help_enabled: enabled }, t(enabled ? 'toast.helpOn' : 'toast.helpOff')));
  });
  $('toggle-public').addEventListener('click', event => {
    const enabled = !workspace.config.enabled;
    if (!enabled || confirm(t('confirm.publish'))) {
      run(event.currentTarget, () => save({ enabled }, t(enabled ? 'toast.published' : 'toast.unpublished')));
    }
  });
  document.querySelectorAll('#analytics-period button').forEach(button => button.addEventListener('click', () => {
    analyticsDays = Number(button.dataset.days);
    loadAnalytics().catch(handle);
  }));
  $('team-form').addEventListener('submit', event => {
    event.preventDefault(); const form = event.currentTarget, feedback = $('team-feedback');
    feedback.hidden = true;
    run(form.querySelector('[type="submit"]'), async () => {
      await api('/api/team', 'POST', formValues(form));
      form.reset();
      await loadTeam();
      toast(t('toast.memberAdded'));
    }, error => {
      if (error.status === 401) return handle(error);
      feedback.textContent = error.message; feedback.hidden = false;
    });
  });
  $('rotate-key').addEventListener('click', event => {
    if (workspace.has_key && !confirm(t('confirm.rotate'))) return;
    run(event.currentTarget, async () => {
      const result = await api('/api/keys/rotate', 'POST');
      refreshId++;
      workspace.has_key = true; keyState();
      if (activeTab === 'integrations') {
        $('api-key').value = result.key; $('key-box').hidden = false; $('api-key').focus(); $('api-key').select();
      }
    });
  });
  $('revoke-key').addEventListener('click', event => {
    if (!confirm(t('confirm.revoke'))) return;
    run(event.currentTarget, async () => {
      await api('/api/keys/revoke', 'POST');
      refreshId++;
      workspace.has_key = false; clearSecret(); keyState(); toast(t('toast.keyRevoked'));
    });
  });
  document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
    const target = $(button.dataset.copy);
    try { await navigator.clipboard.writeText(target.value); toast(t('toast.copied')); }
    catch { target.focus(); target.select(); toast(t('toast.selected')); }
  }));
  addEventListener('hashchange', openTab);
  refresh().then(() => {
    fillForms(); openTab(); $('loading').hidden = true; $('dashboard').hidden = false;
  }).catch(error => {
    if (error.status === 401) return handle(error);
    $('loading').querySelector('p').hidden = true;
    put('load-error', error.message); $('load-error').hidden = false; $('load-back').hidden = false;
  });
})();
