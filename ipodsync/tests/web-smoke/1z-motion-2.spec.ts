import { test, expect, Page } from '@playwright/test';

// Motion, part two (owner, 10 Dec night: "…"):
// every page's parts arrive one after another as it opens and settle with nothing left moved; a menu's items cascade in after it; the Download button
// morphs through its states as one button (its width eases, its fill grows, a tick draws in); liking a song bursts; and with Animations off none of it.

async function signIn(page: Page, calm = false) {
  await page.addInitScript((c) => { try { localStorage.setItem('flacie.ui', JSON.stringify({ motion: !c })); } catch { } }, calm);
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

const arrivals = (page: Page) => page.evaluate(() => (window as any).flacieMotion.arrivals as number);
// the elements the last opening moved: how many, how many are still moving, and any left with a transform or not fully shown once it is over
const units = (page: Page) => page.evaluate(() => {
  const u = ((window as any).flacieMotion.units as Element[]).filter((e) => e.isConnected);
  return {
    n: u.length,
    delays: u.map((e) => e.getAnimations().find((a) => a.id === 'm-in')).filter(Boolean).map((a) => Number((a!.effect as KeyframeEffect).getTiming().delay)),
    moving: u.filter((e) => e.getAnimations().some((a) => a.id === 'm-in' && a.playState === 'running')).length,
    items: u.filter((e) => e.getAnimations().some((a) => a.id === 'm-in' && ((a.effect as KeyframeEffect).getKeyframes()[0].transform as string || '').includes('scale(0.86)'))).length,
    // (a section partly in at the foot of the window is still in its scroll reveal: that is the reveal, not a leftover)
    left: u.filter((e) => !e.getAnimations().some((a) => a.timeline && a.timeline !== document.timeline && a.playState === 'running')).filter((e) => getComputedStyle(e).transform !== 'none' || getComputedStyle(e).opacity !== '1').map((e) => e.tagName + '.' + (e as HTMLElement).className),
  };
});

// waits for the next opening, looking every frame (expect.poll looks less and less often, and the opening is over within a second)
const arrived = (page: Page, before: number) => page.evaluate(async (b) => { for (let i = 0; i < 300; i++) { if ((window as any).flacieMotion.arrivals > b) return true; await new Promise((r) => requestAnimationFrame(r)); } return false; }, before);
// the album page; the link pressed again if the first press came before the page was ready for it (a busy machine)
async function openAlbum(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await expect(async () => {
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.waitForURL(/\/album\//, { timeout: 4000 });
  }).toPass({ timeout: 30_000 });
}
const go = async (page: Page, href: string) => { await page.evaluate((h) => (window as any).Blazor.navigateTo(h), href); await page.waitForURL((u) => u.pathname + u.search === href || decodeURIComponent(u.pathname) === decodeURIComponent(href)); };

// (a page with a big cover, an artist's say, lands its name, buttons and songs instead: 1z-moves)
for (const href of ['/albums', '/settings', '/library']) {
  test(`opening ${href}: its parts arrive one after another and settle with nothing left moved`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    const before = await arrivals(page);
    await page.mouse.move(2, 2);   // (a card under the pointer lifts: that is its hover, not a leftover)
    // every entrance started, as it starts (a look afterwards can come after the opening is over on a busy machine)
    await page.evaluate(() => { const w = window as any; w.__mIn = []; const orig = Element.prototype.animate; Element.prototype.animate = function (k: any, o: any) { if (Array.isArray(k) && k.length === 3 && o && typeof o === 'object' && (o.duration === 520 || o.duration === 560)) w.__mIn.push(o.delay); return orig.call(this, k, o); }; });
    await go(page, href);
    expect(await arrived(page, before)).toBe(true);
    const mid = await units(page);
    expect(mid.n).toBeGreaterThan(2);
    // the waits are staggered: later parts start later, and none waits much over 350 ms
    const delays = await page.evaluate(() => (window as any).__mIn as number[]);
    expect(delays.length).toBeGreaterThan(2);
    for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
    expect(Math.max(...delays)).toBeGreaterThan(0);
    expect(Math.max(...delays)).toBeLessThanOrEqual(350);
    await page.waitForTimeout(1200);
    const after = await units(page);
    expect(after.moving).toBe(0);
    expect(after.left).toEqual([]);
  });
}

test('a grid of covers lands like app icons: the cards grow in from small, one after another', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const before = await arrivals(page);
  await go(page, '/albums');
  expect(await arrived(page, before)).toBe(true);
  expect((await units(page)).items).toBeGreaterThan(3);
});

test('a long list opens without making the page wait: only what is on screen moves', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const before = await arrivals(page);
  await go(page, '/songs');
  expect(await arrived(page, before)).toBe(true);
  const n = await page.evaluate(() => ((window as any).flacieMotion.units as Element[]).length);
  expect(n).toBeLessThan(60);
  // and the frames of the opening come in time. A stutter of the page's own is there every time it opens; a machine busy with the other lane is not,
  // so it may open again, twice at most (22 Dec: measured against the version before, in turns, the two were as quick)
  const frames = () => page.evaluate(async () => { let last = performance.now(), long = 0; for (let i = 0; i < 40; i++) { await new Promise((r) => requestAnimationFrame(r)); const t = performance.now(); if (t - last > 100) long++; last = t; } return long; });
  let long = await frames();
  for (let i = 0; i < 2 && long >= 3; i++) { await go(page, '/library'); await page.waitForTimeout(1500); const b = await arrivals(page); await go(page, '/songs'); await arrived(page, b); long = await frames(); }
  expect(long).toBeLessThan(3);
});

