import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixPuzzle } from './support';

// No transitions, so that colours are final when they are measured.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const cellAt = (page: Page, index: number): Locator => page.getByRole('gridcell').nth(index);
const notes = (page: Page): Locator => page.getByRole('button', { name: 'Notes', exact: true });
const undo = (page: Page): Locator => page.getByRole('button', { name: 'Undo', exact: true });
const status = (page: Page): Locator => page.getByRole('status');
const place = (index: number): string => `Row ${Math.floor(index / 9) + 1}, column ${(index % 9) + 1}`;

/** Opens the page and returns the empty cells. */
async function open(page: Page): Promise<number[]> {
  await fixPuzzle(page);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const digits = await page.getByRole('gridcell').allTextContents();
  return digits.flatMap((digit, cell) => (digit === '' ? [cell] : []));
}

const type = async (page: Page, keys: string): Promise<void> => {
  for (const key of keys) await page.keyboard.press(key);
};

for (const [width, height, text] of [[320, 568, '100%'], [320, 568, '200%'], [375, 667, '100%'], [1280, 800, '100%']] as const) {
  test(`nine notes fit a cell in three rows of three at ${width} with text at ${text} (AC13, AC24)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const [cell] = await open(page);
    await page.evaluate((size) => void (document.documentElement.style.fontSize = size), text);
    await notes(page).click();
    await cellAt(page, cell).click();
    await type(page, '987654321');
    await expect(cellAt(page, cell)).toHaveAccessibleName(`${place(cell)}, notes 1, 2, 3, 4, 5, 6, 7, 8, 9`);

    const { outer, inner } = await cellAt(page, cell).evaluate((el) => {
      const boxOf = (part: Element | Range) => {
        const { left, right, top, bottom } = part.getBoundingClientRect();
        return { left, right, top, bottom };
      };
      // Across: the drawn text itself. Down: its line, because a range also counts the font's empty space around digits.
      const inner = [...el.querySelectorAll('.notes > *')].map((note) => {
        const range = document.createRange();
        range.selectNodeContents(note);
        const { left, right } = boxOf(range);
        const { top, bottom } = boxOf(note);
        return { digit: note.textContent, left, right, top, bottom };
      });
      return { outer: boxOf(el), inner };
    });
    expect(inner.map(({ digit }) => digit).join('')).toBe('123456789');
    inner.forEach((note, index) => {
      expect(note.left).toBeGreaterThanOrEqual(outer.left);
      expect(note.right).toBeLessThanOrEqual(outer.right);
      expect(note.top).toBeGreaterThanOrEqual(outer.top);
      expect(note.bottom).toBeLessThanOrEqual(outer.bottom);
      if (index % 3 > 0) expect(note.left).toBeGreaterThanOrEqual(inner[index - 1].right);
      if (index >= 3) expect(note.top).toBeGreaterThanOrEqual(inner[index - 3].bottom);
    });
  });
}

test('a note stays at its place when others come and go (AC13)', async ({ page }) => {
  const [cell] = await open(page);
  await cellAt(page, cell).click();
  await type(page, 'n5');
  const five = cellAt(page, cell).getByText('5');
  const before = await five.boundingBox();
  await type(page, '19');
  expect(await five.boundingBox()).toEqual(before);
  await type(page, '1');
  expect(await five.boundingBox()).toEqual(before);
  await expect(cellAt(page, cell)).toHaveAccessibleName(`${place(cell)}, notes 5, 9`);
});

test('works with the mouse alone, and keeps the keyboard in the board (AC13, AC14)', async ({ page }) => {
  const [first, second] = await open(page);
  const key = (digit: string): Locator => page.locator(`#pad [value="${digit}"]`);
  await cellAt(page, first).click();
  await notes(page).click();
  await expect(notes(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(status(page)).toHaveText('Notes on.');
  await expect(cellAt(page, first)).toBeFocused();
  await key('1').click();
  await key('2').click();
  await cellAt(page, second).click();
  await cellAt(page, first).getByText('2').click(); // On the note itself.
  await expect(cellAt(page, first)).toBeFocused();
  await notes(page).click();
  await expect(status(page)).toHaveText('Notes off.');
  await key('3').click();
  await expect(cellAt(page, first)).toHaveText('3');

  await cellAt(page, second).click();
  await undo(page).click();
  await expect(status(page)).toHaveText('Last move undone.');
  await expect(cellAt(page, first)).toHaveAccessibleName(`${place(first)}, notes 1, 2`);
  await expect(cellAt(page, first)).toBeFocused();
  await undo(page).click();
  await undo(page).click();
  await expect(cellAt(page, first)).toHaveAccessibleName(`${place(first)}, empty`);
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
});

test('works with the keyboard alone, and Undo keeps the focus when nothing is left (AC14, AC21)', async ({ page }) => {
  const [first, second] = await open(page);
  await cellAt(page, first).focus();
  await type(page, 'n1');
  await cellAt(page, second).focus();
  await type(page, '2');
  await page.keyboard.press('Control+z');
  await expect(cellAt(page, second)).toHaveAccessibleName(`${place(second)}, empty`);
  await page.keyboard.press('Shift+Meta+z');
  await page.keyboard.press('Shift+Control+z');
  await expect(cellAt(page, first)).toHaveAccessibleName(`${place(first)}, notes 1`);
  await expect(cellAt(page, second)).toHaveAccessibleName(`${place(second)}, empty`);
  await page.keyboard.press('Meta+z');
  await expect(cellAt(page, first)).toHaveAccessibleName(`${place(first)}, empty`);
  await expect(cellAt(page, first)).toBeFocused();

  await type(page, '3');
  await page.locator('#pad [value="0"]').focus();
  await page.keyboard.press('Tab');
  await expect(notes(page)).toBeFocused();
  await page.keyboard.press('n'); // Not in the board, so not a shortcut.
  await page.keyboard.press('Control+z');
  await expect(notes(page)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(notes(page)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Tab');
  await expect(undo(page)).toBeFocused();
  await expect(undo(page)).toHaveCSS('outline-width', '3px');
  await page.keyboard.press('Enter');
  await expect(cellAt(page, first)).toHaveAccessibleName(`${place(first)}, empty`);
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(undo(page)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(undo(page)).toBeFocused();
});

test('one press of Enter on a pad or action button is one action, however long it is held (AC21)', async ({ page }) => {
  const [first, second] = await open(page);
  const hold = async (button: Locator): Promise<void> => {
    await button.focus();
    for (let press = 0; press < 4; press += 1) await page.keyboard.down('Enter'); // All but the first are repeats.
    await page.keyboard.up('Enter');
  };
  for (const cell of [first, second]) {
    await cellAt(page, cell).click();
    await type(page, '4');
  }
  await hold(undo(page));
  await expect(cellAt(page, second)).toHaveText('');
  await expect(cellAt(page, first)).toHaveText('4');
  // An even number of actions would leave these two as they were.
  await hold(notes(page));
  await expect(notes(page)).toHaveAttribute('aria-pressed', 'true');
  await hold(page.locator('#pad [value="7"]'));
  await expect(cellAt(page, second)).toHaveAccessibleName(`${place(second)}, notes 7`);
});

test('quick taps do not zoom the page, but pinching does (AC24)', async ({ page }) => {
  await open(page);
  for (const area of ['#board', '#pad', '#actions']) await expect(page.locator(area)).toHaveCSS('touch-action', 'manipulation');
});

test('warns about notes, and a new game starts with Notes off and nothing to undo (AC12)', async ({ page }) => {
  const [cell] = await open(page);
  await cellAt(page, cell).click();
  await type(page, 'n1');
  await page.locator('#new-game').click();
  await expect(page.getByText('Your current game will be lost.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notes(page)).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#new-game').click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(notes(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.notes')).toHaveCount(0);
});

for (const [colorScheme, accent, onAccent, surface, muted, text, peer] of [
  ['light', 'rgb(67, 56, 202)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)', 'rgb(85, 91, 110)', 'rgb(23, 25, 35)', 'rgb(238, 240, 251)'],
  ['dark', 'rgb(165, 180, 252)', 'rgb(23, 25, 35)', 'rgb(25, 28, 38)', 'rgb(163, 169, 189)', 'rgb(236, 238, 246)', 'rgb(35, 40, 56)'],
] as const) {
  test(`Notes shows that it is on with a check icon too, and Undo that it is unavailable, ${colorScheme} (AC23, AC27)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const [cell, other] = await open(page);
    const look = (button: Locator) =>
      button.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
    const check = notes(page).locator('svg');
    await expect(check).toBeHidden();
    expect(await look(notes(page))).toEqual([surface, text]);
    expect(await look(undo(page))).toEqual([surface, muted]);
    await undo(page).hover();
    expect(await look(undo(page))).toEqual([surface, muted]);

    await cellAt(page, cell).click();
    await type(page, 'n1');
    await expect(check).toBeVisible();
    expect(await look(notes(page))).toEqual([accent, onAccent]);
    await expect(check).toHaveCSS('stroke', onAccent);
    await expect(check).toHaveCSS('fill', 'none');
    expect(await look(undo(page))).toEqual([surface, text]);
    await undo(page).hover();
    expect(await look(undo(page))).toEqual([peer, text]);

    // `muted` is not readable enough on the selected cell.
    await expect(cellAt(page, cell).locator('.notes')).toHaveCSS('color', text);
    await cellAt(page, other).click();
    await expect(cellAt(page, cell).locator('.notes')).toHaveCSS('color', muted);
  });
}

for (const [width, height] of [[320, 568], [375, 667], [1280, 800]] as const) {
  test(`the action row is even and does not move, with two buttons and with three, at ${width} (AC18, AC19)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const boxes = () =>
      page.locator('#actions button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    const row = await page.locator('#actions').boundingBox();
    for (const count of [2, 3]) {
      if (count === 3) {
        // The Pause button that T9 brings.
        await page.locator('#actions').evaluate((el) => {
          const pause = document.createElement('button');
          pause.className = 'button';
          pause.textContent = 'Pause';
          el.append(pause);
        });
      }
      const off = await boxes();
      expect(off).toHaveLength(count);
      expect(new Set(off.map((box) => box.y)).size).toBe(1);
      const widths = off.map((box) => box.width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
      expect(off[count - 1].right).toBeCloseTo((row?.x ?? 0) + (row?.width ?? 0), 0);
      await notes(page).click();
      expect(await boxes()).toEqual(off);
      await notes(page).click();
    }
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('adds a note and undoes it with taps', async ({ page }) => {
    const [cell] = await open(page);
    await notes(page).tap();
    await cellAt(page, cell).tap();
    await page.locator('#pad [value="7"]').tap();
    await expect(cellAt(page, cell)).toHaveAccessibleName(`${place(cell)}, notes 7`);
    await undo(page).tap();
    await expect(cellAt(page, cell)).toHaveAccessibleName(`${place(cell)}, empty`);
    await expect(cellAt(page, cell)).toHaveAttribute('aria-selected', 'true');
  });
});
