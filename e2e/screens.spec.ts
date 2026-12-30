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

    test('keyboard focus in the board, then on a pad key at 1280', async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await open(page);
      await page.keyboard.press('Tab');
      await shoot(page, testInfo, 'focus-board');
      await page.keyboard.press('Tab');
      await shoot(page, testInfo, 'focus-pad');
    });
  });
}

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
  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
  await shoot(page, testInfo, '320-text-200');
});

test.describe('phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('conflict at 844x390', async ({ page }, testInfo) => {
    await open(page);
    await enterRepeat(page);
    await shoot(page, testInfo, '844');
  });
});
