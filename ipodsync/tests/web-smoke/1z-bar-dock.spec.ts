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
    await expect.poll(() => page.locator('.player').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');   // (it fades in)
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
  // owner, 16 Dec: "Only tap the chip to open the nowplayong nice animation , then pull it down to move it back to a now playing bar"
  test(`the chip is only tapped; Now Playing pulled down is the bar again (${name})`, async ({ page }) => {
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
    // dragged a little and let go, the chip goes back up: no bar, no Now Playing
    const c = (await chip.boundingBox())!, x = c.x + c.width / 2, y = c.y + c.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + h * 0.2, { steps: 10 });
    await page.mouse.up(); await page.waitForTimeout(600);
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await expect(page.locator('.np')).toHaveCount(0);
    // all the way down, it is the bar again (owner, 17 Dec, 1x3: "why cant i drag the chip back to the bottom")
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(w / 2, y + h * 0.6, { steps: 12 });
    const held = (await page.locator('.chip-drag').boundingBox())!;
    expect(Math.abs(held.x + held.width / 2 - w / 2)).toBeLessThan(40); expect(held.y).toBeGreaterThan(h * 0.5);
    await page.screenshot({ path: `test-results/shots/chip-drag-${name}.png` });
    await page.mouse.up(); await page.waitForTimeout(1300);
    await expect(page.locator('.player')).not.toHaveClass(/docked/); await expect(chip).toHaveCount(0); await expect(page.locator('.chip-drag')).toHaveCount(0);
    await expect(page.locator('.np')).toHaveCount(0);
    const low = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(low.y - home.y)).toBeLessThan(3); expect(Math.abs(low.width - home.width)).toBeLessThan(3);
    await dragBar(page, Math.round(home.width * 0.45)); await expect(chip).toBeVisible(); await page.waitForTimeout(600);
    // a tap opens it
    await chip.click();
    const np = page.locator('.np.ls');
    await expect(np).toBeVisible();
    await np.getByRole('button', { name: 'Pause' }).first().click();   // the test songs last 3 s
    await page.waitForTimeout(1000);
    const k = (await page.locator('.np .np-cover').first().boundingBox())!, px = k.x + k.width / 2, py = k.y + 60;
    // a short pull springs back, and the bar is still tucked away
    await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move(px, py + 30); await page.mouse.move(px, py + 130, { steps: 5 });
    await page.mouse.up(); await page.waitForTimeout(800);
    await expect(np).toBeVisible();
    // and it is simply open again: its opening doesn't play a second time, which left the page behind taking the presses
    expect(await np.evaluate((e) => e.getAnimations().map((a) => (a as CSSAnimation).animationName))).toEqual([]);
    await expect(page.locator('.player')).toHaveClass(/docked/);
    // a long one: the bar is there underneath, the player goes into it, and it stays out
    await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move(px, py + 30); await page.mouse.move(px, py + 330, { steps: 8 });
    await expect.poll(() => page.locator('.player').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');   // (it fades in)
    // it is on its way down to the bar, not up to the chip
    const on = (await np.boundingBox())!, bar = (await page.locator('.player .bar').boundingBox())!;
    expect(on.y).toBeGreaterThan(h * 0.15);
    expect(Math.abs(on.x + on.width / 2 - (bar.x + bar.width / 2))).toBeLessThan(w * 0.05);
    await page.screenshot({ path: `test-results/shots/np-to-bar-${name}.png` });
    await page.mouse.up();
    await expect(np).toHaveCount(0);
    await expect(page.locator('.player')).not.toHaveClass(/docked/);
    await expect(chip).toHaveCount(0);
    await page.waitForTimeout(900);
    const back = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(back.y - home.y)).toBeLessThan(3);
    expect(Math.abs(back.x - home.x)).toBeLessThan(3);
    await page.screenshot({ path: `test-results/shots/np-to-bar-${name}-after.png` });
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
