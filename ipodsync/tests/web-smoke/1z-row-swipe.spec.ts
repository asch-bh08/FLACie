import { test, expect, Page } from '@playwright/test';

// Swipe a song right or left (owner, 17 Dec, 1y4: "…"), as on the phone: off until it is chosen in Settings; the row follows the
// finger, shows what it will do, does it past 88 px, and springs back. Up and down stays the page's scroll.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1200);
}
// (the row is back in its place first: a finger put down where a sliding row was is off the screen's edge, and is not a swipe)
const swipe = async (page: Page, dx: number, dy = 0, letGo = true) => { await expect(page.locator('.row-swiping')).toHaveCount(0); return page.evaluate(([dx, dy, letGo]) => {
  const row = document.querySelectorAll('.tracks .track[data-song]')[1] as HTMLElement; const on = row.querySelector('.track-text') as HTMLElement; const r = on.getBoundingClientRect();
  const x = r.left + 30, y = r.top + r.height / 2;
  const ev = (type: string, k: number) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x + (dx as number) * k, clientY: y + (dy as number) * k }));
  ev('pointerdown', 0); for (let k = 1; k <= 8; k++) ev('pointermove', k / 8);
  const seen = { label: row.querySelector('.row-act')?.textContent?.trim() ?? '', armed: !!row.querySelector('.row-act.armed'), x: new DOMMatrix(getComputedStyle(row).translate === 'none' ? '' : `translate(${getComputedStyle(row).translate.split(' ')[0]})`).e };
  if (letGo) ev('pointerup', 1);
  return seen;
}, [dx, dy, letGo] as const); };

test('a song swiped right or left does what Settings says; off until then', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  // (its address, not a click: the page's landing animation can take a click that comes too soon)
  await page.goto((await page.getByRole('link', { name: /Lab Album/ }).first().getAttribute('href'))!);
  await expect(page.locator('.tracks .track[data-song]')).toHaveCount(8, { timeout: 20_000 });
  const album = page.url();
  expect((await swipe(page, 150)).label).toBe('');

  await page.goto('/settings'); await page.waitForTimeout(1500);
  await page.getByRole('radiogroup', { name: 'Swipe a song right' }).getByRole('radio', { name: 'Play next' }).click();
  await page.getByRole('radiogroup', { name: 'Swipe a song left' }).getByRole('radio', { name: 'Add to liked songs' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the choices fit').toBeLessThanOrEqual(0);
  await page.goto(album); await expect(page.locator('.tracks .track[data-song]')).toHaveCount(8, { timeout: 20_000 }); await page.waitForTimeout(800);

  // not far enough: it says what it would do, and nothing happens
  const near = await swipe(page, 50); expect(near.label).toBe('Play next'); expect(near.armed).toBe(false); expect(near.x).toBeGreaterThan(20);
  await expect(page.locator('.row-act')).toHaveCount(0);
  // up and down is the page's scroll
  expect((await swipe(page, 30, 120)).label).toBe('');
  const heart = page.locator('.tracks .track[data-song]').nth(1).getByRole('button', { name: /liked songs/ });
  const was = await heart.getAttribute('aria-label');
  // (no sparks from a swipe or a button since 21 Dec, 3o5)
  const bursts = () => page.evaluate(() => (window as any).flacieMotion?.bursts ?? 0);
  const before = await bursts();
  const far = await swipe(page, -130); expect(far.armed).toBe(true); expect(far.label).toBe(was);
  expect(await bursts(), 'no sparks').toBe(before);
  await expect(heart).not.toHaveAttribute('aria-label', was!);
  await swipe(page, -130); await expect(heart).toHaveAttribute('aria-label', was!);
  expect((await swipe(page, 130)).armed).toBe(true);
  await expect(page.getByText(/plays next/).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/row-swipe-after.png' });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.waitForTimeout(6000);
  await page.locator('.tracks .track[data-song]').nth(1).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })); await page.waitForTimeout(400);
  await swipe(page, 120, 0, false); await page.waitForTimeout(250); await page.screenshot({ path: 'test-results/row-swipe.png' });
  await page.goto('/settings'); await page.waitForTimeout(1500);
  const choice = page.getByRole('radiogroup', { name: 'Swipe a song right' }); await choice.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the choices fit at 320').toBeLessThanOrEqual(0);
  expect(await choice.locator('button').evaluateAll((l) => l.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent)), 'the words fit their buttons').toEqual([]);
  await page.waitForTimeout(300); await page.screenshot({ path: 'test-results/row-swipe-settings.png' });
});
