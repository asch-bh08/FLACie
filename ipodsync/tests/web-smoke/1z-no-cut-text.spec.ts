import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// No words cut off with "…" anywhere (owner, 7 Dec: "…"; before that "SETTI…" and "LIBRA…" on narrow phones).
// Text that doesn't fit rolls slowly (a marquee), shrinks a little, wraps to another line, or goes whole; it is never cut with an ellipsis. Every
// main page, with a song playing, Now Playing open and the menus open, at a small phone (320), the S22 (360) and a PC: no element on screen may both
// have text-overflow: ellipsis and text wider than its box, or be clamped to a number of lines with more text below.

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

/** Every rendered element whose text is cut with "…": one line (text-overflow: ellipsis and wider than its box) or a line clamp with more below. */
async function cutText(page: Page, where: string): Promise<string[]> {
  return page.evaluate((where) => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
      if (!(el instanceof HTMLElement) || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') continue;
      const cs = getComputedStyle(el);
      const clamp = (cs as any).webkitLineClamp && (cs as any).webkitLineClamp !== 'none';
      if (cs.textOverflow !== 'ellipsis' && !clamp) continue;
      if (cs.visibility === 'hidden' || !el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;   // (a screen reader's unseen words)
      const one = cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
      const many = clamp && el.scrollHeight > el.clientHeight + 1;
      if (!one && !many) continue;
      const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      if (!text) continue;
      const cls = (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
      const kind = `${where}: ${el.tagName.toLowerCase()}${cls}`;
      if (!out.some((o) => o.startsWith(kind + ' "'))) out.push(`${kind} "${text.slice(0, 40)}" (${one ? 'ellipsis' : 'line clamp'})`);   // (one of each kind of element)
    }
    return out;
  }, where);
}

const PAGES = ['/', '/explore', '/songs', '/albums', '/artists', '/genres', '/charts', '/favorites', '/library', '/playlists', '/search',
  '/search?q=prodigy', '/devices', '/settings', '/account', '/downloads', '/import', '/jam', '/headphones', '/artist/The%20Prodigy', '/genre/Electronic'];

// and on their sides (the landscape sweep): phones and a tablet turned
for (const [name, w, h] of [['S22', 360, 780], ['small phone', 320, 640], ['PC', 1440, 900], ['phone on its side', 844, 390], ['big phone on its side', 915, 412], ['tablet on its side', 1180, 820]] as const) {
  test(`no text cut with "…" (${name}, ${w} wide)`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => localStorage.setItem('flacie.barSwipeHint', '1'));
    const bad: string[] = [];
    const look = async (where: string) => { await page.waitForTimeout(900); bad.push(...await cutText(page, where)); };
    for (const p of PAGES) { await page.goto(p); await page.waitForLoadState('load'); await look(p); }
    // an album and a playlist page, a song playing with the long names in the bar
    await page.goto('/artist/The%20Prodigy');
    await page.getByRole('link', { name: /Music for the Jilted Generation/ }).first().click();
    await page.waitForURL(/\/album\//);
    await look('album');
    await page.locator('.tracks .track-main').first().click();
    await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
    await look('album, playing');
    await page.goto('/playlists'); await page.waitForTimeout(800);
    const pl = page.locator('a[href^="/playlist/"], a[href^="/made/"]').first();
    if (await pl.count()) { await pl.click(); await page.waitForTimeout(500); await look('a playlist'); }
    await page.goto('/songs'); await look('songs, playing');
    // Now Playing, and its menus
    await page.locator('.player .bar-song').click();
    await expect(page.locator('.np, .ls').first()).toBeVisible();
    await look('Now Playing');
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    // the account menu
    await page.locator('.avatar-btn').click(); await look('the More menu');
    await page.keyboard.press('Escape'); await page.locator('.scrim').click({ timeout: 2000 }).catch(() => { });
    // the bar's own More (a PC's bar has it)
    const more = page.locator('.player').getByRole('button', { name: 'More player options' });
    if (await more.isVisible()) { await more.click(); await look('the bar\'s More'); await page.keyboard.press('Escape'); }
    // the bar tucked away: the song's chip at the top
    await page.getByRole('button', { name: 'Tuck the bar away' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.top-chip')).toBeVisible();
    await look('the chip');
    await page.screenshot({ path: `test-results/shots/no-cut-${w}.png` });
    expect(bad).toEqual([]);
  });
}

test('a long title that must stay one line rolls slowly instead of being cut', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto('/songs');
  // a page's title in the top bar: one line, wider than its room at 360 (an album's name is in its folding header since 4x6, and no other page here has a long one: it is put in)
  const title = page.locator('.frame-title').first();
  await expect(title).toBeVisible(); await page.waitForTimeout(1500);
  await title.evaluate((e) => { e.textContent = 'Music for the Jilted Generation'; });
  await expect(title).toHaveText(/Jilted Generation/);
  await expect(title).toHaveAttribute('data-roll', 'on', { timeout: 10_000 });
  expect(await title.evaluate((e) => getComputedStyle(e).textOverflow)).toBe('clip');
  // it moves: its words are somewhere else a few seconds later
  const seen = await title.evaluate(async (e) => { const xs: number[] = []; for (let i = 0; i < 30; i++) { xs.push(e.scrollLeft); await new Promise((f) => setTimeout(f, 200)); } return { xs, over: e.scrollWidth - e.clientWidth }; });
  console.log('roll', JSON.stringify(seen));
  expect(Math.max(...seen.xs)).toBeGreaterThan(0);
  expect(new Set(seen.xs).size).toBeGreaterThan(2);
  await page.screenshot({ path: 'test-results/shots/no-cut-roll-360.png' });
});

// A box's placeholder is cut too when it runs past the box (8 Dec: "Search songs by title, artist or a" on the Songs list at 360): whole words only
test('placeholders fit their boxes in whole words at 320 and 360', async ({ page }) => {
  await signIn(page);
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 780 });
    for (const path of ['/library?tab=Songs', '/library?tab=Albums', '/library', '/search']) {
      await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(700);
      const over = await page.evaluate(() => {
        const c = document.createElement('canvas').getContext('2d')!; const bad: string[] = [];
        for (const box of Array.from(document.querySelectorAll('input[placeholder], textarea[placeholder]')) as HTMLInputElement[]) {
          if (!box.getClientRects().length || !box.placeholder) continue;
          const cs = getComputedStyle(box); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          if (c.measureText(box.placeholder).width > room + 1) bad.push(`"${box.placeholder}" (${Math.round(c.measureText(box.placeholder).width)} > ${Math.round(room)})`);
        }
        return bad;
      });
      expect(over, `${path} at ${width}`).toEqual([]);
    }
  }
});
