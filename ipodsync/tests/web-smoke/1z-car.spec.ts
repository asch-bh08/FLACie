import { test, expect, Page } from '@playwright/test';

// Car mode (owner, 12 Nov: "…"): /car from the side menu, the song big,
// a live visualiser a click changes, big previous / play / next, Exit back to Home. It fits a phone and a wide window with nothing off the side.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`car mode at ${size.width}x${size.height}: big buttons, a visualiser, Exit`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await signIn(page);
    // a song playing first
    await page.goto('/');
    await page.locator('.mood-tile').first().click();
    await page.locator('section.shelf .pick').first().click();
    await expect(page.getByRole('button', { name: 'Close Now Playing' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Close Now Playing' }).click(); await page.waitForTimeout(800);
    if (size.width > 1000) await page.getByRole('link', { name: 'Car mode' }).click(); else await page.goto('/car');
    await expect(page.locator('.car')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.car-title')).not.toHaveText('Nothing playing');
    for (const name of ['Previous', 'Next', 'Exit car mode']) await expect(page.locator('.car').getByRole('button', { name, exact: true })).toBeVisible();
    // the player bar's other controls too (owner, 12 Nov): shuffle, repeat and a seek bar
    await expect(page.locator('.car').getByRole('button', { name: /^Shuffle (on|off)$/ })).toBeVisible();
    await expect(page.locator('.car').getByRole('button', { name: /^Repeat/ })).toBeVisible();
    await expect(page.locator('.car-seek input[aria-label="Seek"]')).toBeVisible();
    // the page slides in a little smaller and lower; measured on its way (a slow machine, 24 Dec) every button was 6 px too low. So: once it stands
    const at = () => page.locator('.car').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); });
    await expect.poll(at, { message: 'car mode fills the window once it has come in', timeout: 10_000 }).toBe(`0,0,${size.width},${size.height}`);
    // (Play too: read while the page still came in at 99 % of its size it was 71.2 of its 72, 24 Dec)
    expect((await page.locator('.car-play').boundingBox())!.height).toBeGreaterThanOrEqual(72);
    // every button inside the window, nothing runs off the side
    // (which one and where is said, with the song: "false" alone told nothing on 24 Dec)
    expect(await page.evaluate(() => [...document.querySelectorAll('.car button')].filter((b) => { const r = b.getBoundingClientRect(); return !(r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.left >= -1); }).map((b) => { const r = b.getBoundingClientRect(); return `${b.getAttribute('aria-label') ?? b.className} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)} with "${document.querySelector('.car-title')?.textContent}"`; }))).toEqual([]);
    // the longest name there is, also with the browser's own bars taking height: every button still inside (24 Dec: a name of two lines pushed the lowest row off)
    await page.setViewportSize({ width: size.width, height: size.height < 500 ? size.height - 30 : size.height - 80 });
    const out = await page.evaluate(() => { const t = document.querySelector('.car-title')!, was = t.textContent; t.textContent = 'The Boy Is Mine (Remastered 2022) [Live at the Apollo Theater with Orchestra]';
      const bad = [...document.querySelectorAll('.car button, .car-title')].filter((b) => { const r = b.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1; }).map((b) => `${b.getAttribute('aria-label') ?? b.className} to ${Math.round(b.getBoundingClientRect().bottom)} of ${innerHeight}`); t.textContent = was; return bad; });
    expect(out).toEqual([]); await page.setViewportSize(size);
    // a click on the visualiser moves to the next one
    const viz = page.locator('.car-viz');
    await expect(viz).toHaveAttribute('aria-label', /Breathing cover/);
    await viz.click(); await expect(viz).toHaveAttribute('aria-label', /Ribbons/);
    // every graph is there: the arrows go forward and back (owner, 12 Nov)
    await page.getByRole('button', { name: 'Previous graph' }).click(); await expect(viz).toHaveAttribute('aria-label', /Breathing cover/);
    await page.getByRole('button', { name: 'Previous graph' }).click(); await expect(viz).toHaveAttribute('aria-label', /Stereo/);
    await page.screenshot({ path: `test-results/car-${size.width}x${size.height}.png` });
    await page.locator('.car').getByRole('button', { name: 'Exit car mode' }).click();
    await expect(page.locator('.car')).toHaveCount(0);
  });
}

// 24 Dec: whatever the song is called, every button of car mode stays on the screen, on every window it opens in (a name of two lines pushed five of them off
// the foot of a phone on its side; red now and then, by which song Home happened to give)
test('car mode keeps every button on the screen with a long song name, on every window', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await signIn(page);
  await page.goto('/songs'); await page.locator('.track .track-main').first().click(); await page.waitForTimeout(1000);
  await page.goto('/car'); await expect(page.locator('.car-title')).not.toHaveText('Nothing playing', { timeout: 20_000 });
  // once the page has come in: the first window was read while it still slid up on a slow machine, 5 px low and 1 % small (24 Dec)
  const at = () => page.locator('.car').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); });
  await expect.poll(at, { message: 'car mode stands still', timeout: 10_000 }).toBe('0,0,844,390');
  const bad: string[] = [];
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [568, 320], [667, 375], [740, 360], [844, 390], [932, 430], [820, 1180], [1024, 600], [1280, 720], [1920, 1080]])
    for (const name of ['Static 6', 'A song with a name of two lines at the very least, and then a remix', 'An extraordinarily long song name that goes on and on with a remix, a feature and the year it came out on that compilation']) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(100);
      const off = await page.evaluate((name) => {
        const e = document.querySelector('.car-title')!, was = [...e.childNodes]; e.replaceChildren(name);
        const box = (b: Element) => b.getBoundingClientRect(), out = [...document.querySelectorAll('.car button')].filter((b) => { const r = box(b); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1 || r.width < 40 || r.height < 40; }).map((b) => `${b.getAttribute('aria-label')} ${Math.round(box(b).width)}x${Math.round(box(b).height)} to ${Math.round(box(b).bottom)}`);
        const t = box(e), under = box(document.querySelector('.car-seek')!); if (t.bottom > under.top + 1) out.push(`the name runs into the seek bar: ${Math.round(t.bottom)}`);
        e.replaceChildren(...was); return out;
      }, name);
      if (off.length) bad.push(`${w}x${h}, ${name.length} letters: ${off.join('; ')}`);
    }
  expect(bad).toEqual([]);
});
