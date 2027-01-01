import { test, expect, type Page, type Locator } from '@playwright/test';

// 4z7: what is dragged past its end gives a little and springs back to where it was; a seek past the end still seeks to the end.
// (the stations near you: the test catalog has six for the United Kingdom, one for America)
test.use({ locale: 'en-GB' });

async function signIn(page: Page, w = 1440, h = 900) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
async function play(page: Page) {
  await page.goto('/songs'); await page.waitForTimeout(1500);
  await page.locator('.track-main').first().click();
  await expect(page.locator('.player .bar')).toBeVisible({ timeout: 20_000 });
  await page.locator('.player').evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished.catch(() => { }))));   // (it slides in: a place read on the way is not where it stays)
}
/** How far it has moved sideways, px. */
const moved = (l: Locator) => l.evaluate((e) => parseFloat(getComputedStyle(e).translate) || 0);
/** The value the seek line was let go at, as a part of the whole. */
const watchSeeks = (page: Page) => page.evaluate(() => { (window as any).__sought = []; document.addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.matches('input[aria-label="Seek"]')) (window as any).__sought.push(+t.value / +t.max); }, true); });
const sought = (page: Page) => page.evaluate(() => (window as any).__sought.at(-1) as number | undefined);

test('the seek bar gives past both ends, springs back, and seeks to the end', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page); await play(page); await watchSeeks(page);
  const seek = page.locator('.player .seek input[type=range]'), b = (await seek.boundingBox())!, y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y); await page.mouse.down();
  await page.mouse.move(b.x - 60, y, { steps: 6 });
  await expect.poll(() => moved(seek)).toBeLessThan(-3); expect(await moved(seek)).toBeGreaterThan(-14);   // (the move is drawn in the next frame, a slow machine's comes late)
  await page.mouse.move(b.x + b.width / 2, y, { steps: 6 }); await expect.poll(() => moved(seek)).toBe(0);
  await page.mouse.move(b.x + b.width + 60, y, { steps: 6 });
  await expect.poll(() => moved(seek)).toBeGreaterThan(3); expect(await moved(seek)).toBeLessThan(14);
  await page.mouse.up();
  await expect.poll(() => sought(page)).toBe(1);
  await expect.poll(() => moved(seek)).toBe(0);
});

test('with less motion the seek bar stands still, and still seeks to the end', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page); await play(page); await watchSeeks(page);
  const seek = page.locator('.player .seek input[type=range]'), b = (await seek.boundingBox())!, y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y); await page.mouse.down(); await page.mouse.move(b.x + b.width + 60, y, { steps: 6 });
  expect(await moved(seek)).toBe(0);
  await page.mouse.up(); await expect.poll(() => sought(page)).toBe(1);
});

test('Now Playing: the frame of bars stays at the end when dragged over it; pulled up the player stretches and springs back', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page); await play(page);
  await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  const np = page.locator('.np.ls'); await expect(np).toBeVisible(); await page.waitForTimeout(1200);
  const c = (await page.locator('.np .np-cover').first().boundingBox())!, x = c.x + c.width / 2, tall = () => np.evaluate((e) => parseFloat(getComputedStyle(e).scale.split(' ')[1] ?? '1') || 1);
  await page.mouse.move(x, c.y + c.height * .7); await page.mouse.down(); await page.mouse.move(x, c.y + c.height * .7 - 160, { steps: 8 });
  const k = await tall(); expect(k).toBeGreaterThan(1.003); expect(k).toBeLessThan(1.03);
  expect(await np.evaluate((e) => Math.abs(e.getBoundingClientRect().bottom - innerHeight))).toBeLessThan(1);   // nothing of the page under it shows
  await page.mouse.up();
  await expect.poll(tall).toBe(1); await expect(np).toBeVisible();
  // from the left side up and over the top: the end is there, not the start
  await watchSeeks(page);
  const frame = page.locator('.ls-frame'), bars = frame.locator('canvas'), f = (await frame.boundingBox())!, mid = f.x + f.width / 2;
  await page.mouse.move(f.x + 10, f.y + f.height * .4); await page.mouse.down();
  await page.mouse.move(f.x + 10, f.y + 40, { steps: 4 }); await page.mouse.move(f.x + 40, f.y + 10, { steps: 3 }); await page.mouse.move(mid - 20, f.y + 10, { steps: 6 });
  expect(await moved(bars)).toBe(0);
  await page.mouse.move(mid + 60, f.y + 10, { steps: 6 });
  const v = await moved(bars); expect(v).toBeGreaterThan(1); expect(v).toBeLessThan(6);
  await page.mouse.up();
  await expect.poll(() => sought(page)).toBe(1); await expect.poll(() => moved(bars)).toBe(0);
});

