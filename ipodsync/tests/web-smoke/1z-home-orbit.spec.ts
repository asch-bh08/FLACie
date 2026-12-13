import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's circle selector, mockup 11 (owner, 6 Dec): one ring round the big cover with every Quick pick and then every playlist, seven out at a
// time (since 7 Dec: a full ring, no cap). Pointing at a cover leaves the middle alone; a click picks it (never plays); the middle plays; a drag round the ring turns it and picks
// where it stops; the switch jumps to the playlists. Nothing that shows is cut at the window's edge or hidden behind the middle.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);   // the circle selector waits for the setup guide's Done
}

const shown = (page: Page) => page.locator('.odial:visible').first().locator('.odial-item').evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05).length);

for (const [name, w, h] of [['PC 1440x900', 1440, 900], ['laptop 1280x720', 1280, 720], ['phone 390x844', 390, 844], ['Fold open 673x841', 673, 841]] as const) {
  test(`the dial on a ${name}: a full ring, resting the mouse on a cover picks it, a click picks, the middle plays, all on screen`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    // (the one on screen: with playlists too, a wide screen's two dials and the one dial are both on the page, the room shows one)
    const dial = page.locator('.odial:visible').first();
    await expect(dial).toBeVisible({ timeout: 30_000 });
    await dial.locator('.odial-stage').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
    const total = await dial.locator('.odial-item').count();
    // a full ring, no cap (owner, 7 Dec): every cover while they fit, else every place filled (an odd number, the same each side of the top)
    const out = await shown(page);
    expect(out === total || (out >= 9 && out % 2 === 1), `${out} of ${total} out`).toBe(true);
    // (the name in the middle column since 12 Dec)
    const title = page.locator('.htri-mid .htri-title');
    const first = await title.textContent();
    expect(first).toBeTruthy();
    // the mouse on the ring holds the drift still, as a person's would before a click
    await dial.locator('.odial-mid').hover();
    // the covers round the top: the one right of the pick. Resting the mouse on it makes it the big one (owner, 6 Dec: "hover changes the
    // cover selected in the middle"), and playing nothing
    const next = dial.locator('.odial-item[data-i="1"]');
    const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
    const name1 = (await next.getAttribute('aria-label'))!.replace(/^Playlist /, '').split(',')[0];
    if (test.info().project.use.hasTouch !== true && w > 700) {
      await next.hover();
      await expect(title).toHaveText(name1, { timeout: 5000 });
    }
    await next.click();
    await expect(title).toHaveText(name1, { timeout: 5000 });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(playingBefore);
    // nothing that shows is cut at the window's sides or hidden behind the big cover
    const bad = await page.evaluate(() => {
      const d = [...document.querySelectorAll('.odial')].find((x) => (x as HTMLElement).offsetParent !== null)!;
      const m = d.querySelector('.odial-mid')!.getBoundingClientRect();
      return [...d.querySelectorAll('.odial-item')].filter((e) => {
        const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < .3) return false;
        const r = e.getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1 || (r.right > m.left + 8 && r.left < m.right - 8 && r.bottom > m.top + 8 && r.top < m.bottom - 8);
      }).length;
    });
    expect(bad).toBe(0);
    await dial.locator('.odial-play').click();
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
  });
}

test('the dial turns with a drag round it, and the switch jumps to the playlists', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const dial = page.locator('.odial:visible').first();
  await expect(dial).toBeVisible({ timeout: 30_000 });
  const stage = dial.locator('.odial-stage');
  await stage.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
  const count = dial.locator('.odial-count');
  const before = await count.textContent();
  // from the right of the ring round to below it: a quarter turn, several covers
  const b = (await stage.boundingBox())!;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = b.width * .4;
  await page.mouse.move(cx + r, cy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a)); await page.waitForTimeout(30); }
  await page.mouse.up();
  await expect(count).not.toHaveText(before!, { timeout: 5000 });
  // the tabs over the dial (since 12 Dec): the other set, and the middle says which it is
  const tabs = page.locator('.htri-tabs [role=tab]:not([disabled])');
  if (await tabs.count() === 2) {
    const other = page.locator('.htri-tabs [role=tab][aria-selected=false]');
    const lists = /playlists/i.test((await other.textContent()) ?? '');
    await other.click();
    await expect(page.locator('.htri-dial .odial-count')).toHaveText(lists ? /^Playlists/ : /^Quick picks/, { timeout: 5000 });
    await expect(page.locator('.htri-mid .htri-kind')).toHaveText(lists ? /playlist/i : /quick pick|playing now/i, { timeout: 5000 });
  }
});
