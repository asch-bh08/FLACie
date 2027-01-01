import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4u6 (28 Dec): where a song plays from and its quality are one label: the mark and the quality beside it, in one colour, in one box (5c6).
test('a song row has one label: the mark and the quality beside it in one colour and one box, whole at every size and in both themes', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/songs');
  const labels = page.locator('.tracks .track .s-lb');
  await expect(labels.first()).toBeVisible({ timeout: 20_000 });
  await expect(labels.first()).toHaveAccessibleName(/Jellyfin/);
  for (const t of await labels.allTextContents()) expect(t.trim()).toMatch(/^(Hi-Res|[A-Z0-9]{2,5})$/);   // no tick, no star: the web keeps nothing offline
  expect(await page.locator('.tracks .track .pills').evaluateAll((e) => e.every((p) => p.children.length <= 1)), 'one label a row').toBe(true);
  for (const light of [false, true]) for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate((l) => { document.documentElement.dataset.theme = l ? 'light' : 'dark'; }, light); await page.waitForTimeout(500);
    const r = await labels.first().evaluate((e) => {
      const mark = e.querySelector('.s-lb-i')!, word = e.querySelector('span')!, a = e.getBoundingClientRect(), m = mark.getBoundingClientRect(), w = word.getBoundingClientRect(), row = e.closest('.track')!.getBoundingClientRect();
      return { same: getComputedStyle(mark).color === getComputedStyle(e).color, boxed: getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(mark).backgroundColor === 'rgba(0, 0, 0, 0)', tall: Math.abs((m.top + m.bottom) - (w.top + w.bottom)) / 2, apart: w.left - m.right, inRow: a.right <= row.right, cut: word.scrollWidth > word.clientWidth + 1, lines: w.height < 22 };
    });
    expect(r, `${width} ${light ? 'light' : 'dark'}`).toMatchObject({ same: true, boxed: true, inRow: true, cut: false, lines: true });
    expect(r.tall).toBeLessThanOrEqual(1); expect(r.apart).toBeGreaterThanOrEqual(-1);
  }
});
