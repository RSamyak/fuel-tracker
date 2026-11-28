// Paints the theme before the page is drawn, so a dark device never flashes light.  A classic script in
// <head>, after lekha.css, so it runs first.  With no choice stored, the theme follows the system.
(() => {
  const key = `lekha:theme:${new URL(".", location.href).pathname}`;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const get = () => localStorage.getItem(key) ?? "";
  function paint() {
    const root = document.documentElement;
    root.dataset.theme = get() || (system.matches ? "dark" : "light");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--card").trim();
  }
  globalThis.lekhaTheme = {
    get,
    set(choice) {
      if (choice) localStorage.setItem(key, choice);
      else localStorage.removeItem(key);
      paint();
    },
  };
  system.addEventListener("change", paint);
  paint();
})();
