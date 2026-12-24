import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';

// 3u8 (24 Dec): a song or album found online shows its cover on a page of its own, and wears that cover's colour like an album of the library; closed, the
// colour of before is back. A stand-in catalogue runs in here (FLACIE_CATALOG_REDIRECT to FM_PORT, as in 1i-download-tags.spec.ts).
const FM = Number(process.env.FM_PORT || 8197);
const cover = 'https://covers.example/theme-online.jpg', key = 'ex' + Buffer.from(cover).toString('base64url');   // (as Art.ExternalKey writes it)
const song = (id: number, title: string) => ({ id, title, duration: 222, artist: { name: 'Nova Lane' }, album: { id: 7300, title: 'Teal Roads', cover_xl: cover } });
const server = http.createServer((req, res) => {
  const u = new URL(req.url!, 'http://x'), p = u.pathname, q = (u.searchParams.get('q') ?? '').toLowerCase();
  const json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (p === '/api.deezer.com/search' && q.includes('teal roads')) return json({ data: [song(7301, 'Teal Roads')] });
  if (p === '/api.deezer.com/search/album' && q.includes('teal roads')) return json({ data: [{ id: 7300, title: 'Teal Roads', artist: { name: 'Nova Lane' }, nb_tracks: 1, record_type: 'album', cover_xl: cover }] });
  if (p === '/api.deezer.com/album/7300/tracks') return json({ data: [song(7301, 'Teal Roads')] });
  if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
  return json({ data: [] });
});
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
test.afterAll(async () => { (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

const accent = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
const blue = (c: string) => { const [r, , b] = c.match(/[\d.]+/g)!.map(Number); return b > r + 40; };

for (const [name, w, h] of [['phone', 390, 844], ['wide window', 1440, 900]] as const)
  test(`an album found online wears its cover's colour until it closes (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/art/**', (r) => r.request().url().includes(key) ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(210,65%,42%)"/></svg>' }) : r.fallback());
    await page.route('**/__hue/45', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(45,65%,42%)"/></svg>' }));
    await signIn(page); await page.goto('/search?q=' + encodeURIComponent('teal roads'));
    const open = page.getByRole('button', { name: 'Open Teal Roads' }).last(); await expect(open).toBeVisible({ timeout: 45_000 });
    // a gold song is on: what Search wears, and goes back to (with nothing on it would keep the cover seen last)
    const gold = async () => { const [r, , b] = (await accent(page)).match(/[\d.]+/g)!.map(Number); return r > b + 100; };   // (the song's colour fades in and out)
    await page.evaluate(() => (window as any).flacie.appAccent('/__hue/45')); await expect.poll(gold).toBe(true);
    await open.click(); const pre = page.locator('.cat-preview'); await expect(pre).toBeVisible();
    await expect.poll(async () => blue(await accent(page))).toBe(true);
    const look = await pre.evaluate((e) => ({ play: getComputedStyle(e.querySelector('.detail-play')!).backgroundColor, light: getComputedStyle(e).backgroundImage, glow: getComputedStyle(document.documentElement).getPropertyValue('--glow').trim() }));
    expect(blue(look.play), `Play is ${look.play}`).toBe(true); expect(look.light).toContain('radial-gradient'); expect(look.glow).toMatch(/^rgba/);
    expect(await pre.locator('.detail-head').evaluate((e) => getComputedStyle(e).backgroundImage), 'one light, no second ground with an edge').toBe('none');
    expect(await pre.locator('.detail-head').evaluate((e) => getComputedStyle(e).overflow), "the cover's shadow is whole").toBe('visible');
    if (process.env.SHOTS) await page.waitForTimeout(900);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/3u8-online-${w}.jpg`, type: 'jpeg', quality: 70 });
    await page.keyboard.press('Escape'); await expect(pre).toHaveCount(0); await expect.poll(gold).toBe(true);
  });
