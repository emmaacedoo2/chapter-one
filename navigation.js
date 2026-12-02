const menuButton = document.querySelector('.site-menu-toggle');
const siteMenu = document.querySelector('.site-menu');

function setMenuOpen(open) {
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
}

menuButton.addEventListener('click', () => {
  setMenuOpen(menuButton.getAttribute('aria-expanded') !== 'true');
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
    setMenuOpen(false);
    menuButton.focus();
  }
});

siteMenu.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenuOpen(false);
});

if (document.querySelector('[data-spider-hunt]') && !document.querySelector('script[src="corner-hunt.js"]')) {
  const loadHuntScript = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.body.append(script);
  });
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      if (typeof TravelBackend === 'undefined') await loadHuntScript('our-travels-storage.js');
      await loadHuntScript('corner-storage.js');
      await loadHuntScript('corner-hunt.js?v=spider-hunt-8');
      void CornerSync.init({ huntOnly: true });
    } catch (error) { console.error('Could not load the spider hunt.', error); }
  });
}
