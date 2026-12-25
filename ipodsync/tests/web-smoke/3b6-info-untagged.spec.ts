import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { setupDone } from './setup-done';

// 3b6 (owner, 19 Dec): "…". Now Playing's Info lost the album, the
// year and the rest for a song whose own file carries no tags (a download or a lossless swap Jellyfin knows only by its name). The Song card fills them
// from what else FLACie knows of the song:
//  - the library's other, tagged copy of the same song (the mock's "Quiet Copy" by Untagged Lab: the untagged file is listed first, so it is the copy a
//    lookup by name finds, and the tagged one is second)
//  - else the MusicBrainz match the person chose ("Lone Tagless", against a stand-in for MusicBrainz: FLACIE_CATALOG_REDIRECT sends musicbrainz.org to
//    FM_PORT, see playwright.config.ts; nothing here reaches the real one)
const FM = Number(process.env.FM_PORT || 8197);
const server = http.createServer((req, res) => {
  const u = new URL(req.url ?? '/', 'http://x');
  if (u.pathname === '/musicbrainz.org/ws/2/recording') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ recordings: [
      { id: 'mbid-lone', score: 100, title: 'Lone Tagless', length: 180000, 'artist-credit': [{ name: 'Untagged Lab' }], releases: [{ id: 'rel-lone', title: 'Lone Album', date: '2004-05-06', 'release-group': { id: 'rg-lone' } }] },
    ] }));
  }
  // every other catalog (the online album lookup) knows nothing, so what shows can only have come from the library or the match
  res.writeHead(404, { 'content-type': 'application/json' }); res.end('{}');
});

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

// plays the untagged file itself: the artist's "Unknown Album" holds only it (the tagged copy is on "Quiet Album"); paused at once, as the mock's songs
// are 3 s long and the queue would move on
async function playUntagged(page: Page, title: string) {
  await page.goto('/artist/Untagged%20Lab');
  await page.getByRole('link', { name: /Unknown Album/ }).first().click();
  const row = page.locator('.tracks .track-main', { hasText: title }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.click();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
  await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().click();
}

async function openInfo(page: Page, title: string) {
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toHaveText(title, { timeout: 20_000 });
  // (a PC has the tabs along the top; a phone a row of buttons under the cover)
  const tab = page.getByRole('tab', { name: 'Info', exact: true });
  if (await tab.count()) await tab.click(); else await page.getByRole('button', { name: 'Info', exact: true }).first().click();
  const song = page.locator('.ls-info .kv-sec').first();
  await expect(song).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000);
  return song;
}

const rowsOf = (song: ReturnType<Page['locator']>) => song.evaluate((el) => {
  const r: Record<string, string> = {};
  el.querySelectorAll('dt').forEach((d) => { r[d.textContent!.trim()] = (d.nextElementSibling?.textContent ?? '').trim(); });
  return r;
});

test.describe.serial('3b6: Info of a song with no tags', () => {
  test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
  test.afterAll(async () => { await new Promise<void>((ok) => { server.close(() => ok()); server.closeAllConnections(); }); });

  for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
    test(`the album, year, genre and track number come from the library's tagged copy (${name})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      await signIn(page);
      await playUntagged(page, 'Quiet Copy');
      const song = await openInfo(page, 'Quiet Copy');
      await expect.poll(async () => (await rowsOf(song))['Album'] ?? '', { timeout: 10_000 }).toBe('Quiet Album');
      const shown = await rowsOf(song);
      console.log(JSON.stringify(shown));
      expect(shown['Year'] ?? shown['Released']).toBe('2011');
      expect(shown['Genre']).toBe('Ambient');
      expect(shown['Track']).toBe('4');
    });
  }

  for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
    test(`with no other copy, the album and year come from the chosen MusicBrainz match (${name})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      await signIn(page);
      await playUntagged(page, 'Lone Tagless');
      let song = await openInfo(page, 'Lone Tagless');
      // before a match there is nothing to show them from: no Album row, no Year row (the online lookup knows nothing here)
      const before = await rowsOf(song);
      expect(before['Album']).toBeUndefined();
      expect(before['Year'] ?? before['Released']).toBeUndefined();
      await expect(page.locator('#mb-match')).toBeVisible({ timeout: 20_000 });
      if (await page.getByRole('button', { name: 'Forget this match' }).count()) await page.getByRole('button', { name: 'Forget this match' }).click();
      await page.getByRole('button', { name: 'Find on MusicBrainz' }).click();
      await expect(page.locator('.mb-results li')).toHaveCount(1, { timeout: 20_000 });
      await page.locator('.mb-results li').first().getByRole('button', { name: 'Use this match' }).click();
      await expect(page.locator('#mb-match')).toContainText('Your match: Lone Tagless');
      // the next time the song's Info is opened (after a reload, the player restored from this browser)
      await page.reload();
      await page.waitForLoadState('load');
      await page.waitForTimeout(1500);
      await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 30_000 });
      song = await openInfo(page, 'Lone Tagless');
      await expect.poll(async () => (await rowsOf(song))['Album'] ?? '', { timeout: 10_000 }).toBe('Lone Album');
      const shown = await rowsOf(song);
      console.log(JSON.stringify(shown));
      expect(shown['Year'] ?? shown['Released']).toBe('2004');
      await page.screenshot({ path: `test-results/shots/3b6-${page.viewportSize()!.width}.png` });   // (to look at)
      // tidy: the match is forgotten again, so the next run starts the same
      await page.getByRole('button', { name: 'Forget this match' }).click();
      await expect(page.locator('#mb-match')).toContainText('Not looked up yet');
    });
  }
});
