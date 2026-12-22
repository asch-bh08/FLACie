import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// Lyrics made by ear (owner, 9 Dec: remixes and little-known songs had "No lyrics"): a song with no lyrics anywhere is sent to Whisper on the
// server, and the lines it hears show in Now Playing as "…". Whisper here is a stand-in on 127.0.0.1:8201 (playwright.config.ts
// FLACIE_WHISPER_URL) that answers every song with the same sung lines; the mock Jellyfin is told the songs have no lyrics.
const MOCK = Number(process.env.MOCK_PORT || 8196);
const sung = ['Under the city lights we run', 'Every heartbeat calling out your name', 'Hold on hold on we are almost home',
  'Turn it up and let the night begin', 'Nothing ever felt as good as this'];
let asked = 0;
const whisper = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    asked++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ text: sung.join(' '), segments: sung.map((t, i) => ({ start: 0.2 + i * 0.5, end: 0.6 + i * 0.5, text: ' ' + t, no_speech_prob: 0.1 })) }));
  });
});

test.beforeAll(async () => {
  // lyrics made in an earlier run are kept by the server (data/lyrics/*.made): without clearing them it answers from them and never asks Whisper
  const made = path.join('.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics');
  if (fs.existsSync(made)) for (const f of fs.readdirSync(made)) if (f.endsWith('.made') || /mock lyric \d+ for s40/.test(fs.readFileSync(path.join(made, f), 'utf8'))) fs.rmSync(path.join(made, f));
  await new Promise<void>((ok) => whisper.listen(Number(process.env.WHISPER_PORT || 8201), '127.0.0.1', ok));
  const ids = Array.from({ length: 400 }, (_, i) => 's' + (i + 1)).join(',');
  await fetch(`http://127.0.0.1:${MOCK}/__nolyrics?ids=${ids}`);
});
test.afterAll(async () => {
  await fetch(`http://127.0.0.1:${MOCK}/__nolyrics?ids=`);
  await new Promise<void>((ok) => whisper.close(() => ok()));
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
}

test('a song with no lyrics gets lines made by ear', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Echo%20Harbour');
  // (Sunrise 40 has no words in the mock at any time: a server that looked them up for another spec would show those)
  await page.locator('main a[href*="/album/"]', { hasText: 'Echo Album 2' }).first().click();
  await page.locator('.tracks .track-main', { hasText: 'Sunrise 40' }).first().click();
  // held on this song: a test song lasts 3 s, and the words shown are those of the one playing
  await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().evaluate((b) => (b as HTMLElement).click());   // (Now Playing may lie over the bar)
  await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
  await page.locator('.ls-seg [role=tab][aria-label="Lyrics"]').first().click();
  // first "No lyrics" (or looking); the made lines arrive when Whisper has answered, without reopening anything
  await expect(page.locator('.ls-lyrics li', { hasText: 'Under the city lights we run' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.ls-src')).toContainText('Made by ear');
  expect(asked).toBeGreaterThan(0);
});
