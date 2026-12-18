import { test, expect, Page } from '@playwright/test';

// 1y7 (owner, 17 Dec: "9 add ill i dont use any jsut an option innt"): bring your listening from Spotify, YouTube Music, Last.fm or Apple Music,
// deep in Settings. The owner uses none, so this is a made-up Spotify file in Spotify's own shape.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1200);
}

const spotify = JSON.stringify([
  { endTime: '2024-03-01 18:22', artistName: 'Aurora Vale', trackName: 'Harbour 3', msPlayed: 150000 },
  { endTime: '2024-03-01 18:30', artistName: 'Nobody At All', trackName: 'Not In This Library', msPlayed: 150000 },
]);

for (const width of [1440, 320]) test(`a Spotify history becomes your history, once (${width} wide)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await signIn(page);
  await page.goto('/settings#sources'); await page.waitForTimeout(1200);
  const row = page.getByTestId('taste-import');
  await expect(row.getByText('Your listening from another app')).toBeVisible();
  const file = row.getByLabel('Choose a listening history file');
  await file.setInputFiles({ name: 'StreamingHistory_music_0.json', mimeType: 'application/json', buffer: Buffer.from(spotify) });
  await expect(row.getByRole('status')).toContainText('Spotify: 2 plays read. Songs you have: 1, now in your history. Songs you don\'t have: 1.', { timeout: 15_000 });
  // the same file again adds nothing
  await file.setInputFiles({ name: 'StreamingHistory_music_0.json', mimeType: 'application/json', buffer: Buffer.from(spotify) });
  await expect(row.getByRole('status')).toContainText('already in your history', { timeout: 15_000 });
  // anything else is said plainly
  await file.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(row.getByRole('status')).toContainText("isn't a listening history FLACie knows", { timeout: 15_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing sticks out').toBeLessThanOrEqual(0);
  expect(await row.evaluate((r) => [...r.querySelectorAll('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).length), 'no cut-off words').toBe(0);
  await row.screenshot({ path: `test-results/taste-import-${width}.png` });
});

// the phone's way in (Settings → Your listening from another app → Choose file): the same words from POST /api/taste/import
test('the phone sends its file to the server and gets the same words', async ({ page }) => {
  await signIn(page);
  const lastfm = 'uts,utc_time,artist,artist_mbid,album,album_mbid,track,track_mbid\n1700000000,"14 Nov 2023, 22:13",Aurora Vale,,,,Harbour 3,\n';
  const r = await page.request.post('/api/taste/import?name=scrobbles.csv', { headers: { 'X-Emby-Token': 'mock-token', 'Content-Type': 'application/octet-stream' }, data: Buffer.from(lastfm) });
  expect(r.status()).toBe(200);
  expect((await r.json()).says).toBe("Last.fm: 1 plays read. Songs you have: 1, now in your history. Songs you don't have: 0.");
  const bad = await page.request.post('/api/taste/import?name=x.txt', { headers: { 'X-Emby-Token': 'mock-token', 'Content-Type': 'application/octet-stream' }, data: Buffer.from('hello') });
  expect((await bad.json()).says).toContain("isn't a listening history FLACie knows");
});
