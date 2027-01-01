import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3f7 (24 Dec): what opened closes the same way. The copy a closing menu leaves behind played the opening once more on a phone's width (gone, faded back in,
// cut off), the others rolled up, faded or slid off the screen, each its own way; and some things were simply there.
type Frame = { cls: string; o: number; k: number; name: string };
const film = (page: Page) => page.evaluate(() => {
  const w = window as any; w.__film = [] as Frame[]; w.__on = true;
  const step = () => { for (const g of document.querySelectorAll('.m-ghost')) { const c = getComputedStyle(g); w.__film.push({ cls: g.className, o: Number(c.opacity), k: c.scale === 'none' ? 1 : parseFloat(c.scale), name: c.animationName }); } if (w.__on) requestAnimationFrame(step); };
  requestAnimationFrame(step);
});
const seen = async (page: Page, cls: string): Promise<Frame[]> => { await expect(page.locator('.m-ghost')).toHaveCount(0); return page.evaluate((c) => { const w = window as any; w.__on = false; return w.__film.filter((f: Frame) => f.cls.includes(c)); }, cls); };
const still = (page: Page, sel: string) => page.locator(sel).evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished.catch(() => { }))));
const never = (f: Frame[], what: string) => { expect(f.length, `${what}: its closing is drawn`).toBeGreaterThan(0); for (let i = 1; i < f.length; i++) expect(f[i].o, `${what}: it never comes back while it closes`).toBeLessThanOrEqual(f[i - 1].o + .02); };

async function album(page: Page) {
  await signIn(page); await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-title').first().waitFor(); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  await page.locator('.tracks button[aria-label^="More for"]').first().hover();
}

