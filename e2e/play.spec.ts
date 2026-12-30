import { expect, test, type Locator, type Page } from '@playwright/test';
import { findSolutions } from '../src/core/grid';
import { fixPuzzle } from './support';

// No transitions, so that colours are final when they are measured.
test.use({ contextOptions: { reducedMotion: 'reduce' }, colorScheme: 'light' });

const RING = '3px solid rgb(67, 56, 202)';
const OUTLINE = '2px solid rgb(67, 56, 202)';

interface Puzzle {
  readonly givens: readonly number[];
  readonly solution: readonly number[];
  readonly empty: readonly number[];
}

async function open(page: Page): Promise<Puzzle> {
  await fixPuzzle(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  const givens = (await page.getByRole('gridcell').allTextContents()).map(Number);
  return {
    givens,
    solution: findSolutions(givens, 1).solutions[0],
    empty: givens.flatMap((digit, cell) => (digit === 0 ? [cell] : [])),
  };
}

const cellAt = (page: Page, index: number): Locator => page.getByRole('gridcell').nth(index);
const key = (page: Page, name: string): Locator => page.locator('#pad').getByRole('button', { name, exact: true });
const outlineOf = (locator: Locator): Promise<string> => locator.evaluate((el) => getComputedStyle(el).outline);
const fillOf = (locator: Locator): Promise<string> => locator.evaluate((el) => getComputedStyle(el).backgroundColor);

/** An empty cell, and a given in its row, whose digit it can repeat. */
function rowRepeat({ givens, empty }: Puzzle): { cell: number; given: number } {
  const cell = empty.find((index) => index >= 36) ?? empty[0];
  const rowStart = cell - (cell % 9);
  return { cell, given: givens.findIndex((digit, index) => index >= rowStart && digit !== 0) };
}

test('plays a full game with the mouse and pad, with no request or error (AC5, AC6, AC10)', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  await page.setViewportSize({ width: 320, height: 568 });
  const { givens, solution, empty } = await open(page);
  page.on('request', (request) => problems.push(request.url()));
  const status = page.getByRole('status');
  await expect(page.locator('#meta')).toBeVisible();
  await expect(page.locator('#level')).toHaveText('Easy');
  await expect(status).toHaveText('Select a cell to start.');
  await expect(page.locator('[aria-selected]')).toHaveCount(0);
  const height = (await status.boundingBox())?.height;

  const [last, ...rest] = empty;
  for (const index of rest) {
    await cellAt(page, index).click();
    await key(page, String(solution[index])).click();
  }
  await expect(status).toHaveText('');
  expect((await status.boundingBox())?.height).toBe(height);

  // The last cell first gets a digit that must repeat, because every other cell is right.
  await cellAt(page, last).click();
  await key(page, String((solution[last] % 9) + 1)).click();
  await expect(status).toHaveText('Board full, but some numbers repeat.');
  expect((await status.boundingBox())?.height).toBe(height); // One line, at the narrowest width.

  await key(page, String(solution[last])).click();
  await expect(page.getByRole('gridcell')).toHaveText(solution.map(String));
  await expect(page.locator('[aria-invalid]')).toHaveCount(0);
  await expect(status).toHaveText('');
  await expect(page.locator('[aria-readonly="true"]')).toHaveCount(givens.filter(Boolean).length);
  expect(problems).toEqual([]);
});

