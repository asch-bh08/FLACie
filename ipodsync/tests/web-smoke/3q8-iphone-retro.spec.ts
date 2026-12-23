import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3q8 (22 Dec): Retro's scenes on an iPhone, upright and held sideways: nothing to tap under the notch, the home bar or the rounded sides.
// Left out: the hi-fi's crate of records (.hf-flip) at the far right held sideways: part of the drawn scene, which fills the whole screen.
test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 852 }, actionTimeout: 8000 });
const SCENES = ['ipod', 'car', 'hifi', 'boombox', 'minidisc', 'discman'];
const HELD: [string, number, number, { top: number; bottom: number; left: number; right: number }][] = [
  ['upright', 393, 852, { top: 59, bottom: 34, left: 0, right: 0 }], ['sideways', 852, 393, { top: 0, bottom: 21, left: 59, right: 59 }]];

for (const [held, width, height, edges] of HELD) test(`Retro, ${held}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: edges } as any);
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click();
  await expect(page.locator('.player')).toBeAttached();
  // one of your playlists: the MiniDisc desk has discs then (one lay under the rounded side, seen only when another test had made a list, 23 Dec)
  await page.locator('.track').first().locator('button[aria-label^="More"]').first().click();
  await page.getByRole('menuitem', { name: 'Add to playlist' }).first().click();
  await page.getByRole('textbox', { name: 'New playlist name' }).first().fill('Side ' + held + ' ' + Date.now().toString(36)); await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  const wrong: string[] = [];
  for (const [i, scene] of SCENES.entries()) {
    await page.evaluate((s) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: s === 0 ? 2 : 1, panel: false, scene: s })), i);
    await page.goto('/ipod');
    await expect(page.locator(scene === 'ipod' ? '[data-testid=desk]' : `[data-testid=retro][data-scene=${scene}]`)).toBeVisible();
    await page.waitForTimeout(700);
    if (scene === 'minidisc') await expect(page.locator('.md-d').first()).toBeVisible();
    await page.screenshot({ path: `test-results/shots/retro-${held}-${scene}.jpg`, type: 'jpeg', quality: 70 });
    wrong.push(...await page.evaluate(({ e, scene }) => [...document.querySelectorAll('button:not(.hf-flip), a[href], input, [data-ctl], [data-knob]')].flatMap((el) => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.width < 2 || r.height < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return [];
      if (x >= e.left && x <= innerWidth - e.right && y >= e.top && y <= innerHeight - e.bottom) return [];
      const hit = document.elementFromPoint(x, y); if (!hit || !(el.contains(hit) || hit.contains(el))) return [];
      return [`${scene}: ${el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || el.className} at ${Math.round(x)},${Math.round(y)}`];
    }), { e: edges, scene }));
  }
  expect(wrong.join('\n')).toBe('');
});
