/* Applies saved language and theme before first paint (CSP-safe, external). */
(() => {
  'use strict';
  const root = document.documentElement;
  let lang = 'ar';
  let theme = null;
  try {
    lang = localStorage.getItem('wimo-lang') === 'en' ? 'en' : 'ar';
    theme = localStorage.getItem('wimo-theme');
  } catch (error) { /* storage unavailable */ }
  const queryLang = new URLSearchParams(location.search).get('lang');
  if (queryLang === 'en' || queryLang === 'ar') lang = queryLang;
  const dark = theme ? theme === 'dark' : Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.lang = lang;
  root.dir = lang === 'en' ? 'ltr' : 'rtl';
  if (dark) root.dataset.theme = 'dark';
})();
