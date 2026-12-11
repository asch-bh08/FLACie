import { test, expect, Page } from '@playwright/test';

// "What's this song?" on the web downloads a song Shazam names straight away, as the phone has since 8 Dec (owner: "don't make me search, auto
// download it in the background the millisecond the result comes through"). Without download services it says "Find it" as before.
// The recordings are stood in for (flacie.recogniseLive); the slskd address points at a port nothing answers on, so the job starts and then fails.
const FM = Number(process.env.FM_PORT || 8197);
const TITLE = 'Nowhere Heard Song', ARTIST = 'Unknown Shazam Band';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1000);
}

async function shazamNames(page: Page) {
  await page.evaluate(([title, artist]) => {
    const w = window as any;
    w.flacie.recogniseLive = async (net: any) => {
      await new Promise((r) => setTimeout(r, 200));
      await net.invokeMethodAsync('Heard', JSON.stringify({ ready: true, found: null, guesses: [], progress: { done: 1, total: 1 }, outside: { title, artist, album: 'Somewhere', cover: '', at: 12 } }));
      return JSON.stringify({ ok: true });
    };
  }, [TITLE, ARTIST]);
  await page.getByRole('button', { name: "What's this song?" }).first().click();
  await expect(page.locator('.rec-full .rec-chip')).toContainText('named by Shazam', { timeout: 15_000 });
}

async function setServices(page: Page, slskd: string) {
  await page.goto('/dashboard');
  await expect(page.locator('#downloads')).toBeVisible({ timeout: 20_000 });
  const set = async (sel: string, v: string) => { await page.locator(sel).fill(v); await page.locator(sel).dispatchEvent('change'); };
  // Soulseek counts as set up with the file mover beside it
  await set('#sl', slskd ? `${slskd}/slskd` : ''); await set('#fm', slskd ? `${slskd}/fm` : '');
  if (slskd) { await set('#slk', 'test-key-slskd'); await set('#slp', 'downloads'); await set('#fmk', 'test-key-fm'); }
  await page.getByRole('button', { name: 'Save downloads' }).click();
  await expect(page.locator('#downloads .hint', { hasText: 'Saved.' })).toBeVisible();
}

test.describe.serial('a song Shazam names', () => {
  test('without download services it offers Find it, as before', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
    await shazamNames(page);
    await expect(page.locator('.rec-full .rec-actions a', { hasText: 'Find it' })).toBeVisible();
  });

  test('with download services it is downloaded at once, no search needed', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
    await page.request.post('/api/settings', { headers: { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' }, data: '{"prefetch":false,"chartsEnabled":false,"forYou":false}' });
    await setServices(page, `http://127.0.0.1:${FM}`);
    try {
      await page.goto('/');
      await page.waitForTimeout(800);
      await shazamNames(page);
      // the download is asked for as the answer comes: the server's log has it, running or finished
      await expect(async () => {
        const d = await (await page.request.get('/api/downloads', { headers: { 'X-Emby-Token': 'mock-token' } })).json();
        const labels = [...d.running, ...d.log].map((j: any) => j.label);
        expect(labels.some((l: string) => l.includes(TITLE))).toBe(true);
      }).toPass({ timeout: 20_000 });
    } finally {
      await setServices(page, '');
    }
  });
});