// pressed while the page still comes in: the page's motion held the sheet too, and it stood above the screen until that was over (25 Dec). The motion is made
// long here, so the press surely falls into it
test('a sort list opened while the page comes in stands at the foot of a phone at once', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  // (moved as motion.js moves the parts of an arriving page: its choreo)
  const bar = page.locator('.x-bar').first(); await bar.evaluate((e) => { e.animate([{ transform: 'translateY(18px) scale(.97)' }, { transform: 'none' }], { duration: 20_000, fill: 'backwards' }).id = 'm-in'; });
  expect(await bar.evaluate((e) => getComputedStyle(e).transform)).not.toBe('none');
  await page.locator('.x-sort button').first().click(); const dd = '.dd-menu:not(.m-ghost)'; await expect(page.locator(dd)).toBeVisible(); await still(page, dd);
  const b = (await page.locator(dd).boundingBox())!; expect(b.y).toBeGreaterThanOrEqual(0); expect(Math.round(b.y + b.height)).toBe(844);
});

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`a menu goes back into the button it came out of (${name})`, async ({ page }) => {
    test.setTimeout(90_000); await page.setViewportSize({ width: w, height: h }); await album(page);
    for (const [what, button, menu] of [["a song's More", '.tracks button[aria-label^="More for"]', '.song-sheet'], ["the page's More", '.pb-more > button', '.pb-menu'], ['the account', '.avatar-btn', '.account-menu']] as const) {
      if (menu === '.account-menu') await page.evaluate(() => scrollTo(0, 0));   // (scrolled on, a phone's folded top has no account button)
      await page.locator(button).first().click(); await expect(page.locator(`${menu}:not(.m-ghost)`)).toBeVisible(); await still(page, `${menu}:not(.m-ghost)`);
      await film(page); await page.keyboard.press('Escape');
      await expect(page.locator(`${menu}:not(.m-ghost)`)).toHaveCount(0);   // (the page has answered: before that there is no copy to film)
      const f = await seen(page, menu.slice(1)); never(f, what);
      expect(new Set(f.map((x) => x.name)), what).toEqual(new Set(['k-from-tap'])); if (f.length > 3) expect(f.at(-1)!.k, `${what}: it shrinks`).toBeLessThan(f[0].k);
    }
  });

  test(`a step inside a song's menu does not open the menu again (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await album(page);
    await page.locator('.tracks button[aria-label^="More for"]').first().click(); const m = '.song-sheet:not(.m-ghost)'; await expect(page.locator(m)).toBeVisible(); await still(page, m);
    await page.locator(m).evaluate((e) => { (window as any).__again = 0; e.addEventListener('animationstart', (x) => { if (x.target === e) (window as any).__again++; }); });
    await page.locator(m).getByRole('menuitem', { name: 'Add to playlist' }).click(); await expect(page.locator(m).getByLabel('New playlist name')).toBeVisible(); await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as any).__again)).toBe(0);
  });

  // tapped while the page still comes in: the bar rose, and what is fixed inside something that moves hangs from it, 67 px above the screen (red at GitHub, 25 Dec)
  if (name === 'phone') test('the sort list opened while the page still comes in is on the screen', async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
    // the bar's own coming in, again, and held half way
    expect(await page.locator('.x-bar').evaluate((e: HTMLElement) => { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; const a = e.getAnimations().filter((x) => 'animationName' in x); for (const x of a) { x.pause(); x.currentTime = 60; } return a.length; }), 'the bar comes in').toBeGreaterThan(0);
    await page.locator('.x-sort button').first().click(); const dd = '.dd-menu:not(.m-ghost)'; await expect(page.locator(dd)).toBeVisible(); await still(page, dd);
    const b = (await page.locator(dd).boundingBox())!; expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeCloseTo(h, 0);
  });

  // the bar goes away as the page is scrolled down, and took its open list with it (24 Dec)
  test(`the open sort list stays while the page is scrolled (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
    await page.locator('.x-sort button').first().click(); const dd = '.dd-menu:not(.m-ghost)'; await expect(page.locator(dd)).toBeVisible(); await still(page, dd);
    for (const y of [300, 500, 800]) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(150); }
    await expect(page.locator('.x-bar')).not.toHaveClass(/away/); await page.locator('.x-bar').evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished.catch(() => { }))));
    const b = (await page.locator(dd).boundingBox())!; expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(h + 1);
    // closed, the bar goes its way again
    await page.keyboard.press('Escape'); await expect(page.locator('.dd-menu')).toHaveCount(0); await expect.poll(() => page.locator('.x-bar').evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThan(0);
  });

  test(`the sort list is whole, the filters and the list of keys come and go with a motion (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
    await page.locator('.x-sort button').first().click(); const dd = '.dd-menu:not(.m-ghost)'; await expect(page.locator(dd)).toBeVisible(); await still(page, dd);
    const b = (await page.locator(dd).boundingBox())!; expect(b.y, 'its first row is not above the screen').toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(h + 1);
    // nothing lies over its last row (the player bar did, on a phone)
    expect(await page.locator(`${dd} .dd-opt`).last().evaluate((e) => { e.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (e === t || e.contains(t)); })).toBe(true);
    await film(page); await page.keyboard.press('Escape'); await expect(page.locator(dd)).toHaveCount(0); never(await seen(page, 'dd-menu'), 'the sort list');
    await page.locator('.x-ftoggle').click(); await expect(page.locator('.x-panel')).toBeVisible();
    expect(await page.locator('.x-panel').evaluate((e) => getComputedStyle(e).animationName + (e as HTMLElement).style.animation)).toMatch(/m-unfold|none/);
    await still(page, '.x-panel'); await film(page); await page.locator('.x-ftoggle').click(); await expect(page.locator('.x-panel:not(.m-ghost)')).toHaveCount(0); expect((await seen(page, 'x-panel')).length, 'the filters roll up').toBeGreaterThan(0);
    await page.locator('body').press('?'); await expect(page.locator('#kb-help')).toBeVisible(); await still(page, '#kb-help'); await film(page); await page.keyboard.press('Escape'); await expect(page.locator('.kb-help:not(.m-ghost)')).toHaveCount(0); never(await seen(page, 'kb-help'), 'the list of keys');
  });
}
