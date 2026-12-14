import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The player bar swipes away (owner, 7 Dec: "nah, just a swipe mechanic, wipe it off the screen left or right"; it had a ✕ before): it follows the
// finger or a mouse drag, and past a third of its width, or with a flick, it flies off and folds into the song's chip in the top bar; a shorter drag
// springs back. A tap on the chip opens Now Playing; the next song picked brings the bar back. The keyboard and a screen reader have a "Tuck the bar
// away" button, unseen until it has the focus. The More panel's "Player at the top" keeps the chip always, across a reload.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
async function playSomething(page: Page, nth = 0) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').nth(nth).click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}
/** A mouse drag sideways across the bar, from the song's words, by dx pixels, in steps of about 16 ms; held still for `hold` ms before letting go. */
async function dragBar(page: Page, dx: number, steps = 12, hold = 0) {
  const b = (await page.locator('.player .bar-text').boundingBox())!;
  const x = b.x + Math.min(40, b.width / 2), y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x + (dx * i) / steps, y); await page.waitForTimeout(16); }
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`swiping the bar away makes it the chip at the top, and back (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
    await playSomething(page);
    // no ✕ on the bar (owner, 7 Dec "just a swipe mechanic", 14 Dec "remove it / keep swiping"): only the keyboard's unseen button
    await expect(page.locator('.player .bar-tuck')).toHaveCount(0);
    await expect(page.locator('.player .bar-tuck-key')).toHaveCount(1);
    // a short drag springs back: still the bar, back in its place, and Now Playing not opened by it
    const home = (await page.locator('.player').boundingBox())!;
    await dragBar(page, Math.round(home.width * 0.15), 10, 250);
    await page.waitForTimeout(600);
    await expect(page.locator('.player')).not.toHaveClass(/docked/);
    await expect(page.locator('.np')).toHaveCount(0);
    const after = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(after.x - home.x)).toBeLessThanOrEqual(1);
    // past a third of its width, to the right: away
    await dragBar(page, Math.round(home.width * 0.45));
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await expect(page.locator('.np')).toHaveCount(0);
    const cover = page.locator('.top-chip');
    await expect(cover).toBeVisible();
    // at the top, in the window, and no word of its cut with "…"
    const b = (await cover.boundingBox())!;
    expect(b.x >= 0 && b.x + b.width <= w && b.y < 80).toBe(true);
    expect(await cover.evaluate((e) => getComputedStyle(e.querySelector('.tc-name') ?? e).textOverflow)).not.toBe('ellipsis');
    // all the tabs stay
    if (w < 700) await expect(page.locator('.rail-main a[href="/devices"]')).toBeVisible();
    await cover.click();
    await expect(page.locator('.np')).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    // another song picked: the bar is back, in its own place (not left off to the side by the swipe)
    await playSomething(page, 2);
    await expect(page.locator('.player')).not.toHaveClass(/docked/, { timeout: 5000 });
    await expect(page.locator('.top-chip')).toHaveCount(0);
    await page.waitForTimeout(800);
    const again = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(again.x - home.x)).toBeLessThanOrEqual(1);
    expect(await page.locator('.player').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    // a quick flick to the left, far shorter than a third: away too (sent inside the page, so its speed is the finger's and not the test's
    // round trips: 60 px in 40 ms)
    await page.locator('.player .bar-text').evaluate(async (el) => {
      const r = el.getBoundingClientRect(), x = r.left + 40, y = r.top + r.height / 2, wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
      const send = (type: string, cx: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: cx, clientY: y, button: 0 }));
      send('pointerdown', x); await wait(16); send('pointermove', x - 30); await wait(16); send('pointermove', x - 60); await wait(8); send('pointerup', x - 60);
    });
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await page.screenshot({ path: `test-results/shots/bar-swiped-${name}.png` });
  });
}

test('the first time the bar shows, a word on the swipe; never again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.evaluate(() => localStorage.removeItem('flacie.barSwipeHint'));
  await playSomething(page);
  const hint = page.locator('.bar-swipe-hint');
  await expect(hint).toHaveText('Swipe the bar left or right to tuck it away at the top', { timeout: 5000 });
  await expect(hint).toHaveAttribute('role', 'status');
  // whole, inside the window, over the bar
  const hb = (await hint.boundingBox())!, pb = (await page.locator('.player').boundingBox())!;
  expect(hb.x).toBeGreaterThanOrEqual(0); expect(hb.x + hb.width).toBeLessThanOrEqual(360); expect(hb.y + hb.height).toBeLessThanOrEqual(pb.y);
  expect(await hint.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/shots/bar-swipe-hint-360.png' });
  await expect(hint).toHaveCount(0, { timeout: 8000 });
  await page.reload(); await page.waitForTimeout(1000);
  await playSomething(page, 1);
  await page.waitForTimeout(2500);
  await expect(hint).toHaveCount(0);
});

test('a tap on the bar still opens Now Playing, and its buttons still work', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await playSomething(page);
  const label = await page.locator('.player .play').getAttribute('aria-label');
  await page.locator('.player .play').click();
  await expect(page.locator('.player .play')).not.toHaveAttribute('aria-label', label!);
  await expect(page.locator('.np')).toHaveCount(0);
  await page.locator('.player .bar-text').click();
  await expect(page.locator('.np')).toBeVisible({ timeout: 5000 });
});

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  // (owner, 13 Dec: "I also want to be able to drag the now playing back"; 14 Dec: "drag back all the way not just drag and snap (make it snap but)")
  test(`the chip follows a pull all the way down, and snaps into the bar when let go (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
    await playSomething(page);
    await page.waitForTimeout(900);   // (the bar slides up as the song starts: its place once it has settled)
    const home = (await page.locator('.player').boundingBox())!;
    await dragBar(page, Math.round(home.width * 0.45));
    await expect(page.locator('.player')).toHaveClass(/docked/);
    const chip = page.locator('.top-chip');
    await expect(chip).toBeVisible();
    await page.waitForTimeout(600);
    // a short pull springs back: still tucked, and Now Playing not opened
    const c = (await chip.boundingBox())!;
    const x = c.x + c.width / 2, y = c.y + c.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 6; i++) { await page.mouse.move(x, y + 5 * i); await page.waitForTimeout(16); }
    await page.waitForTimeout(200); await page.mouse.up();
    await page.waitForTimeout(600);
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await expect(page.locator('.np')).toHaveCount(0);
    // pulled well down: the bar comes back, and the drag doesn't open Now Playing or pause
    const playing = await page.locator('.player .play').getAttribute('aria-label');
    // held part way down, far past the old 120 px stop: the chip is still under the pointer
    const far = Math.round((home.y - y) * 0.6);
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(x, y + (far * i) / 20); await page.waitForTimeout(16); }
    await page.waitForTimeout(100);
    // (owner, 15 Dec: "nah it isnt bro it snaps ike down one side wierdlry"): the BAR itself is out under the pointer, its top at the pointer,
    // in the middle where it lives, not the chip sliding down the side
    const bar = await page.locator('.player').evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, mid: (r.left + r.right) / 2, w: r.width, op: Number(getComputedStyle(el).opacity) }; });
    expect(bar.op).toBeGreaterThan(0.5);
    expect(Math.abs(bar.top - (y + far))).toBeLessThan(40);
    expect(Math.abs(bar.mid - (home.x + home.width / 2))).toBeLessThan(home.width * 0.1);
    expect(bar.w).toBeGreaterThan(home.width * 0.6);
    await page.mouse.up();
    // let go: it settles into its own place, no jump in from a side
    await page.waitForTimeout(120);
    const mid = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(mid.x + mid.width / 2 - (home.x + home.width / 2))).toBeLessThan(home.width * 0.1);
    await expect(page.locator('.player')).not.toHaveClass(/docked/, { timeout: 5000 });
    await page.waitForTimeout(600);
    const back = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(back.y - home.y)).toBeLessThan(3);
    await expect(page.locator('.top-chip')).toHaveCount(0);
    await expect(page.locator('.np')).toHaveCount(0);
    expect(await page.locator('.player .play').getAttribute('aria-label')).toBe(playing);
    await page.screenshot({ path: `test-results/shots/bar-dragged-back-${name}.png` });
  });
}

