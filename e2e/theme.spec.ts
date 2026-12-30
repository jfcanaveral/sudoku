import { expect, test, type Page } from '@playwright/test';
import { fixPuzzle } from './support';

// No transitions, so that colours are final when they are measured.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const KEY = 'sudoku.theme';
const LIGHT = 'light rgb(246, 247, 251)';
const DARK = 'dark rgb(15, 17, 23)';

const toggle = (page: Page) => page.getByRole('button', { name: 'Dark theme', exact: true });

/** Whether the page is drawn light or dark, by its real colours, and its background. */
const shown = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { backgroundColor, color } = getComputedStyle(document.body);
    const sum = (value: string) => (value.match(/\d+/g) ?? []).reduce((total, part) => total + Number(part), 0);
    return `${sum(backgroundColor) > sum(color) ? 'light' : 'dark'} ${backgroundColor}`;
  });

const saveTheme = async (page: Page, value: string): Promise<void> =>
  void (await page.addInitScript(([key, text]) => localStorage.setItem(key, text), [KEY, value]));

const frames = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { themeFrames: string[] }).themeFrames);

/**
 * Records the background in every frame from the first one, and holds the app's own script back until a frame has
 * been drawn, so that only what the page does before that script can set the theme.
 */
async function recordFrames(page: Page): Promise<{ release: () => void }> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { themeFrames: seen });
    const record = (): void => {
      const colour = document.body ? getComputedStyle(document.body).backgroundColor : 'no body';
      if (seen.at(-1) !== colour) seen.push(colour);
      requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/assets/*.js', async (route) => {
    await held;
    await route.continue();
  });
  return { release };
}

for (const [system, value, expected] of [
  ['light', 'dark', DARK],
  ['dark', 'light', LIGHT],
  ['dark', 'purple', DARK],
  ['light', '<img src=x onerror=alert(1)>', LIGHT],
] as const) {
  test(`draws the first frame right: system ${system}, saved ${value} (AC16, AC30, AB1)`, async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => problems.push(message.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    await page.emulateMedia({ colorScheme: system });
    await saveTheme(page, value);
    const { release } = await recordFrames(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect.poll(async () => (await frames(page)).length).toBeGreaterThan(0);
    const colour = expected.slice(expected.indexOf('rgb'));
    expect(await frames(page)).toEqual([colour]);
    await expect(page.locator('main')).toBeHidden(); // The app has not run yet.
    release();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', String(expected === DARK));
    expect(await frames(page)).toEqual([colour]);
    expect(await shown(page)).toBe(expected);
    expect(problems).toEqual([]);
  });
}

for (const [system, before, after] of [
  ['light', LIGHT, DARK],
  ['dark', DARK, LIGHT],
] as const) {
  test(`switches from ${system}, overrides the system and survives a reload (AC16, AC17, AC30)`, async ({ page }) => {
    const other = system === 'light' ? 'dark' : 'light';
    await page.emulateMedia({ colorScheme: system });
    await page.goto('/');
    expect(await shown(page)).toBe(before);

    // Without a choice, later system changes count.
    await page.emulateMedia({ colorScheme: other });
    expect(await shown(page)).toBe(after);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', String(after === DARK));
    await page.emulateMedia({ colorScheme: system });
    await expect(toggle(page)).toHaveAttribute('aria-pressed', String(before === DARK));

    await toggle(page).click();
    expect(await shown(page)).toBe(after);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', String(after === DARK));

    // With one, they do not.
    for (const colorScheme of [other, system] as const) {
      await page.emulateMedia({ colorScheme });
      expect(await shown(page)).toBe(after);
    }
    await page.reload();
    expect(await shown(page)).toBe(after);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', String(after === DARK));
  });
}

test('shows a moon in light and a sun in dark, inside a 44 px button (AC17)', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const [moon, sun] = [toggle(page).locator('.moon'), toggle(page).locator('.sun')];
  await expect(moon).toBeVisible();
  await expect(sun).toBeHidden();
  await toggle(page).click();
  await expect(moon).toBeHidden();
  await expect(sun).toBeVisible();
  const box = await toggle(page).boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
});

test('keeps the game, the selection and the focus (AC17)', async ({ page }) => {
  await fixPuzzle(page);
  await page.goto('/');
  const cells = page.getByRole('gridcell');
  const cell = cells.nth((await cells.allTextContents()).indexOf(''));
  await cell.click();
  await page.keyboard.press('4');
  const board = () => page.locator('#board').evaluate((el) => el.outerHTML);
  const before = [await board(), await page.getByRole('status').textContent()];

  await toggle(page).click();
  await expect(cell).toBeFocused();
  expect([await board(), await page.getByRole('status').textContent()]).toEqual(before);

  // With the keyboard the focus stays on the button.
  await toggle(page).focus();
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(toggle(page)).toBeFocused();
  }
  expect([await board(), await page.getByRole('status').textContent()]).toEqual(before);
});

test('works when storage is blocked, with no error or log (AB1)', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  expect(await shown(page)).toBe(LIGHT);
  await toggle(page).click();
  expect(await shown(page)).toBe(DARK);
  expect(problems).toEqual([]);
});
