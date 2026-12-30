import { expect, test, type Page } from '@playwright/test';
import { findSolutions } from '../src/core/grid';
import { fixPuzzle } from './support';

// The board is left out of print, and hidden when the player leaves the page.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const M10 = 'The board is not included when printing.';

async function open(page: Page): Promise<void> {
  await fixPuzzle(page);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}

/** Enters a digit that repeats, so that the status line has a digit too, and three notes in the next empty cell. */
async function play(page: Page): Promise<void> {
  const cells = page.getByRole('gridcell');
  const digits = await cells.allTextContents();
  const [first, second] = digits.flatMap((digit, cell) => (digit === '' ? [cell] : []));
  await cells.nth(second).click();
  for (const key of 'n159n') await page.keyboard.press(key);
  await cells.nth(first).click();
  await page.keyboard.press(digits.slice(0, 9).find((digit) => digit !== '') ?? '');
  await expect(page.getByRole('status')).toContainText('repeats in this');
}

async function solve(page: Page): Promise<void> {
  const cells = page.getByRole('gridcell');
  const givens = (await cells.allTextContents()).map(Number);
  const [solution] = findSolutions(givens, 1).solutions;
  for (const [cell, digit] of givens.entries()) {
    if (digit !== 0) continue;
    await cells.nth(cell).click();
    await page.keyboard.press(String(solution[cell]));
  }
}

const press = (page: Page, name: string): Promise<void> => page.getByRole('button', { name, exact: true }).click();

const STATES: readonly [string, (page: Page) => Promise<void>, RegExp?][] = [
  ['a new game', async () => {}],
  ['a game in play', play],
  ['a paused game', async (page) => { await play(page); await press(page, 'Pause'); }],
  ['an open dialog', async (page) => { await play(page); await press(page, 'New game'); }],
  ['a solved game', solve, /^Solved You completed this easy puzzle\. Time: \d:\d\d$/],
];

for (const [state, reach, extra = /^$/] of STATES) {
  test(`prints ${state} without the board, readable from the dark theme too (AC38)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page);
    await expect(page.getByText(M10)).toBeHidden();
    await press(page, 'Dark theme'); // To light and back, so that dark is also the player's own choice.
    await press(page, 'Dark theme');
    await reach(page);

    // Printing for real neither moves the focus nor changes the game.
    const now = () => page.evaluate(() => [document.activeElement?.outerHTML, document.querySelector('#board')?.outerHTML]);
    const before = await now();
    for (const landscape of [false, true]) {
      const pdf = (await page.pdf({ landscape })).toString('latin1');
      expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    }
    expect(await now()).toEqual(before);

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByText(M10)).toBeVisible();
    const parts = '#board, #status, #pad, #actions, #new-game-dialog, button';
    expect(await page.locator(parts).filter({ visible: true }).count()).toBe(0);
    const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    const [head, rest = ''] = text.split(` ${M10}`);
    expect(head).toMatch(/^Sudoku Easy · Time \d:\d\d$/);
    expect(rest.trim()).toMatch(extra);

    // Browsers leave out backgrounds, so the text must be dark by itself.
    const lightest = await page.locator('main').evaluate((main) => {
      const seen = [main, ...main.querySelectorAll<HTMLElement>('*')].filter((el) => el.checkVisibility());
      return Math.max(...seen.flatMap((el) => (getComputedStyle(el).color.match(/\d+/g) ?? []).slice(0, 3).map(Number)));
    });
    expect(lightest).toBeLessThan(0x80);
  });
}

// The events are simulated: Playwright makes every page believe that it has the focus.
test('hides the board on leaving, keeps the focus in the open dialog, and stays paused after it closes (AC37)', async ({ page }) => {
  await open(page);
  await play(page);
  await press(page, 'New game');
  await expect(page.getByRole('radio', { name: 'Easy' })).toBeFocused();
  await expect(page.locator('.cell')).toHaveCount(81); // Moving into the dialog is not leaving.
  const left = await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    return document.querySelectorAll('.cell').length;
  });
  expect(left).toBe(0);
  await expect(page.getByRole('radio', { name: 'Easy' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'New game' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await press(page, 'Resume');
  await expect(page.locator('.cell')).toHaveCount(81);
});
