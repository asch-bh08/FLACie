import { test, expect } from '@playwright/test';
import { LINK_SONGS, linkServices } from '../../tools/loadtest/link-lab.mjs';
import { signIn } from './sharp-helpers';

// One pasted song link of each service (1d2, 24 Dec): that very song first, with its cover, and nothing searched from the address. The services are a
// stand-in (link-lab.mjs; FLACIE_CATALOG_REDIRECT to FM_PORT), answering in each one's own shape; the catalogue knows none of the songs.
const FM = Number(process.env.FM_PORT || 8197);
const SONGS = LINK_SONGS, server = linkServices();
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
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
  });
});
