import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
async function playSomething(page: Page, nth = 0) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').nth(nth).click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}

// Now Playing without tabs at the top (owner, 15 Dec, queue 1l6: "build F"): on a phone the pages are switched by the foot buttons only (Lyrics,
// Visualisers, Info, More) and the UP NEXT line stays at the foot of every page, where it is on the cover; a tap on it opens Up next, a tap on the
// lit button goes back to the cover. On a PC the words at the top become the phone's buttons, in its order: Lyrics on the left, Up next on the right.
async function openNp(page: Page) {
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.np.ls')).toBeVisible({ timeout: 10_000 });
  const ok = page.locator('#ls-tip button'); if (await ok.isVisible()) await ok.click();   // the first-run tip sits where the Up next line goes
}

test('phone: no tabs at the top; the foot buttons and the Up next line on Lyrics, Info and Visualisers', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page); await playSomething(page); await openNp(page);
  const np = page.locator('.np.ls');
  await expect(np.locator('.ls-peek').first()).toBeVisible();
  for (const [i, name] of ['Lyrics', 'Visualisers', 'Info'].entries()) {
    await np.locator(i === 0 ? '.ls-stage .ls-actions' : '.ls-side .ls-actions').getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(400);
    await expect(np.getByRole('tablist', { name: 'Now Playing pages' })).toBeHidden();
    const foot = np.locator('.ls-side .ls-actions');
    await expect(foot).toBeVisible();
    await expect(foot.getByRole('button', { name, exact: true })).toHaveClass(/\bon\b/);
    await expect(np.locator('.ls-side .ls-peek')).toBeVisible();
  }
  // the lit button goes back to the cover
  await np.locator('.ls-side .ls-actions').getByRole('button', { name: 'Info', exact: true }).click();
  await expect(np.locator('.ls-side')).toBeHidden();
  // the Up next line opens Up next, and Up next has the foot buttons too
  await np.locator('.ls-stage .ls-actions').getByRole('button', { name: 'Lyrics', exact: true }).click();
  await np.locator('.ls-side .ls-peek').click();
  await expect(np.locator('.ls-side .ls-actions')).toBeVisible();
  await expect(np.locator('.ls-side .ls-peek')).toBeHidden();
  await expect(np.locator('.ls-side .queue, .ls-side ol, .ls-side ul').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/np-f-390.png' });
});

test('PC: the side switch is the phone buttons, Lyrics first, Up next last', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page); await playSomething(page); await openNp(page);
  const tabs = page.locator('.np.ls').getByRole('tablist').getByRole('tab');
  await expect(tabs).toHaveCount(4);
  const names = await tabs.evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')));
  expect(names).toEqual(['Lyrics', 'Visualisers', 'Info', 'Up next']);
  await expect(tabs.first().locator('svg')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Info' }).click();
  await expect(page.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true');
  await page.screenshot({ path: 'test-results/np-f-1440.png' });
});
