import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 28 Dec, 4v1: "What's this song?" opened from Home was a strip across the top with its title and a cross; the rest of it was cut off.
test.use({ locale: 'en-GB' });

for (const [w, h] of [[1440, 900], [1024, 768], [390, 844], [320, 640]] as const)
  test(`the listening panel opens under Search, whole, on Home and on a scrolled page (${w}x${h})`, async ({ page }) => {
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
      const f = (await page.locator('.topbar .top-search').boundingBox())!;
      expect(b.y, at).toBeGreaterThanOrEqual(f.y + f.height); expect(b.y - f.y - f.height, at).toBeLessThan(24); expect(b.x, at).toBeGreaterThanOrEqual(0); expect(b.x + b.width, at).toBeLessThanOrEqual(w); expect(b.y + b.height, at).toBeLessThan(h);
      expect(await box.evaluate((e) => [...e.querySelectorAll('button, p')].filter((x) => (x as HTMLElement).offsetWidth && x.scrollWidth > (x as HTMLElement).clientWidth + 1).map((x) => x.textContent)), at).toEqual([]);
      await expect(box.getByRole('button', { name: 'Microphone' })).toHaveAttribute('aria-pressed', 'true'); await expect(box.getByRole('button', { name: 'Stop' })).toBeInViewport();
      await box.getByRole('button', { name: 'Close', exact: true }).click(); await expect(box).toHaveCount(0);
    }
  });

test('This computer sends the sound a tab plays, not silence and not the microphone', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/'); await page.waitForTimeout(1500);
  // a shared tab that plays a note; the browser's own question can't be answered from here. The microphone is only noted
  await page.evaluate(() => { const w = window as any; w.asked = []; w.sent = [];
    navigator.mediaDevices.getDisplayMedia = async () => { w.asked.push('tab'); const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.frequency.value = 440; o.connect(d); o.start(); return d.stream; };
    navigator.mediaDevices.getUserMedia = async () => { w.asked.push('mic'); return new Promise<MediaStream>(() => {}); };
    const real = window.fetch; window.fetch = async (u: any, i?: any) => { if (!String(u).includes('/api/recognise')) return real(u, i); w.sent.push(i.body); return new Response('{"ok":false}', { headers: { 'content-type': 'application/json' } }); }; });
  await page.getByRole('button', { name: "What's this song?" }).first().click();
  const box = page.getByRole('dialog', { name: "What's this song?" });
  await box.getByRole('button', { name: 'This computer' }).click();
  await expect(box.getByRole('button', { name: 'This computer' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => (window as any).sent.length > 0, null, { timeout: 15_000 });
  const heard = await page.evaluate(async () => { const w = window as any, a = await new AudioContext().decodeAudioData(await w.sent[0].arrayBuffer()); let m = 0; for (const v of a.getChannelData(0)) m = Math.max(m, Math.abs(v)); return { asked: w.asked.at(-1), loud: m > 0.2, long: a.duration > 1.5 }; });
  expect(heard).toEqual({ asked: 'tab', loud: true, long: true });
});
