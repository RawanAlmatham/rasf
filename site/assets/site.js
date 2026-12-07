// The site's one script: the download links follow the newest published release.
// Without it, or when the answer does not come, every link opens the page of the releases.
(() => {
  // The list, newest first, and not "latest": that one leaves out a release marked as a pre-release.
  const RELEASES = 'https://api.github.com/repos/qunaieer/rasf/releases?per_page=1';
  /** How the file of each download ends (docs/releasing.md). */
  const ENDS = {
    setup: '_x64-setup.exe',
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
