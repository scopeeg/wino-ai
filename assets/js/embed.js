(() => {
  'use strict';
  if (window.__wimoEmbed) return;
  const script = document.currentScript;
  const slug = script?.dataset.workspace || '';
  if (!/^ws-[0-9a-f]{16}$/.test(slug)) return;
  let origin;
  try { origin = new URL(script.src, location.href).origin; } catch { return; }
  window.__wimoEmbed = true;

  const hostLang = document.documentElement.lang || navigator.language || '';
  const lang = /^ar/i.test(hostLang) ? 'ar' : 'en';
  const labels = {
    ar: {open: 'الدعم', close: 'إغلاق', panel: 'دعم العملاء', openAria: 'فتح الدعم'},
    en: {open: 'Support', close: 'Close', panel: 'Customer support', openAria: 'Open support'},
  }[lang];

  const shade = (hex, amount) => {
    const value = parseInt(hex.slice(1), 16);
    const channels = [value >> 16 & 255, value >> 8 & 255, value & 255]
      .map(channel => Math.max(0, channel - amount));
    return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');
  };
  const tint = (hex, ratio) => {
    const value = parseInt(hex.slice(1), 16);
    const channels = [value >> 16 & 255, value >> 8 & 255, value & 255]
      .map(channel => Math.round(channel + (255 - channel) * ratio));
    return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');
  };

  async function loadProfile() {
    try {
      const response = await fetch(`${origin}/p/${encodeURIComponent(slug)}/profile`);
      if (!response.ok) return null;
      const result = await response.json();
      return result.profile || null;
    } catch {
      return null;
    }
  }

  function mount(profile) {
    const position = profile?.embed_position === 'left' ? 'left' : 'right';
    const color = /^#[0-9a-fA-F]{6}$/.test(profile?.color || '') ? profile.color : '#6253e8';
    const custom = String(profile?.embed_label || '').trim().slice(0, 40);
    const openLabel = custom || labels.open;
    const place = (node, blockEnd) => {
      node.style.bottom = blockEnd;
      node.style.right = position === 'right' ? '22px' : 'auto';
      node.style.left = position === 'left' ? '22px' : 'auto';
    };

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', custom ? `${labels.openAria}: ${custom}` : labels.openAria);
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'wimo-support-panel');
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.6 9.6 0 0 1-3.5-.7L3 21l1.8-4.6A8.3 8.3 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z"/></svg><span></span>';
    button.querySelector('span').textContent = openLabel;
    place(button, '22px');
    Object.assign(button.style, {
      position: 'fixed', zIndex: '2147483646',
      display: 'inline-flex', alignItems: 'center', gap: '8px', border: '0', borderRadius: '999px',
      padding: '13px 18px', minHeight: '48px', cursor: 'pointer', font: '700 15px/1 system-ui, sans-serif',
      color: '#fff', background: `linear-gradient(135deg,${tint(color, 0.16)},${shade(color, 26)})`,
      boxShadow: `0 12px 34px ${shade(color, 40)}66`,
    });
    const svg = button.querySelector('svg');
    Object.assign(svg.style, { width: '20px', height: '20px' });

    let panel = null;
    const close = () => {
      if (!panel) return;
      panel.remove(); panel = null;
      button.setAttribute('aria-expanded', 'false');
      button.querySelector('span').textContent = openLabel;
    };
    const open = () => {
      panel = document.createElement('div');
      panel.id = 'wimo-support-panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', labels.panel);
      place(panel, '80px');
      Object.assign(panel.style, {
        position: 'fixed', zIndex: '2147483647',
        width: 'min(380px, calc(100vw - 32px))', height: 'min(620px, calc(100vh - 118px))',
        background: '#f7f6fb', borderRadius: '20px', overflow: 'hidden',
        boxShadow: '0 28px 80px rgba(29,23,74,.28)', border: '1px solid #e6e2f4',
      });
      const frame = document.createElement('iframe');
      frame.src = `${origin}/p/${slug}/embed?lang=${lang}`;
      frame.title = labels.panel;
      frame.loading = 'lazy';
      frame.setAttribute('allow', 'clipboard-write');
      Object.assign(frame.style, { width: '100%', height: '100%', border: '0', display: 'block' });
      panel.append(frame);
      document.body.append(panel);
      button.setAttribute('aria-expanded', 'true');
      button.querySelector('span').textContent = labels.close;
      frame.focus();
    };
    button.addEventListener('click', () => panel ? close() : open());
    addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

    const attach = () => document.body.append(button);
    if (document.body) attach(); else addEventListener('DOMContentLoaded', attach, { once: true });
  }

  loadProfile().then(mount);
})();
