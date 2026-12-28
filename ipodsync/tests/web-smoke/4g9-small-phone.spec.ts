import { expect, test, type Page } from '@playwright/test';

// 4g9 (25 Dec): what fresh eyes found on the pictures of the smallest phones. One sign-in per page, then the window takes each size in turn.
type Box = { x: number; y: number; width: number; height: number };
const box = async (page: Page, s: string) => (await page.locator(s).first().boundingBox())! as Box;
const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
/** The window at this size, once these pieces stand still. */
async function sized(page: Page, w: number, h: number, pieces: string[]) {
  await page.setViewportSize({ width: w, height: h }); let last = '';
  await expect.poll(async () => { const now = JSON.stringify(await Promise.all(pieces.map((s) => box(page, s)))), same = now === last; last = now; return same; }, { intervals: [300], timeout: 15_000 }).toBe(true);
}

async function signIn(page: Page) {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

test('a mix: Play and the cover lie clear of its own button, and the button of the songs', async ({ page }) => {
  await signIn(page); await page.goto('/all/mixes'); await page.locator('a[href^="/made/"]').first().click(); await page.waitForURL(/\/made\//);
  await expect(page.locator('.made-save')).toBeVisible();
  const parts = ['.page-c .pb-play', '.page-c .detail-cover', '.made-save', '.page-c .page-buttons', '.tracks'];
  for (const [w, h] of [[320, 568], [360, 780], [412, 915], [900, 1000]] as const) await test.step(`${w} x ${h}`, async () => {
    await sized(page, w, h, parts); const [play, cover, save, icons, songs] = await Promise.all(parts.map((s) => box(page, s))), at = `${w} x ${h}: `;
    expect.soft(apart(play, save), at + 'Play over the button').toBe(true); expect.soft(apart(cover, save), at + 'cover over the button').toBe(true); expect.soft(apart(icons, save), at + 'icons over the button').toBe(true);
    expect.soft(save.y + save.height, at + 'button over the songs').toBeLessThanOrEqual(songs.y);
    // Play stays on the cover's corner
    expect.soft(Math.abs(play.x + play.width - (cover.x + cover.width) - 8), at + 'Play off the corner, sideways').toBeLessThan(2); expect.soft(Math.abs(play.y + play.height - (cover.y + cover.height) - 8), at + 'Play off the corner, up or down').toBeLessThan(2);
  });
});

test('Now Playing: the row of buttons stands evenly round Play, with room between them', async ({ page }) => {
  await signIn(page); await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(1200); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click(); await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  const row = ['.ls-shuf', '.ls-prev', '.ls-play', '.ls-next', '.ls-rep'].map((s) => `.ls-transport ${s}`);
  for (const [w, h] of [[320, 568], [340, 700], [344, 882], [360, 600], [360, 780], [390, 844], [412, 915], [900, 1200]] as const) await test.step(`${w} x ${h}`, async () => {
    await page.mouse.move(1, 1);   // (a button lifts a little under the mouse, which stood on Previous once the window was small)
    await sized(page, w, h, row); const b = await Promise.all(row.map((s) => box(page, s))), gaps = b.slice(1).map((x, i) => x.x - b[i].x - b[i].width), at = `${w} x ${h}, gaps ${gaps.map((g) => g.toFixed(1)).join(' ')}: `;
    expect.soft(Math.max(...gaps) - Math.min(...gaps), at + 'uneven').toBeLessThan(2); expect.soft(Math.min(...gaps), at + 'too close').toBeGreaterThan(5);
    expect.soft(Math.abs(b[0].x - (w - b[4].x - b[4].width)), at + 'leans to one side').toBeLessThan(2);
    for (const x of b) expect.soft(x.width, at + 'too narrow to tap').toBeGreaterThanOrEqual(40);
    expect.soft(b[2].width, at + 'Play is the biggest').toBeGreaterThan(b[1].width + 8);
  });
});

test('a page with nothing to play: Play is as faint as Shuffle beside it', async ({ page }) => {
  await signIn(page); await page.goto('/favorites'); await expect(page.locator('.page-c .pb-play')).toBeVisible();
  // (other specs like songs in this library: both are switched off here, as the page does with no songs)
  const read = () => page.evaluate(() => ['.page-c .pb-play', '.page-c .page-buttons button'].map((q) => { const b = document.querySelector<HTMLButtonElement>(q)!; b.disabled = true; return Number(getComputedStyle(b).opacity) * Number(getComputedStyle(b.querySelector('svg')!).opacity); }));
  // (a button fades to faint in a moment: read until both stand still, 25 Dec)
  await expect.poll(async () => { const [play, shuffle] = await read(); return Math.abs(play - shuffle) < .005 && play < .6; }, { timeout: 5_000 }).toBe(true);
});
