// Цвет и свет выставляются до первой отрисовки, чтобы при запуске не мелькала чужая тема. Записывает их applyTheme в src/lib/store.ts.
try {
  const [color, theme] = JSON.parse(localStorage.look), d = document.documentElement.dataset;
  d.color = color;
  d.theme = theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
} catch { /* первый запуск */ }
