import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3t9 (22 Dec): what fresh eyes found badly drawn in the Retro scenes: things that hung off the device they belong to.
const SCENES = ['ipod', 'car', 'hifi', 'boombox', 'minidisc', 'discman'];
async function scene(page: Page, name: string, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate((n) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 1, scene: n })), SCENES.indexOf(name));
  await page.goto('/retro');
  await expect(page.locator(`[data-testid=retro][data-scene=${name}]`)).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);
}
const box = (page: Page, s: string) => page.locator(s).first().evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; });

test('hi-fi: the keys stay on the receiver, the tonearm on its deck', async ({ page }) => {
  await signIn(page);
  for (const [w, h] of [[1440, 900], [1920, 1080], [390, 844], [768, 1024]]) {
    await scene(page, 'hifi', w, h);
    const rec = await box(page, '.hf-receiver'), keys = await box(page, '.hf-switches button'), deck = await box(page, '.hf-plinth'), head = await box(page, '.hf-arm .head');
    expect(keys.b, `keys at ${w}`).toBeLessThanOrEqual(rec.b);
    expect(head.b, `tonearm at ${w}`).toBeLessThanOrEqual(deck.b + 2);
  }
});

test('Discman: the display holds its lines, the remote is plugged in; car: the heater scale stands still', async ({ page }) => {
  await signIn(page);
  for (const [w, h] of [[1440, 900], [844, 390], [390, 844]]) {
    await scene(page, 'discman', w, h);
    // (measured in the player's own upright plane: it lies tilted)
    const over = await page.locator('.dm-lcd').evaluate((l) => { const t = l.querySelector('.cdtext') as HTMLElement, s = [...l.querySelectorAll<HTMLElement>('.seg')]; return [t.offsetTop, (l as HTMLElement).offsetHeight - Math.max(...s.map((x) => x.offsetTop + x.offsetHeight)), Math.max(...s.map((x) => x.offsetHeight / parseFloat(getComputedStyle(x).fontSize)))]; });
    expect(over[0], `top at ${w}`).toBeGreaterThan(0); expect(over[1], `bottom at ${w}`).toBeGreaterThanOrEqual(0); expect(over[2], 'one line each').toBeLessThan(1.5);
    if (w > h) expect((await box(page, '.dm-rcable .under')).l, `cable at ${w}`).toBeLessThan((await box(page, '.dm-body')).r - 10);
  }
  await scene(page, 'car', 1440, 900);
  const turn = () => page.locator('.car-climate .dial.temp').evaluate((d) => { const deg = (v: string) => v === 'none' ? 0 : parseFloat(v); return deg(getComputedStyle(d).rotate) + deg(getComputedStyle(d, '::after').rotate); });
  expect(Math.abs(await turn())).toBeLessThan(.5);
});
