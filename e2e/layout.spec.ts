import { expect, test, type Page } from '@playwright/test';
import { fixPuzzle } from './support';

// No transitions, so that colours are final when they are measured or photographed.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** Starts a Medium game with Notes on, a cell with all nine notes, a repeat, and a time of more than ten hours. */
async function openFull(page: Page): Promise<void> {
  await fixPuzzle(page);
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('radio', { name: 'Medium' }).check();
  await page.getByRole('button', { name: 'Start game' }).click();
  const cells = page.getByRole('gridcell');
  const givens = (await cells.allTextContents()).map(Number);
  const target = givens.findIndex((digit, i) => digit === 0 && i >= 36); // In the middle row or below.
  const rowStart = target - (target % 9);
  const repeated = givens.slice(rowStart, rowStart + 9).find((digit) => digit !== 0);
  await cells.nth(target).click();
  await page.locator('#pad').getByRole('button', { name: String(repeated) }).click();
  await expect(cells.nth(target)).toHaveAttribute('aria-invalid', 'true');

  await page.getByRole('button', { name: 'Notes' }).click();
  const [first, second] = givens.flatMap((digit, i) => (digit === 0 && i !== target ? [i] : []));
  for (const [cell, notes] of [[first, '123456789'], [second, '147']] as const) {
    await cells.nth(cell).click();
    for (const note of notes) await page.keyboard.press(note);
  }
  await cells.nth(target).click(); // The status line names the repeat again.
  await expect(page.getByRole('status')).toHaveText(`${repeated} repeats in this row.`);

  await showTime(page, '10:02:34');
  await expect(page.locator('#meta')).toHaveText('Medium · Time 10:02:34');
  await page.evaluate(() => document.fonts.ready);
}

/** Stops the page's clock, so that the game does not write the time again, and writes one that takes hours to reach. */
async function showTime(page: Page, text: string): Promise<void> {
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.locator('#time').evaluate((el, time) => void (el.textContent = time), text);
}

