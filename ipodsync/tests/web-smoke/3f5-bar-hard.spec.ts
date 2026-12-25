import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3f5 (22 Dec), the hard cases of carrying the player bar: under the pointer in every frame that is drawn, on the smallest phone with big text, a tablet and a
// wide window, with a name far too long, without a connection, and with the page's calm motion.
const LONG = 'A very long name that goes on and on, with a remix, a feature and the year it came out, far wider than any screen';

async function playing(page: Page) {
  await signIn(page);
  await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player .time-restart')).toHaveCount(1, { timeout: 20_000 });
  await page.waitForTimeout(900);
}
/** Notes, in every frame, how far the carried bar is from the pointer, and how long the page needed for each move. */
const watch = (page: Page) => page.evaluate(() => {
  const w = window as any; w.carry = { off: [], cost: [], frames: 0, on: true }; let x = 0, y = 0;
  addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; w.t0 = performance.now(); }, { capture: true });
  addEventListener('pointermove', () => { w.carry.cost.push(performance.now() - w.t0); });
  const look = () => {
    const g = document.querySelector('.bar-ghost') as HTMLElement | null;
    if (g) { const r = g.getBoundingClientRect(); w.carry.frames++; w.carry.off.push(Math.max(0, r.left - x, x - r.right, r.top - y, y - r.bottom)); }
    if (w.carry.on) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});

