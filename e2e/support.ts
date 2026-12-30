import type { Page } from '@playwright/test';

/**
 * Gives the same puzzle in every run: the page picks its puzzle with Math.random, which this replaces with a fixed
 * sequence. Call it before the page loads.
 */
export async function fixPuzzle(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let seed = 7;
    Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  });
}
