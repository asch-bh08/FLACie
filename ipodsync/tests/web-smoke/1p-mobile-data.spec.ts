import { test, expect, Page } from '@playwright/test';
import { toRow } from './ipod-helpers';

// On mobile data (or with Data Saver on) nothing downloads a song twice behind your back. The live graphs in the Info tab and the iPod desk's earbuds read
// a silent second copy of the song (an analyser twin), so: the Info tab's live graphs wait for "Show anyway", and the desk's earbuds keep a calm pulse.
// On Wi-Fi and on a desktop everything is as before.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(800);
}
/** A phone on mobile data (what Chrome on Android reports), and a count of the analyser twins the page opens. */
async function onMobileData(page: Page, cellular: boolean) {
  await page.addInitScript((cell) => {
    if (cell) Object.defineProperty(navigator, 'connection', { value: { type: 'cellular', saveData: false, addEventListener() { }, removeEventListener() { } }, configurable: true });
    (window as any).twins = 0; (window as any).copies = [];
    const AC = window.AudioContext; const make = AC.prototype.createMediaElementSource;
    AC.prototype.createMediaElementSource = function (this: AudioContext, el: HTMLMediaElement) { (window as any).twins++;
      // which song each copy fetched, and when (the test songs are 3 s long: a new song's copy is no second one)
      el.addEventListener('loadstart', () => { if (el.src) (window as any).copies.push(new URL(el.src).pathname + new URL(el.src).search); }); return make.call(this, el); };
  }, cellular);
}
async function playAndOpenInfo(page: Page) {
  await page.goto('/songs');
  await page.locator('.track', { has: page.locator('.track-title', { hasText: /^Velvet 1$|^Paper 2$|^Lantern \d+$/ }) }).first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.getByRole('tab', { name: 'Visualisers' }).click();   // the graphs have their own tab since 10 Dec (owner)
  await expect(page.locator('.info .viz-sec')).toBeVisible({ timeout: 20_000 });
}
// the wall of every graph comes first (17 Dec, 2a5)
const openOne = (page: Page) => page.locator('.viz-tile[data-viz="curve"]').click();

test('on mobile data the Info tab\'s live graphs wait for "Show anyway"', async ({ page }) => {
  await onMobileData(page, true);
  await signIn(page);
  await playAndOpenInfo(page);
  await expect(page.locator('.viz-off')).toContainText('mobile data');
  await expect(page.locator('canvas#viz')).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as any).twins)).toBe(0);
  await page.getByRole('button', { name: 'Show anyway' }).click();
  await openOne(page);
  await expect(page.locator('canvas#viz')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).copies.length)).toBeGreaterThan(0);
  // the song's sample rate is often known a moment later, and the next song can have another one: the graphs opened again for it, and fetched the song a second time (23 Dec)
  for (const rate of [44100, 96000, 48000]) { await page.evaluate((r) => (window as any).flacie.viz('viz', 'curve', r, 0, ''), rate); await page.waitForTimeout(150); }
  await page.waitForTimeout(2000);
  const copies: string[] = await page.evaluate(() => (window as any).copies);
  expect(copies.filter((c, i) => copies.indexOf(c) !== i), 'no song is fetched twice for the graph').toEqual([]);
  expect(copies.length, 'and none ahead of its time').toBeLessThanOrEqual(3);
});

test('on Wi-Fi the Info tab\'s live graphs start at once', async ({ page }) => {
  await onMobileData(page, false);
  await signIn(page);
  await playAndOpenInfo(page);
  await openOne(page);
  await expect(page.locator('canvas#viz')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show anyway' })).toHaveCount(0);
  // this song's copy, and the next song's loaded ahead (12 Nov: the graph started late on each new song). The test songs are 3 s long, so a new next
  // copy comes with each new song; a bug made one every 200 ms (15 in 3 s)
  await expect.poll(() => page.evaluate(() => (window as any).twins)).toBeGreaterThanOrEqual(2);
  const at = await page.evaluate(() => (window as any).twins);
  await page.waitForTimeout(3000);
  // (3 s of 3 s songs can take in two song changes, each with its next copy, and a third when a change falls on the edge: 3 at most)
  expect(await page.evaluate(() => (window as any).twins) - at).toBeLessThanOrEqual(3);
});

test('on mobile data the iPod desk plays without a second copy of the song', async ({ page }) => {
  await onMobileData(page, true);
  await signIn(page); await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(() => { try { localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 2 })); } catch { } });
  await page.goto('/ipod');
  await expect(page.getByTestId('desk')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('ipod-keys').focus();
  await toRow(page, 'Shuffle Songs');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => (window as any).twins)).toBe(0);
  expect(await page.evaluate(() => (window as any).desk.loops())).toBe(1);   // the earbuds still move (the calm pulse)
});
