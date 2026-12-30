import { test, type Page, type TestInfo } from '@playwright/test';
import { findSolutions } from '../src/core/grid';
import { fixPuzzle } from './support';

// Takes the review images that ux.md lists, for the states that exist so far. They go to the ignored output folder.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const THEMES = ['light', 'dark'] as const;

async function open(page: Page): Promise<void> {
  await fixPuzzle(page);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}

const shoot = async (page: Page, testInfo: TestInfo, name: string): Promise<void> =>
  void (await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true }));

/** Selects an empty cell near the middle and repeats a digit of its row in it. */
async function enterRepeat(page: Page): Promise<void> {
  const cells = page.getByRole('gridcell');
  const digits = await cells.allTextContents();
  const cell = digits.findIndex((digit, index) => index >= 39 && digit === '');
  const rowStart = cell - (cell % 9);
  await cells.nth(cell).click();
  await page.keyboard.press(digits.slice(rowStart, rowStart + 9).find((digit) => digit !== '') ?? '');
}

/** Switches Notes on and gives three empty cells notes: all nine, three, and in the selected one five. */
async function enterNotes(page: Page): Promise<void> {
  const cells = page.getByRole('gridcell');
  const digits = await cells.allTextContents();
  const empty = digits.flatMap((digit, cell) => (digit === '' ? [cell] : []));
  await page.getByRole('button', { name: 'Notes' }).click();
  for (const [cell, notes] of [[empty[4], '123456789'], [empty[9], '159'], [empty[20], '24568']] as const) {
    await cells.nth(cell).click();
    for (const note of notes) await page.keyboard.press(note);
  }
}

/** Enters the solution, except in the last `leave` empty cells. */
async function fill(page: Page, leave = 0): Promise<void> {
  const cells = page.getByRole('gridcell');
  const givens = (await cells.allTextContents()).map(Number);
  const [solution] = findSolutions(givens, 1).solutions;
  const empty = [...givens.keys()].filter((cell) => givens[cell] === 0);
  for (const cell of empty.slice(0, empty.length - leave)) {
    await cells.nth(cell).click();
    await page.keyboard.press(String(solution[cell]));
  }
}

/** Enters ten correct digits, spread over the board, and selects one of them. */
async function enterTen(page: Page): Promise<void> {
  const cells = page.getByRole('gridcell');
  const givens = (await cells.allTextContents()).map(Number);
  const [solution] = findSolutions(givens, 1).solutions;
  const empty = [...givens.keys()].filter((cell) => givens[cell] === 0);
  const targets = empty.filter((_, index) => index % 4 === 0).slice(0, 10);
  for (const cell of targets) {
    await cells.nth(cell).click();
    await page.keyboard.press(String(solution[cell]));
  }
  await cells.nth(targets[5]).click();
}

for (const colorScheme of THEMES) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const [width, height] of [[320, 568], [375, 667], [1280, 800]] as const) {
      test(`new game, selected cell and conflict at ${width}`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height });
        await open(page);
        await shoot(page, testInfo, 'new-game');
        await page.locator('[aria-readonly]').nth(16).click();
        await shoot(page, testInfo, 'selected');
        await enterRepeat(page);
        await shoot(page, testInfo, 'conflict');
      });
    }

    for (const [width, height] of [[320, 568], [1280, 800]] as const) {
      test(`in play at ${width}`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height });
        await open(page);
        await enterTen(page);
        await shoot(page, testInfo, 'in-play');
      });
    }

    for (const [width, height] of [[320, 568], [375, 667], [1280, 800]] as const) {
      test(`notes at ${width}`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height });
        await open(page);
        await enterNotes(page);
        await shoot(page, testInfo, 'notes');
      });
    }

    for (const [width, height] of [[320, 568], [375, 667], [1280, 800]] as const) {
      test(`paused at ${width}`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height });
        await open(page);
        await enterNotes(page);
        await page.getByRole('button', { name: 'Pause' }).click();
        await shoot(page, testInfo, 'paused');
      });
    }

    for (const [width, height] of [[320, 568], [375, 667], [1280, 800]] as const) {
      test(`new game dialog and solved panel at ${width}`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height });
        await open(page);
        const newGame = page.getByRole('button', { name: 'New game' });
        await newGame.click();
        await shoot(page, testInfo, 'dialog');
        await page.keyboard.press('Escape');
        await fill(page, 1);
        await newGame.click();
        await shoot(page, testInfo, 'dialog-warning');
        await page.keyboard.press('Escape');
        await fill(page);
        await shoot(page, testInfo, 'solved');
      });
    }

    test('print preview', async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 794, height: 1123 }); // A4 at 96 px per inch.
      await open(page);
      await page.emulateMedia({ media: 'print' });
      await shoot(page, testInfo, 'print');
      await page.emulateMedia({ media: null });
      await fill(page);
      await page.pdf({ path: testInfo.outputPath('print-solved.pdf'), format: 'A4' });
    });

    test('keyboard focus on the header buttons, in the board, then on a pad key at 1280', async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await open(page);
      await page.keyboard.press('Tab');
      await shoot(page, testInfo, 'focus-new-game');
      await page.keyboard.press('Tab');
      await shoot(page, testInfo, 'focus-theme');
      await page.keyboard.press('Tab');
      await shoot(page, testInfo, 'focus-board');
      await page.keyboard.press('Tab');
      await shoot(page, testInfo, 'focus-pad');
    });
  });
}

for (const [system, chosen] of [['light', 'dark'], ['dark', 'light']] as const) {
  test(`${chosen} chosen while the system is ${system}, at 320`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: system });
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    await enterRepeat(page);
    await page.getByRole('button', { name: 'Dark theme' }).click();
    await shoot(page, testInfo, `chosen-${chosen}`);
  });
}

test('a Medium game of more than an hour at 320', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.install();
  await open(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('radio', { name: 'Medium' }).check();
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.clock.pauseAt(Date.now() + 60_000); // Otherwise the game would write its own time again.
  await page.locator('#time').evaluate((el) => void (el.textContent = '1:02:34'));
  await shoot(page, testInfo, '320-medium-hours');
});

test('both sides of the layout change', async ({ page }, testInfo) => {
  await open(page);
  await enterRepeat(page);
  for (const [width, height] of [[768, 1024], [900, 800]] as const) {
    await page.setViewportSize({ width, height });
    await shoot(page, testInfo, String(width));
  }
});

test('text size at 200%', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await enterRepeat(page);
  await enterNotes(page);
  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
  await shoot(page, testInfo, '320-text-200');
  await page.getByRole('button', { name: 'New game' }).click();
  await shoot(page, testInfo, '320-text-200-dialog');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Pause' }).click();
  await shoot(page, testInfo, '320-text-200-paused');
});

test.describe('phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('conflict at 844x390', async ({ page }, testInfo) => {
    await open(page);
    await enterRepeat(page);
    await shoot(page, testInfo, '844');
    await page.getByRole('button', { name: 'New game' }).click();
    await shoot(page, testInfo, '844-dialog');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Pause' }).click();
    await shoot(page, testInfo, '844-paused');
  });
});
