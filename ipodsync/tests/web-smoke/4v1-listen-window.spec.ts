import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 28 Dec, 4v1: "What's this song?" opened from Home was a strip across the top with its title and a cross; the rest of it was cut off.
test.use({ locale: 'en-GB' });

for (const [w, h] of [[1440, 900], [1024, 768], [390, 844], [320, 640]] as const)
  test(`the listening window fills the screen on Home and on a scrolled page (${w}x${h})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    for (const [at, down] of [['/', 0], ['/songs', 600]] as const) {
      await page.goto(at); await page.waitForTimeout(1500);
      // no microphone here: the listening is stood in for, and goes on until it is closed
      await page.evaluate(() => { (window as any).flacie.recogniseLive = () => new Promise((r) => setTimeout(() => r('{"ok":true}'), 6000)); });
      if (down) { await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, down); await page.waitForTimeout(400); }
      const press = page.getByRole('button', { name: "What's this song?" }).first();
      if (!await press.isVisible()) continue;   // (a small phone's top bar has no such button on this page)
      await press.click();
      const box = page.getByRole('dialog', { name: "What's this song?" });
      await expect(box).toBeVisible(); await page.waitForTimeout(500);
      const b = (await box.boundingBox())!; console.log(`4v1 ${w}x${h} ${at}: ${JSON.stringify(b)}`);
      if (!down) await page.screenshot({ path: `test-results/shots/4v1-${w}.png` });
      expect(b.height, at).toBeGreaterThanOrEqual(h - 1); expect(b.width, at).toBeGreaterThanOrEqual(w - 20);
      await box.getByRole('button', { name: 'Close' }).click(); await expect(box).toHaveCount(0);
    }
  });