test('the station dial gives less and less, and springs back', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page); await page.goto('/radio');
  await expect(page.locator('.dab-key').nth(2)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
  const screen = page.locator('.radio-tune .dab-screen'), words = screen.locator('.dab-move');
  await screen.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
  const b = (await screen.boundingBox())!, x = b.x + 30, y = b.y + 40, at: number[] = [];
  await page.mouse.move(x, y); await page.mouse.down();
  for (const dx of [20, 100, 200, 300, 400]) { await page.mouse.move(x + dx, y, { steps: 3 }); at.push(await moved(words)); }
  for (let i = 1; i < at.length; i++) expect(at[i], at.join(' ')).toBeGreaterThan(at[i - 1] + .5);   // never dead
  expect(at.at(-1)).toBeLessThan(68);
  await page.mouse.up(); await expect.poll(() => moved(words)).toBe(0);
});

test('a row at its end and a circle with one cover give and spring back', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const at = 'position:fixed;left:100px;z-index:99999;', row = document.createElement('div'); row.id = 'row47'; row.style.cssText = at + 'top:100px;width:400px;height:80px;overflow-x:auto;background:#333';
    row.innerHTML = '<div style="width:900px;height:60px"></div>'; document.body.append(row);
    const dial = document.createElement('div'); dial.id = 'dial47'; dial.className = 'odial-stage'; dial.style.cssText = at + 'top:250px;width:300px;height:300px'; dial.innerHTML = '<button class="odial-item" data-i="0"></button>'; document.body.append(dial);
    (window as any).flacie.orbitDial(dial, { invokeMethodAsync: () => Promise.resolve() }, 0);
  });
  const row = page.locator('#row47'), item = page.locator('#dial47 .odial-item');
  // at its start it gives; in between it scrolls; at its far end it gives the other way
  await page.mouse.move(200, 130); await page.mouse.down(); await page.mouse.move(280, 130, { steps: 5 });
  let v = await moved(row); expect(v).toBeGreaterThan(3); expect(v).toBeLessThan(14);
  await page.mouse.move(100, 130, { steps: 8 }); expect(await moved(row)).toBe(0); expect(await row.evaluate((e) => e.scrollLeft)).toBeGreaterThan(80);
  await page.mouse.up(); await expect.poll(() => moved(row)).toBe(0);
  await row.evaluate((e) => { e.scrollLeft = 9999; });
  await page.mouse.move(400, 130); await page.mouse.down(); await page.mouse.move(320, 130, { steps: 5 });
  v = await moved(row); expect(v).toBeLessThan(-3); expect(v).toBeGreaterThan(-14);
  await page.mouse.up(); await expect.poll(() => moved(row)).toBe(0);
  // the circle: one cover has nowhere to turn to
  await page.mouse.move(250, 300); await page.mouse.down(); await page.mouse.move(340, 300, { steps: 6 });
  v = await moved(item); expect(v).toBeGreaterThan(3); expect(v).toBeLessThan(14);
  await page.mouse.up(); await expect.poll(() => moved(item)).toBe(0);
});
