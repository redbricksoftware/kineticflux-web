// meta/scripts/static-assets/theme.js
// Sets the colour theme before the page is drawn, so a dark page does not flash
// white. Load it in <head> without defer or async. It is a file because the
// production content security policy of web allows no inline scripts.
(function () {
  try {
    var theme = localStorage.getItem('kf_manual_theme');
    var dark =
      theme === 'dark' ||
      ((!theme || theme === 'system') && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  } catch (e) {
    // No storage: the light theme stays.
  }
})();
