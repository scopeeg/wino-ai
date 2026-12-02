(() => {
  'use strict';
  const { icon, el, sectors, statuses, setBrand, t } = window.Wimo;
  const $ = id => document.getElementById(id);
  const parts = location.pathname.split('/').filter(Boolean);
  const slug = parts[1] || '';
  const embed = parts[2] === 'embed';
  if (embed) document.body.classList.add('embed-mode');

  const state = { ticket: null, email: '', busy: false };
  const date = new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en' : 'ar', { dateStyle: 'medium', timeStyle: 'short' });

  const safeHttp = value => {
    try { const u = new URL(value); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
  };
  const telHref = value => /^\+?[0-9() -]{6,35}$/.test(value) ? 'tel:' + value.replace(/[^\d+]/g, '') : '';
  const waHref = value => /^[1-9][0-9]{6,14}$/.test(value) ? 'https://wa.me/' + value : '';
  const mailHref = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? 'mailto:' + value : '';

  function channel(label, value, href, iconName) {
    if (!href) return null;
    const a = el('a', 'channel');
    a.href = href;
    if (href.startsWith('http')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    a.append(icon(el('span', 'tile violet'), iconName), el('div', '', ''), icon(el('span', 'channel-arrow'), 'arrow'));
    a.children[1].append(el('small', '', label), el('b', '', value));
    return a;
  }

  function addMessage(role, text) {
    const row = el('div', 'chat-msg ' + role);
    const bubble = el('div', 'bubble', text);
    row.append(bubble);
    $('chat-log').append(row);
    $('chat-log').scrollTop = $('chat-log').scrollHeight;
    return bubble;
  }

  async function post(path, data) {
    let response;
    try {
      response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wimo-Request': '1' }, body: JSON.stringify(data) });
    } catch {
      throw new Error(t('support.connectError'));
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error || t('support.genericError')), { status: response.status });
    return result;
  }

  function paintAvatar(profile) {
    const node = $('brand-avatar');
    node.classList.toggle('has-logo', Boolean(profile.logo));
    node.style.backgroundImage = profile.logo ? `url("${profile.logo}")` : '';
    node.textContent = profile.logo ? '' : Array.from(profile.name || '؟')[0].toUpperCase();
  }

  function threadMessage(message) {
    const kind = message.author === 'customer' ? 'customer' : message.author === 'system' ? 'system' : 'agent';
    const label = kind === 'customer' ? t('support.you') : kind === 'system' ? t('support.system') : t('support.agent');
    const row = el('div', `thread-msg ${kind}`);
    const head = el('div', 'thread-head');
    head.append(el('b', '', label), el('time', '', date.format(new Date(message.created * 1000))));
    row.append(head, el('div', 'thread-bubble', message.body));
    return row;
  }

  function renderRating(ticket) {
    const box = $('follow-rate');
    box.replaceChildren();
    for (let value = 1; value <= 5; value += 1) {
      const button = el('button', 'rate-star', '★');
      button.type = 'button';
      button.dataset.value = String(value);
      button.setAttribute('aria-label', t('support.rateStar', { n: value }));
      button.setAttribute('aria-pressed', String(ticket.rating === value));
      if (ticket.rating && value <= ticket.rating) button.classList.add('on');
      button.addEventListener('click', () => rateTicket(value, button));
      box.append(button);
    }
  }

  function renderFollow(ticket) {
    state.ticket = ticket;
    $('follow-result').hidden = false;
    $('follow-subject').textContent = ticket.subject;
    $('follow-meta').textContent = `#${ticket.id} · ${date.format(new Date(ticket.created * 1000))}`;
    const badge = $('follow-status');
    badge.className = 'badge status-' + ticket.status;
    badge.textContent = statuses[ticket.status];
    const thread = $('follow-thread');
    thread.replaceChildren();
    if (!ticket.messages.length) thread.append(el('p', 'thread-empty', t('support.noMessages')));
    else ticket.messages.forEach(message => thread.append(threadMessage(message)));
    renderRating(ticket);
    $('follow-reply-feedback').hidden = true;
    $('follow-rate-feedback').hidden = true;
    thread.scrollTop = thread.scrollHeight;
  }

  async function viewTicket(id, email) {
    const result = await post(`/p/${encodeURIComponent(slug)}/ticket/view`, { id, email });
    state.email = email;
    renderFollow(result.ticket);
  }

  async function rateTicket(value, button) {
    if (state.busy || !state.ticket) return;
    state.busy = true;
    button.disabled = true;
    const feedback = $('follow-rate-feedback');
    try {
      await post(`/p/${encodeURIComponent(slug)}/ticket/rate`, { id: state.ticket.id, email: state.email, rating: value });
      state.ticket.rating = value;
      renderRating(state.ticket);
      feedback.className = 'feedback success';
      feedback.textContent = t('support.rated');
      feedback.hidden = false;
    } catch (error) {
      feedback.textContent = error.message;
      feedback.className = 'feedback failure';
      feedback.hidden = false;
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  }

  async function init() {
    $('loading-text').textContent = t('support.loading');
    const response = await fetch(`/p/${encodeURIComponent(slug)}/profile`, { headers: { 'X-Wimo-Request': '1' } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('support.loadError'));
    const p = result.profile;
    setBrand(p.color);
    document.title = t('support.titleTag', { name: p.name });
    $('brand-name').textContent = p.name;
    paintAvatar(p);
    $('brand-sector').textContent = sectors[p.sector] || p.sector || '';
    $('hero-title').textContent = t('support.heroTitle');
    $('hero-greeting').textContent = p.greeting || t('support.greetingFallback');
    const site = safeHttp(p.website);
    if (site) { $('brand-site').href = site; $('brand-site').hidden = false; }
    $('footer-hours').textContent = p.hours || '';
    if (p.help_enabled) {
      const help = $('help-link');
      help.href = `/p/${encodeURIComponent(slug)}/help`;
      if (embed) { help.target = '_blank'; help.rel = 'noopener'; }
      help.hidden = false;
    }

    const channels = [
      channel(t('support.channel.phone'), p.phone, telHref(p.phone), 'phone'),
      channel(t('support.channel.whatsapp'), p.whatsapp ? '+' + p.whatsapp : '', waHref(p.whatsapp), 'sparkles'),
      channel(t('support.channel.email'), p.email, mailHref(p.email), 'inbox'),
      channel(t('support.channel.website'), p.website, site, 'external'),
    ].filter(Boolean);
    const wrap = $('contact-channels');
    if (channels.length) channels.forEach(c => wrap.append(c));
    else wrap.append(el('p', 'muted', t('support.noChannels')));

    const suggestions = $('suggestions');
    (result.questions || []).slice(0, 6).forEach(q => {
      const b = el('button', 'suggestion', q);
      b.type = 'button';
      b.addEventListener('click', () => { $('chat-input').value = q; $('chat-form').requestSubmit(); });
      suggestions.append(b);
    });

    addMessage('bot', t('support.chatIntro'));
    $('loading').hidden = true;
    $('app').hidden = false;
  }

  $('chat-form').addEventListener('submit', async e => {
    e.preventDefault();
    const input = $('chat-input');
    const question = input.value.trim();
    if (!question) return;
    addMessage('user', question);
    input.value = '';
    const pending = addMessage('bot', t('support.pending'));
    pending.classList.add('pending');
    const button = e.currentTarget.querySelector('button');
    button.disabled = true;
    try {
      const result = await post(`/p/${encodeURIComponent(slug)}/chat`, { question });
      pending.textContent = result.answer || t('support.noAnswer');
    } catch (err) {
      pending.textContent = err.message;
      pending.classList.add('error');
    } finally {
      pending.classList.remove('pending');
      button.disabled = false;
      input.focus();
    }
  });

  $('ticket-form').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const feedback = $('ticket-feedback');
    const button = form.querySelector('button[type="submit"]');
    const values = Object.fromEntries(new FormData(form));
    feedback.hidden = true;
    button.disabled = true;
    try {
      const result = await post(`/p/${encodeURIComponent(slug)}/tickets`, values);
      form.reset();
      feedback.textContent = t('support.received', { id: result.id }) + (result.auto_reply ? '\n' + result.auto_reply : '') + '\n' + t('support.followHint');
      feedback.className = 'feedback success multiline';
      feedback.hidden = false;
      const follow = $('follow-form');
      follow.elements.id.value = result.id;
      follow.elements.email.value = values.email;
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'feedback failure';
      feedback.hidden = false;
    } finally {
      button.disabled = false;
    }
  });

  $('follow-form').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const error = $('follow-error');
    if (state.busy) return;
    state.busy = true;
    state.ticket = null;
    $('follow-result').hidden = true;
    $('follow-reply').reset();
    error.hidden = true;
    button.disabled = true;
    try {
      await viewTicket(form.elements.id.value.trim().toUpperCase(), form.elements.email.value.trim());
    } catch (err) {
      $('follow-result').hidden = true;
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  });

  $('follow-reply').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const feedback = $('follow-reply-feedback');
    if (state.busy || !state.ticket) return;
    state.busy = true;
    feedback.hidden = true;
    button.disabled = true;
    try {
      await post(`/p/${encodeURIComponent(slug)}/ticket/reply`, { id: state.ticket.id, email: state.email, message: form.elements.message.value });
      form.elements.message.value = '';
      await viewTicket(state.ticket.id, state.email);
      const done = $('follow-reply-feedback');
      done.textContent = t('support.replySent');
      done.className = 'feedback success';
      done.hidden = false;
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'feedback failure';
      feedback.hidden = false;
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  });

  init().catch(err => {
    $('loading-text').textContent = err.message;
  });
})();
