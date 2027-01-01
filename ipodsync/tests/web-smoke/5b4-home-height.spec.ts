import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 5b4 (1 Jan): on a wide window Home's first block was sometimes as tall as the window (770 px at 1909x991, three rows of picks) and nothing showed under it. Its height
// followed whether the player bar was there, and it grew for a third row of picks without looking at what that pushed out. Now it is the same with and without the bar.
test('the next row stands under the first block of Home on every wide window, with and without the bar', async ({ page }) => {
  test.setTimeout(120_000); await page.setViewportSize({ width: 1909, height: 991 });
  await signIn(page); await page.goto('/'); await setupDone(page); await expect(page.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 20_000 });
  const bad: string[] = [], high: Record<string, number> = {};
  const look = async (when: string) => {
    for (const [w, h] of [[1909, 991], [1860, 991], [1600, 900], [1440, 900], [1366, 768], [2200, 1100]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700);
      const m = await page.evaluate(() => {
        const top = (e: HTMLElement | null) => { let y = 0; for (; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop; return y; }, t = document.querySelector('.home-tri') as HTMLElement;
        const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-up')), base = t.offsetHeight - (parseFloat(t.style.getPropertyValue('--grow')) || 0);
        return { all: t.offsetHeight, base, under: Math.round(innerHeight - bar - top(t) - t.offsetHeight), bar: !!document.querySelector('html.bar-shown') };   // (under: what is left of the window for the next row, the bar's room taken off)
      });
      console.log(when, `${w}x${h}`, JSON.stringify(m));
      if (m.under < 110) bad.push(`${when} ${w}x${h}: ${JSON.stringify(m)}`);
      if (when === 'bar' && (Math.abs(m.base - high[w]) > 1 || !m.bar)) bad.push(`${when} ${w}x${h}: ${m.base} high, ${high[w]} without the bar`);
      if (when === 'bare') high[w] = m.base;
    }
  };
  await look('bare');
  await page.setViewportSize({ width: 1909, height: 991 }); await page.goto('/songs'); await page.locator('.tracks .track-main').first().click(); await expect(page.locator('.player')).toBeVisible();
  await page.locator('a[href="/"]:visible, a[href=""]:visible').first().click(); await expect(page.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(800);
  await look('bar');
  expect(bad.join('\n')).toBe('');
});
