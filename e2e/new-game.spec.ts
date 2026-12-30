import { expect, test, type Locator, type Page } from '@playwright/test';
import { LEVELS } from '../src/core/generate';
import { findSolutions } from '../src/core/grid';
import { fixPuzzle } from './support';

// No transitions, so that colours are final when they are measured.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const cells = (page: Page): Locator => page.getByRole('gridcell');
const dialog = (page: Page): Locator => page.getByRole('dialog', { name: 'New game' });
const headerButton = (page: Page): Locator => page.locator('#new-game');
const panelButton = (page: Page): Locator => page.locator('#solved-new-game');
const heading = (page: Page): Locator => page.getByRole('heading', { name: 'Solved' });
const digits = async (page: Page): Promise<number[]> => (await cells(page).allTextContents()).map(Number);
const board = (page: Page): Promise<string> => page.locator('#board').evaluate((el) => el.outerHTML);

async function open(page: Page): Promise<void> {
  await fixPuzzle(page);
  await page.goto('/');
}

/** Enters the solution, also over digits of the player. The last digit comes from the pad when `pad` is set, otherwise from the keyboard. */
async function solve(page: Page, pad = false): Promise<number[]> {
  const givens = await cells(page).evaluateAll((all) => all.map((el) => (el.ariaReadOnly === 'true' ? Number(el.textContent) : 0)));
  const [solution] = findSolutions(givens, 1).solutions;
  const empty = givens.flatMap((digit, cell) => (digit === 0 ? [cell] : []));
  for (const cell of empty) {
    await cells(page).nth(cell).click();
    if (pad && cell === empty.at(-1)) await page.locator(`#pad [value="${solution[cell]}"]`).click();
    else await page.keyboard.press(String(solution[cell]));
  }
  await expect(heading(page)).toBeVisible();
  return [...solution];
}

/** Checks that the visible controls in `root` are large enough, inside the window, and hold their text. */
async function expectTidy(root: Locator): Promise<void> {
  const report = await root.evaluate((el) => {
    const controls = [...el.querySelectorAll('button, label')];
    const boxes = controls.map((control) => control.getBoundingClientRect());
    return {
      count: controls.length,
      smallest: Math.min(...boxes.flatMap((box) => [box.width, box.height])),
      spills: [el, ...controls].filter((part) => part.scrollWidth > part.clientWidth + 1).map((part) => part.textContent),
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)) - document.documentElement.clientWidth,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(report.count).toBeGreaterThan(0);
  expect(report.smallest).toBeGreaterThanOrEqual(44);
  expect(report.spills).toEqual([]);
  expect(report.left).toBeGreaterThanOrEqual(0);
  expect(report.right).toBeLessThanOrEqual(0);
  expect(report.sideways).toBeLessThanOrEqual(0);
}

for (const way of ['Escape', 'Cancel'] as const) {
  test(`${way} changes nothing and returns the focus to the button that opened the dialog (AC12)`, async ({ page }) => {
    await open(page);
    const cell = cells(page).nth((await digits(page)).indexOf(0));
    const leave = (): Promise<void> =>
      way === 'Escape' ? page.keyboard.press('Escape') : dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await cell.click();
    await page.keyboard.press('4');
    const before = await board(page);

    await headerButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Easy' })).toBeFocused();
    await page.getByRole('radio', { name: 'Hard' }).check();
    await leave();
    await expect(dialog(page)).toBeHidden();
    await expect(headerButton(page)).toBeFocused();
    expect(await board(page)).toBe(before);
    await expect(page.locator('#level')).toHaveText('Easy');

    // The other choice is forgotten.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('radio', { name: 'Easy' })).toBeChecked();
    await leave();
    await expect(headerButton(page)).toBeFocused();

    await solve(page);
    await panelButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await leave();
    await expect(panelButton(page)).toBeFocused();
    await expect(heading(page)).toBeVisible();
  });
}

test('is modal, and works with the keyboard alone (AC12, AC21)', async ({ page }) => {
  await open(page);
  const before = await digits(page);
  await headerButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'Easy' })).toBeFocused();
  expect(await page.locator('.option').first().evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('3px');
  // The page behind it cannot get the focus. Between the last and first control Chrome may pass its own toolbar.
  for (let press = 0; press < 8; press += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('main > :not(dialog)') ?? null)).toBeNull();
  }
  await page.getByRole('radio', { name: 'Easy' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Medium' })).toBeChecked();
  await page.keyboard.press('Enter');

  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('#level')).toHaveText('Medium');
  const after = await digits(page);
  expect(after).not.toEqual(before);
  const first = cells(page).nth(after.indexOf(0));
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('status')).toHaveText('');
  await page.keyboard.press('ArrowRight');
  await expect(cells(page).nth(after.indexOf(0) + 1)).toBeFocused();
});