test.describe('on a touch phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  test('a finger swipes the bar away; a finger moving up and down does not', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await playSomething(page);
    await page.waitForTimeout(3500);   // (past the first-time hint's lean)
    const c = await page.context().newCDPSession(page);
    const swipe = async (from: [number, number], to: [number, number], steps = 12) => {
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1], id: 1 }] });
      for (let i = 1; i <= steps; i++) {
        await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from[0] + ((to[0] - from[0]) * i) / steps, y: from[1] + ((to[1] - from[1]) * i) / steps, id: 1 }] });
        await page.waitForTimeout(16);
      }
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const b = (await page.locator('.player .bar-text').boundingBox())!;
    const x = b.x + 30, y = b.y + b.height / 2;
    await swipe([x, y], [x, y - 120]);
    await page.waitForTimeout(500);
    await expect(page.locator('.player')).not.toHaveClass(/docked/);
    await swipe([x, y], [x + 220, y]);
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await expect(page.locator('.top-chip')).toBeVisible();
  });
});

test('More: "Player at the top" keeps the chip, after a reload too', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await playSomething(page);
  await page.locator('.avatar-btn').click();
  const sw = page.getByRole('menuitemcheckbox', { name: /Player at the top/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.top-chip')).toBeVisible();
  await page.reload(); await page.waitForTimeout(2500);
  await expect(page.locator('.player')).toHaveClass(/docked/, { timeout: 10_000 });
  // and off again: the bar
  await page.locator('.avatar-btn').click();
  await page.getByRole('menuitemcheckbox', { name: /Player at the top/ }).click();
  await expect(page.locator('.player')).not.toHaveClass(/docked/);
  await page.evaluate(() => localStorage.removeItem('flacie.dock'));
});
