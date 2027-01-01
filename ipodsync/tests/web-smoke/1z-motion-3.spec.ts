import { test, expect, Page } from '@playwright/test';

// The owner's picks from the moving mockup (13 Dec, "…"): Now Playing grows out of the bar with the page behind sinking back and
// blurring (1B); an album's songs rise in one after another under its flying cover (2B); menus unfold from their button with the choices sliding
// in one after another (3B); a page's rows rise in quickly, one after another (4A). Styles: design-k-motion.css "part three"; motion.js.

async function signIn(page: Page) {
  await page.addInitScript(() => { try { localStorage.setItem('flacie.ui', JSON.stringify({ motion: true })); } catch { } });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}
async function openAlbum(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await expect(async () => {
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.waitForURL(/\/album\//, { timeout: 4000 });
  }).toPass({ timeout: 30_000 });
}
const delays = (page: Page, sel: string, n: number) => page.locator(sel).first().evaluate((l, n) =>
  [...l.children].slice(0, n).map((c) => parseFloat(getComputedStyle(c).animationDelay) * (getComputedStyle(c).animationDelay.endsWith('ms') ? 1 : 1000)), n);

test('1B: the bar grows into Now Playing, the page behind sinks back and blurs, and comes back when it closes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await openAlbum(page);
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.np').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.classList.contains('np-sink'))).toBe(true);
  const m = await page.locator('main.content').evaluate((e) => ({ f: getComputedStyle(e).filter }));
  expect(m.f).toContain('blur');
  await page.keyboard.press('Escape');
  await expect(page.locator('.np')).toHaveCount(0, { timeout: 5000 });
  await page.waitForTimeout(1200);
  const after = await page.locator('main.content').evaluate((e) => ({ f: getComputedStyle(e).filter, t: getComputedStyle(e).transform, sink: document.documentElement.classList.contains('np-sink') }));
  expect(after).toEqual({ f: 'none', t: 'none', sink: false });
});

// 4t4: the page shrank round its own middle; in a long list that lies far below the screen, and the whole list was gone in one picture
test('1B on a long list: the songs behind sink back where they stand, halfway down too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(1500);
  await page.locator('.track .track-main').first().click(); await page.waitForTimeout(800);
  const tall = await page.evaluate(() => { scrollTo(0, 1500); return document.querySelector('main.content')!.getBoundingClientRect().height; }); await page.waitForTimeout(800);
  expect(tall, 'a list much longer than the screen').toBeGreaterThan(4000);
  const went = await page.evaluate(async () => {
    const row = [...document.querySelectorAll('.track')].find((t) => t.getBoundingClientRect().top > innerHeight * .4)!, y = row.getBoundingClientRect().top; let most = 0;
    document.querySelector<HTMLElement>('.player [aria-label="Open Now Playing"]')!.click();
    const t0 = performance.now(); while (performance.now() - t0 < 700 && row.isConnected && !document.body.classList.contains('np-open')) {   // (until the player covers all)
      most = Math.max(most, Math.abs(row.getBoundingClientRect().top - y)); await new Promise(requestAnimationFrame); }
    return { most, sunk: getComputedStyle(document.querySelector('main.content')!).transform };
  });
  expect(went.sunk, 'the page did sink back').not.toBe('none'); expect(went.most, 'a song just below the middle moves a little').toBeLessThan(60);
  await expect(page.locator('body')).toHaveClass(/np-open/); await page.waitForTimeout(1200);
  await page.mouse.move(195, 300); await page.mouse.wheel(0, 600); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await expect(page.locator('.np')).toHaveCount(0); await page.waitForTimeout(900);
  expect(await page.evaluate(() => scrollY), 'closed again, the list stands where it was').toBe(1500);
});

test('2B: an album page\'s songs rise in under the cover, 70 ms apart, from .3 s', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await openAlbum(page);
  const d = await delays(page, '.detail-head ~ .tracks, .detail-head ~ * .tracks', 4);
  expect(d).toEqual([300, 370, 440, 510]);
});

test('a menu grows out of its button (3m1) and its choices slide in one after another', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await openAlbum(page);
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'More player options' }).click();
  const menu = page.locator('.player .bar-menu');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((m) => [getComputedStyle(m).animationName, getComputedStyle(m).animationDuration])).toEqual(['k-from-tap', '0.24s']);
  const d = await menu.evaluate((m) => [...m.children].slice(0, 3).map((c) => parseFloat(getComputedStyle(c).animationDelay) * 1000));
  expect(d.map(Math.round)).toEqual([30, 52, 74]);
  await page.waitForTimeout(1000);
  expect(await menu.evaluate((m) => [...m.children].filter((c) => getComputedStyle(c).transform !== 'none' || getComputedStyle(c).opacity !== '1').length)).toBe(0);
});

test('4A: a page\'s rows rise in quickly, 40 ms apart', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // (the test library has no long non-virtual list, and /albums' grid is virtual, reusing cards as it scrolls, so nothing flows in there:
  // a plain row of cards put on the page reads what the styles give any such list)
  await page.goto('/library');
  await page.waitForTimeout(1500);
  const d = await page.evaluate(() => {
    const row = document.createElement('div'); row.className = 'row-scroll';
    for (let i = 0; i < 4; i++) { const c = document.createElement('div'); c.className = 'card'; row.appendChild(c); }
    document.querySelector('main.content')!.appendChild(row);
    return [...row.children].map((c) => parseFloat(getComputedStyle(c).animationDelay) * 1000);
  });
  expect(d.map(Math.round)).toEqual([0, 40, 80, 120]);
});