test('warns only when digits of the player would be lost (AC12)', async ({ page }) => {
  await open(page);
  const warning = page.getByText('Your current game will be lost.');
  await headerButton(page).click();
  await expect(warning).toBeHidden();
  await expect(dialog(page)).toHaveAccessibleDescription('');
  await page.keyboard.press('Escape');

  await cells(page).nth((await digits(page)).indexOf(0)).click();
  await page.keyboard.press('4');
  await headerButton(page).click();
  await expect(warning).toBeVisible();
  await expect(dialog(page)).toHaveAccessibleDescription('Your current game will be lost.');
});

for (const pad of [false, true]) {
  test(`a solved board locks and shows the panel in place, last digit by ${pad ? 'pad' : 'keyboard'} (AC11)`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    const boxes = () =>
      page.evaluate(() => ['#board', '#status', '.panel'].map((name) => document.querySelector(name)!.getBoundingClientRect().toJSON()));
    const before = await boxes();
    const solution = await solve(page, pad);
    expect(await boxes()).toEqual(before);
    await expect(heading(page)).toBeFocused();
    await expect(heading(page)).toHaveCSS('outline-style', 'none'); // Not a control.
    await expect(page.getByText('You completed this easy puzzle.')).toBeVisible();
    await expect(page.locator('#pad')).toBeHidden();
    await expect(page.locator('#actions')).toBeHidden();
    await expect(page.locator('.cell:is([aria-selected], .peer, .same)')).toHaveCount(0);
    await expectTidy(page.locator('#solved'));

    // A later redraw, by the theme or by moving around, leaves the focus where the player puts it.
    await page.getByRole('button', { name: 'Dark theme' }).click();
    await expect(heading(page)).toBeFocused();
    await cells(page).nth(40).click();
    await page.keyboard.press('ArrowRight');
    await expect(cells(page).nth(41)).toBeFocused();
    for (const key of ['1', '9', '0', 'Backspace', 'Delete', 'Home', 'End', 'Control+Home', 'Control+End']) {
      await page.keyboard.press(key);
      await expect(cells(page).nth(41)).toBeFocused();
    }
    expect(await digits(page)).toEqual(solution);
    await expect(page.getByRole('status')).toHaveText('');

    await panelButton(page).click();
    await expect(page.getByText('Your current game will be lost.')).toBeHidden();
    await dialog(page).getByRole('button', { name: 'Start game' }).click();
    await expect(heading(page)).toBeHidden();
    await expect(page.locator('#pad')).toBeVisible();
    await expect(cells(page).nth((await digits(page)).indexOf(0))).toBeFocused();
    expect(await boxes()).toEqual(before);
  });
}

for (const [width, height, text] of [[320, 568, '100%'], [320, 568, '200%'], [375, 667, '100%'], [844, 390, '100%'], [1280, 800, '100%']] as const) {
  test(`the dialog fits ${width}x${height} with text at ${text} (AC18, AC20, AC24)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await page.evaluate((size) => void (document.documentElement.style.fontSize = size), text);
    await cells(page).nth((await digits(page)).indexOf(0)).click();
    await page.keyboard.press('4');
    await headerButton(page).click();
    await expectTidy(dialog(page));
    const box = await dialog(page).boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height);
    await dialog(page).getByRole('button', { name: 'Start game' }).scrollIntoViewIfNeeded();
    await expect(dialog(page).getByRole('button', { name: 'Start game' })).toBeInViewport({ ratio: 1 });
  });
}

for (const [colorScheme, accent, text, onAccent, peer, selected] of [
  ['light', 'rgb(67, 56, 202)', 'rgb(23, 25, 35)', 'rgb(255, 255, 255)', 'rgb(238, 240, 251)', 'rgb(199, 210, 254)'],
  ['dark', 'rgb(165, 180, 252)', 'rgb(236, 238, 246)', 'rgb(23, 25, 35)', 'rgb(35, 40, 56)', 'rgb(51, 58, 99)'],
] as const) {
  test(`accent buttons and level options react to the pointer, ${colorScheme} (AC27)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    await headerButton(page).click();
    const start = dialog(page).getByRole('button', { name: 'Start game' });
    const look = () =>
      start.evaluate((el) => {
        const { backgroundColor, borderTopColor, color } = getComputedStyle(el);
        return [backgroundColor, borderTopColor, color];
      });
    expect(await look()).toEqual([accent, accent, onAccent]);
    await start.hover();
    expect(await look()).toEqual([text, text, onAccent]);
    await page.mouse.down();
    expect(await look()).toEqual([text, text, onAccent]);
    await page.mouse.up();

    await headerButton(page).click();
    const [easy, medium] = [page.locator('.option').nth(0), page.locator('.option').nth(1)];
    await medium.hover();
    await expect(medium).toHaveCSS('background-color', peer);
    await easy.hover();
    await expect(easy).toHaveCSS('background-color', selected);
  });
}

