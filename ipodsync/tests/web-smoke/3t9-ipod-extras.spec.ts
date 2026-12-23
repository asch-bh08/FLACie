import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { openRow, toRow } from './ipod-helpers';

// The iPod's own small tools (3t9, 23 Dec): the sleep timer as a list under Extras, the EQ as a list in Settings (the player's own presets, so every other page shows the
// same one), laps on the stopwatch, and the clock's face on the 2007 system. All of it whole on each screen.
const open = async (page: Page, model: string) => {
  await page.evaluate((m) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: m, look: 1, scene: 0 })), model);
  await page.goto('/retro'); await expect(page.getByTestId('ipod')).toHaveAttribute('data-model', model, { timeout: 20_000 });
  await expect(page.getByTestId('ipod-list')).toBeVisible({ timeout: 20_000 }); await page.getByTestId('ipod-keys').focus();
};
const title = (page: Page) => page.getByTestId('ipod-title'), key = (page: Page, k: string) => page.keyboard.press(k);
const ticked = (page: Page) => page.getByTestId('ipod-row').filter({ has: page.locator('.lcd-tick > *') }).locator('.lcd-label');
/** What of the open tool lies outside its page of the screen, or on top of another part of it. */
const outside = (page: Page) => page.getByTestId('ipod-tool').evaluate((e) => {
  const s = e.getBoundingClientRect(), out: string[] = []; let foot = document.querySelector('.lcd-hdr')!.getBoundingClientRect().bottom;
  for (const x of [...e.children]) { const r = x.getBoundingClientRect(); if (r.top < s.top - 1 || r.bottom > s.bottom + 1 || r.left < s.left - 1 || r.right > s.right + 1) out.push(`${x.getAttribute('class')} outside`); if (r.top < foot - 1) out.push(`${x.getAttribute('class')} over what is above it`); foot = r.bottom; }
  return out;
});
test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1366, height: 768 }); await signIn(page); });

for (const model of ['mini', 'ipod4', 'nano2', 'video5', 'classic6', 'nano4']) test(`${model}: clock, sleep timer, stopwatch with laps`, async ({ page }) => {
  test.setTimeout(60_000); await open(page, model); await openRow(page, 'Extras', 'Clock');
  await expect(page.getByTestId('ipod-tool-time')).toHaveText(/\d{1,2}:\d{2}/); await expect(page.getByTestId('ipod-clock-face')).toHaveCount(['mini', 'ipod4'].includes(model) ? 0 : 1);
  await expect.poll(() => outside(page)).toEqual([]); if (process.env.SQUAD_SHOT_DIR) await page.getByTestId('ipod-lcd').screenshot({ path: `${process.env.SQUAD_SHOT_DIR}/x-${model}-clock.png` });
  await key(page, 'Escape'); await toRow(page, 'Sleep Timer'); await key(page, 'Enter'); await expect(title(page)).toHaveText('Sleep Timer'); await expect(ticked(page)).toHaveText(['Off']);
  await toRow(page, '30 Minutes'); await key(page, 'Enter'); await expect(ticked(page)).toHaveText(['30 Minutes']); await toRow(page, 'Off'); await key(page, 'Enter'); await expect(ticked(page)).toHaveText(['Off']);
  await key(page, 'Escape'); await toRow(page, 'Stopwatch'); await key(page, 'Enter'); await expect(title(page)).toHaveText('Stopwatch');
  await key(page, 'ArrowRight'); await expect(page.getByTestId('ipod-laps'), 'no lap while it stands still').toHaveCount(0);
  await key(page, 'Enter'); for (let i = 0; i < 4; i++) { await page.waitForTimeout(250); await key(page, 'ArrowRight'); } await key(page, 'Enter');
  await expect(page.getByTestId('ipod-laps').locator('span').first()).toHaveText('Lap 4'); await expect(page.getByTestId('ipod-laps').locator('span').nth(1)).toHaveText(/^00:0\d\.\d\d$/);
  await expect.poll(() => outside(page)).toEqual([]); if (process.env.SQUAD_SHOT_DIR) await page.getByTestId('ipod-lcd').screenshot({ path: `${process.env.SQUAD_SHOT_DIR}/x-${model}-laps.png` });
  await key(page, 'ArrowLeft'); await expect(page.getByTestId('ipod-laps')).toHaveCount(0); await expect(page.getByTestId('ipod-tool-time')).toHaveText('00:00.00');
});

test('Settings > EQ: what is picked is what the player plays, and a setting made by hand elsewhere is seen', async ({ page }) => {
  const now = () => page.evaluate(() => (window as unknown as { flacie: { eqGet(): number[] } }).flacie.eqGet());
  await open(page, 'classic6'); await openRow(page, 'Settings', 'EQ'); await expect(title(page)).toHaveText('EQ'); await expect(ticked(page)).toHaveText(['Off']);
  await toRow(page, 'Bass boost'); await key(page, 'Enter'); await expect(ticked(page)).toHaveText(['Bass boost']); expect(await now()).toEqual([8, 3, 0, 0, 0]);
  await key(page, 'Escape'); await expect(page.getByTestId('ipod-row').filter({ hasText: /^EQ/ })).toContainText('Bass boost');
  await key(page, 'Escape'); await page.evaluate(() => (window as unknown as { flacie: { eq(b: number[]): number[] } }).flacie.eq([1, 2, 3, 4, 5]));
  await openRow(page, 'Settings'); await expect(page.getByTestId('ipod-row').filter({ hasText: /^EQ/ })).toContainText('Custom'); await openRow(page, 'EQ'); await expect(ticked(page)).toHaveText(['Custom']);
  await toRow(page, 'Off'); await key(page, 'Enter'); await expect(ticked(page)).toHaveText(['Off']); expect(await now()).toEqual([0, 0, 0, 0, 0]);
});