test('plays with the keyboard alone, with a visible focus (AC21, AC23)', async ({ page }) => {
  const { solution, empty } = await open(page);
  const board = page.getByRole('grid', { name: 'Sudoku board' });
  const [first] = empty;
  const last = empty[empty.length - 1];

  // The header comes before the board.
  for (const name of ['New game', 'Dark theme']) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name })).toBeFocused();
    expect(await outlineOf(page.getByRole('button', { name }))).toBe(RING);
  }
  await page.keyboard.press('Tab');
  await expect(cellAt(page, first)).toBeFocused();
  await expect(cellAt(page, first)).toHaveAttribute('aria-selected', 'true');
  expect(await outlineOf(cellAt(page, first))).toBe(RING);
  expect(await outlineOf(board)).toBe(OUTLINE);
  await page.keyboard.press('Shift+Numpad5'); // Playwright's way to press a keypad digit with Num Lock on.
  await expect(cellAt(page, first)).toHaveText('5');
  await page.keyboard.press('Backspace');
  await expect(cellAt(page, first)).toHaveText('');

  // On the pad: the selection stays, the board outline goes, and Enter presses the key.
  await page.keyboard.press('Tab');
  await expect(key(page, '1')).toBeFocused();
  expect(await outlineOf(key(page, '1'))).toBe(RING);
  expect(await outlineOf(board)).not.toBe(OUTLINE);
  expect(await outlineOf(cellAt(page, first))).toBe(RING);
  await page.keyboard.press('Enter');
  await expect(key(page, '1')).toBeFocused();
  await expect(cellAt(page, first)).toHaveText('1');

  // Back into the board, which is one Tab stop, and through all of it.
  await page.keyboard.press('Shift+Tab');
  await expect(cellAt(page, first)).toBeFocused();
  await page.keyboard.press('Control+Home');
  for (let index = 0; index < 81; index += 1) {
    await expect(cellAt(page, index)).toBeFocused();
    if (empty.includes(index) && index !== last) await page.keyboard.press(String(solution[index]));
    if (index % 9 < 8) await page.keyboard.press('ArrowRight');
    else if (index < 80) {
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Home');
    }
  }
  await page.keyboard.press('Tab');
  await expect(key(page, '1')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(cellAt(page, 80)).toBeFocused();

  // The last empty cell solves it, which moves the focus to the solved panel.
  for (let row = 8; row > Math.floor(last / 9); row -= 1) await page.keyboard.press('ArrowUp');
  for (let column = 8; column > last % 9; column -= 1) await page.keyboard.press('ArrowLeft');
  await expect(cellAt(page, last)).toBeFocused();
  await page.keyboard.press(String(solution[last]));
  await expect(page.getByRole('gridcell')).toHaveText(solution.map(String));
  await expect(page.getByRole('heading', { name: 'Solved' })).toBeFocused();
});

test('keeps the keyboard working in the board after a pad key is clicked (AC7, AC21)', async ({ page }) => {
  const { empty } = await open(page);
  const cell = cellAt(page, empty[0]);
  await cell.click();
  expect(await outlineOf(page.getByRole('grid'))).not.toBe(OUTLINE); // Only for the keyboard.
  await key(page, '4').click();
  await expect(cell).toHaveText('4');
  await expect(cell).toBeFocused();
  await page.keyboard.press('7');
  await expect(cell).toHaveText('7');
});

test('fills by priority and shows every state without colour too (AC7, AC23)', async ({ page }) => {
  const puzzle = await open(page);
  const { cell, given } = rowRepeat(puzzle);
  const digit = puzzle.givens[given];
  const same = puzzle.givens.findIndex((other, index) => other === digit && index !== given);
  await cellAt(page, given).click();
  expect(await fillOf(cellAt(page, given))).toBe('rgb(199, 210, 254)');
  expect(await fillOf(cellAt(page, same))).toBe('rgb(199, 210, 254)');
  expect(await fillOf(cellAt(page, cell))).toBe('rgb(238, 240, 251)');
  expect(await outlineOf(cellAt(page, same))).not.toBe(RING);

  await cellAt(page, cell).click();
  await key(page, String(digit)).click();
  await expect(page.getByRole('status')).toHaveText(`${digit} repeats in this row.`);
  for (const index of [cell, given]) {
    expect(await fillOf(cellAt(page, index))).toBe('rgb(254, 228, 226)');
    await expect(cellAt(page, index)).toHaveCSS('text-decoration-line', 'underline');
    await expect(cellAt(page, index)).toHaveCSS('text-decoration-thickness', '2px');
  }
  expect(await outlineOf(cellAt(page, cell))).toBe(RING);
  await expect(cellAt(page, given)).toHaveCSS('font-weight', '700');
  await expect(cellAt(page, cell)).toHaveCSS('font-weight', '400');
});

test('exposes the grid, its rows and the cell names to assistive technology (AC22)', async ({ page }) => {
  const { givens, empty } = await open(page);
  const grid = page.getByRole('grid', { name: 'Sudoku board' });
  await expect(grid.getByRole('row')).toHaveCount(9);
  await expect(grid.getByRole('gridcell')).toHaveCount(81);
  const place = (index: number): string => `Row ${Math.floor(index / 9) + 1}, column ${(index % 9) + 1}`;
  const given = givens.findIndex((digit) => digit !== 0);
  await expect(cellAt(page, empty[0])).toHaveAccessibleName(`${place(empty[0])}, empty`);
  await expect(cellAt(page, given)).toHaveAccessibleName(`${place(given)}, ${givens[given]}, given`);
});

test.describe('touch', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('selects with one tap and enters with one tap (AC7)', async ({ page }) => {
    const { empty } = await open(page);
    await cellAt(page, empty[3]).tap();
    await expect(cellAt(page, empty[3])).toHaveAttribute('aria-selected', 'true');
    await key(page, '4').tap();
    await expect(cellAt(page, empty[3])).toHaveText('4');
    await key(page, 'Erase').tap();
    await expect(cellAt(page, empty[3])).toHaveText('');
    await expect(cellAt(page, empty[3])).toHaveAttribute('aria-selected', 'true');
  });
});
