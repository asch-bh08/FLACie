import { test, expect, Page } from '@playwright/test';

// owner, 12 Nov: "…": Up next lists the songs already played (above, quieter) and every song to come,
// and opens on the song playing now
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
}

test('Up next: the song playing first, what is next under it, the played songs at the end, the latest first', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  // on to the fourth song of eight with Next: a press on it would leave the three before it in what comes next (4z9). Stopped there: a test song is over in seconds
  await page.locator('.tracks .track-main').first().click(); await expect(page.locator('.player .bar-song')).toContainText('Lab 1');
  for (let i = 2; i <= 4; i++) { await page.locator('.player').getByRole('button', { name: 'Next', exact: true }).first().click(); await expect(page.locator('.player .bar-song')).toContainText(`Lab ${i}`, { timeout: 10_000 }); }
  await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.upnext li.now')).toBeVisible();
  await expect(page.locator('.upnext .q-played')).toHaveCount(3);
  // owner, 10 Dec: now playing and next first, the played songs kept at the end
  await expect(page.locator('.upnext li.q-divider').first()).toContainText('Now playing');
  const order = await page.locator('.upnext > li').evaluateAll((els) => els.map((e) => e.classList.contains('now') ? 'now' : e.classList.contains('q-played') ? 'played' : e.classList.contains('q-item') ? 'next' : ''));
  const seq = order.filter(Boolean);
  expect(seq[0]).toBe('now');
  expect(seq.lastIndexOf('next')).toBeLessThan(seq.indexOf('played'));
  // the latest played song (the third of the album) is the first of the played ones
  await expect(page.locator('.upnext .q-played').first()).toContainText(/3/);
  expect(await page.locator('.upnext .q-item:not(.q-played)').count()).toBeGreaterThanOrEqual(4);
  await page.screenshot({ path: 'test-results/queue-whole.png' });
});
