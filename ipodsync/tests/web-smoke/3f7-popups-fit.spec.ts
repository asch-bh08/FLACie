import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3f7, 3f3, 3e8 (23 Dec), the hard cases of what a button opens: whole inside the window on the smallest phone with big text, a tablet and a wide window, with a
// name far too long; it opens with the shared motion there too, and with calm motion it is simply there.
const LONG = 'A very long name that goes on and on, with a remix, a feature and the year it came out, far wider than any screen';
const MENUS = [['a song\'s More', '.tracks button[aria-label^="More for"]', '.song-sheet'], ['the page\'s More', '.pb-more > button', '.pb-menu'], ['the account', '.avatar-btn', '.account-menu']] as const;

async function album(page: Page) {
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-title').first().waitFor();
  await page.locator('html[data-live]').waitFor({ state: 'attached' });
}

for (const [name, w, h, big] of [['small phone, big text', 320, 568, true], ['tablet', 820, 1180, false], ['wide window', 1920, 1080, false], ['phone on its side', 740, 360, false]] as const)
  test(`every menu is whole inside the window (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await album(page);
    if (big) await page.addStyleTag({ content: 'html { font-size: 130% !important; }' });
    for (const [what, button, menu] of MENUS) {
      await page.locator(button).first().click();
      const m = page.locator(`${menu}:not(.m-ghost)`); await expect(m).toBeVisible();
      expect(await m.evaluate((e) => getComputedStyle(e).animationName), `${what} grows out of the pressed button`).toBe('k-from-tap');
      // and out of the button itself: the account panel's point was once measured while the panel was still off the screen
      if (menu === '.account-menu') {
        const off = await m.evaluate((e, sel) => {
          e.getAnimations().forEach((a) => a.pause());
          const c = getComputedStyle(e), k = c.scale === 'none' ? 1 : parseFloat(c.scale), [x, y] = c.transformOrigin.split(' ').map(parseFloat), r = e.getBoundingClientRect(), b = document.querySelector(sel)!.getBoundingClientRect();
          e.getAnimations().forEach((a) => a.play());
          return Math.hypot(r.left + k * x - b.left - b.width / 2, r.top + k * y - b.top - b.height / 2);
        }, button);
        expect(off, `${what}: px between the point it grows from and the button`).toBeLessThan(24);
      }
      if (menu === '.song-sheet') await m.locator('.menu-val').first().evaluate((e, t) => { e.textContent = t; }, LONG);
      await m.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished.catch(() => { }))));
      const r = await m.evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, wide: e.scrollWidth - e.clientWidth }; });
      expect(r.l, `${what}: left`).toBeGreaterThanOrEqual(-1); expect(r.r, `${what}: right`).toBeLessThanOrEqual(w + 1);
      expect(r.t, `${what}: top`).toBeGreaterThanOrEqual(-1); expect(r.b, `${what}: foot`).toBeLessThanOrEqual(h + 1); expect(r.wide, `${what}: nothing runs out sideways`).toBeLessThanOrEqual(1);
      await page.keyboard.press('Escape'); await expect(page.locator(menu)).toHaveCount(0);
    }
  });

for (const calm of ['the computer asks', 'Animations off'])
test(`with calm motion (${calm}) a menu is simply there, and gone`, async ({ page }) => {
  if (calm === 'the computer asks') await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await album(page);
  if (calm === 'Animations off') await page.evaluate(() => document.documentElement.classList.add('pref-calm'));
  for (const [what, button, menu] of MENUS) {
    await page.locator(button).first().click();
    const m = page.locator(`${menu}:not(.m-ghost)`); await expect(m).toBeVisible();
    const ms = await m.evaluate((e) => Math.max(0, ...e.getAnimations().map((a) => Number(a.effect!.getComputedTiming().duration))));
    expect(ms, `${what}: no motion to sit through`).toBeLessThanOrEqual(150);
    await page.keyboard.press('Escape'); await expect(page.locator(menu)).toHaveCount(0);
  }
});

// (what the best menus do: the motion never holds anyone up) a row is pressed while the menu still grows, and Escape turns it back halfway
test('a menu that is still opening already takes a press', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await album(page);
  const song = page.locator('.tracks button[aria-label^="More for"]').first(), sheet = page.locator('.song-sheet:not(.m-ghost)');
  // pressed in the page itself: a click from here waits until nothing moves any more. The motion is held halfway for it: by the clock (90 ms after it came) a busy machine was past the end already, 30 Dec
  await page.evaluate(() => new MutationObserver((_, o) => { const m = document.querySelector('.song-sheet:not(.m-ghost)'); if (!m) return; o.disconnect(); requestAnimationFrame(() => {
    const grow = m.getAnimations(); for (const a of grow) { a.pause(); a.currentTime = Number(a.effect!.getComputedTiming().endTime) / 2; }
    const w = window as any, b = [...m.querySelectorAll('a, button')].find((e) => /go to artist/i.test(e.textContent ?? e.getAttribute('aria-label') ?? '')) as HTMLElement;
    w.__moving = grow.length > 0; const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    w.__hit = !!hit && (b === hit || b.contains(hit)); (hit as HTMLElement ?? b).click(); for (const a of grow) a.play(); }); }).observe(document.body, { childList: true, subtree: true }));
  await song.click();
  await page.waitForURL(/\/artist\//, { timeout: 10_000 });
  expect(await page.evaluate(() => [(window as any).__moving, (window as any).__hit]), 'still growing, and the row is what was pressed').toEqual([true, true]);
  await expect(sheet).toHaveCount(0);
});

test('a menu closed while it still opens turns back from where it is', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await album(page);
  // Escape as soon as it is seen growing (on a busy PC that starts late); its size is read each frame, as drawn, from the last one before it closed to the end
  // (the way back takes less than a tenth of a second, which a busy PC draws no frame of: it is stopped the moment it is there and read at three points)
  await page.evaluate(() => { const w = window as any; w.__before = 0; w.__after = [];
    new MutationObserver((_, o) => { const g = document.querySelector('.song-sheet.m-ghost'); if (!g) return; o.disconnect();
      const a = g.getAnimations().find((x) => (x as CSSAnimation).animationName === 'k-from-tap'); w.__way = a?.effect?.getTiming().direction ?? 'none'; if (!a) return;
      const at = Number(a.currentTime), end = Number(a.effect!.getComputedTiming().endTime); a.pause(); for (const part of [0, .5, 1]) { a.currentTime = at + (end - at) * part; const s = getComputedStyle(g).scale; w.__after.push(s === 'none' ? 1 : parseFloat(s)); }
      a.currentTime = at; a.play(); }).observe(document.body, { childList: true, subtree: true });
    new MutationObserver((_, o) => { const m = document.querySelector('.song-sheet:not(.m-ghost)'); if (!m) return; o.disconnect();
      let sent = false; const t0 = performance.now(), size = (e: Element) => { const s = getComputedStyle(e).scale; return s === 'none' ? 1 : parseFloat(s); };
      const step = () => { const now = document.querySelector('.song-sheet:not(.m-ghost)');
        if (now) w.__before = size(now);
        if (!sent && now && size(now) > .2) { sent = true; w.__sentAt = now && size(now); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }
        if (performance.now() - t0 < 1500) requestAnimationFrame(step); else w.__done = true; };
      step(); }).observe(document.body, { childList: true, subtree: true }); });
  await page.locator('.tracks button[aria-label^="More for"]').first().click();
  await page.waitForFunction(() => (window as any).__done);
  const { before, after, way } = await page.evaluate(() => ({ before: (window as any).__before as number, after: (window as any).__after as number[], way: (window as any).__way as string }));
  expect(before, 'it was still growing').toBeLessThan(.999); expect(way, 'it runs back').toBe('reverse'); expect(after.length).toBe(3);
  expect(Math.max(...after), 'never bigger than it had got').toBeLessThan(before + .06);
  expect(after.at(-1)!, 'and small again at the end').toBeLessThan(after[0]);
  await expect(page.locator('.song-sheet')).toHaveCount(0);
});

// 23 Dec: a row under the mouse while the menu is still small was measured then, swollen by a tenth, and ran out of the menu for as long as the mouse lay there
test('a menu that opens under the mouse, and each of its rows opened: nothing runs out sideways', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 740, height: 360 }); await album(page);
  await page.locator(MENUS[0][1]).first().click(); const m = page.locator('.song-sheet:not(.m-ghost)'); await expect(m).toBeVisible();
  await page.mouse.move(1, 1);   // (the real mouse lay on another row of the grown menu, which then took the swell from the one looked at)
  const grown = await m.evaluate(async (e) => {
    const a = e.getAnimations().find((x) => (x as CSSAnimation).animationName === 'k-from-tap') ?? e.animate([{ scale: '.08' }, {}], 200); a.pause(); a.currentTime = Math.min(0, Number(a.effect!.getTiming().delay) || 0);   // (its very start: it goes on from where its stand-in had come to, so 0 is partway, 5d2)
   
    const row = [...e.querySelectorAll<HTMLElement>('.sm-r')][1], small = row.getBoundingClientRect().width / row.offsetWidth;
    row.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })); a.finish(); await new Promise((r) => setTimeout(r, 600));
    return { small, scale: parseFloat(getComputedStyle(row).scale), over: e.scrollWidth - e.clientWidth };
  });
  expect(grown.small, 'the menu was still small when the mouse met the row').toBeLessThan(.2); expect(grown.scale).toBeGreaterThan(1); expect(grown.scale).toBeLessThan(1.02); expect(grown.over).toBeLessThanOrEqual(1);
  // the song menu since 4d7: More for this song opens the rest, and what opens from there lies in the place of it or beside it
  // (on a narrow screen the panels cut nothing: the sheet around them has the room a row under the mouse swells into, and is the one measured)
  const wide = () => m.evaluate((e) => Math.max(e.scrollWidth - e.clientWidth, ...[...e.querySelectorAll<HTMLElement>('.sm-p')].filter((p) => getComputedStyle(p).overflowX !== 'visible').map((p) => p.scrollWidth - p.clientWidth)));
  const more = m.locator('.sm-last'); await more.click(); await expect.poll(wide, { message: 'More opened' }).toBeLessThanOrEqual(1);
  await expect(m.locator('.sm-more [aria-expanded]').first()).toBeVisible(); const names = await m.locator('.sm-more [aria-expanded]').allInnerTexts(); expect(names.length).toBeGreaterThan(2);
  for (let i = 0; i < names.length; i++) {
    const rows = m.locator('.sm-more [aria-expanded]'); if (!await rows.nth(i).isVisible()) await m.locator('button[aria-label^="Back"]:visible, .sm-back:visible').last().click();
    await rows.nth(i).click(); await page.waitForTimeout(300); await expect.poll(wide, { message: `${names[i].trim()} opened` }).toBeLessThanOrEqual(1);
  }
});
