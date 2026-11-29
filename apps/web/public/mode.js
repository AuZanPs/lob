/* Sets light or dark on <html> before the first paint, so a dark-mode
   visitor never sees a white flash. A saved choice wins; otherwise the
   system setting decides. Loaded as a file: the CSP allows no inline code. */
(function () {
  var saved = null;
  try {
    saved = window.localStorage.getItem('lob-mode');
  } catch (e) {
    saved = null;
  }
  var dark =
    saved === 'dark' ||
    (saved !== 'light' &&
      !!window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.setAttribute('data-mode', dark ? 'dark' : 'light');
  if (dark) root.classList.add('dark');
})();
