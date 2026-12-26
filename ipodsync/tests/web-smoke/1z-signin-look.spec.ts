import { test, expect } from '@playwright/test';

// Signing in (3r2, 22 Dec, mockup D): a wall of drawn covers, the ways in on a sheet from the bottom (a card on a wide screen), one clean page a step.
const CODE = { code: '482913', server: 'http://x', secret: 's' };
for (const [w, h] of [[1440, 900], [844, 390], [390, 844], [320, 568]] as const)
  test(`signing in fits and every step leads on and back (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/auth/qc/start', r => r.fulfill({ json: CODE }));
    await page.route('**/auth/qc/poll', r => r.fulfill({ json: { done: false } }));
    await page.goto('/login');
    const h1 = page.locator('.si h1:visible'), jelly = page.locator('#qc-start'), typed = page.locator('#jf-form summary'), sheet = page.locator('.si-sheet');
    const fits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      for (const b of await page.locator('.si :is(button, a, summary, input:not([type=hidden])):visible').all()) {
        const r = (await b.boundingBox())!;
        expect(r.height).toBeGreaterThanOrEqual(48); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w);
      }
    };
    await expect(h1).toHaveText('Your music, everywhere');
    expect(await h1.evaluate(e => getComputedStyle(e).fontFamily)).toContain('Instrument Serif');
    await expect(jelly).toBeInViewport({ ratio: 1 }); await expect(typed).toBeInViewport({ ratio: 1 });
    await fits();
    // a phone: the sheet stands on the bottom edge; wider: the name and the card under it (4d5) stand in the middle together
    await expect.poll(async () => { const r = (await sheet.boundingBox())!, n = (await page.locator('.si-name').boundingBox())!, foot = r.y + r.height; return Math.abs(w < 600 ? foot - h : (n.y + foot) / 2 - h / 2); }).toBeLessThanOrEqual(1);
    await jelly.click();
    await expect(h1).toHaveText('Enter this code');
    await expect(page.locator('#qc-code')).toHaveText('482 913');
    await expect(page.locator('#jf-form')).toBeHidden();
    await fits();
    await page.getByRole('button', { name: 'Use a password instead' }).click();
    await expect(h1).toHaveText('Your account');
    await expect(page.locator('#user')).toBeFocused();
    await fits();
    await page.getByRole('button', { name: 'Use a code instead' }).click();
    await expect(h1).toHaveText('Enter this code');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(h1).toHaveText('Your music, everywhere');
    await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
  });

test('a refused password comes back to the same step, still knowing the page it was for', async ({ page }) => {
  await page.goto('/login?returnUrl=%2Falbums');
  await page.locator('#jf-form summary').click();
  await page.fill('#user', 'tester'); await page.fill('#password', 'nope');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Wrong username or password.');
  await expect(page.locator('.si h1:visible')).toHaveText('Your account');
  await page.fill('#user', 'tester'); await page.fill('#password', 'pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL(u => u.pathname === '/albums', { timeout: 30_000 });
});

test('a code that can not be had says why, and signing in with an approved code goes on', async ({ page }) => {
  let ok = false;
  await page.route('**/auth/qc/start', r => ok ? r.fulfill({ json: CODE }) : r.fulfill({ status: 400, json: { error: "Quick Connect isn't available" } }));
  await page.route('**/auth/qc/poll', r => r.fulfill({ json: { done: true } }));
  await page.goto('/login?returnUrl=%2Flicenses');
  await page.locator('#qc-start').click();
  await expect(page.getByRole('alert')).toHaveText("Quick Connect isn't available");
  ok = true;
  await page.locator('#qc-start').click();
  await expect(page.locator('.si h1:visible')).toHaveText('Enter this code');
  await page.waitForURL(u => u.pathname === '/licenses', { timeout: 15_000 });
});

test('it stays still for someone who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('Sign in with no connection says so and stays on the page', async ({ page, context }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.fill('#user', 'tester'); await page.fill('#password', 'pw');
  await context.setOffline(true);
  await page.locator('#jf-form button[type="submit"]').click();
  await expect(page.getByRole('alert')).toHaveText("FLACie can't be reached. Check your connection and try again.");
  await expect(page.locator('#password')).toBeVisible();
  // back on line, the same press goes through
  await context.setOffline(false);
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
});
