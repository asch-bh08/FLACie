import { expect, test, type Page } from '@playwright/test';

// 4g9 (25 Dec): what fresh eyes found on the pictures of the smallest phones
type Box = { x: number; y: number; width: number; height: number };
const box = async (page: Page, s: string) => (await page.locator(s).first().boundingBox())! as Box;
const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

for (const [w, h] of [[320, 568], [360, 780], [412, 915], [900, 1000]] as const)
  test(`a mix: Play and the cover lie clear of its own button, and the button of the songs (${w} x ${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await page.goto('/all/mixes'); await page.locator('a[href^="/made/"]').first().click(); await page.waitForURL(/\/made\//);
    await expect(page.locator('.made-save')).toBeVisible(); await page.waitForTimeout(900);
    const play = await box(page, '.page-c .pb-play'), cover = await box(page, '.page-c .detail-cover'), save = await box(page, '.made-save'), icons = await box(page, '.page-c .page-buttons'), songs = await box(page, '.tracks');
    expect(apart(play, save), 'Play over the button').toBe(true); expect(apart(cover, save), 'cover over the button').toBe(true); expect(apart(icons, save), 'icons over the button').toBe(true);
    expect(save.y + save.height).toBeLessThanOrEqual(songs.y);
    // Play stays on the cover's corner
    expect(Math.abs(play.x + play.width - (cover.x + cover.width) - 8)).toBeLessThan(2); expect(Math.abs(play.y + play.height - (cover.y + cover.height) - 8)).toBeLessThan(2);
  });

for (const [w, h] of [[320, 568], [340, 700], [360, 780]] as const)
  test(`Now Playing: the row of buttons stands evenly round Play (${w} x ${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(1200); await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click(); await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-names h2')).toBeVisible(); await page.waitForTimeout(1200);
    const [sh, pr, pl, ne, re] = await Promise.all(['.ls-shuf', '.ls-prev', '.ls-play', '.ls-next', '.ls-rep'].map((s) => box(page, `.ls-transport ${s}`)));
    const gaps = [pr.x - sh.x - sh.width, pl.x - pr.x - pr.width, ne.x - pl.x - pl.width, re.x - ne.x - ne.width];
    expect(Math.max(...gaps) - Math.min(...gaps), gaps.map((g) => g.toFixed(1)).join(' ')).toBeLessThan(3); expect(Math.min(...gaps)).toBeGreaterThan(3);
    expect(Math.abs(sh.x - (w - re.x - re.width)), 'left and right edge').toBeLessThan(2);
    for (const b of [sh, pr, pl, ne, re]) expect(b.width).toBeGreaterThanOrEqual(40);
  });
