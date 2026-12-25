import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { menuUp } from './menu-up';

// The song menu (4d7, picked 23 Dec: C; 4h8): seven everyday actions, three of them big (4i1), then More for this song with the rest. On a PC the rest opens beside the menu, which stays
// where it is; on a phone's width each step is a page with a way back. No action of the long menu before it is gone. The phone's: SongMenuRowsTest.
const SHORT = ['Play next', 'Add to queue', 'Add to liked songs', 'Add to playlist', 'Go to artist', 'Go to album', 'Share'];
const REST = ['Start a radio from this', 'Save the file', 'Not for me', 'Song info', 'Fix the match', 'Select songs'];
const menu = (page: Page) => page.locator('.song-sheet:not(.m-ghost)');
const inside = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.song-sheet:not(.m-ghost), .song-sheet:not(.m-ghost) .sm-p')].filter((e) => (e as HTMLElement).offsetParent || getComputedStyle(e).position === 'fixed')
  .map((e) => { const r = e.getBoundingClientRect(); return { c: String(e.className), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(innerWidth - r.right), b: Math.round(innerHeight - r.bottom), wide: e.scrollWidth - e.clientWidth }; }).filter((x) => (x.t < 0 && !x.c.includes('sm-p')) || x.l < 0 || x.r < 0 || (x.b < 0 && innerWidth > 760) || x.wide > 1));