test("a menu's items cascade in after it, each a little after the last, and settle", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await openAlbum(page);
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'More player options' }).click();
  const menu = page.locator('.player .bar-menu');
  await expect(menu).toBeVisible();
  // (read from the styles, which hold after the cascade is over)
  const delays = await menu.evaluate((m) => [...m.children].filter((c) => getComputedStyle(c).display !== 'none').slice(0, 4).map((c) => getComputedStyle(c).animationName === 'm-item-up' ? parseFloat(getComputedStyle(c).animationDelay) : -1));
  expect(delays.every((d) => d >= 0)).toBe(true);
  for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThan(delays[i - 1]);
  await page.waitForTimeout(800);
  expect(await menu.evaluate((m) => [...m.children].filter((c) => getComputedStyle(c).transform !== 'none' || getComputedStyle(c).opacity !== '1').length)).toBe(0);
});

// the Download button (a search result's preview): one button through idle → busy → done; the page's own markup is CatalogPreview.razor's
test('the Download button morphs: its width eases between the words, its fill grows, a tick draws in', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/albums');
  await page.waitForTimeout(800);
  const r = await page.evaluate(async () => {
    const host = document.body;   // (not in the page Blazor draws: a redraw there can take out what it did not put in)
    const b = document.createElement('button');
    b.className = 'btn dl-morph'; b.dataset.dl = 'idle'; b.style.setProperty('--dl-p', '0');
    b.innerHTML = '<span class="dl-fill" aria-hidden="true"></span><span class="w">Download</span>';
    host.prepend(b);
    await new Promise((res) => setTimeout(res, 50));
    const frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    b.dataset.dl = 'busy'; b.style.setProperty('--dl-p', '.6'); b.querySelector('.w')!.textContent = 'Downloading… almost there';
    await frame();
    const widthMoves = b.getAnimations().some((a) => a.id === 'm-morph');
    await new Promise((res) => setTimeout(res, 900));
    const fillShown = getComputedStyle(b.querySelector('.dl-fill')!).opacity;
    const fillScale = getComputedStyle(b.querySelector('.dl-fill')!).transform;
    b.dataset.dl = 'done'; b.querySelector('.w')!.textContent = 'In your library';
    b.insertAdjacentHTML('afterbegin', '<svg class="dl-tick" viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1"/></svg>');
    await frame();
    const tick = b.querySelector('.dl-tick path')!.getAnimations().map((a) => (a as CSSAnimation).animationName);
    const shrinks = b.getAnimations().some((a) => a.id === 'm-morph');
    await new Promise((res) => setTimeout(res, 900));
    const settled = { anims: b.getAnimations().filter((a) => a.playState === 'running').length, cls: b.className, tickMoving: b.querySelector('.dl-tick path')!.getAnimations().filter((a) => a.playState === 'running').length };
    b.remove();
    return { widthMoves, fillShown, fillScale, tick, shrinks, settled };
  });
  expect(r.widthMoves).toBe(true);
  expect(r.fillShown).toBe('1');
  expect(r.fillScale).toMatch(/^matrix\(0\.6,/);
  expect(r.tick).toContain('dl-draw');
  expect(r.shrinks).toBe(true);
  expect(r.settled.anims).toBe(0);
  expect(r.settled.cls).not.toContain('m-morphing');
  expect(r.settled.tickMoving).toBe(0);
});

test('liking a song throws no sparks (3o5)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await openAlbum(page);
  const heart = page.locator('.tracks [aria-label="Add to liked songs"]').first();
  await expect(heart).toBeVisible();
  await page.evaluate(() => { (window as any).sparks = 0; new MutationObserver(() => { if (document.querySelector('.m-burst')) (window as any).sparks++; }).observe(document.body, { childList: true }); });
  await heart.click();
  await expect(page.locator('.tracks [aria-label="Remove from liked songs"]').first()).toBeVisible();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).sparks)).toBe(0);
  // (un-liked again, so the account is as it was)
  await page.locator('.tracks [aria-label="Remove from liked songs"]').first().click();
});

test('with Animations off: no page arrives moving, menu items are instant, the Download button just changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, true);
  const before = await arrivals(page);
  await go(page, '/albums');
  await page.waitForTimeout(300);
  expect(await arrivals(page)).toBe(before);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.id === 'm-in' || a.id === 'm-morph').length)).toBe(0);
  await openAlbum(page);
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'More player options' }).click();
  const menu = page.locator('.player .bar-menu');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((m) => [...m.querySelectorAll('*')].reduce((n, c) => n + c.getAnimations().length, m.getAnimations().length))).toBe(0);
  const moved = await page.evaluate(async () => {
    const b = document.createElement('button');
    b.className = 'btn dl-morph'; b.dataset.dl = 'idle'; b.textContent = 'Download';
    document.body.prepend(b);
    await new Promise((res) => setTimeout(res, 50));
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    b.dataset.dl = 'busy'; b.textContent = 'Downloading… almost there';
    await new Promise((res) => requestAnimationFrame(() => res(null)));
    const n = b.getAnimations().length; b.remove(); return n;
  });
  expect(moved).toBe(0);
});
