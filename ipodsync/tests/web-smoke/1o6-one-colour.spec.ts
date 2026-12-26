import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 1o6 (25 Dec): one cover gives one colour wherever it is opened. Every cover here is the same blue: the album, the link that shares it and the playlist kept
// from that link wear the very same colour (an album found online: 3u8-theme-online.spec.ts).
const look = (page: Page) => page.evaluate(() => {
  const root = getComputedStyle(document.documentElement), page = document.querySelector('.page-c, .share-page');   // the cover is Play on an album and a playlist (4e9) and, since 4l7, on a link
  const rgb = (c: string) => { const g = document.createElement('canvas').getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).join(' '); };
  return { menus: rgb(root.getPropertyValue('--accent').trim()), glow: root.getPropertyValue('--glow').trim(), page: page ? getComputedStyle(page).getPropertyValue('--np-accent').trim() : '' };
});
const blue = (c: string) => { const [r, , b] = (c.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number); return b > r + 40; };

for (const [name, w, h] of [['smallest phone', 320, 568], ['phone', 390, 844], ['tablet', 820, 1180], ['wide window', 1440, 900], ['widest', 1920, 1080]] as const)
  test(`album, shared link and playlist with one cover wear one colour (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    const seen = async (what: string) => { expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${what} past the side`).toBeLessThanOrEqual(0); if (process.env.SEEN_DIR) await page.screenshot({ path: `${process.env.SEEN_DIR}/${what}-${w}.jpg`, type: 'jpeg', quality: 70 }); };
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/art/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(210,65%,42%)"/></svg>' }));
    await signIn(page);
    await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await expect(page.locator('.page-c .pb-play')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => blue((await look(page)).menus)).toBe(true); await page.waitForTimeout(600); const album = await look(page); await seen('album');

    const made = await (await page.request.post('/api/share', { data: { kind: 'playlist', name: `One colour ${w}`, entries: [{ p: 'x', t: 'Lab 2', a: 'Hires Lab' }, { p: 'y', t: 'Lab 3', a: 'Hires Lab' }] } })).json();
    await page.goto('/s/' + String(made.url ?? made.id).split('/').pop()); await expect(page.getByText('Shared by')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await look(page)).menus).toBe(album.menus); await page.waitForTimeout(600); const shared = await look(page); await seen('shared');
    // the page behind a link has the buttons of a playlist's: Play on its cover, Shuffle, Share and More (4l7)
    for (const b of [page.locator('.share-page .pb-play'), ...['Shuffle', 'Share', 'More'].map((name) => page.locator('.share-page .page-buttons').getByRole('button', { name, exact: true }))]) { await expect(b).toBeEnabled(); const box = (await b.boundingBox())!; expect(Math.min(box.width, box.height), `${w}`).toBeGreaterThanOrEqual(48); expect(box.x + box.width).toBeLessThanOrEqual(w); }
    const cover = (await page.locator('.share-page .pl-hero :is(.pl-mosaic, .pl-cover):visible').first().boundingBox())!, play = (await page.locator('.share-page .pb-play').boundingBox())!;
    expect(play.x).toBeLessThan(cover.x + cover.width); expect(play.y).toBeLessThan(cover.y + cover.height);
    // (its words were squeezed to three lines and cut off at the side)
    expect(await page.getByRole('button', { name: 'Save to my playlists' }).evaluate((b) => { const r = b.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(b); const w = t.getBoundingClientRect(), c = b.closest('.pl-hero')!.getBoundingClientRect(); return w.left >= r.left - 1 && w.right <= r.right + 1 && r.right <= c.right + 1 && w.height < 30; })).toBe(true);
    expect(shared).toEqual(album);

    await page.getByRole('button', { name: 'Save to my playlists' }).click(); await page.locator('main').getByRole('link', { name: `One colour ${w}` }).click();
    await expect(page.locator('.page-playlist')).toBeVisible();
    await expect.poll(async () => (await look(page)).menus).toBe(album.menus); await page.waitForTimeout(600); expect(await look(page)).toEqual(album); await seen('playlist');
    // and a page without a cover of its own does not keep it by way of the link
    expect(await page.locator('.share-page').count()).toBe(0);
  });