for (const [w, h] of [[320, 568], [390, 844], [900, 700], [1440, 900]] as const)
  test(`the song menu is short, and everything else is one step further (${w}x${h})`, async ({ page }) => {
    test.setTimeout(90_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks li.track').nth(1).getByRole('button', { name: /^More for/ }).click();
    const m = menu(page), root = m.locator('.sm-root'), narrow = w <= 760; await expect(root).toBeVisible(); await page.waitForTimeout(500);
    for (const name of SHORT) await expect(m.getByRole('menuitem', { name, exact: name === 'Share' })).toBeVisible();
    expect(await root.locator('> [role=menuitem]').count()).toBe(5);   // four rows and More, under the three big ones
    // the pointer off the rows first: the one under a mouse grows a few pixels (moves.js), and a phone has no mouse
    // (and until nothing in it moves any more: after a fixed 700 ms a busy machine was still 1 px away from the menu's place, 24 Dec)
    const still = async () => { await page.mouse.move(1, 1); await page.waitForTimeout(700); await expect.poll(() => m.first().evaluate((e) => [e, ...e.querySelectorAll('*')].flatMap((x) => x.getAnimations()).filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length)).toBe(0); };
    await still();
    // 4h8, 4i1: Play next, Add to queue and Add to playlist are big, side by side, over the rows, their words whole
    const big = await root.locator('.sm-two [role=menuitem]').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return { t: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), cut: e.scrollWidth > e.clientWidth }; }));
    const row = (await m.getByRole('menuitem', { name: 'Go to artist' }).boundingBox())!;
    expect(big).toHaveLength(3); expect(new Set(big.map((b) => b.t)).size).toBe(1); expect(Math.max(...big.map((b) => b.w)) - Math.min(...big.map((b) => b.w))).toBeLessThanOrEqual(1); for (const b of big) { expect(b.h).toBeGreaterThan(row.height * 1.35); expect(b.t).toBeLessThan(row.y); expect(b.cut).toBe(false); }
    for (const name of REST) await expect(m.getByRole('menuitem', { name })).toHaveCount(0);
    // every row, a link too, has its icon beside its words, not above them
    const beside = () => m.locator('.sm-r:visible').evaluateAll((l) => l.filter((e) => { const i = e.querySelector('svg')!.getBoundingClientRect(), r = e.getBoundingClientRect(); return Math.abs(i.top + i.height / 2 - r.top - r.height / 2) > 4; }).map((e) => e.textContent));
    expect(await beside()).toEqual([]); expect(await inside(page)).toEqual([]);
    if (narrow) expect(await m.getByRole('menuitem', { name: 'More for this song' }).evaluate((e) => Math.round(innerHeight - e.getBoundingClientRect().bottom))).toBeGreaterThanOrEqual(0);   // all of it in sight, on the smallest phone too
    expect(await root.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);   // nothing of the short menu is scrolled away, on a low window too
    const at = await root.boundingBox();
    await page.screenshot({ path: `test-results/shots/4d7-${w}-1.png` });
    await m.getByRole('menuitem', { name: 'More for this song' }).click();
    for (const name of REST) await expect(m.getByRole('menuitem', { name })).toBeVisible();
    await still(); expect(await beside()).toEqual([]); expect(await inside(page)).toEqual([]);
    await page.screenshot({ path: `test-results/shots/4d7-${w}-2.png` });
    // the stars are in the row itself, the word beside them on one line
    expect(await m.locator('.sm-rate > span:not(.stars)').evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(26);
    if (!narrow) expect(await m.locator('.sm-more').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
    await m.getByRole('button', { name: '4 stars', exact: true }).click(); await expect(m.getByRole('button', { name: '4 stars', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await m.getByRole('button', { name: '4 stars', exact: true }).click(); await expect(m.getByRole('button', { name: '4 stars', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await m.getByRole('menuitem', { name: 'Song info' }).click(); await expect(m.locator('.song-facts')).toBeVisible();
    await still(); expect(await inside(page)).toEqual([]);
    await page.screenshot({ path: `test-results/shots/4d7-${w}-3.png` });
    if (narrow) {
      await expect(root).toBeHidden(); await expect(m.locator('.sm-more')).toBeHidden();
      await m.locator('.sm-sub .sm-back').click(); await expect(m.locator('.sm-more')).toBeVisible();
      await m.locator('.sm-more .sm-back').click(); await expect(root).toBeVisible();
    } else {
      const now = (await root.boundingBox())!; expect(Math.max(Math.abs(now.x - at!.x), Math.abs(now.y - at!.y)), JSON.stringify([at, now])).toBeLessThan(1.5);   // the menu itself did not move, also where the panel beside it is the longer one (flacie.js leaves up to one pixel a side as it is; this asked for less than one of both together)
      const boxes = await m.locator('.sm-p:visible').evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]).sort((a, b) => a[0] - b[0]));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i][0]).toBeGreaterThanOrEqual(boxes[i - 1][1]);   // side by side, never over one another
    }
    if (!narrow) expect(await m.locator('.sm-sub .sm-name').evaluate((e) => getComputedStyle(e).textTransform)).toBe('none');
    // a playlist from the short menu: one step, and it is in it
    await expect(m.getByRole('menuitem', { name: 'Add to playlist' })).toHaveCount(1); await m.getByRole('menuitem', { name: 'Add to playlist' }).click(); await expect(m.getByLabel('New playlist name')).toBeVisible();
    await page.keyboard.press('Escape'); await expect(m).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test('Add to playlist ticks a playlist that has the song already, as the phone does', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const pick = async (n: number) => { await page.locator('.tracks li.track').nth(n).getByRole('button', { name: /^More for/ }).click(); await menu(page).getByRole('menuitem', { name: 'Add to playlist' }).click(); await expect(menu(page).getByLabel('New playlist name')).toBeVisible(); };
  const name = `Ticked ${Date.now() % 100000}`, row = () => menu(page).getByRole('menuitem', { name: `Add to ${name}`, exact: true });
  await pick(1); await menu(page).getByLabel('New playlist name').fill(name); await menu(page).getByRole('button', { name: 'Create' }).click(); await expect(menu(page)).toHaveCount(0);
  await pick(1); await expect(row()).toHaveAttribute('title', 'The song is in this one'); await expect(row().locator('> svg')).toBeVisible();
  expect(await row().evaluate((e) => { const r = e.getBoundingClientRect(), p = e.closest('.sm-p')!.getBoundingClientRect(); return [getComputedStyle(e).borderLeftWidth, Math.round(r.right - p.right) <= 0]; })).toEqual(['0px', true]);   // no line beside it, nothing past the panel's edge
  await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/shots/4d7-ticked.png' });
  await page.keyboard.press('Escape'); await expect(menu(page)).toHaveCount(0);
  await pick(2); await expect(row()).toBeVisible(); await expect(row().locator('> svg')).toHaveCount(0);
});

test('a phone\'s Back goes one step back in the song menu, and only then closes it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const row = page.locator('.tracks li.track').nth(1), m = menu(page); await row.getByRole('button', { name: /^More for/ }).click(); const at = page.url();
  await menuUp(page);
  await m.getByRole('menuitem', { name: 'More for this song' }).click(); await m.getByRole('menuitem', { name: 'Song info' }).click(); await expect(m.locator('.song-facts')).toBeVisible();
  await page.waitForTimeout(400); await page.goBack(); await expect(m.locator('.song-facts')).toHaveCount(0); await expect(m.locator('.sm-more')).toBeVisible();
  await page.waitForTimeout(400); await page.goBack(); await expect(m.locator('.sm-more')).toHaveCount(0); await expect(m.locator('.sm-root')).toBeVisible();
  await page.waitForTimeout(400); await page.goBack(); await expect(m).toHaveCount(0); expect(page.url()).toBe(at);
});

test('the keyboard goes into the panel that opens and back to the row that opened it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks li.track').nth(1).getByRole('button', { name: /^More for/ }).click(); const m = menu(page);
  await m.getByRole('menuitem', { name: 'More for this song' }).focus(); await page.keyboard.press('Enter');
  await expect(m.getByRole('menuitem', { name: 'Start a radio from this' })).toBeFocused();   // no Back button in the way: beside each other nothing is hidden
  await m.getByRole('menuitem', { name: 'Not for me' }).focus(); await page.keyboard.press('Enter'); await expect(m.getByRole('menuitem', { name: 'Less like this' })).toBeFocused();
  await page.keyboard.press('ArrowLeft'); await expect(m.getByRole('menuitem', { name: 'Not for me' })).toBeFocused();
  await page.keyboard.press('ArrowLeft'); await expect(m.getByRole('menuitem', { name: 'More for this song' })).toBeFocused();
});

