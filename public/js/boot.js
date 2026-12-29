// Sets the theme before the page shows, and asks for the products early when they didn't come with the page.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { return localStorage.getItem('sillage.theme'); } catch { return null; } };
  const apply = () => {
    document.documentElement.dataset.theme = saved() ?? (system.matches ? 'dark' : 'light');
    dispatchEvent(new Event('themechange'));
  };
  apply();
  system.addEventListener('change', apply);
})();
if (/^\/($|perfume\/)/.test(location.pathname) && !document.getElementById('products')) {
  window.firstProducts = fetch('/api/products').then(r => (r.ok ? r.json() : null)).catch(() => null);
}
