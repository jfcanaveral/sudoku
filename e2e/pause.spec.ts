import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixPuzzle } from './support';

// No transitions, so that colours are final when they are measured.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const cells = (page: Page): Locator => page.getByRole('gridcell');
const time = (page: Page): Locator => page.getByRole('timer');
const button = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true });
const board = (page: Page): Promise<string> => page.locator('#board').evaluate((el) => el.outerHTML);

/** Opens the page and returns the empty cells. */
async function open(page: Page): Promise<number[]> {
  await fixPuzzle(page);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const digits = await cells(page).allTextContents();
  return digits.flatMap((digit, cell) => (digit === '' ? [cell] : []));
}

/** Enters a digit in the first empty cell and two notes in the second, which stays selected, with Notes on. */
async function play(page: Page, [first, second]: readonly number[]): Promise<void> {
  await cells(page).nth(first).click();
  await page.keyboard.press('4');
  await cells(page).nth(second).click();
  for (const key of 'n15') await page.keyboard.press(key);
}

test('counts from the moment the puzzle shows, but not a long gap, a pause or a solved game (AC33)', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.clock.pauseAt(Date.now() + 60_000); // One long gap. From here the time passes only when told to.
  const start = Number((await time(page).textContent())?.split(':')[1]);
  const shows = (seconds: number): Promise<void> => expect(time(page)).toHaveText(`0:${String(start + seconds).padStart(2, '0')}`);
  expect(start).toBeLessThan(30);
  await page.clock.runFor(2000);
  await shows(2);
  await page.clock.fastForward('01:00:00'); // As when a laptop is closed: the page gets no ticks meanwhile.
  await shows(2);
  await button(page, 'New game').click();
  await page.clock.runFor(3000);
  await shows(5);
  await page.keyboard.press('Escape');
  await button(page, 'Pause').click();
  await page.clock.runFor(4000);
  await shows(5);
  await button(page, 'Resume').click();
  await page.clock.runFor(1000);
  await shows(6);
});

/** Pauses and resumes, and compares every place on the page to the last fraction of a pixel. */
async function expectNothingMoves(page: Page, fits = true): Promise<void> {
  await play(page, await open(page));
  const boxes = () =>
    page.evaluate(() => ({
      parts: [...document.querySelectorAll('#board, #status, .panel, .header *, .panel *')]
        .filter((el) => el.id !== 'time')
        .map((el) => [el.id || el.className || el.tagName, JSON.stringify(el.getBoundingClientRect())].join(' ')),
      page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    }));
  const before = await boxes();
  await button(page, 'Pause').click();
  await expect(button(page, 'Resume')).toBeVisible();
  expect(await boxes()).toEqual(before);

  const cover = await page.locator('#paused').evaluate((el) => {
    const [own, around] = [el, el.parentElement!].map((part) => part.getBoundingClientRect());
    return { gaps: [own.left - around.left, own.top - around.top, around.right - own.right, around.bottom - own.bottom] };
  });
  for (const gap of cover.gaps) expect(gap).toBeCloseTo(2, 1); // Only the board's border.
  const resume = await button(page, 'Resume').boundingBox();
  expect(Math.min(resume?.width ?? 0, resume?.height ?? 0)).toBeGreaterThanOrEqual(44);
  if (fits) expect(before.page[1]).toBeLessThanOrEqual(page.viewportSize()!.height);

  await button(page, 'Resume').click();
  expect(await boxes()).toEqual(before);
}

for (const [width, height] of [[320, 568], [375, 667], [768, 1024], [900, 800], [1280, 800]] as const) {
  test(`the cover takes exactly the place of the board, and nothing moves, at ${width}x${height} (AC19, AC20, AC34)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await expectNothingMoves(page);
  });
}

test.describe('phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('the cover takes exactly the place of the board, and nothing moves (AC20, AC34)', async ({ page }) => {
    await expectNothingMoves(page, false); // The panel beside the board may be higher than the screen.
  });
});

test.describe('text at 200%', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height, size] of [[320, 568, 296], [640, 340, 280]] as const) {
    test(`the cover holds its text on a board of ${size} px (AC24)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
      await button(page, 'Pause').click();
      const { board, spills } = await page.locator('#paused').evaluate((el) => {
        const outer = el.parentElement!.getBoundingClientRect();
        const spills = [...el.children].filter((part) => {
          const box = part.getBoundingClientRect();
          // 7 px: the board's border, and the focus ring with its offset.
          const inside = box.top >= outer.top + 7 && box.bottom <= outer.bottom - 7 && box.left >= outer.left && box.right <= outer.right;
          return !inside || part.scrollWidth > part.clientWidth;
        });
        return { board: outer.width, spills: spills.length };
      });
      expect(board).toBeCloseTo(size, 0);
      expect(spills).toBe(0);
    });
  }
});