for (const [name, w, h, big] of [['small phone, big text', 320, 568, true], ['tablet', 820, 1180, false], ['wide window', 1920, 1080, false]] as const)
  test(`the carried bar stays under the pointer and inside the window (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await playing(page);
    if (big) await page.addStyleTag({ content: 'html { font-size: 130% !important; }' });
    await page.locator('.player .bar-text b').first().evaluate((e, t) => { e.textContent = t; }, LONG);
    await page.context().setOffline(true);   // the bar is the browser's own work: a lost connection changes nothing
    const box = (await page.locator('.player .bar-text').boundingBox())!, x = box.x + Math.min(30, box.width / 2), y = box.y + box.height / 2;
    await watch(page);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 });
    // a round over the whole screen, quick and with sharp turns
    for (const [px, py] of [[w * .8, h * .4], [w * .2, h * .3], [w * .6, h * .15], [w * .4, h * .6], [w * .5, h * .35]]) await page.mouse.move(px, py, { steps: 14 });
    const ghost = page.locator('.bar-ghost'), g = (await ghost.boundingBox())!;
    expect(g.width, 'the chip is narrower than the window, however long the name').toBeLessThanOrEqual(w);
    expect(await ghost.locator('b').evaluate((e) => e.getBoundingClientRect().right <= e.parentElement!.getBoundingClientRect().right + 1)).toBe(true);
    await page.screenshot({ path: `test-results/shots/3f5-hard-${w}.png` });
    const seen = await page.evaluate(() => { const c = (window as any).carry; c.on = false; c.cost.sort((a: number, b: number) => a - b); return { frames: c.frames, off: Math.max(...c.off), mid: c.cost[c.cost.length >> 1], moves: c.cost.length }; });
    console.log(`[3f5] ${name}: ${JSON.stringify(seen)}`);
    expect(seen.frames).toBeGreaterThan(10);
    expect(seen.off, 'pixels between the pointer and the carried bar, in the worst frame').toBeLessThanOrEqual(1);
    expect(seen.mid, 'ms of work for a move').toBeLessThan(4);
    await page.mouse.up(); await expect(ghost).toHaveCount(0);
    await page.context().setOffline(false);
  });

test('with calm motion it is carried and put away the same', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await playing(page);
  const box = (await page.locator('.player .bar-text').boundingBox())!, x = box.x + 30, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 }); await page.mouse.move(x + 40, y - 300, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('.top-chip')).toBeVisible(); await expect(page.locator('.bar-ghost')).toHaveCount(0);
});

test('a tick is felt where letting go puts it away, and Escape carries it home', async ({ page }) => {
  await page.addInitScript(() => { (window as any).ticks = 0; navigator.vibrate = () => { (window as any).ticks++; return true; }; });
  await page.setViewportSize({ width: 390, height: 844 });
  await playing(page);
  const box = (await page.locator('.player .bar-text').boundingBox())!, x = box.x + 30, y = box.y + box.height / 2, ticks = () => page.evaluate(() => (window as any).ticks);
  await page.evaluate(() => { (window as any).ticks = 0; });
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 100, { steps: 6 }); expect(await ticks()).toBe(0);
  await page.mouse.move(x, y - 200, { steps: 6 }); expect(await ticks()).toBe(1);
  await page.mouse.move(x, y - 100, { steps: 6 }); expect(await ticks()).toBe(2);
  await page.mouse.move(x, y - 300, { steps: 6 }); await page.keyboard.press('Escape');
  await expect(page.locator('.bar-ghost')).toHaveCount(0); await page.mouse.up(); await page.waitForTimeout(500);
  // (the test songs last 3 s: as the next one begins its words are swapped, and for a moment there is nothing to measure)
  await expect.poll(async () => { const b = await page.locator('.player .bar-text').boundingBox(); return b ? Math.abs(b.y - box.y) : 99; }).toBeLessThan(2); await expect(page.locator('.top-chip')).toHaveCount(0); await expect(page.locator('.np')).toHaveCount(0);
});

test('pulled before the server has said hello, the bar still comes along and goes home; it is no tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await playing(page);
  await page.evaluate(() => (window as any).flacie.barSwipe(null));
  const b = (await page.locator('.player').boundingBox())!, x = b.x + 90, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 }); await page.mouse.move(x, y - 300, { steps: 6 });
  await expect(page.locator('.bar-ghost')).toHaveCount(1); await page.mouse.up(); await expect(page.locator('.bar-ghost')).toHaveCount(0); await page.waitForTimeout(500);
  await expect(page.locator('.np')).toHaveCount(0); await expect(page.locator('.player')).not.toHaveClass(/docked/);
  expect(Math.abs((await page.locator('.player').boundingBox())!.y - b.y)).toBeLessThan(2);
});

test('halfway it already says the song, and the next one when that begins meanwhile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await playing(page);
  const box = (await page.locator('.player .bar-text').boundingBox())!, x = box.x + 30, y = box.y + box.height / 2, ghost = page.locator('.bar-ghost');
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 }); await page.mouse.move(x + 10, y - 110, { steps: 6 });
  expect(Number(await ghost.evaluate((e) => e.style.getPropertyValue('--in')))).toBeGreaterThan(.8);
  await page.locator('.player .bar-text b').first().evaluate((e) => { e.textContent = 'The next one'; });
  await page.mouse.move(x + 14, y - 116, { steps: 2 }); await expect(ghost.locator('b')).toContainText('The next one');
  // still wide, it has room for every word: none falls off (24 Dec)
  expect(await ghost.locator('b').evaluate((e) => e.scrollHeight <= e.clientHeight + 2), 'the whole name is there halfway').toBe(true);
  await page.mouse.move(x, y - 8, { steps: 4 }); await page.mouse.up(); await expect(ghost).toHaveCount(0);
});

/** The bar put away, and the chip under the pointer. */
async function chipHeld(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await playing(page);
  const b = (await page.locator('.player .bar-text').boundingBox())!, x = b.x + 30, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 }); await page.mouse.move(x, y - 300, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('.top-chip')).toBeVisible(); await expect(page.locator('.bar-ghost')).toHaveCount(0); await page.waitForTimeout(500);
  const c = (await page.locator('.top-chip').boundingBox())!, at = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  await page.mouse.move(at.x, at.y); await page.mouse.down();
  return at;
}

test('the chip is as even under the pointer as the bar, and Escape sends it back up', async ({ page }) => {
  test.setTimeout(90_000);
  const at = await chipHeld(page);
  await page.evaluate(() => {
    const w = window as any; w.carry = { off: [], cost: [], on: true }; let x = 0, y = 0;
    addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; w.t0 = performance.now(); }, { capture: true });
    addEventListener('pointermove', () => { w.carry.cost.push(performance.now() - w.t0); });
    const look = () => { const g = document.querySelector('.chip-drag'); if (g) { const r = g.getBoundingClientRect(); w.carry.off.push(Math.max(0, r.left - x, x - r.right, r.top - y, y - r.bottom)); } if (w.carry.on) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  for (const [px, py] of [[at.x, at.y + 60], [100, 300], [300, 420], [60, 600], [200, 500]]) await page.mouse.move(px, py, { steps: 14 });
  await page.screenshot({ path: 'test-results/shots/3f5-chip-pulled.png' });
  const seen = await page.evaluate(() => { const c = (window as any).carry; c.on = false; c.cost.sort((a: number, b: number) => a - b); return { frames: c.off.length, off: Math.max(...c.off), mid: c.cost[c.cost.length >> 1] }; });
  console.log(`[3f5] chip: ${JSON.stringify(seen)}`);
  expect(seen.frames).toBeGreaterThan(10);
  expect(seen.off, 'pixels between the pointer and the pulled chip, in the worst frame').toBeLessThanOrEqual(1);
  expect(seen.mid, 'ms of work for a move').toBeLessThan(4);
  // the next song begins meanwhile: the copy under the pointer says it
  await page.locator('.topbar .top-chip .tc-name').evaluate((e) => { e.firstElementChild!.textContent = 'The next one'; });
  await page.mouse.move(210, 505, { steps: 3 }); await expect(page.locator('.chip-drag .tc-name')).toContainText('The next one');
  // far enough to land, but Escape: it is the chip again, and letting go opens nothing
  await page.keyboard.press('Escape'); await page.mouse.up(); await expect(page.locator('.chip-drag')).toHaveCount(0);
  await expect(page.locator('.top-chip')).toBeVisible(); await expect(page.locator('.player')).toHaveClass(/docked/); await expect(page.locator('.np')).toHaveCount(0);
});

test('pulled past where it lands, the chip has become the bar: one solid thing, not two through each other', async ({ page }) => {
  test.setTimeout(90_000);
  const at = await chipHeld(page), look = () => page.evaluate(() => [document.querySelector('.chip-drag')!, document.querySelector('.player')!].map((e) => Number(getComputedStyle(e).opacity)));
  await page.mouse.move(at.x, at.y + 110, { steps: 5 }); expect(await look()).toEqual([1, 0]);
  await page.mouse.move(195, at.y + 400, { steps: 8 }); expect(await look()).toEqual([0, 1]);
  await page.screenshot({ path: 'test-results/shots/3f5-chip-became-bar.png' });
  await page.mouse.move(at.x, at.y + 40, { steps: 6 }); expect(await look()).toEqual([1, 0]);
  await page.mouse.up(); await expect(page.locator('.chip-drag')).toHaveCount(0); await expect(page.locator('.player')).toHaveClass(/docked/);
});

test('the chip says the song that plays, also after a name that rolled', async ({ page }) => {
  test.setTimeout(90_000);
  await chipHeld(page); await page.mouse.move(195, 200); await page.mouse.up(); await page.waitForTimeout(600);
  const name = page.locator('.topbar .top-chip .tc-name'), song = async () => (await page.locator('.player .bar-text b').first().textContent())!.trim();
  await expect(name).toHaveClass(/roll/);
  const first = await song(); await page.evaluate(() => document.querySelector<HTMLElement>('.player [aria-label^="Next"]')!.click());   // (it waited for the 3 s song to end: a test beside it that asks the mock for long songs left it on, red 25 Dec)
  await expect.poll(song, { timeout: 15_000 }).not.toBe(first);
  await expect.poll(async () => (await name.textContent())!.trim().startsWith(await song()), { timeout: 5000 }).toBe(true);
});

test('two songs on in one breath, on a slow line: the chip measures the name it shows', async ({ page }) => {
  test.setTimeout(90_000);
  // what the browser says reaches the server 200 ms late: the second song is there before the server hears that the first was drawn. The chip was measured
  // for a song it did not show yet, and the one it did show stood still, cut off (24 Dec)
  await page.addInitScript(() => { const A = window.Audio; (window as any).Audio = function (...a: []) { const el = new A(...a); ((window as any).__audios ||= []).push(el); return el; }; (window as any).Audio.prototype = A.prototype; });   // (the player's sound is not in the page itself: slowing what is there slowed nothing, 25 Dec)
  let late = 0; await page.routeWebSocket(/_blazor/, (ws) => { const up = ws.connectToServer(); ws.onMessage((m) => { if (late) setTimeout(() => up.send(m), late); else up.send(m); }); });
  await chipHeld(page); await page.mouse.move(195, 200); await page.mouse.up(); await page.waitForTimeout(600); late = 200;   // (from here on: putting the bar away is another test's)
  const name = page.locator('.topbar .top-chip .tc-name'); await expect(name).toHaveClass(/roll/);
  // (the test songs last 3 s, and the next one would put it right by itself: ten times slower they stay long enough to look, on a busy PC too)
  await page.evaluate(() => setInterval(() => (window as any).__audios.forEach((a: HTMLAudioElement) => { a.defaultPlaybackRate = a.playbackRate = .1; }), 50));
  for (let i = 0; i < 3; i++) {
    await page.evaluate(async () => { const next = document.querySelector<HTMLElement>('.player [aria-label^="Next"]')!; next.click(); await new Promise((r) => setTimeout(r, 90)); next.click(); });
    await page.waitForTimeout(800);
    await expect.poll(() => name.evaluate((e) => e.classList.contains('roll') || e.firstElementChild!.getBoundingClientRect().width <= e.clientWidth + 1), { message: 'a name too long for the chip rolls', timeout: 8000 }).toBe(true);
  }
});

test('a slow server: the chip that became the bar stays the bar, it never shrinks away and grows again', async ({ page }) => {
  test.setTimeout(90_000);
  const at = await chipHeld(page);
  // the server's answer 1.6 s late
  await page.evaluate(() => { const f = (window as any).flacie, u = f.untuck; f.untuck = () => setTimeout(() => u.call(f), 1600); });
  await page.mouse.move(at.x, at.y + 420, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(500);
  const least = await page.evaluate(() => new Promise<number>((ok) => { let m = 1e9; const end = performance.now() + 2600, f = () => { m = Math.min(m, document.querySelector('.player')!.getBoundingClientRect().width); performance.now() < end ? requestAnimationFrame(f) : ok(m); }; f(); }));
  expect(least).toBeGreaterThan(330);
  await expect(page.locator('.player')).not.toHaveClass(/docked/); await expect(page.locator('.top-chip')).toHaveCount(0);
});

test('the chip flung down is the bar again; pulled as far and held still it goes back up', async ({ page }) => {
  test.setTimeout(90_000);
  const at = await chipHeld(page);
  await page.mouse.move(at.x, at.y + 150, { steps: 6 }); await page.waitForTimeout(250); await page.mouse.up();
  await expect(page.locator('.chip-drag')).toHaveCount(0); await expect(page.locator('.player')).toHaveClass(/docked/); await page.waitForTimeout(500);
  // the throw carries its own clock, 16 ms a step: on a busy PC the test's own hand took 60 ms a step, which is no throw, and rightly went back up (24 Dec)
  const cdp = await page.context().newCDPSession(page), t0 = Date.now() / 1000;
  const hand = (type: string, dy: number, step: number) => cdp.send('Input.dispatchMouseEvent', { type: type as any, x: at.x, y: at.y + dy, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, timestamp: t0 + step * .016 });
  await page.mouse.move(at.x, at.y); await hand('mousePressed', 0, 0);
  for (let i = 1; i <= 5; i++) await hand('mouseMoved', i * 30, i);
  await hand('mouseReleased', 150, 6);
  await expect(page.locator('.player')).not.toHaveClass(/docked/); await expect(page.locator('.top-chip')).toHaveCount(0); await expect(page.locator('.np')).toHaveCount(0);
});
