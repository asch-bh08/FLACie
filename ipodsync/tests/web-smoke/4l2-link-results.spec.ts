import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { LINK_ALBUM, LINK_LISTS, LINK_SONGS, linkServices } from '../../tools/loadtest/link-lab.mjs';
import { signIn } from './sharp-helpers';

// A pasted link's song or album stands first, and under it the same results as if its name had been typed (4l2). The services and the catalogue are the
// stand-in of 1d2-links.spec.ts. LINK_SHOTS=<folder> LINK_SHOT=before|after also saves the pictures.
const FM = Number(process.env.FM_PORT || 8197), LINK = LINK_SONGS[0].link, mood: any = {}, server = linkServices({ mood });
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
test.afterEach(() => { for (const k of Object.keys(mood)) delete mood[k]; });
test.afterAll(async () => { (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

const covers = path.join(__dirname, 'fixtures', 'covers'), PIC = fs.readFileSync(path.join(covers, fs.readdirSync(covers).filter((f) => f.endsWith('.jpg')).sort()[0]));
const start = async (page: Page, w: number, h: number) => {
  await page.setViewportSize({ width: w, height: h }); await page.route('**/art/ex**', (r) => r.fulfill({ contentType: 'image/jpeg', body: PIC })); await signIn(page); mood.catalogue = true; mood.asked = [];
};
const search = (page: Page, q: string) => page.goto('/search?q=' + encodeURIComponent(q));
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true }).first();
/** Every song of the Songs view. */
const songs = async (page: Page) => {
  await page.getByRole('radio', { name: 'Songs', exact: true }).click(); await expect(page.getByTestId('mixed-songs')).toBeVisible(); await page.waitForTimeout(500);
  return (await page.getByTestId('mixed-songs').locator('.track-title').allInnerTexts()).map((t) => t.trim());
};

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`a song link: that song first, under it what its name finds (${w} wide)`, async ({ page }) => {
    test.setTimeout(90_000); await start(page, w, h); Object.assign(mood, { name: 'Lantern', slowCatalogue: 3000 });
    await search(page, LINK); const hero = part(page, 'Top result');
    await expect(hero.locator('.sr-hero-title')).toHaveText('Lantern'); await page.waitForTimeout(900);   // (it rises into place as the page opens; the catalogue is still looking)
    await expect(page.getByRole('region', { name: 'More albums' })).toHaveCount(0); const at = await hero.boundingBox();
    if (process.env.LINK_SHOTS) { await page.waitForTimeout(6000); await page.screenshot({ path: path.join(process.env.LINK_SHOTS, `${process.env.LINK_SHOT}-${w > 600 ? 'desktop' : 'phone'}.jpg`), type: 'jpeg', quality: 85, fullPage: w < 600 }); }
    await expect(page.getByRole('region', { name: 'More albums' })).toContainText('Lantern Season', { timeout: 20_000 });
    await page.waitForTimeout(800);
    await expect(hero).toContainText('Nova Lane'); expect((await hero.boundingBox())!.y, 'the linked song keeps its place').toBe(at!.y);
    await expect(page.getByTestId('search-suggestions')).toBeVisible(); await expect(part(page, 'Artists')).toBeVisible();
    await expect(page.locator('main')).not.toContainText('No exact match'); await expect(page.locator('main')).not.toContainText('spotify.com');
    const linked = await songs(page); expect(linked[0]).toBe('Lantern');
    expect(new Set(linked).size, 'each song once').toBe(linked.length);
    expect(mood.asked.filter((q: string) => /spotify|http/.test(q)), 'the address is never searched for').toEqual([]);
    mood.slowCatalogue = 0; await search(page, 'Lantern'); await expect(page.getByRole('region', { name: 'More albums' })).toBeVisible(); const typed = await songs(page);
    expect(typed).toContain('Lantern Street'); expect(typed).toContain('Lantern 4'); expect([...linked].sort()).toEqual([...typed].sort());
  });

  test(`a link to a song the library has: its own copy first (${w} wide)`, async ({ page }) => {
    test.setTimeout(60_000); await start(page, w, h); Object.assign(mood, { name: 'Heads Will Roll', artist: 'Yeah Yeah Yeahs' });
    await search(page, LINK); const hero = part(page, 'Top result');
    await expect(hero.locator('.sr-hero-title')).toHaveText('Heads Will Roll'); await expect(hero).toContainText('In your library');
    await expect(part(page, 'Songs')).toContainText('Heads Will Roll Again', { timeout: 20_000 });
  });

  test(`an album link: its first songs, and what its name finds within reach (${w} wide)`, async ({ page }) => {
    test.setTimeout(60_000); await start(page, w, h); await search(page, LINK_ALBUM.link);
    const box = page.getByTestId('list-link'); await expect(box).toContainText(LINK_ALBUM.name); await expect(box).toContainText('12 songs');
    await expect(box.locator('.track')).toHaveCount(3); await expect(box.getByRole('button', { name: 'Play', exact: true })).toBeVisible(); await expect(box.getByRole('link', { name: 'Import' })).toBeVisible();
    await expect(part(page, 'Songs')).toContainText('Lantern Street', { timeout: 20_000 }); expect((await part(page, 'Top result').boundingBox())!.y).toBeLessThan(h);
    await box.getByRole('button', { name: 'Show more' }).click(); await expect(box.locator('.track')).toHaveCount(6);
    await box.getByRole('button', { name: 'Show all 12' }).click(); await expect(box.locator('.track')).toHaveCount(12); await expect(box.getByRole('button', { name: /^Show/ })).toHaveCount(0);
    expect(mood.asked.filter((q: string) => /spotify|http/.test(q))).toEqual([]);
  });
}

test('a playlist link: results for a real name, none for "My playlist"', async ({ page }) => {
  test.setTimeout(60_000); await start(page, 1280, 900);
  await search(page, LINK_LISTS.named.link); await expect(page.getByTestId('list-link').locator('.track')).toHaveCount(3); await expect(part(page, 'Songs')).toContainText('Lantern Street', { timeout: 20_000 });
  mood.asked.length = 0; await search(page, LINK_LISTS.plain.link); await expect(page.getByTestId('list-link').locator('.track')).toHaveCount(6); await page.waitForTimeout(1500);
  expect(mood.asked.filter((q: string) => /playlist|http/i.test(q))).toEqual([]); await expect(page.getByTestId('mixed-songs')).toHaveCount(0);
});

test('letters of an address that come in late stay behind the address, never behind a name', async ({ page }) => {
  test.setTimeout(60_000); await start(page, 1280, 900); mood.name = 'Lantern'; await page.goto('/search');
  const box = page.getByRole('searchbox', { name: 'Search' }).first(), [first, late] = [LINK.slice(0, -3), LINK.slice(-3)];
  await box.click(); await page.keyboard.type(first); await expect(part(page, 'Top result').locator('.sr-hero-title')).toHaveText('Lantern', { timeout: 20_000 });
  await page.keyboard.type(late); await expect(box).toHaveValue(LINK); await page.waitForTimeout(1200);
  await expect(box).toHaveValue(LINK); await expect(part(page, 'Top result').locator('.sr-hero-title')).toHaveText('Lantern', { timeout: 20_000 });
});
