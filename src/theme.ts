// Switches between light and dark. Without a manual choice the page follows the system setting.
type Theme = 'light' | 'dark';

const STORAGE_KEY = 'sudoku.theme'; // public/theme-init.js reads it before the first paint.

const root = document.documentElement;

function save(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage is blocked or full: the choice lasts until the page closes.
  }
}

export function connectThemeToggle(button: HTMLElement): void {
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  // The attribute is the manual choice. Only this file and theme-init.js set it, and only to a valid theme.
  const isDark = (): boolean => (root.dataset.theme ? root.dataset.theme === 'dark' : systemDark.matches);
  const show = (): void => button.setAttribute('aria-pressed', String(isDark()));

  button.addEventListener('click', () => {
    const theme = isDark() ? 'light' : 'dark';
    root.dataset.theme = theme;
    save(theme);
    show();
  });
  // Keeps the focus where it is when pressed with a mouse or finger.
  button.addEventListener('mousedown', (event) => event.preventDefault());
  systemDark.addEventListener('change', show);
  show();
}