test('leaves no digit or note in the page or for assistive technology (AC34)', async ({ page }) => {
  const [first, second] = await open(page);
  await play(page, [first, second]);
  await page.keyboard.press('n');
  await cells(page).nth(first).click();
  const row = (await cells(page).allTextContents()).slice(first - (first % 9), first - (first % 9) + 9);
  const repeated = row.find((digit) => /^[1-35-9]$/.test(digit)) ?? '';
  await page.keyboard.press(repeated);
  await expect(page.getByRole('status')).toHaveText(`${repeated} repeats in this row.`);
  await button(page, 'Pause').click();

  await expect(page.getByRole('status')).toHaveText('');
  await expect(page.locator('[role="grid"], [role="row"], [role="gridcell"], .cell, .notes')).toHaveCount(0);
  // Chrome's own accessibility tree. Playwright's snapshot also lists what is inert.
  const client = await page.context().newCDPSession(page);
  const { nodes } = await client.send('Accessibility.getFullAXTree');
  const heard = nodes.filter((node) => !node.ignored).map((node) => `${node.role?.value}: ${node.name?.value ?? ''}`);
  expect(heard).toEqual(expect.arrayContaining(['heading: Paused', 'button: Resume', 'button: New game']));
  const withDigit = heard.filter((text) => /\d/.test(text));
  expect(withDigit.length).toBeGreaterThan(0);
  for (const text of withDigit) expect(text).toMatch(/^(?:StaticText|InlineTextBox): 0:0\d$/); // Only the time.
  expect(heard.filter((text) => /^(?:grid|row|gridcell):|Erase|Notes|Undo|button: Pause$/.test(text))).toEqual([]);
  await expect(button(page, 'Resume')).toHaveAccessibleDescription('Paused The board is hidden until you resume.');
});

test('the pad and actions cannot be used while paused, by pointer or keyboard (AC35)', async ({ page }) => {
  await play(page, await open(page));
  const before = await board(page);
  await page.keyboard.press('p');
  await expect(button(page, 'Resume')).toBeFocused();
  for (const name of ['#pad [value="7"]', '#pad .erase', '#notes', '#undo', '#pause']) {
    const box = await page.locator(name).boundingBox();
    await page.mouse.click((box?.x ?? 0) + 10, (box?.y ?? 0) + 10);
  }
  await button(page, 'Resume').focus();
  for (const key of ['7', 'Backspace', 'n', 'p', 'Control+z', 'Meta+z', 'ArrowDown', 'Home']) await page.keyboard.press(key);
  await expect(button(page, 'Resume')).toBeFocused();
  // By Tab only the header and Resume can be reached. After the last one Chrome may pass its own toolbar.
  const reached = new Set<string>();
  for (let press = 0; press < 8; press += 1) {
    await page.keyboard.press('Tab');
    reached.add(await page.evaluate(() => document.activeElement?.id ?? ''));
  }
  expect([...reached].filter(Boolean).sort()).toEqual(['new-game', 'resume', 'theme']);
  await button(page, 'Resume').click();
  expect(await board(page)).toBe(before);
});

