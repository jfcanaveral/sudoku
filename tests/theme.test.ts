// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';

const KEY = 'sudoku.theme';

// A plain script in public/, which has no exports. Importing it runs it, as the script tag does on the page.
const themeInit = import.meta.glob('../public/theme-init.js');

const root = document.documentElement;
const toggle = (): HTMLElement => document.querySelector<HTMLElement>('#theme')!;
const pressed = (): string | null => toggle().getAttribute('aria-pressed');

/** The system setting, which a test can change while the page is open. */
let system: EventTarget & { matches: boolean };

function setSystem(dark: boolean): void {
  system.matches = dark;
  system.dispatchEvent(new Event('change'));
}

/** Loads the page as a browser does: first the script in the head, then the app. */
async function load(): Promise<void> {
  delete root.dataset.theme;
  const page = new DOMParser().parseFromString(html, 'text/html');
  document.body.replaceChildren(page.querySelector('main')!);
  vi.resetModules();
  await themeInit['../public/theme-init.js']();
  await import('../src/main');
}

const consoleSpies = () => (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name));

beforeEach(() => {
  localStorage.clear();
  system = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe('(prefers-color-scheme: dark)');
    return system;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('without a manual choice (AC16)', () => {
  it('leaves the theme to the system and follows later changes', async () => {
    await load();
    expect(root.dataset.theme).toBeUndefined();
    expect(pressed()).toBe('false');
    setSystem(true);
    expect(root.dataset.theme).toBeUndefined();
    expect(pressed()).toBe('true');
    setSystem(false);
    expect(pressed()).toBe('false');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe('the toggle (AC17)', () => {
  it('is a button named "Dark theme" with both icons hidden from assistive technology', async () => {
    await load();
    expect(toggle().matches('.header-controls > button[type="button"]')).toBe(true);
    expect(toggle().getAttribute('aria-label')).toBe('Dark theme');
    expect([...toggle().children].map((icon) => icon.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
  });

  it.each([
    [false, ['dark', 'light', 'dark']],
    [true, ['light', 'dark', 'light']],
  ])('switches from the theme on screen and back, system dark: %s', async (dark, expected) => {
    system.matches = dark;
    await load();
    for (const theme of expected) {
      toggle().click();
      expect(root.dataset.theme).toBe(theme);
      expect(pressed()).toBe(String(theme === 'dark'));
      expect(localStorage.getItem(KEY)).toBe(theme);
    }
  });

  it('wins over later system changes', async () => {
    await load();
    toggle().click();
    setSystem(true);
    setSystem(false);
    expect(root.dataset.theme).toBe('dark');
    expect(pressed()).toBe('true');
  });

  it('does not take the focus from the board when pressed with a mouse', async () => {
    await load();
    const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    toggle().dispatchEvent(mouseDown);
    expect(mouseDown.defaultPrevented).toBe(true);
  });
});

describe('the saved theme (AC30)', () => {
  it('is set by a script in the head that blocks the first paint', () => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    const script = page.querySelector('head > script[src="/theme-init.js"]');
    expect(script?.getAttributeNames()).toEqual(['src']); // No defer, async or type.
  });

  // Also keeps the key and the values in theme.ts and theme-init.js the same: one writes, the other reads.
  it.each([
    [false, 'dark'],
    [true, 'light'],
  ])('is used after a reload, against the system setting, system dark: %s', async (dark, theme) => {
    system.matches = dark;
    await load();
    toggle().click();
    await load();
    expect(root.dataset.theme).toBe(theme);
    expect(pressed()).toBe(String(theme === 'dark'));

    toggle().click();
    await load();
    expect(root.dataset.theme).toBe(theme === 'dark' ? 'light' : 'dark');
  });
});

describe('a damaged or unavailable theme value (AB1)', () => {
  it.each(['', 'Dark', ' dark', 'dark\n', '"dark"', 'system', 'null', 'light dark', '<img src=x onerror=alert(1)>', '__proto__'])(
    'follows the system for %j',
    async (value) => {
      localStorage.setItem(KEY, value);
      system.matches = true;
      const spies = consoleSpies();
      await load();
      expect(root.dataset.theme).toBeUndefined();
      expect(pressed()).toBe('true');
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    },
  );

  it('follows the system and still switches when storage is blocked, with no error or log', async () => {
    vi.stubGlobal('localStorage', undefined); // So that afterEach restores the real one.
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
    const spies = consoleSpies();
    await load();
    expect(pressed()).toBe('false');
    toggle().click();
    expect(root.dataset.theme).toBe('dark');
    expect(pressed()).toBe('true');
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('still switches when storage is full, with no error or log', async () => {
    await load();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    const spies = consoleSpies();
    const errors = vi.fn();
    window.addEventListener('error', errors);
    toggle().click();
    window.removeEventListener('error', errors);
    expect(setItem).toHaveBeenCalledOnce();
    expect(errors).not.toHaveBeenCalled();
    expect(root.dataset.theme).toBe('dark');
    expect(pressed()).toBe('true');
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
