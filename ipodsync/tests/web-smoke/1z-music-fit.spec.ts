import { test, expect, Page } from '@playwright/test';

// Design J on the music pages (owner, 9 Nov: "…"). At a PC, a small laptop and a
// phone: Explore's tabs, search bar and song rows stop short of the A–Z strip; every pill is fully round; a shelf's Play all stays on one line beside
// its title; an album's Play, Shuffle and Share sit on one row inside the page with the cover in the middle on a phone; a playlist's buttons stay inside
// its hero; and an empty page offers one thing to do.

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1200);
}
async function live(page: Page, url: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto(url);
  await ws; await page.waitForTimeout(1500);
}
type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
const box = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }) as Promise<Box>;

for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
  test.describe(`music pages at ${w}x${h}`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: w, height: h }); await signIn(page); });

    test('Explore: the tabs, the search bar and the song rows stop short of the A–Z strip; the pills are round', async ({ page }) => {
      await live(page, '/songs');
      // phone width: no A-Z strip down the side (owner, 13 Dec, 1b7: "…"); the rows use the width
      if (w <= 760) {
        await expect(page.locator('.tracks .track').first()).toBeVisible();
        await expect(page.locator('.az-rail')).toBeHidden();
        expect((await box(page, '.tracks .track')).right).toBeGreaterThan(w - 40);
        return;
      }
      const rail = await box(page, '.az-rail');
      for (const sel of ['.mood-chips[aria-label="Explore"]', '.x-bar', '.tracks .track', '.page-lede .btn']) {
        const b = await box(page, sel);
        expect(b.right, `${sel} reaches the A–Z strip`).toBeLessThanOrEqual(rail.left);
        expect(b.left, `${sel} is off the left edge`).toBeGreaterThanOrEqual(0);
      }
      // every tab is a full pill: its corner radius is at least half its height
      const flat = await page.locator('.mood-chips .mood').evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius) < e.getBoundingClientRect().height / 2 - 1).length);
      expect(flat).toBe(0);
      // a song's title has room for more than a few letters
      expect((await box(page, '.tracks .track .track-title')).width).toBeGreaterThan(80);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    });

    test('Home: the mood chips are round and each Play all sits on one line inside its shelf, clear of the title', async ({ page }) => {
      await live(page, '/');
      const flat = await page.locator('.mood-chips .mood').evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius) < e.getBoundingClientRect().height / 2 - 1).length);
      expect(flat).toBe(0);
      const heads = page.locator('.shelf-head:has(.k-btn-sm)');
      const n = await heads.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const bad = await heads.nth(i).evaluate((head) => {
          const hb = head.getBoundingClientRect(), play = head.querySelector('.k-btn-sm')!.getBoundingClientRect(), title = head.querySelector(':scope > div')!.getBoundingClientRect();
          const out: string[] = [];
          // (a round play button since 28 Nov, owner: "…"; 48 px, one line)
          if (play.height > 52) out.push(`Play all is ${Math.round(play.height)} px tall (two lines)`);
          if (play.right > hb.right + 1 || play.left < hb.left - 1) out.push('Play all hangs off the shelf');
          if (title.right > play.left + 1 && title.bottom > play.top && title.top < play.bottom) out.push('the title runs under Play all');
          return out;
        });
        expect(bad, `shelf ${i}`).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    });

    test('an album: the page buttons on one row, all inside the page; on a phone the name stands on the cover', async ({ page }) => {
      await live(page, '/albums');
      await page.locator('.grid .card').first().click();
      await page.waitForURL(/\/album\//); await page.waitForTimeout(2500);   // the buttons have fanned out and settled
      const main = await box(page, 'main.content');
      // one row beside the name: Shuffle, Share, More, icons on one line; Play is the cover (4e9, 23 Dec) (3j9, 1j7; no Download on the web since 1p1; Share since 2e4, 18 Dec; Radio in More since 3m2, 21 Dec)
      const row = page.getByRole('group', { name: 'Page buttons' });
      const btns = await row.locator(':scope > button, :scope > .pb-more > button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { mid: (r.top + r.bottom) / 2, left: r.left, right: r.right }; }));
      expect(btns.length).toBe(3); await expect(page.locator('.detail-head .pb-play')).toBeVisible();
      for (const n of ['Shuffle', 'Share', 'More']) await expect(row.getByRole('button', { name: n, exact: true })).toBeVisible();
      for (const b of btns) { expect(Math.abs(b.mid - btns[0].mid)).toBeLessThan(2); expect(b.right).toBeLessThanOrEqual(main.right); expect(b.left).toBeGreaterThanOrEqual(main.left); }
      if (w < 761) {
        // the picked look K (4x6, 29 Dec): the cover fills the top of the page and the album's name stands on it, whole
        const cover = await box(page, '.detail-head .detail-cover'), head = await box(page, '.detail-head'), title = await box(page, '.detail-head h1');
        expect(cover.left).toBeLessThanOrEqual(head.left + 1); expect(cover.right).toBeGreaterThanOrEqual(head.right - 1);
        expect(title.left).toBeGreaterThanOrEqual(head.left); expect(title.right).toBeLessThanOrEqual(head.right); expect(title.bottom).toBeLessThanOrEqual(cover.bottom);
      }
    });

    test('a playlist: every button stays inside the hero; an empty one offers a way to find songs', async ({ page }) => {
      await live(page, '/playlists');
      await page.getByLabel('New playlist name').fill('Fit ' + w);
      await page.getByRole('button', { name: 'Create' }).click();
      await page.waitForURL(/\/playlist\//); await page.waitForTimeout(2500);
      const hero = await box(page, '.pl-hero');
      const out = await page.locator('.pl-hero .page-buttons button').evaluateAll((els, hb) => els.filter((e) => { const r = e.getBoundingClientRect(), pad = e.classList.contains('pb-sq') ? parseFloat(getComputedStyle(e).paddingLeft) : 0;   // a small button's box is drawn inside its tap area
        return r.width > 0 && (r.right - pad > hb.right + 1 || r.left + pad < hb.left - 1 || r.bottom > hb.bottom + 1); }).map((e) => (e as HTMLElement).innerText.trim()), hero);
      expect(out).toEqual([]);
      const empty = page.locator('.empty-state');
      await expect(empty.getByRole('link', { name: 'Find songs to add' })).toBeVisible();
      const e = await box(page, '.empty-state .btn');
      expect(e.right).toBeLessThanOrEqual(w);
    });

    test('Favourites, empty: a friendly line and one button to go and find songs', async ({ page }) => {
      await live(page, '/favorites');
      // another spec may have left a heart on: empty the list first
      const more = page.getByRole('group', { name: 'Page buttons' }).getByRole('button', { name: 'More' });
      if (await page.locator('.tracks .track').count()) {
        await more.click(); const clear = page.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name: 'Clear all liked songs' });
        await clear.click(); await clear.click();
      }
      const empty = page.locator('.empty-state');
      await expect(empty).toContainText('No liked songs yet');
      await expect(empty.getByRole('link', { name: 'Browse songs' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    });
  });
}

test('Explore: Clear filters on an empty list brings every song back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await live(page, '/songs');
  await page.locator('.x-search input').fill('zzzz-nothing-like-this');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.tracks .track').first()).toBeVisible();
  await expect(page.locator('.x-search input')).toHaveValue('');
});
