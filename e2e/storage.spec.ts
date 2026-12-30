import { expect, test, type Locator, type Page } from '@playwright/test';
import { findSolutions } from '../src/core/grid';
import { fixPuzzle } from './support';

const KEY = 'sudoku.game';

const cells = (page: Page): Locator => page.getByRole('gridcell');
const time = (page: Page): Locator => page.getByRole('timer');
const button = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true });
const names = (page: Page): Promise<(string | null)[]> =>
  cells(page).evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));
const digits = async (page: Page): Promise<number[]> => (await cells(page).allTextContents()).map(Number);

/** Every console message and every error that nothing caught. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

/** Opens a new game and returns its empty cells. */
async function open(page: Page): Promise<number[]> {
  await fixPuzzle(page);
  await page.goto('/');
  return (await digits(page)).flatMap((digit, cell) => (digit === 0 ? [cell] : []));
}

/**
 * Records, from before the page's own scripts, each part of a board that is ever added to the document, also if it is
 * taken out again before the next frame, and what each frame shows where the board goes.
 */
async function recordBoard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { parts: [] as string[], frames: [] as string[] };
    Object.assign(window, { seen });
    const PARTS = '.cell, .notes, [role="gridcell"], [role="row"], [role="grid"]';
    new MutationObserver((records) => {
      for (const { target, addedNodes } of records) {
        for (const node of [target, ...addedNodes]) {
          const el = node instanceof Element ? node : node.parentElement;
          if (el?.matches(PARTS) || el?.querySelector(PARTS)) seen.parts.push(el.outerHTML.slice(0, 80));
          // The board's place and the message line may not have a digit in any other form either.
          if (el?.closest('#board, #status') && /\d/.test(el.textContent)) seen.parts.push(el.textContent.slice(0, 80));
        }
      }
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    const record = (): void => {
      const main = document.querySelector<HTMLElement>('main');
      const text = main?.hidden === false ? document.querySelector<HTMLElement>('#board')!.innerText.replace(/\s+/g, ' ').trim() : 'no page yet';
      if (seen.frames.at(-1) !== text) seen.frames.push(text);
      requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
}

const seen = (page: Page): Promise<{ parts: string[]; frames: string[] }> =>
  page.evaluate(() => (window as unknown as { seen: { parts: string[]; frames: string[] } }).seen);

test('a reloaded game never shows a digit before Resume, which brings everything back (AC29, AC39)', async ({ page }) => {
  const problems = watch(page);
  const [first, second] = await open(page);
  await cells(page).nth(first).click();
  await page.keyboard.press('4');
  await cells(page).nth(second).click();
  for (const key of 'n15') await page.keyboard.press(key);
  const before = await names(page);

  await recordBoard(page);
  await page.reload();
  await expect(button(page, 'Resume')).toBeVisible();
  await page.waitForTimeout(300); // Some more frames, and at least one tick of the clock.
  const { parts, frames } = await seen(page);
  expect(parts).toEqual([]);
  expect(frames.filter((text) => text !== 'no page yet')).toEqual(['Paused The board is hidden until you resume. Resume']);
  await expect(cells(page)).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('');

  await button(page, 'Resume').click();
  expect(await names(page)).toEqual(before);
  await expect(cells(page).nth(second)).toBeFocused(); // The first cell without a digit.
  await expect(button(page, 'Notes')).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
  // The recorder does see a board, otherwise this test proves nothing.
  await expect.poll(async () => (await seen(page)).frames.length).toBeGreaterThan(frames.length);
  expect((await seen(page)).parts.length).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test('saves the time when the page is left, and continues from it (AC29, AC39)', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.clock.pauseAt(Date.now() + 60_000); // One long gap, not counted. From here the time passes only when told to.
  await page.clock.runFor(7000);
  const shown = (await time(page).textContent()) ?? '';
  expect(shown).toMatch(/^0:(?:0[7-9]|[1-5]\d)$/);
  await page.reload();
  await page.clock.runFor(3000);
  await expect(time(page)).toHaveText(shown);
  await expect(button(page, 'Resume')).toBeVisible();
  await button(page, 'Resume').click();
  await page.clock.runFor(1000);
  await expect(time(page)).not.toHaveText(shown);
});

test('a solved game opens solved, with its time (AC29)', async ({ page }) => {
  const empty = await open(page);
  const [solution] = findSolutions(await digits(page), 1).solutions;
  for (const cell of empty) {
    await cells(page).nth(cell).click();
    await page.keyboard.press(String(solution[cell]));
  }
  const panel = await page.locator('#solved').innerText();
  expect(panel).toMatch(/Time: \d+:\d\d/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Solved' })).toBeVisible();
  expect(await page.locator('#solved').innerText()).toBe(panel);
  expect(await digits(page)).toEqual(solution);
  await expect(button(page, 'Resume')).toHaveCount(0);
});

test('with two tabs, the last change is the one that opens again', async ({ page, context }) => {
  const [first, second] = await open(page);
  const other = await context.newPage();
  await other.goto('/');
  await button(other, 'Resume').click();
  await cells(other).nth(first).click();
  await other.keyboard.press('4');
  await cells(page).nth(second).click();
  await page.keyboard.press('6');
  await other.close();
  await page.reload();
  await button(page, 'Resume').click();
  expect([await cells(page).nth(first).textContent(), await cells(page).nth(second).textContent()]).toEqual(['', '6']);
});

for (const kind of ['blocked', 'full'] as const) {
  test(`plays with no error or log when storage is ${kind} (AC31)`, async ({ page }) => {
    const problems = watch(page);
    await page.addInitScript((how) => {
      if (how === 'blocked') {
        Object.defineProperty(window, 'localStorage', {
          get: () => {
            throw new DOMException('Access is denied for this document.', 'SecurityError');
          },
        });
        return;
      }
      for (let size = 2 ** 22; size >= 1; size /= 2) {
        try {
          for (let part = 0; ; part += 1) localStorage.setItem(`fill-${size}-${part}`, 'x'.repeat(size));
        } catch {
          // No room for this size any more: go on with half of it.
        }
      }
    }, kind);
    const [first] = await open(page);
    await cells(page).nth(first).click();
    await page.keyboard.press('4');
    await button(page, 'Pause').click();
    await button(page, 'Resume').click();
    await expect(cells(page).nth(first)).toHaveText('4');
    if (kind === 'full') expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull(); // It really is full.
    await page.reload();
    await expect(cells(page)).toHaveCount(81);
    expect(problems).toEqual([]);
  });
}

// The slowest givens found for the uniqueness check: it runs out of steps on them.
const HOSTILE = '000090000000501000004068000000870000000005003000900008000000004000400000798000000';
const MARKUP = '<img src=x onerror=alert(1)>';

for (const [name, change] of [
  ['givens that take long to check', { givens: HOSTILE }],
  ['markup', { level: MARKUP, givens: MARKUP }],
] as const) {
  test(`a saved game with ${name} gives a new Easy game at once, with no error (AB1)`, async ({ page }) => {
    const problems = watch(page);
    const text = JSON.stringify({
      v: 1, level: 'hard', entries: '0'.repeat(81), notes: Array(81).fill(0), elapsedMs: 5000, ...change,
    });
    await page.addInitScript(
      ([key, value]) => {
        localStorage.setItem(key, value);
        const marks: number[] = [];
        Object.assign(window, { marks });
        // From reading the saved game until the new one is saved.
        for (const method of ['getItem', 'setItem'] as const) {
          const real = Storage.prototype[method] as (...args: string[]) => string | null;
          Object.assign(Storage.prototype, {
            [method](this: Storage, ...args: string[]) {
              if (args[0] === key) marks.push(performance.now());
              return real.apply(this, args);
            },
          });
        }
      },
      [KEY, text],
    );
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto('/');
    await expect(cells(page)).toHaveCount(81);
    await expect(page.locator('#level')).toHaveText('Easy');
    await expect(page.locator('img')).toHaveCount(0);
    const [read, written] = await page.evaluate(() => (window as unknown as { marks: number[] }).marks);
    console.log(`Saved game with ${name}, 4x slowdown: checked and replaced in ${(written - read).toFixed(1)} ms`);
    expect(written - read).toBeLessThan(1000);
    expect(problems).toEqual([]);
  });
}
