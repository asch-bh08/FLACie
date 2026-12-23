import { test, expect, Page } from '@playwright/test';
import { openRow } from './ipod-helpers';

// What the iPods could not reach (3t9): the liked, newest and last played songs at the top of Playlists, the lyrics on Now Playing (the middle button's fourth
// stop), and the big letter while the wheel runs through a long list, as the last classics had it.
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(800);
}
const open = async (page: Page, model: string) => {
  await page.evaluate((m) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: m, look: 1, scene: 0 })), model);
  await page.goto('/retro'); await expect(page.getByTestId('ipod')).toHaveAttribute('data-model', model, { timeout: 20_000 });
  await expect(page.getByTestId('ipod-list')).toBeVisible({ timeout: 20_000 }); await page.getByTestId('ipod-keys').focus();
};
const press = async (page: Page, ...keys: string[]) => { for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(120); } };
const title = (page: Page) => page.getByTestId('ipod-title');

for (const model of ['ipod4', 'classic6', 'nano4']) {
  test(`${model}: the lists FLACie keeps, the lyrics, the big letter`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
    await open(page, model);
    // Playlists: first under Music
    await press(page, 'Enter'); await expect(title(page)).toHaveText('Music');
    await openRow(page, 'Playlists'); await expect(title(page)).toHaveText('Playlists');
    await expect(page.getByTestId('ipod-row').filter({ hasText: 'Recently added' })).toBeVisible();
    await press(page, 'Escape');
    // the letter: a fast run down Songs
    const songs = page.getByTestId('ipod-row').filter({ hasText: /^Songs/ }); for (let i = 0; i < 6 && !(await songs.getAttribute('class'))?.includes('sel'); i++) await press(page, 'ArrowDown');
    await press(page, 'Enter'); await expect(title(page)).toHaveText('Songs');
    // (on: a busy computer takes the first keys apart in time, and it only shows while the wheel runs)
    for (let i = 0; i < 45 && !(i > 14 && await page.getByTestId('ipod-letter').count()); i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(30); }
    await expect(page.getByTestId('ipod-letter')).toHaveText(/^[A-Z#]$/, { timeout: 1000 });
    await expect(page.getByTestId('ipod-letter')).toHaveCount(0, { timeout: 5000 });
    // Now Playing: volume, place, stars, lyrics, and round again
    await press(page, 'Enter'); await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1200);
    const ly = page.getByTestId('ipod-lyrics'); await expect(async () => { if (!(await ly.count())) await press(page, 'Enter'); expect(await ly.count()).toBe(1); }).toPass({ timeout: 40_000 });   // (round again until the words have come: on a busy computer five presses were over before that)
    await expect(ly).toContainText('mock lyric');
    const b = (await ly.boundingBox())!, l = (await page.getByTestId('ipod-lcd').boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(l.x - 1); expect(b.x + b.width).toBeLessThanOrEqual(l.x + l.width + 1); expect(b.y + b.height).toBeLessThanOrEqual(l.y + l.height + 1);
    await press(page, 'Enter'); await expect(ly).toHaveCount(0); await expect(page.getByTestId('ipod-np')).toBeVisible();
  });
}
