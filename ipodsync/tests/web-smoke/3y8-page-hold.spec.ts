import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3y8 (22 Dec): the new page is often in before the browser has taken its picture of the old one. The old page was then held for another 160 ms, waiting
// for a change that had already come. Here the picture is made to take until the new page is in and still: nothing is left to wait for.
test('a page that is in already is not waited for', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/');
  await page.waitForTimeout(2000);
  const held: number[] = [];
  for (const to of ['/library', '/devices', '/library', '/devices']) held.push(await page.evaluate(async (to) => {
    const start = document.startViewTransition, main = document.querySelector('main.content')!;
    let held = -1;
    document.startViewTransition = ((update: () => Promise<void>) => {
      let at = 0;
      const mo = new MutationObserver(() => { at = performance.now(); });
      mo.observe(main, { childList: true, subtree: true });
      return start.call(document, async () => {
        for (let i = 0; i < 200 && !(at && performance.now() - at > 90); i++) await new Promise((r) => setTimeout(r, 10));
        mo.disconnect();
        const t = performance.now();
        await update();
        held = performance.now() - t;
      });
    }) as typeof start;
    document.querySelector<HTMLElement>(`#main-rail a[href="${to}"]`)!.click();
    for (let i = 0; i < 300 && held < 0; i++) await new Promise((r) => setTimeout(r, 10));
    document.startViewTransition = start;
    await new Promise((r) => setTimeout(r, 700));
    return held;
  }, to));
  expect(Math.min(...held), held.join(' ')).toBeGreaterThanOrEqual(0);
  expect(Math.min(...held), held.join(' ')).toBeLessThan(100);
});
