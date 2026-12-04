/* set the theme before first paint so there is no flash */
try {
  var d = JSON.parse(localStorage.getItem('euroai:v3') || '{}');
  document.documentElement.dataset.theme = d.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
} catch (e) { /* storage unavailable: keep default theme */ }
