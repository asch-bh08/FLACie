import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4t4 (31 Dec): what made frames late on every page. The numbers are measured with tools/perf/smooth.mjs (docs/BENCHMARKS.md); here only the causes:
// - a wheel listener on the whole page that may stop the scroll: every notch waited for the page's own thread
// - Home's columns laid out from nothing again though nothing about them had changed

test('4t4: no scroll waits for the page, and the wheel still turns the volume', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    const w = window as any, was = EventTarget.prototype.addEventListener; w.__holds = [];
    EventTarget.prototype.addEventListener = function (this: any, type: string, f: any, o: any) {
      if (type === 'wheel' && o?.passive === false && (this === document || this === window || this === document.body || this === undefined)) w.__holds.push(String(f).slice(0, 80));
      return was.call(this, type, f, o);
    };
  });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  expect(await page.evaluate(() => (window as any).__holds)).toEqual([]);
  const bar = page.locator('input[type=range][aria-label="Volume"]:visible').first();
  await expect(bar).toBeVisible();
  const at = async () => Number(await bar.inputValue());
  const was = await at(), way = was > 50 ? 1 : -1, y = await page.evaluate(() => scrollY);
  await bar.hover(); await page.mouse.wheel(0, 100 * way);
  await expect.poll(async () => (await at() - was) * -way).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(y);   // (the page under it stands still)
});

test('4t4: Home\'s columns are worked out again only when something about them changed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/');
  const tri = page.locator('.home-tri').first();
  await expect(tri).toBeVisible();
  await page.waitForTimeout(4000);   // (its covers and words are in, and it was fitted to them)
  const written = (change: string) => tri.evaluate(async (t, change) => {
    let n = 0; const mo = new MutationObserver((l) => { n += l.length; }); mo.observe(t, { attributes: true, attributeFilter: ['style'] });
    if (change) (t as HTMLElement).style.setProperty('--acts', change);
    await new Promise((r) => setTimeout(r, 50)); mo.takeRecords(); n = 0;
    (window as any).flacie.homeLevel(); await new Promise((r) => setTimeout(r, 300)); mo.disconnect(); return n;
  }, change);
  const stood = await tri.getAttribute('style');
  expect(await written('')).toBe(0);
  expect(await tri.getAttribute('style')).toBe(stood);
  expect(await written('77px')).toBeGreaterThan(0);   // (something is not as it was left: fitted again, to the same)
  expect(await tri.evaluate((t) => (t as HTMLElement).style.getPropertyValue('--acts'))).not.toBe('77px');
});
