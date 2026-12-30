// Sets the saved theme before the first paint, so that the other one is never seen. src/theme.ts saves it, with the
// same key and values; tests/theme.test.ts fails if they differ.
try {
  const theme = localStorage.getItem('sudoku.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // Storage is blocked: the page follows the system setting.
}