test('shows each of 20 new games per level within 1 s with 4x CPU slowdown (AC4)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/'); // With real random numbers.
  const client = await page.context().newCDPSession(page);
  // The same fixed work before and after, to know that the slowdown is really on.
  const work = () =>
    page.evaluate(() => {
      const begin = performance.now();
      let sum = 0;
      for (let i = 0; i < 3e7; i += 1) sum += Math.sqrt(i);
      return sum > 0 ? performance.now() - begin : 0;
    });
  await work();
  const normal = await work();
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const slowdown = (await work()) / normal;
  expect(slowdown).toBeGreaterThan(2.5);

  let previous = await digits(page);
  const longest: Record<string, number> = {};
  for (const level of LEVELS) {
    const times: number[] = [];
    for (let round = 0; round < 20; round += 1) {
      await headerButton(page).click();
      await dialog(page).locator(`[value="${level}"]`).check();
      // From the press on Start game until the frame with the new puzzle has been drawn.
      times.push(
        await page.evaluate(async () => {
          const begin = performance.now();
          document.querySelector<HTMLElement>('#new-game-form [type="submit"]')!.click();
          await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
          return performance.now() - begin;
        }),
      );
      await expect(page.locator('#level')).toHaveText(level, { ignoreCase: true });
      const puzzle = await digits(page);
      expect(puzzle).not.toEqual(previous);
      previous = puzzle;
    }
    expect(times).toHaveLength(20);
    longest[level] = Math.round(Math.max(...times));
  }
  console.log(`AC4, slowdown ${slowdown.toFixed(1)}x, longest of 20 in ms: ${JSON.stringify(longest)}`);
  for (const level of LEVELS) expect(longest[level], level).toBeLessThan(1000);
});

test('Enter held on New game opens the dialog and starts nothing, until it is pressed again (AC12)', async ({ page }) => {
  await open(page);
  const before = await digits(page);
  await headerButton(page).focus();
  for (let press = 0; press < 4; press += 1) await page.keyboard.down('Enter'); // All but the first are repeats.
  await page.keyboard.up('Enter');
  await expect(dialog(page)).toBeVisible();
  expect(await digits(page)).toEqual(before);
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeHidden();
  expect(await digits(page)).not.toEqual(before);
});

for (const name of ['Cancel', 'Start game']) {
  test(`a double-click on ${name} enters nothing with the pad key behind it (AC12)`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    await cells(page).nth((await digits(page)).indexOf(0)).click();
    await page.keyboard.press('4'); // A game in progress: the warning makes the dialog higher.
    const before = await digits(page);
    await headerButton(page).click();
    const { x, y, width, height } = (await dialog(page).getByRole('button', { name }).boundingBox())!;
    const [left, top] = [x + width / 2, y + height / 2];
    await page.mouse.dblclick(left, top);
    await expect(dialog(page)).toBeHidden();
    // The button does cover a pad key, otherwise this test proves nothing.
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('#pad button') !== null, [left, top])).toBe(true);
    if (name === 'Cancel') expect(await digits(page)).toEqual(before);
    else await expect(page.locator('#undo')).toHaveAttribute('aria-disabled', 'true');
    // The next click on that key counts.
    await page.mouse.click(left, top);
    await expect(page.locator('#undo')).toHaveAttribute('aria-disabled', 'false');
  });
}
