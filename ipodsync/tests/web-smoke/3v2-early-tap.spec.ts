import { test, expect } from '@playwright/test';

// A link tapped right after a page loads, before its live connection is up (22 Dec, 3v2): the page tapped opens and stays. It used to open and then be drawn over
// by the page before it, with the new address still in the bar. The server's first answers are held back here, so the tap always lands in that gap.

test('a link tapped before the page is live opens its page, and it stays', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));

  let asked = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { asked++; server.send(m); });
    server.onMessage((m) => { setTimeout(() => ws.send(m), 700); });   // (all by the same time, so they stay in order)
  });
  await page.goto('/artist/Hires%20Lab');
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(1);   // the page has told the server where it is; no answer yet
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 15_000 });
  await page.waitForTimeout(4000);   // (the page before it came back within a second or two)
  expect(new URL(page.url()).pathname).toContain('/album/');
  await expect(page.locator('.tracks .track')).toHaveCount(8);
  // and links go on working without a new load of the page, once it is live (on a busy PC that took longer than the four seconds)
  await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 });
  await page.evaluate(() => { (window as any).stayed = true; });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.locator('.tracks .track')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).stayed)).toBe(true);
});

test('a playlist name typed before the page is live counts: Create works', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));

  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { setTimeout(() => ws.send(m), 700); });
  });
  await page.goto('/playlists');
  const name = 'Early ' + Date.now().toString().slice(-6), box = page.getByRole('textbox', { name: 'New playlist name' });
  await box.fill(name);
  await page.waitForFunction(() => (window as any).flacie && document.querySelector('button.btn.primary[type=submit]'));
  await expect(page.getByRole('button', { name: 'Create' })).toBeEnabled({ timeout: 15_000 });
  await expect(box).toHaveValue(name);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/\/playlist\//);
});

// The old box can be gone a moment before the new one is in: its letters were dropped there, so Create stayed off now and then (22 Dec). The connection is held
// back here and the boxes are changed by hand, so the gap is always there. Once the page is live a box that goes is really gone: its words never come back.
test('letters typed before the page is live wait for the new box, and never turn up later', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));

  await page.route('**/_blazor/negotiate**', () => { });   // never answered: the page stays as the server drew it
  await page.goto('/playlists', { waitUntil: 'domcontentloaded' });
  const box = page.getByRole('textbox', { name: 'New playlist name' });
  const swap = () => box.evaluate(async (el) => {
    const old = el as HTMLInputElement, next = old.cloneNode() as HTMLInputElement, at = old.parentElement!, before = old.nextSibling; let told = '';
    next.value = ''; next.addEventListener('input', () => { told = next.value; });
    old.remove(); await new Promise((r) => setTimeout(r, 150)); at.insertBefore(next, before); await new Promise((r) => setTimeout(r, 150));
    return { value: next.value, told };
  });
  await box.fill('Early');
  expect(await swap()).toEqual({ value: 'Early', told: 'Early' });
  expect(await swap()).toEqual({ value: 'Early', told: 'Early' });   // drawn once more
  await page.evaluate(() => (window as any).flacie.live());
  await box.evaluate((el) => { const n = el.cloneNode() as HTMLInputElement; n.value = ''; el.replaceWith(n); });
  await box.fill('Later');
  expect(await swap()).toEqual({ value: '', told: '' });
});
