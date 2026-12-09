// The site's one script: the menu on small screens, and download links that follow the
// newest published release. Without it, or when the answer does not come, every download
// link opens the page of the releases.

// On a small screen the menu is a panel that slides in from the side (style.css).
(() => {
  const button = document.querySelector('.burger');
  const menu = document.getElementById('menu');
  if (!button || !menu) return;
  const root = document.documentElement;
  const isOpen = () => root.classList.contains('menu-open');
  const set = (open) => {
    root.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? button.dataset.close : button.dataset.open);
  };
  button.addEventListener('click', () => {
    set(!isOpen());
    if (isOpen()) menu.querySelector('a')?.focus({ preventScroll: true });
  });
  document.querySelector('.scrim')?.addEventListener('click', () => set(false));
  menu.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) set(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    set(false);
    button.focus();
  });
  // Wide again: the menu is the row in the bar, never an open panel.
  matchMedia('(min-width: 900px)').addEventListener('change', (wide) => {
    if (wide.matches) set(false);
  });
})();

(() => {
  // The list, newest first, and not "latest": that one leaves out a release marked as a pre-release.
  const RELEASES = 'https://api.github.com/repos/qunaieer/rasf/releases?per_page=1';
  /** How the file of each download ends (docs/releasing.md). */
  const ENDS = {
    setup: '_x64-setup.exe',
    portable: '_x64_portable.zip',
    macArm: '_aarch64.dmg',
    macIntel: '_x64.dmg',
    deb: '_amd64.deb',
    rpm: '_x86_64.rpm',
    appimage: '_amd64.AppImage',
  };

  const links = document.querySelectorAll('a[data-asset]');
  if (links.length === 0) return;

  fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } })
    .then((answer) => (answer.ok ? answer.json() : undefined))
    .then((list) => {
      const release = Array.isArray(list) ? list[0] : undefined;
      if (!release || !Array.isArray(release.assets)) return;
      const file = (key) =>
        release.assets.find(
          (asset) => typeof asset.name === 'string' && asset.name.endsWith(ENDS[key]),
        );
      for (const link of links) {
        const found = file(link.dataset.asset);
        if (found) link.href = found.browser_download_url;
      }
      // The large button at the top downloads at once where one file fits the system.
      const hero = document.querySelector('a[data-hero]');
      const installer = file('setup');
      if (hero && installer && document.documentElement.dataset.os === 'windows')
        hero.href = installer.browser_download_url;
      const version = document.querySelector('[data-version]');
      const shown = document.querySelector('[data-release]');
      if (version && shown && typeof release.tag_name === 'string') {
        version.textContent = release.tag_name.replace(/^v/, '');
        shown.hidden = false;
      }
    })
    .catch(() => {});
})();
