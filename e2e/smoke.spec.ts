import { expect, test } from '@playwright/test';

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'";

test('loads the production build with no console errors (AC1)', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  await expect(page).toHaveTitle('Sudoku');
  await expect(page.getByRole('heading', { level: 1, name: 'Sudoku' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('loads every file from its own origin (AC5)', async ({ page, baseURL }) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));

  await page.goto('/', { waitUntil: 'networkidle' });

  expect(urls.length).toBeGreaterThan(1);
  for (const url of urls) expect(new URL(url).origin).toBe(baseURL);
});

test('blocks network requests with the content security policy (AC5)', async ({ page }) => {
  await page.goto('/');

  // First in <head>: the policy does not cover a script or stylesheet that comes before it.
  const first = page.locator('head > :first-child');
  await expect(first).toHaveAttribute('http-equiv', 'Content-Security-Policy');
  await expect(first).toHaveAttribute('content', CSP);
  const blocked = await page.evaluate(async () => {
    const violation = new Promise<string>((resolve) => {
      document.addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective), { once: true });
    });
    const outcome = await fetch('/favicon.svg').then(
      () => 'allowed',
      () => 'blocked',
    );
    return outcome === 'blocked' ? await violation : outcome;
  });
  expect(blocked).toBe('connect-src');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows only how to turn it on', async ({ page }) => {
    await page.goto('/');
    // By role: getByText does not find text inside noscript.
    const message = page.getByRole('paragraph');
    await expect(message).toHaveText('Turn on JavaScript to play Sudoku.');
    await expect(message).toBeVisible();
    await expect(page.locator('main')).toBeHidden();
  });
});