test('pauses and resumes with the keyboard alone, and plays on where it was (AC21, AC36)', async ({ page }) => {
  const [first, second] = await open(page);
  await play(page, [first, second]);
  const before = await board(page);
  await page.keyboard.press('p');
  await expect(button(page, 'Resume')).toHaveCSS('outline-width', '3px');
  await page.keyboard.press('Enter');
  await expect(cells(page).nth(second)).toBeFocused();
  expect(await board(page)).toBe(before);

  await button(page, 'Pause').focus();
  await page.keyboard.press('Space');
  await expect(button(page, 'Resume')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(cells(page).nth(second)).toBeFocused();
  await expect(button(page, 'Notes')).toHaveAttribute('aria-pressed', 'true');
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('Control+z');
  await expect(cells(page).nth(first)).toHaveText('');
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
});

test('a double-click on Resume keeps the selected cell, and the next click on the board counts (AC36)', async ({ page }) => {
  const [first, second] = await open(page);
  await play(page, [first, second]);
  await button(page, 'Pause').click();
  const { x, y, width, height } = (await button(page, 'Resume').boundingBox())!;
  const [left, top] = [x + width / 2, y + height / 2];
  await page.mouse.dblclick(left, top);
  await expect(cells(page).nth(second)).toBeFocused();
  await expect(cells(page).nth(second)).toHaveAttribute('aria-selected', 'true');

  // The same place again, and right after a single click on Resume another one.
  await page.mouse.click(left, top);
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.cell')?.getAttribute('aria-selected'), [left, top]);
  expect(under).toBe('true');
  await expect(cells(page).nth(second)).not.toBeFocused();
  await button(page, 'Pause').click();
  await page.mouse.click(left, top);
  await cells(page).nth(first).click();
  await expect(cells(page).nth(first)).toBeFocused();
  await cells(page).nth(second).dblclick();
  await expect(cells(page).nth(second)).toBeFocused();
});

test('Enter held on Pause does not resume, and held on Resume changes nothing more (AC34)', async ({ page }) => {
  await open(page);
  const hold = async (): Promise<void> => {
    for (let press = 0; press < 4; press += 1) await page.keyboard.down('Enter'); // All but the first are repeats.
    await page.keyboard.up('Enter');
  };
  await button(page, 'Pause').focus();
  await hold();
  await expect(button(page, 'Resume')).toBeFocused();
  await hold();
  await expect(cells(page)).toHaveCount(81);
});

test('the theme and New game work while paused, and Cancel leaves it paused (AC35)', async ({ page }) => {
  await play(page, await open(page));
  await button(page, 'Pause').click();
  await button(page, 'Dark theme').click();
  await expect(cells(page)).toHaveCount(0);
  await button(page, 'New game').click();
  await expect(page.getByText('Your current game will be lost.')).toBeVisible();
  await expect(cells(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(button(page, 'New game')).toBeFocused();
  await expect(button(page, 'Resume')).toBeVisible();
  await button(page, 'New game').click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(cells(page)).toHaveCount(81);
  await expect(cells(page).nth((await cells(page).allTextContents()).indexOf(''))).toBeFocused();
  await expect(time(page)).toHaveText(/^0:0\d$/);
});

for (const [colorScheme, surface, line, muted, text, accent] of [
  ['light', 'rgb(255, 255, 255)', 'rgb(107, 113, 134)', 'rgb(85, 91, 110)', 'rgb(23, 25, 35)', 'rgb(67, 56, 202)'],
  ['dark', 'rgb(25, 28, 38)', 'rgb(130, 137, 160)', 'rgb(163, 169, 189)', 'rgb(236, 238, 246)', 'rgb(165, 180, 252)'],
] as const) {
  test(`the cover and the resting buttons have the specified look, ${colorScheme} (AC27)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await play(page, await open(page));
    await button(page, 'Pause').click();
    await expect(page.locator('#board')).toHaveCSS('background-color', surface);
    await expect(page.locator('#board')).toHaveCSS('border', `2px solid ${text}`);
    await expect(page.locator('#board')).toHaveCSS('border-radius', '12px');
    await expect(page.locator('#paused-title')).toHaveCSS('font-size', '24px');
    await expect(page.locator('#paused-title')).toHaveCSS('font-weight', '700');
    await expect(button(page, 'Resume')).toHaveCSS('background-color', accent);
    // Notes is on: it keeps its check icon, but not the accent fill.
    await expect(page.locator('#notes svg')).toBeVisible();
    for (const name of ['#pad [value="1"]', '#pad .erase', '#notes', '#undo', '#pause']) {
      await expect(page.locator(name)).toHaveCSS('color', muted);
      await expect(page.locator(name)).toHaveCSS('background-color', surface);
      await expect(page.locator(name)).toHaveCSS('border', `1px solid ${line}`);
    }
  });
}
