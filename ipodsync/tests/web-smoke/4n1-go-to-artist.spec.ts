import { test, expect, type Page } from '@playwright/test';
import { ownServer } from './own-server';

// 4n1: "Go to artist" on a song of a collection went to "Various Artists", which is nobody's page, while its row names who sings it.
// On a mock library and a FLACie of its own, so no other test's numbers change.
let own: Awaited<ReturnType<typeof ownServer>>;
test.beforeAll(async () => { test.setTimeout(120_000); own = await ownServer({ VARIOUS: '1' }); await fetch(own.mock + '/__tunes?on=1'); });   // songs of 45 s
test.afterAll(async () => { await own?.stop(); });

async function party(page: Page) {
  test.setTimeout(120_000); await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('flacie.playerTips', '3'));
  await page.goto(own.base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1_000);
  await page.goto(`${own.base}/artist/Loveland`); await page.locator('main a[href^="/album/"]', { hasText: 'Lab Party' }).first().click(); await page.waitForURL(/\/album\//);
  await expect(page.locator('.tracks .track')).toHaveCount(2, { timeout: 20_000 });
}
const onPage = async (page: Page, name: string) => { await page.waitForURL((u) => decodeURIComponent(u.pathname) === `/artist/${name}`, { timeout: 15_000 }); await expect(page.locator('.page-artist h1')).toContainText(name); };

test('a song of a collection goes to who sings it, from its row', async ({ page }) => {
  await party(page);
  await page.locator('.tracks .track', { hasText: 'Stone Steps' }).locator('button[aria-label^="More"]').click();
  const go = page.getByRole('menuitem', { name: /^Go to artist/ }); await expect(go).toContainText('Nova Lane'); await go.click();
  await onPage(page, 'Nova Lane');
});

test('and from Now Playing: its name there, and its menu', async ({ page }) => {
  await party(page);
  await page.locator('.tracks .track-main').first().click(); await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-artist a').first()).toHaveAttribute('href', '/artist/Loveland');
  await page.locator('.ls-artist a').first().click(); await onPage(page, 'Loveland');
});
