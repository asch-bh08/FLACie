import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3v2 (22 Dec): a moment on Devices whose songs take long to find, and another picked meanwhile: the last one picked plays, the slow one no longer takes over.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.use({ actionTimeout: 10_000, viewport: { width: 1280, height: 900 } });

test('Devices: the moment picked last is the one that plays', async ({ page, request }) => {
  const report = async (data: object) => expect((await request.post('/api/where', { headers: { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': MOCK }, data })).status()).toBe(200);
  const base = { kind: 'Phone', artist: 'Aurora Vale', durationMs: 178_000, paused: true, context: 'Carry test' };
  await report({ ...base, deviceId: 'carry-slow', device: 'Slow phone', title: 'Paper 5', positionMs: 61_000, itemId: 's5', queue: ['slow-1', 'slow-2', 'slow-3', 's5'], index: 3 });
  await report({ ...base, deviceId: 'carry-quick', device: 'Quick phone', title: 'Lantern 4', positionMs: 62_000, itemId: 's4', queue: ['s4'], index: 0 });
  await signIn(page);
  await page.goto('/devices');
  const slow = page.locator('.dv-where section[aria-label="Slow phone"] .dv-carry').first(), quick = page.locator('.dv-where section[aria-label="Quick phone"] .dv-carry').first();
  const status = page.locator('.dv-status');
  await expect(slow).toBeVisible();
  await page.waitForTimeout(1_000);
  // what the page is asked to play, by where it starts (the test's songs last 3 s: Autoplay is soon on another one)
  await page.evaluate(() => { const f = (window as any).flacie; (window as any).__at = []; const real = f.load.bind(f); f.load = (...a: any[]) => { (window as any).__at.push(a[8]); return real(...a); }; });
  const started = () => page.evaluate(() => (window as any).__at as number[]);
  await slow.click();
  await expect(status).toHaveText('Finding the songs…');
  await quick.click();
  await expect.poll(started).toContain(62);
  await page.waitForTimeout(5_000);
  expect(await started()).not.toContain(61);
  await expect(status).toContainText('Carrying on: Lantern 4');
  // on its own the slow one plays, and its three missing songs are asked for together (one after the other took 12 s)
  await slow.click();
  await expect.poll(started, { timeout: 9_000 }).toContain(61);
});
