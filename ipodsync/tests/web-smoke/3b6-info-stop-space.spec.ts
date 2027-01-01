import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Three things the owner missed on 19 Dec:
// 3b6 "…": Now Playing's Info shows the album, the year and the rest of the song's details again.
// 3b7 "…": the bar has a Stop button again, and it stops.
// 3b8 "…": with the bar put away, the page reaches down into its room.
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
async function playSomething(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`3b6: Now Playing's Info shows the album and the year (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await playSomething(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-names h2')).toBeVisible();
    // (a PC has the tabs along the top; a phone a row of buttons under the cover)
    const tab = page.getByRole('tab', { name: 'Info', exact: true });
    if (await tab.count()) await tab.click(); else await page.getByRole('button', { name: 'Info', exact: true }).first().click();
    const song = page.locator('.ls-info .kv-sec').first();
    await expect(song).toBeVisible({ timeout: 15_000 });
    const rows = (await song.locator('dt').allTextContents()).map((r) => r.trim());
    expect(rows).toContain('Album');
    expect(rows.some((r) => r === 'Year' || r === 'Released')).toBe(true);
    // (the mock's songs are 3 s long, so whichever song is on by now: its album and year, as the library has them)
    const shown = await song.evaluate((el) => { const r: Record<string, string> = {}; const dts = el.querySelectorAll('dt'); dts.forEach((d) => { r[d.textContent!.trim()] = (d.nextElementSibling?.textContent ?? '').trim(); }); return r; });
    expect(shown['Album'].length).toBeGreaterThan(0);
    expect(shown['Year'] ?? shown['Released']).toMatch(/\d{4}/);
  });
}

for (const w of [1024, 1440]) {
  test(`3b7: the bar has a Stop button that stops (${w})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: 900 });
    await signIn(page);
    await playSomething(page);
    const stop = page.locator('.player .bar').getByRole('button', { name: 'Stop', exact: true });
    await expect(stop).toBeVisible();
    // inside the window, not under another button, and nothing in the bar pushed off its right edge
    const b = (await stop.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(w);
    const bar = (await page.locator('.player .bar').boundingBox())!;
    const offs = await page.locator('.player .bar').evaluate((el, right) => [...el.querySelectorAll('button, input')]
      .filter((x) => (x as HTMLElement).offsetParent && getComputedStyle(x).visibility !== 'hidden')
      .filter((x) => x.getBoundingClientRect().right > right + 1).map((x) => x.getAttribute('aria-label')), bar.x + bar.width);
    expect(offs).toEqual([]);
    await stop.click();
    await expect(page.locator('.player')).toHaveCount(0, { timeout: 10_000 });
  });
}

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`3b8: with the bar put away the page uses the room it left (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
    await playSomething(page);
    const nav = (to: string) => page.evaluate((u) => (window as any).Blazor.navigateTo(u), to);
    await nav(w >= 1200 ? '/' : '/songs');
    await page.waitForTimeout(1500);
    // an account's first visit has the welcome card above the rows; whether an earlier test put it away is chance
    if (w >= 1200) { const got = page.locator('.welcome').getByRole('button', { name: 'Got it' }); if (await got.count()) { await got.click(); await expect(page.locator('.welcome')).toHaveCount(0); } }
    // (the card stands below Home's top, so the press on Got it scrolls the page to it; all that follows is measured from the top of the page)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
    const barH = (await page.locator('.player .bar').boundingBox())!.height;
    // how far below the page's last thing the scroll can go, measured with the bar up and with it away; on a PC also Home's rows and the
    // side menu's foot
    const room = () => page.evaluate(() => {
      const c = document.querySelector('.content') as HTMLElement;
      const pad = parseFloat(getComputedStyle(c).paddingBottom);
      const rail = document.querySelector('.rail') as HTMLElement | null;
      const railPad = rail ? parseFloat(getComputedStyle(rail).paddingBottom) : 0;
      const tri = document.querySelector('.home-hero > .home-tri') as HTMLElement | null;
      return { pad, railPad, tri: tri ? tri.getBoundingClientRect().height : 0 };
    });
    // read when it stands still (a fixed wait was too short on a slow machine)
    const still = async () => { let was = ''; for (let i = 0; i < 40; i++) { const r = await room(); const now = JSON.stringify(r); if (now === was) return r; was = now; await page.waitForTimeout(400); } return room(); };
    const up = await still();
    await page.locator('.player .bar-tuck-key').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await page.waitForTimeout(700);
    const away = await still();
    console.log(JSON.stringify({ barH, up, away }));
    expect(up.pad - away.pad).toBeGreaterThanOrEqual(barH - 8);
    if (w >= 1200) {
      expect(up.railPad - away.railPad).toBeGreaterThanOrEqual(barH - 8);
      expect(up.tri).toBeGreaterThan(0);
      // (4a1, 22 Dec: Home's top has a height of its own, so that rows show under it; what the bar leaves goes to those rows: they are drawn where it stood)
      expect(away.tri).toBeGreaterThanOrEqual(up.tri);
      const rows = await page.evaluate((h) => [.2, .5, .8].map((k) => { const r = document.querySelector('.home-hero ~ .shelf .row-scroll')!.getBoundingClientRect(); return r.top < innerHeight - h * k && !!document.elementFromPoint(r.left + 60, innerHeight - h * k)?.closest('.home-hero ~ .shelf'); }), barH);
      const there = await page.evaluate((h) => { const r = document.querySelector('.home-hero ~ .shelf .row-scroll')!.getBoundingClientRect(); return JSON.stringify({ row: [r.left, r.top, r.bottom].map(Math.round), scrolled: scrollY, at: [.2, .5, .8].map((k) => { const e = document.elementFromPoint(r.left + 60, innerHeight - h * k); return `${e?.tagName}.${e?.getAttribute('class')} in ${e?.closest('section, nav, header, main')?.className}`; }) }); }, barH);
      // (one of the three points may fall in the gap between two rows: how high Home's top is moves them, 29 Dec)
      expect(rows.filter(Boolean).length, `Home's rows are where the bar was: ${there}`).toBeGreaterThanOrEqual(2);
    }
    // the bar itself keeps its height while folded (the fold looks as before)
    expect((await page.locator('.player .bar').evaluate((e) => (e as HTMLElement).offsetHeight))).toBeGreaterThan(barH - 2);
  });
}
