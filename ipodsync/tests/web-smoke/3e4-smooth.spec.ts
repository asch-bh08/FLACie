import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// owner, 20 Dec (3e4): "…"; (3e8): "…". On a 1920 PC:
// - scrolling Home under a still mouse starts no cover lean (each one read the page's layout in the middle of the scroll: a dropped frame each)
// - Now Playing's frame of bars round the cover redraws every frame while the song plays (it was four times a second, a whole bar at a time)
// - the Sound pop-up and the DJ panel spring out of the button pressed, as the song menu does

async function playLab(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.waitForTimeout(1200);
}

test('3e4: scrolling Home under a still mouse leans no cover', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
  await page.goto('/');
  await page.locator('.htri-tile:visible').first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  // count the leans started (each adds a shine to the page) and the frames, while the random picks scroll under the mouse
  await page.evaluate(() => {
    const w = window as any; w.__shines = 0; w.__ft = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n instanceof Element && n.classList.contains('mv-shine')) w.__shines++; }).observe(document.body, { childList: true });
    let last = performance.now(); w.__on = true; const t = (n: number) => { if (!w.__on) return; w.__ft.push(n - last); last = n; requestAnimationFrame(t); }; requestAnimationFrame(t);
  });
  const b = (await page.locator('.htri-grid').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(400);
  await page.evaluate(() => { (window as any).__shines = 0; (window as any).__ft = []; });
  // (the mouse twitches a pixel as a hand on it does, so the browser sends the pointer moves it sends over a page that moves under it)
  for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, i < 15 ? 60 : -60); await page.mouse.move(b.x + b.width / 2 + (i % 2), b.y + b.height / 2); await page.waitForTimeout(30); }
  await page.waitForTimeout(150);
  const { shines, ft } = await page.evaluate(() => { const w = window as any; w.__on = false; return { shines: w.__shines, ft: w.__ft.slice(1) as number[] }; });
  console.log(`3e4 Home scroll: ${ft.length} frames, ${ft.filter((f) => f > 25).length} over 25 ms, ${ft.filter((f) => f > 50).length} over 50 ms, leans ${shines}`);
  // (at most the one after the scroll stops: then the page is still and the mouse moved, which leans as it should)
  expect(shines).toBeLessThanOrEqual(1);
});

test('3e8: Now Playing\'s frame of bars redraws every frame while the song plays', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(() => {
    const w = window as any; w.__frameDraws = 0;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...a: [number, number, number, number]) { if (this.canvas.classList.contains('np-frame')) w.__frameDraws++; return clear.apply(this, a); };
  });
  await signIn(page);
  await playLab(page);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls .np-frame')).toBeVisible();
  await expect.poll(() => page.evaluate(() => { const a = document.querySelector('audio') as HTMLAudioElement | null; return (window as any).flacie.clock()[2] === false; }), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(800);
  // the draws against the frames the browser drew in the same 2 s (a test browser without a graphics card draws far fewer than 60 a second)
  const { draws, frames } = await page.evaluate(async () => {
    const w = window as any, a = w.__frameDraws; let frames = 0, on = true;
    const t = () => { if (on) { frames++; requestAnimationFrame(t); } }; requestAnimationFrame(t);
    await new Promise((r) => setTimeout(r, 2000)); on = false;
    return { draws: w.__frameDraws - a, frames };
  });
  console.log(`3e8 Now Playing frame: ${draws / 2} draws a second, of ${frames / 2} frames a second`);
  expect(draws).toBeGreaterThanOrEqual(frames * 0.8);
});

test('3e8: the Sound pop-up and the DJ panel spring out of their buttons', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  await playLab(page);
  const origin = async (pop: string, btn: string) => {
    // where the button is once it stands still (the bar may still be on its way after the pop-up before)
    let b = (await page.locator(btn).first().boundingBox())!;
    await expect.poll(async () => { const was = b; await page.waitForTimeout(200); b = (await page.locator(btn).first().boundingBox()) ?? was; return Math.abs(b.x - was.x) + Math.abs(b.y - was.y); }).toBeLessThan(1);
    // press to the pop-up in the page, measured in the page: from the press to the first frame drawn with the pop-up in it
    await page.evaluate((pop) => { const w = window as any; w.__open = 0; document.addEventListener('pointerdown', () => { w.__t0 = performance.now(); }, { capture: true, once: true });
      const mo = new MutationObserver(() => { if (document.querySelector(pop)) { mo.disconnect(); requestAnimationFrame(() => { w.__open = performance.now() - w.__t0; }); } }); mo.observe(document.body, { childList: true, subtree: true }); }, pop);
    await page.locator(btn).first().click();
    const p = page.locator(pop);
    await expect(p).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__open)).toBeGreaterThan(0);
    const ms = Math.round(await page.evaluate(() => (window as any).__open));
    await page.waitForTimeout(500);   // (the DJ panel is moved over its button after it opens)
    // (the button read together with the pop-up: Now Playing may settle a little further after the press, and both move with it, 23 Dec)
    const r = (await p.boundingBox())!; b = (await page.locator(btn).first().boundingBox()) ?? b;
    const { name, o } = await p.evaluate((el) => ({ name: getComputedStyle(el).animationName, o: getComputedStyle(el).transformOrigin }));
    console.log(`3e8 ${pop}: opened in ${ms} ms, animation ${name}, from ${o}`);
    expect(name).toBe('m-pop');
    expect(ms, `${pop} opens without a wait you can feel`).toBeLessThan(process.env.CI ? 1200 : 300);   // (GitHub draws without a graphics card: 548 and 328 ms on 22 Dec)
    const [ox, oy] = o.split(' ').map((v) => parseFloat(v));
    // the spring point is the button's middle (in the pop-up's own box, kept inside it)
    expect(Math.abs(r.x + ox - Math.max(r.x, Math.min(r.x + r.width, b.x + b.width / 2)))).toBeLessThan(6);
    expect(Math.abs(r.y + oy - Math.max(r.y, Math.min(r.y + r.height, b.y + b.height / 2)))).toBeLessThan(6);
    await page.keyboard.press('Escape');
    await expect(p).toHaveCount(0);
  };
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.waitForTimeout(800);
  await origin('.ls-volpill-pop', '.ls [aria-label="Sound options"]');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  await origin('.dj-pop', '.player .bar-dj');
});
