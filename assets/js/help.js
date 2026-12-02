(() => {
  'use strict';
  const { icon, el, sectors, setBrand, t } = window.Wimo;
  const $ = id => document.getElementById(id);
  const parts = location.pathname.split('/').filter(Boolean);
  const slug = parts[1] || '';
  let faqs = [];

  function paintAvatar(profile) {
    const node = $('brand-avatar');
    node.classList.toggle('has-logo', Boolean(profile.logo));
    node.style.backgroundImage = profile.logo ? `url("${profile.logo}")` : '';
    node.textContent = profile.logo ? '' : Array.from(profile.name || '؟')[0].toUpperCase();
  }

  function renderFaqs(term = '') {
    const query = term.trim().toLocaleLowerCase();
    const shown = faqs.filter(faq => !query
      || faq.question.toLocaleLowerCase().includes(query)
      || faq.answer.toLocaleLowerCase().includes(query));
    const list = $('help-faqs');
    list.replaceChildren();
    shown.forEach(faq => {
      const details = el('details', 'faq-item');
      const summary = el('summary', '', faq.question);
      summary.append(icon(el('span', 'faq-chevron'), 'chevron-right'));
      details.append(summary, el('p', 'faq-answer', faq.answer));
      list.append(details);
    });
    $('help-empty').hidden = shown.length > 0;
    $('help-count').textContent = t('help.count', { n: shown.length });
  }

  async function init() {
    $('loading-text').textContent = t('help.loading');
    const response = await fetch(`/p/${encodeURIComponent(slug)}/help/data`, { headers: { 'X-Wimo-Request': '1' } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('help.loadError'));
    const p = result.profile;
    setBrand(p.color);
    document.title = t('help.titleTag', { name: p.name });
    $('brand-name').textContent = p.name;
    paintAvatar(p);
    $('brand-sector').textContent = sectors[p.sector] || p.sector || '';
    $('footer-hours').textContent = p.hours || '';
    $('help-back').href = `/p/${encodeURIComponent(slug)}`;
    $('help-contact-link').href = `/p/${encodeURIComponent(slug)}#ticket-form`;
    faqs = Array.isArray(result.faqs) ? result.faqs : [];
    renderFaqs();
    if (!faqs.length) $('help-empty').hidden = false;
    $('help-search').addEventListener('input', event => renderFaqs(event.currentTarget.value));
    $('loading').hidden = true;
    $('app').hidden = false;
  }

  init().catch(error => {
    $('loading-text').textContent = error.message;
  });
})();
