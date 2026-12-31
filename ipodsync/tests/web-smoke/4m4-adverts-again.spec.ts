import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4m4 (27 Dec): a station says its adverts are over ("STOP ADBREAK 1") and names no song after it, for ten minutes on end. That word was taken for an advert, so the break never
// ended, and only a song's name let the next adverts be covered: they were heard. The stand-in: a song, adverts 5-30 s, that word 30-60 s, adverts 60-90 s, a song.
for (const go of [1, 2, 3, 4]) test(go + ' adverts after a station that names no song are covered too, and in between it is the radio', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/radio'); await setupDone(page);
  const play = page.getByRole('button', { name: 'Play Lab Stop UK' }).first();
  await expect(async () => { await page.locator('.radio-find').fill(''); await page.locator('.radio-find').pressSequentially('lab stop'); await expect(play).toBeVisible({ timeout: 6000 }); }).toPass({ timeout: 40_000 });
  await play.click();
  const t0 = Date.now(); let key = ''; page.on('request', (r) => { const m = /radio\/live\/lab-gb-stop\?p=([^&]+)/.exec(r.url()); if (m) { key = m[1]; console.log('ASK', go, ((Date.now() - t0) / 1000).toFixed(1), r.url().slice(-70)); } });
  const watch = setInterval(async () => { try { const r = await page.request.get(`/api/radio/live/lab-gb-stop/waiting?p=${key}`); console.log('BRK', go, ((Date.now() - t0) / 1000).toFixed(1), r.status(), (await r.text()).slice(0, 90), (await page.locator('.player .bar-text b').first().textContent({ timeout: 500 }))); } catch { } }, 2000); page.on('close', () => clearInterval(watch));
  const bar = page.locator('.player .bar-text'), badge = bar.locator('.ad-break');
  await expect(badge).toContainText('Ad break', { timeout: 60_000 });
  // the adverts are over: the station itself, no advert said
  await expect(bar.locator('b')).toHaveText('Lab Stop UK', { timeout: 60_000 }); await expect(badge).toHaveCount(0);
  await page.screenshot({ path: 'test-results/shots/4m4-radio-again.png' });
  await expect(badge).toContainText('Ad break', { timeout: 60_000 });   // the next adverts, covered as the first
  await expect(bar.locator('b')).not.toHaveText('Lab Stop UK');
  await expect(bar).toContainText(/Velvet 2.*Lab Stop UK/s, { timeout: 90_000 });
});