test('opened while its row is still sliding in, the menu stands on the screen and stays there', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 }); await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const row = page.locator('.tracks li.track').nth(1); await expect(row).toBeVisible(); await page.waitForTimeout(800);
  await row.evaluate((e) => { e.animate([{ transform: 'translateY(10px)' }, { transform: 'translateY(1px)' }], { duration: 1500 }); (e.querySelector('button[aria-label^="More for"]') as HTMLElement).click(); });
  await expect(menu(page).locator('.sm-root')).toBeVisible(); await page.waitForTimeout(2000);
  expect(await inside(page)).toEqual([]);
});

for (const [w, h] of [[320, 568], [1440, 900]] as const)
  test(`very long names wrap inside the song menu and leave every row on the screen (${w}x${h})`, async ({ page }) => {
    const LONG = 'The Extraordinarily Long Playlist Of Everything We Ever Danced To Between Midnight And Morning, Part Two (Remastered)';
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
    const m = menu(page), open = () => page.locator('.tracks li.track').nth(1).getByRole('button', { name: /^More for/ }).click();
    await open(); await m.getByRole('menuitem', { name: 'Add to playlist' }).click(); await m.getByLabel('New playlist name').fill(LONG); await m.getByRole('button', { name: 'Create' }).click(); await expect(m).toHaveCount(0);
    await open(); await m.evaluate((e, long) => { e.querySelector('.nps-head b')!.textContent = long; e.querySelector('.nps-head small')!.textContent = long; e.querySelectorAll('.menu-val').forEach((v) => (v.textContent = long)); }, LONG);
    await page.mouse.move(1, 1); await page.waitForTimeout(700); expect((await inside(page)).filter((x) => w > 760 || x.wide > 0 || !x.c.includes('sm-p'))).toEqual([]);   // (a phone's sheet scrolls its rows)
    expect(await m.locator('.sm-root').evaluate((e) => [...e.querySelectorAll<HTMLElement>('.nps-head, .nps-head b, .sm-r, .sm-r *')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline' && x.clientWidth > 0).map((x) => x.className || x.tagName))).toEqual([]);
    const more = m.getByRole('menuitem', { name: 'More for this song' }); await more.scrollIntoViewIfNeeded(); await expect(more).toBeInViewport();
    await page.screenshot({ path: `test-results/shots/4d7-long-${w}-1.png` });
    await menuUp(page);
    await m.getByRole('menuitem', { name: 'Add to playlist' }).click(); const row = m.getByRole('menuitem', { name: `Add to ${LONG}` }).first(); await expect(row).toBeVisible();
    await page.mouse.move(1, 1); await page.waitForTimeout(700);   // (a row under the mouse grows 2.5 px at each side, moves.js: measured without it)
    expect(await inside(page)).toEqual([]); expect(await row.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/shots/4d7-long-${w}-2.png` });
  });

// 24 Dec: with music playing, the menu of an album's last song lay under the player bar on a wide window: "More for this song" was there and could not be pressed
for (const [w, h] of [[1280, 1000], [1280, 640], [900, 700], [390, 844]] as const)
  test(`every row of the last song's menu can be pressed while music plays (${w}x${h})`, async ({ page }) => {
    test.setTimeout(90_000); await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await page.goto('/artist/Brass%20Monkeys'); await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click(); await expect(page.locator('.player')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'More for Lantern 12' }).click(); await menuUp(page); await page.waitForTimeout(600);
    const lost = await menu(page).locator('.sm-root [role=menuitem]').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(hit && e.contains(hit)); }).map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()));
    expect(lost).toEqual([]);
    await page.getByRole('menuitem', { name: 'More for this song' }).click(); await expect(page.getByRole('menuitem', { name: 'Song info' })).toBeVisible();
  });
