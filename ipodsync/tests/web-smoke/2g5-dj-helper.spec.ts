import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { playerOptions } from './player-options';

// owner, 18 Dec (2g5): "…"; 2g8: "…". Search held on any page; ask how,
// it says one line, goes to the page and a light glides onto the button with a label.

async function ask(page: Page, words: string) {
  // (no button of its own since 4k8: Search held, as a person does)
  const box = page.getByRole('textbox', { name: 'Ask the DJ how to do something' });
  if (!await box.isVisible()) { const s = page.locator('.rail-main a[data-dj-hold]'); await expect(page.locator('html')).toHaveAttribute('data-live', ''); const b = (await s.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await expect(box).toBeVisible(); await page.mouse.up(); }
  await box.fill(words);
  await page.getByRole('button', { name: 'Show me' }).click();
}

for (const width of [1280, 360]) {
  test(`the DJ helper shows where things are at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 800 ? 900 : 780 });
    await signIn(page);
    await page.goto('/library');
    await expect(page.locator('.rail-main a[data-dj-hold]')).toBeVisible({ timeout: 20_000 });

    // something it can't show: says what it can
    await ask(page, 'what is the meaning of life');
    await expect(page.locator('.djh-line')).toContainText('make a playlist');

    // make a playlist: it goes to Playlists and lights the name box
    await ask(page, 'how do I make a playlist');
    await expect(page).toHaveURL(/\/playlists$/);
    await expect(page.locator('.djh-line')).toHaveText('Name it in New playlist and press Create, then tick songs in any list to add them.');
    const light = page.locator('.djh-spot.on');
    await expect(light).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('.djh-spot-label.on')).toHaveText('New playlist');
    await page.waitForTimeout(900);   // the glide
    const l = (await light.boundingBox())!, t = (await page.getByRole('textbox', { name: 'New playlist name' }).boundingBox())!;
    expect(l.x).toBeLessThanOrEqual(t.x); expect(l.x + l.width).toBeGreaterThanOrEqual(t.x + t.width);
    expect(l.y).toBeLessThanOrEqual(t.y); expect(l.y + l.height).toBeGreaterThanOrEqual(t.y + t.height);
    await page.screenshot({ path: `test-results/2g5-dj-helper-${width}.png` });

    // a small thing it can do: the sleep timer
    await ask(page, 'set a sleep timer');
    await page.getByRole('button', { name: 'Do it' }).click();
    await expect(page.locator('.djh-line')).toHaveText('Done: the music stops in 30 minutes.');

    // closing it takes the light away; nothing is wider than the screen
    await page.getByRole('button', { name: 'Close the DJ helper' }).click();
    await expect(page.locator('.djh-spot.on')).toHaveCount(0, { timeout: 3_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

// 23 Dec (3z5): where the lyrics' timing went. It says it, opens Now Playing if a song plays, and lights More; the row is in there
test('the DJ helper knows where the lyrics timing is', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('flacie.playerTips', '3'); const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });   // (the mock's songs last 3 s)
  await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  await page.goto('/artist/Aurora%20Vale'); await page.locator('main a[href*="/album/"]', { hasText: 'Aurora Album 2' }).first().click(); await page.locator('.tracks .track-main', { hasText: 'Static 6' }).first().click();
  await expect(page.locator('.player')).toBeVisible(); await ask(page, 'where is the lyrics timing');
  await expect(page.locator('.djh-line')).toContainText('Lyrics timing is in Now Playing\'s More'); await expect(page.locator('.djh-spot-label.on')).toHaveText('More: Lyrics timing', { timeout: 15_000 });
  await page.waitForTimeout(900); await page.screenshot({ path: 'test-results/shots/3z5-where.jpg', type: 'jpeg', quality: 80 });
  const l = (await page.locator('.djh-spot.on').boundingBox())!, t = (await page.locator('.ls-more-btn:visible').first().boundingBox())!;
  expect(l.x).toBeLessThanOrEqual(t.x + 1); expect(l.x + l.width).toBeGreaterThanOrEqual(t.x + t.width - 1); expect(l.y).toBeLessThanOrEqual(t.y + 1);
  await page.locator('.ls-more-btn:visible').first().click(); await playerOptions(page); const row = page.locator('[role=menuitem]:visible', { hasText: 'Lyrics timing' }).first(); await expect(row).toBeVisible(); await expect(page.locator('.djh-card')).toHaveCount(0); await row.scrollIntoViewIfNeeded();
  expect((await row.locator('svg').innerHTML()).trim(), 'its icon is drawn').not.toBe('');
  await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/shots/3z5-where-more.jpg', type: 'jpeg', quality: 80 });
});