/** Fails if anything scrolls sideways, spills out of its box, overlaps or is too small. */
async function expectTidy(page: Page, minControl = 44): Promise<void> {
  const report = await page.evaluate(() => {
    const boxes = (selector: string) => [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect());
    const items = [...document.querySelectorAll('.title, .board, .status, button')];
    const overlaps: string[] = [];
    items.forEach((a, i) => {
      for (const b of items.slice(i + 1)) {
        const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
        const apart = p.right <= q.left + 0.1 || q.right <= p.left + 0.1 || p.bottom <= q.top + 0.1 || q.bottom <= p.top + 0.1;
        if (!apart) overlaps.push(`${a.className}/${a.textContent} and ${b.className}/${b.textContent}`);
      }
    });
    return {
      overlaps,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      spills: [...document.querySelectorAll('.title, .status, button, .cell')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        .map((el) => `${el.className}: ${el.textContent}`),
      smallestCell: Math.min(...boxes('.cell').flatMap((box) => [box.width, box.height])),
      // Without those that are not shown: the solved panel and the closed dialog. e2e/new-game.spec.ts measures them.
      smallestControl: Math.min(...boxes('button').filter((box) => box.width > 0).flatMap((box) => [box.width, box.height])),
      cells: boxes('.cell').length,
    };
  });
  expect(report.overlaps).toEqual([]);
  expect(report.spills).toEqual([]);
  expect(report.sideways).toBeLessThanOrEqual(0);
  expect(report.cells).toBe(81);
  expect(report.smallestCell).toBeGreaterThanOrEqual(24);
  expect(report.smallestControl).toBeGreaterThanOrEqual(minControl);
}

async function box(page: Page, selector: string) {
  const found = await page.locator(selector).boundingBox();
  if (!found) throw new Error(`${selector} is not visible`);
  return found;
}

const sizes = [
  { width: 320, height: 568, board: 296, columns: 1, fits: true },
  { width: 375, height: 667, board: 351, columns: 1, fits: true },
  { width: 768, height: 1024, board: 540, columns: 1, fits: true },
  { width: 900, height: 800, board: 540, columns: 2, fits: true },
  { width: 1280, height: 800, board: 540, columns: 2, fits: true },
  { width: 640, height: 400, board: 540, columns: 1, fits: false }, // 1280 px at 200% zoom
];

for (const { width, height, board: size, columns, fits } of sizes) {
  test(`fits ${width}x${height} (AC18, AC19, AC20)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openFull(page);

    await expectTidy(page);
    const [board, panel] = [await box(page, '#board'), await box(page, '.panel')];
    expect(board.width).toBeCloseTo(size, 0);
    expect(board.height).toBeCloseTo(board.width, 0);
    expect(panel.x > board.x + board.width ? 2 : 1).toBe(columns);
    if (fits) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);

    const keys = await page.locator('#pad .button').evaluateAll((all) => all.map((key) => key.getBoundingClientRect().toJSON()));
    expect(await page.locator('#pad .button').allTextContents()).toEqual([...'123456789', 'Erase']);
    expect(new Set(keys.map((key) => Math.round(key.x))).size).toBe(5);
    expect(new Set(keys.map((key) => Math.round(key.y))).size).toBe(2);
    expect(Math.max(...keys.map((key) => key.width)) - Math.min(...keys.map((key) => key.width))).toBeLessThan(1);
  });
}

test.describe('phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('uses two columns and fits the board to the height (AC18, AC20)', async ({ page }) => {
    await openFull(page);
    await expectTidy(page);
    const [board, panel] = [await box(page, '#board'), await box(page, '.panel')];
    expect(panel.x).toBeGreaterThan(board.x + board.width);
    expect(board.width).toBeGreaterThanOrEqual(280);
    expect(board.y + board.height).toBeLessThanOrEqual(390);
  });
});

test('grows labels but not board digits when browser text is 200% (AC18, AC26)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openFull(page);
  const fontSize = (selector: string) =>
    page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = [await fontSize('.actions .button'), await fontSize('.cell')];

  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

  expect(await fontSize('.actions .button')).toBe((before[0] ?? 0) * 2);
  expect(await fontSize('.cell')).toBe(before[1]);
  await expectTidy(page);
});

test('uses Inter with tabular numerals at the specified sizes (AC26)', async ({ page }) => {
  await openFull(page);
  const type = await page.evaluate(() => {
    const style = (selector: string) => {
      const { fontSize, fontWeight } = getComputedStyle(document.querySelector(selector)!);
      return `${parseFloat(fontSize)}/${fontWeight}`;
    };
    const cell = document.querySelector('.cell')!;
    const ratio = (el: Element) => parseFloat(getComputedStyle(el).fontSize) / cell.getBoundingClientRect().width;
    const width = (text: string) => {
      const probe = document.createElement('span');
      probe.textContent = text;
      document.querySelector('#meta')!.append(probe);
      const measured = probe.getBoundingClientRect().width;
      probe.remove();
      return measured;
    };
    return {
      faces: [...document.fonts].map((face) => `${face.family.replaceAll('"', '')} ${face.status}`),
      family: getComputedStyle(document.querySelector('.button')!).fontFamily,
      sizes: ['h1', '#meta', '#status', '.actions .button', '#pad .button', '#pad .button:last-child'].map(style),
      weights: [style('.cell[aria-readonly]').split('/')[1], style('.cell:not([aria-readonly])').split('/')[1]],
      digit: ratio(cell),
      note: ratio(document.querySelector('.notes')!),
      tabular: width('1111') - width('8888'),
    };
  });
  expect(type.faces).toEqual(['Inter loaded']);
  expect(type.family).toMatch(/^"?Inter"?, system-ui, sans-serif$/);
  expect(type.sizes).toEqual(['20/700', '14/500', '14/500', '16/500', '24/500', '14/500']);
  expect(type.weights).toEqual(['700', '400']);
  expect(type.digit).toBeCloseTo(0.6, 2);
  expect(type.note).toBeCloseTo(0.28, 2);
  expect(type.tabular).toBe(0);
});

test('stays readable when Inter does not load (AC26)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.route('**/*.woff2', (route) => route.abort());
  await openFull(page);
  expect(await page.evaluate(() => [...document.fonts].map((face) => face.status))).toEqual(['error']);
  await expect(page.getByRole('heading', { name: 'Sudoku' })).toBeVisible();
  await expectTidy(page);
});

test('follows the system theme, also when it changes later (AC16)', async ({ page }) => {
  const colours = () =>
    page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color]);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  expect(await colours()).toEqual(['rgb(15, 17, 23)', 'rgb(236, 238, 246)']);
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await colours()).toEqual(['rgb(246, 247, 251)', 'rgb(23, 25, 35)']);
});

const looks = {
  light: { surface: '255, 255, 255', text: '23, 25, 35', muted: '85, 91, 110', line: '107, 113, 134', accent: '67, 56, 202', onAccent: '255, 255, 255' },
  dark: { surface: '25, 28, 38', text: '236, 238, 246', muted: '163, 169, 189', line: '130, 137, 160', accent: '165, 180, 252', onAccent: '23, 25, 35' },
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has the specified lines, corners and fills, ${colorScheme} (AC27)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openFull(page);
    const actual = await page.evaluate(() => {
      const css = (selector: string, pseudo?: string) => getComputedStyle(document.querySelector(selector)!, pseudo);
      const button = (selector: string) => {
        const { borderRadius, border, backgroundColor, color } = css(selector);
        return [borderRadius, border, backgroundColor, color];
      };
      return {
        board: [css('.board').borderRadius, css('.board').border],
        boxLines: [css('.cell:nth-child(3)').borderRight, css('.row:nth-child(3)').borderBottom],
        cellLines: [css('.cell').borderRight, css('.cell', '::after').borderBottom],
        padKey: button('#pad .button'),
        action: button('.actions .button:not(.primary)'),
        primary: button('.primary'),
        outlined: button('.outlined'),
        muted: [css('#status').color, css('#meta').color],
        time: css('.time').color,
      };
    });
    const colour = looks[colorScheme];
    const line = (width: number, value: string) => `${width}px solid rgb(${value})`;
    const plain = ['10px', line(1, colour.line), `rgb(${colour.surface})`, `rgb(${colour.text})`];
    expect(actual).toEqual({
      board: ['12px', line(2, colour.text)],
      boxLines: [line(2, colour.text), line(2, colour.text)],
      cellLines: [line(1, colour.line), line(1, colour.line)],
      padKey: plain,
      action: plain,
      primary: ['10px', line(1, colour.accent), `rgb(${colour.accent})`, `rgb(${colour.onAccent})`],
      outlined: ['10px', line(1, colour.line), 'rgba(0, 0, 0, 0)', `rgb(${colour.text})`],
      muted: [`rgb(${colour.muted})`, `rgb(${colour.muted})`],
      time: `rgb(${colour.text})`,
    });
  });
}

test('animates colour only, and nothing under reduced motion (AC27)', async ({ page }) => {
  await page.goto('/');
  const transition = () =>
    page.locator('#pad .button').first().evaluate((el) => {
      const style = getComputedStyle(el);
      return { property: style.transitionProperty, longest: Math.max(...style.transitionDuration.split(', ').map(parseFloat)) };
    });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { property, longest } = await transition();
  expect(property.split(', ').every((name) => name.endsWith('color'))).toBe(true);
  expect(longest).toBeGreaterThan(0);
  expect(longest).toBeLessThanOrEqual(0.15);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await transition()).longest).toBe(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 568 }, colorScheme: 'dark' });

  test('shows the message in the page style (AC28)', async ({ page }) => {
    await page.goto('/');
    const message = page.getByRole('paragraph');
    await expect(message).toHaveText('Turn on JavaScript to play Sudoku.');
    await expect(message).toHaveCSS('color', 'rgb(236, 238, 246)');
    await expect(message).toBeInViewport({ ratio: 1 });
    await expect(page.locator('main')).toBeHidden();
  });
});
