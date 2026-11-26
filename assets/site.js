(() => {
  const viewToggle = document.querySelector('.view-toggle');
  if (viewToggle) {
    const body = document.body;
    function setView(active) {
      if (body.classList.contains('immersive-view') === active) return;
      body.classList.toggle('immersive-view', active);
      const label = active ? 'Exit immersive view' : 'Enter immersive view';
      viewToggle.setAttribute('aria-label', label);
      viewToggle.setAttribute('aria-pressed', String(active));
      viewToggle.title = label;
      document.dispatchEvent(new Event('atlasviewchange'));
    }
    viewToggle.addEventListener('click', async () => {
      const opening = !body.classList.contains('immersive-view');
      setView(opening);
      try {
        if (opening && document.fullscreenEnabled) await document.documentElement.requestFullscreen();
        else if (!opening && document.fullscreenElement) await document.exitFullscreen();
      } catch {
        // Embedded browsers can limit native full screen. The in-page view stays usable.
      }
    });
    document.addEventListener('fullscreenchange', () => setView(Boolean(document.fullscreenElement)));
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !document.fullscreenElement) setView(false);
    });
    window.addEventListener('pageshow', () => { if (!document.fullscreenElement) setView(false); });
    viewToggle.hidden = false;
  }
  const menu = document.querySelector('.site-menu');
  if (!menu) return;
  document.addEventListener('pointerdown', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener('focusin', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
  window.addEventListener('pageshow', () => { menu.open = false; });
})();
