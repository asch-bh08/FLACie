import { test, expect, Page } from '@playwright/test';
import { LINK_SONGS, linkServices } from '../../tools/loadtest/link-lab.mjs';
import { signIn } from './sharp-helpers';

// One pasted song link of each service (1d2, 24 Dec): that very song first, with its cover, and nothing searched from the address. The services are a
// stand-in (link-lab.mjs; FLACIE_CATALOG_REDIRECT to FM_PORT), answering in each one's own shape; the catalogue knows none of the songs.
const FM = Number(process.env.FM_PORT || 8197);
const SONGS = LINK_SONGS, mood: any = {}, server = linkServices({ mood });
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
test.afterEach(() => { for (const k of Object.keys(mood)) delete mood[k]; });
test.afterAll(async () => { (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

const PIC = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
/** The cover's own address, from the server's cover address ("/art/ex" and the address in base64). */
const artOf = (src: string) => { const key = decodeURIComponent(new URL(src, 'http://x').pathname).split('/').find((x) => x.startsWith('ex')) ?? ''; return Buffer.from(key.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString(); };

for (const [w, h] of [[1280, 900], [390, 844]]) test(`a link of each service gives that song first, with its cover (${w}x${h})`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/art/ex**', (r) => r.fulfill({ contentType: 'image/png', body: PIC }));   // (the pictures themselves are on the internet)
  await signIn(page);
  for (const s of SONGS) await test.step(s.service, async () => {
    await page.goto('/search?q=' + encodeURIComponent(s.link));
    const hero = page.getByRole('region', { name: 'Top result' }).first();
    await expect(hero.locator('.sr-hero-title')).toHaveText(s.title, { timeout: 20_000 });
    await expect(hero).toContainText(s.artist);
    const img = hero.locator('.sr-art img').first(); await expect(img).toBeVisible();
    expect(artOf((await img.getAttribute('src'))!)).toBe(s.art);
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    await expect(page.locator('main')).not.toContainText(new URL(s.link).hostname);
    await expect(page.locator('main')).not.toContainText("couldn't read that link");
    await expect(page.locator('main')).not.toContainText('Nothing in your library matches');   // (the song they asked for stands right there)
  });
});

// the hard cases (1d2, 25 Dec)
const open = async (page: Page, link: string) => { await page.goto('/search?q=' + encodeURIComponent(link)); };
const top = (page: Page) => page.getByRole('region', { name: 'Top result' }).first().locator('.sr-hero-title');
const calm = async (page: Page) => { await page.route('**/art/ex**', (r) => r.fulfill({ contentType: 'image/png', body: PIC })); await signIn(page); };

test('the linked song stands there while the catalogue is still looking', async ({ page }) => {
  test.setTimeout(60_000); await calm(page); mood.slowCatalogue = 5000;
  const t0 = Date.now(); await open(page, SONGS[0].link); await expect(top(page)).toHaveText(SONGS[0].title, { timeout: 4500 });
  console.log(`linked song after ${Date.now() - t0} ms, the catalogue takes 5000`);
});

test('a slow service: it says it is reading, never that it could not', async ({ page }) => {
  test.setTimeout(60_000); await calm(page); mood.slowLink = 3000; await open(page, SONGS[0].link);
  await expect(page.getByRole('status', { name: 'Reading the link' })).toBeVisible(); await expect(page.locator('main')).not.toContainText("couldn't read that link");
  await expect(top(page)).toHaveText(SONGS[0].title, { timeout: 15_000 });
});

test('a service that is down: said in words, and an upload keeps the names in its address', async ({ page }) => {
  test.setTimeout(60_000); await calm(page); mood.down = true;
  await open(page, SONGS[0].link); await expect(page.getByText("FLACie couldn't read that link. Try the song's name instead.")).toBeVisible({ timeout: 15_000 });
  await open(page, SONGS[3].link); await expect(top(page)).toHaveText('Copper Rain', { timeout: 15_000 });
  mood.down = false; await open(page, SONGS[0].link); await expect(top(page)).toHaveText(SONGS[0].title, { timeout: 15_000 });
});

test('an old video without a sharp picture shows the small one without black bars', async ({ page }) => {
  test.setTimeout(60_000); await calm(page); mood.old = true; await open(page, SONGS[2].link); await expect(top(page)).toHaveText(SONGS[2].title, { timeout: 15_000 });
  expect(artOf((await page.getByRole('region', { name: 'Top result' }).first().locator('.sr-art img').first().getAttribute('src'))!)).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
});

for (const [w, h, text] of [[320, 568, 100], [390, 844, 200], [820, 1180, 100], [1920, 1080, 100]]) test(`a very long name fits (${w} wide, text ${text}%)`, async ({ page }) => {
  test.setTimeout(60_000); await page.setViewportSize({ width: w, height: h }); await calm(page);
  mood.name = 'The Very Long Evening Walk Along the Harbour Wall and Everything That Was Said There Before Winter (Extended Anniversary Version)';
  await open(page, SONGS[0].link); await expect(top(page)).toContainText('The Very Long Evening Walk', { timeout: 15_000 });
  if (text !== 100) await page.addStyleTag({ content: `html{font-size:${text}%}` }); await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing sticks out sideways').toBeLessThanOrEqual(0);
  const card = (await page.getByRole('region', { name: 'Top result' }).first().boundingBox())!; expect(card.x).toBeGreaterThanOrEqual(0); expect(card.x + card.width).toBeLessThanOrEqual(w + 1);
});
