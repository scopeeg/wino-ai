(() => {
  'use strict';
  const { t, sectors, statuses, lang } = window.WimoI18n;
  const root = document.documentElement;
  const icons = {
    logo: '<path d="M3.2 7.6 7.4 16.4 12 9.4 16.6 16.4 20.8 7.6" stroke-width="2.2"/>',
    arrow: '<path d="M19 12H5m6 6-6-6 6-6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    sparkles: '<path d="M10 2 8 8l-6 2 6 2 2 6 2-6 6-2-6-2-2-6ZM19 13v8m4-4h-8"/>',
    check: '<path d="m5 12 4 4L19 6"/>', lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
    inbox: '<path d="m3 13 3-8h12l3 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5Z"/><path d="M3 13h5l2 2h4l2-2h5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3-.6 2.7-2 .9-2.5-1.3-2 3.4L5 10.6v2.8l-2.1 1.9 2 3.4 2.5-1.3 2 .9L10 21h4l.6-2.7 2-.9 2.5 1.3 2-3.4-2.1-1.9v-2.8l2.1-1.9-2-3.4-2.5 1.3-2-.9L14 3Z"/>',
    link: '<path d="m10 13 4-4m-6 6-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 10a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1"/>',
    bag: '<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12a22 22 0 0 0 18 0m-9 1v2"/>',
    book: '<path d="M12 6C9 3 5 3 3 4v15c4-1 7 0 9 2 2-2 5-3 9-2V4c-2-1-6-1-9 2Zm0 0v15"/>',
    coffee: '<path d="M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a2 2 0 1 1 0 4h-2M3 21h18M8 3v2m4-2v2"/>',
    code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/>',
    logout: '<path d="M10 4H4v16h6m5-13 5 5-5 5m-6-5h11"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', external: '<path d="M14 3h7v7m0-7-11 11m0-10H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', phone: '<path d="M6 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c0 1-1 2-2 2C10 21 3 14 3 5c0-1 1-2 3-2Z"/>',
    refresh: '<path d="M20 10a8 8 0 1 0-1 7m1-13v6h-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h1"/>',
    key: '<circle cx="16" cy="8" r="5"/><path d="m12 12-8 8H2v-3l7-7m-3 8 2 2 3-3"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    moon: '<path d="M20 14.3A8.5 8.5 0 0 1 9.7 4 7.2 7.2 0 1 0 20 14.3Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    chart: '<path d="M4 20V10m5 10V4m5 16v-7m5 7V7"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.5A4.5 4.5 0 0 1 7 14h4a4.5 4.5 0 0 1 4.5 4.5V20M17 5.2a3.5 3.5 0 0 1 0 6.6M18.5 14a4 4 0 0 1 3 3.8V20"/>',
    download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 21h16"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7m0 3h.01"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2m-9 0 1 15h10l1-15M10 10v7m4-7v7"/>',
  };

  function shade(hex, amount) {
    const value = parseInt(hex.slice(1), 16);
    const channels = [value >> 16 & 255, value >> 8 & 255, value & 255].map(c => Math.max(0, c - amount));
    return '#' + channels.map(c => c.toString(16).padStart(2, '0')).join('');
  }
  function mix(hex, ratio) {
    const value = parseInt(hex.slice(1), 16);
    const channels = [value >> 16 & 255, value >> 8 & 255, value & 255].map(c => Math.round(c + (255 - c) * ratio));
    return '#' + channels.map(c => c.toString(16).padStart(2, '0')).join('');
  }
  function luminance(hex) {
    const value = parseInt(hex.slice(1), 16);
    const channels = [value >> 16 & 255, value >> 8 & 255, value & 255].map(c => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function applyBrand() {
    const stored = root.dataset.brandColor;
    const base = /^#[0-9a-fA-F]{6}$/.test(stored || '') ? stored : '#6253e8';
    const dark = root.dataset.theme === 'dark';
    const main = dark ? mix(base, 0.34) : base;
    const style = root.style;
    style.setProperty('--brand', main);
    style.setProperty('--brand-deep', dark ? mix(base, 0.16) : shade(base, 28));
    style.setProperty('--brand-soft', main + (dark ? '2b' : '18'));
    style.setProperty('--brand-line', main + (dark ? '55' : '30'));
    style.setProperty('--on-brand', luminance(main) > 0.3 ? '#171322' : '#ffffff');
  }
  function setBrand(color) {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    root.dataset.brandColor = color;
    applyBrand();
  }
  const icon = (node, key) => {
    if (icons[key]) node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key]}</svg>`;
    return node;
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  async function api(path, method = 'GET', data = {}) {
    let response;
    try {
      response = await fetch(path, { method, ...(method !== 'GET' && { headers: { 'Content-Type': 'application/json', 'X-Wimo-Request': '1' }, body: JSON.stringify(data) }) });
    } catch {
      throw new Error(t('support.connectError'));
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error || t('support.genericError')), { status: response.status });
    return result;
  }

  function paintTheme() {
    const dark = root.dataset.theme === 'dark';
    const label = t(dark ? 'pref.theme.light' : 'pref.theme.dark');
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.replaceChildren(icon(el('span'), dark ? 'sun' : 'moon'));
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#121216' : '#f7f6fb');
  }
  function paintLanguage() {
    document.querySelectorAll('[data-lang-toggle]').forEach(button => {
      const arabic = lang === 'ar';
      button.replaceChildren(el('span', '', arabic ? 'EN' : 'ع'));
      button.lang = arabic ? 'en' : 'ar';
      button.setAttribute('aria-label', t(arabic ? 'pref.lang.en' : 'pref.lang.ar'));
      button.setAttribute('title', t(arabic ? 'pref.lang.en' : 'pref.lang.ar'));
    });
  }
  document.querySelectorAll('[data-theme-toggle]').forEach(button => button.addEventListener('click', () => {
    const dark = root.dataset.theme === 'dark';
    if (dark) delete root.dataset.theme;
    else root.dataset.theme = 'dark';
    try { localStorage.setItem('wimo-theme', dark ? 'light' : 'dark'); } catch { /* storage unavailable */ }
    applyBrand();
    paintTheme();
    dispatchEvent(new CustomEvent('wimo:theme', { detail: { dark: !dark } }));
  }));
  document.querySelectorAll('[data-lang-toggle]').forEach(button => button.addEventListener('click', () => {
    const next = lang === 'ar' ? 'en' : 'ar';
    try { localStorage.setItem('wimo-lang', next); } catch { /* storage unavailable */ }
    const url = new URL(location.href);
    if (url.searchParams.has('lang')) {
      url.searchParams.set('lang', next);
      location.replace(url.href);
    } else location.reload();
  }));
  const media = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  if (media && media.addEventListener) media.addEventListener('change', event => {
    let stored = null;
    try { stored = localStorage.getItem('wimo-theme'); } catch { /* storage unavailable */ }
    if (stored) return;
    if (event.matches) root.dataset.theme = 'dark';
    else delete root.dataset.theme;
    applyBrand();
    paintTheme();
  });

  document.querySelectorAll('[data-icon]').forEach(node => icon(node, node.dataset.icon));
  document.querySelectorAll('[data-sectors]').forEach(select => {
    select.add(new Option(t('sector.choose'), ''));
    Object.entries(sectors).forEach(([value, text]) => select.add(new Option(text, value)));
  });
  paintTheme();
  paintLanguage();
  applyBrand();
  window.Wimo = { api, icon, el, sectors, statuses, setBrand, t, lang, isRTL: lang === 'ar' };
})();
