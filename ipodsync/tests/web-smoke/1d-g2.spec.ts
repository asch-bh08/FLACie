import { test, expect, Page } from '@playwright/test';

// G2: short windows, unknown routes, About, keyboard shortcuts, buffering. Runs against the mock Jellyfin (see mock-jellyfin.mjs).

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

async function playFirst(page: Page, route = '/songs') {
  await page.goto(route);
  await page.waitForTimeout(2000);
  await page.locator('button.track-main').first().scrollIntoViewIfNeeded();
  await expect(async () => { await page.locator('button.track-main').first().click(); await expect(page.locator('.player')).toBeVisible({ timeout: 4000 }); }).toPass({ timeout: 30_000 });
  await expect(page.locator('.player')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
}

test.describe('signed in', () => {
  test.beforeEach(async ({ page }) => { await signIn(page); });

  for (const route of ['/this-is-nothing', '/song/xyz', '/folders', '/recents', '/about', '/playlist/']) {
    test(`unknown address ${route} shows the FLACie "page not found" page inside the layout, with a way home`, async ({ page }) => {
      const res = await page.goto(route);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
      await expect(page.locator('#main-rail')).toBeVisible();
      const home = page.locator('.notfound a[href="/"]');
      await expect(home).toBeVisible();
      await home.click();
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test('an unknown link inside the app (no page load) also shows the not-found page', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const a = document.createElement('a'); a.href = '/nothing-here'; a.id = 'x-nf'; a.textContent = 'x'; document.querySelector('main')!.appendChild(a); });
    await page.locator('#x-nf').click();
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible({ timeout: 10_000 });
  });

  test('artist and album routes ignore case', async ({ page }) => {
    await page.goto('/artist/aurora%20vale');
    await expect(page.locator('main h1')).toContainText('Aurora Vale');
    await expect(page.locator('body')).not.toContainText("isn't in your library");
    await page.goto('/artist/AURORA%20VALE');
    await expect(page.locator('main h1')).toContainText('Aurora Vale');
  });

  test('Settings > About shows the version, the server, the data folder and the licences', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.locator('#about-version')).toHaveText(/^1\.0 b\d+(\.\d+)?$/);   // (the version moves with every beta: its shape, not one number)
    await expect(page.locator('#about-server')).toContainText('127.0.0.1');
    await expect(page.locator('#about-data')).not.toBeEmpty();
    const lic = page.locator('#about a[href="/licenses"]');
    await expect(lic).toBeVisible();
    const r = await page.request.get('/licenses');
    expect(r.status()).toBe(200);
    // the real notices ship with the app (a library from the list, FLACie's own MIT licence with its "as is" clause), not a pointer to the repository
    const text = await r.text();
    expect(text).toContain('SMBLibrary');
    expect(text).toContain('MIT License');
    expect(text).toContain('WITHOUT WARRANTY OF ANY KIND');
    // the full licence texts the notices point at, and the privacy notice, are there too, and reachable without signing in
    for (const f of ['LGPL-2.1.txt', 'LGPL-3.0.txt', 'GPL-3.0.txt', 'Apache-2.0.txt']) expect((await page.request.get('/licenses/' + f)).status()).toBe(200);
    expect([400, 404]).toContain((await page.request.get('/licenses/..%2Fappsettings.json')).status());
    expect((await page.request.get('/licenses/appsettings.json')).status()).toBe(404);
    const priv = page.locator('#about a[href="/privacy"]');
    await expect(priv).toBeVisible();
    const anon = await page.context().browser()!.newContext();
    const pr = await anon.request.get(new URL('/privacy', page.url()).toString());
    expect(pr.status()).toBe(200);
    expect(await pr.text()).toContain('What a FLACie server keeps');
    await anon.close();
  });

  for (const [w, h] of [[900, 700], [1280, 600], [1400, 700], [375, 667], [360, 360]]) {
    test(`full-screen Now Playing at ${w}x${h}: cover clear of the header, the title block and the bars; title visible`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await playFirst(page);
      await page.getByRole('button', { name: 'Open Now Playing' }).click();   // no force: wait until the bar has finished sliding in
      await expect(page.locator('.np')).toBeVisible();
      await page.waitForTimeout(1200);
      const r = await page.evaluate(() => {
        const q = (s: string) => document.querySelector(s)?.getBoundingClientRect();
        const cover = q('.np-cover'), top = q('.ls-top'), h2 = q('.ls-names h2'), bar = q('.player'), np = q('.np');
        return { cover: cover && { t: cover.top, b: cover.bottom, w: cover.width }, top: top && { b: top.bottom }, h2: h2 && { t: h2.top, b: h2.bottom }, bar: bar && { t: bar.top }, np: np && { b: np.bottom } };
      });
      // on a phone (design I) the cover is full-bleed under the top bar and the title sits on its fade, so only a PC's cover card is checked
      if (w > 760) {
        expect(r.cover!.t).toBeGreaterThanOrEqual(r.top!.b - 1);
        expect(r.h2!.t).toBeGreaterThanOrEqual(r.cover!.b - 1);
      }
      expect(r.h2!.b).toBeLessThanOrEqual(h);
      await expect(page.locator('.ls-names h2')).toBeInViewport();
      const portrait = w <= 1024 && h >= w;
      if (!portrait) expect(r.h2!.b).toBeLessThanOrEqual(r.bar!.t + 1);
    });
  }

  test('at 900x600 the serif name shows (design I has no tile) and the search box is not overlapped; the A-Z rail ends above the player bar', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 600 });
    await playFirst(page);
    // the frame's top left (back and the serif page title since ONE APP 1k; the logo on a tab root) does not run into the search box
    const name = page.locator('.topbar .top-left').first();
    await expect(name).toBeVisible();
    // (under 1100 px a page with a title has no search box in its top bar: the Search tab has it; so the title block must clear the account)
    const nb = (await name.boundingBox())!, sb = (await page.locator('.topbar .top-account').boundingBox())!;
    expect(nb.x + nb.width).toBeLessThanOrEqual(sb.x);
    const rail = page.locator('.az-rail');
    await expect(rail).toBeVisible();
    const rb = await rail.boundingBox(); const pb = await page.locator('.player').boundingBox();
    expect(rb!.y + rb!.height).toBeLessThanOrEqual(pb!.y);
  });

  test('the play button shows a buffering spinner right away while the song has no data yet', async ({ page }) => {
    await page.route('**/stream?p=*', async (route) => { await new Promise((r) => setTimeout(r, 3000)); await route.continue().catch(() => {}); });
    await playFirst(page);
    await expect(page.locator('html.buffering')).toHaveCount(1, { timeout: 2000 });
    // the ring keeps the button's outline while its light goes round: it never turns as a whole (4t9)
    const ring = await page.evaluate(async () => {
      const b = [...document.querySelectorAll('.play')].find((e) => e.getBoundingClientRect().width > 0)!; const seen: string[][] = [];
      for (let i = 0; i < 6; i++) { const c = getComputedStyle(b, '::after'); seen.push([c.transform, c.getPropertyValue('--buf-at')]); await new Promise((r) => setTimeout(r, 70)); }
      return { turns: seen.filter((s) => s[0] !== 'none').length, places: new Set(seen.map((s) => s[1])).size };
    });
    expect(ring.turns).toBe(0); expect(ring.places).toBeGreaterThan(2);
  });

  test('keyboard: Space plays/pauses, N skips, typing in a box is left alone', async ({ page }) => {
    await page.goto('/songs');
    await page.waitForTimeout(2000);
    await expect(async () => {
      // (the box drops down its quick answers as you type, 3 Dec; Enter opens all the results, where the Top result is)
      await page.locator('input[type="search"]').first().fill('Velvet');
      await page.locator('input[type="search"]').first().press('Enter');
      await expect(page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' })).toBeVisible({ timeout: 3000 });   // the search's Top result (25 Nov redesign)
    }).toPass({ timeout: 30_000 });
    await page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' }).getByRole('button', { name: /^Play/ }).first().click();
    // the Top result's Play opens the full-screen player (as the hero always did): closed, so the search box can be reached
    const close = page.getByRole('button', { name: 'Close Now Playing' });
    // (isVisible never waits: on a slow machine the player opened after it was asked for, or was still sliding away when the second look came, and that press
    // waited for a button that had gone; twice red at GitHub, 25 Dec)
    if (await close.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false)) { await close.click(); await expect(close).toBeHidden(); }
    const play = page.locator('.bar .play');
    await expect(page.locator('.player')).toBeVisible();
    await expect.poll(async () => (await page.locator('.player .seek span').first().innerText()), { timeout: 15_000 }).not.toBe('0:00');
    await expect(play).toHaveAttribute('aria-label', 'Pause');
    // focus off whatever has it (the search box, the song's row button), so Space reaches the page; not by clicking the page title: once the list has
    // scrolled, the sticky search bar is over it
    const blur = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await blur();
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-label', 'Play');
    await page.keyboard.press('Space');
    await expect(play).toHaveAttribute('aria-label', 'Pause');
    // typing a space into the search box does not toggle playback
    const box = page.locator('input[type="search"]').first();
    if (await close.isVisible().catch(() => false)) { await close.click(); await expect(close).toBeHidden(); }
    await box.click(); await page.keyboard.press('Space'); await page.keyboard.press('n');
    await expect(play).toHaveAttribute('aria-label', 'Pause');
    const before = await page.locator('.bar-text b').innerText();
    await blur();
    await page.keyboard.press('n');
    await expect(page.locator('.bar-text b')).not.toHaveText(before, { timeout: 10_000 });
  });
});

test('an unknown address when signed out still shows a FLACie page with a way home', async ({ page }) => {
  const res = await page.goto('/folders');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('.notfound a[href="/"]')).toBeVisible();
});

// nothing may be cut off sideways on any page, at the sizes people really use
const sizes: [number, number][] = [[1400, 900], [768, 1024], [375, 667], [320, 568]];
const sweep = ['/', '/explore', '/songs', '/albums', '/artists', '/genres', '/charts', '/favorites', '/playlists', '/search?q=aurora', '/devices', '/settings', '/account', '/dashboard', '/downloads', '/import', '/jam', '/headphones', '/artist/Aurora%20Vale'];
for (const [w, h] of sizes) {
  test(`no page overflows sideways at ${w}x${h}`, async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: w, height: h });
    const bad: string[] = [];
    for (const route of sweep) {
      await page.goto(route);
      await page.waitForTimeout(900);
      const wide = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
      let over = await wide();
      // the rows' moves (sliding in, growing as they are scrolled to) reach a few px past the edge, which the page clips: the layout is what counts, so without them
      if (over > 1) { await page.evaluate(() => document.documentElement.classList.add('pref-calm')); await page.waitForTimeout(500); over = await wide(); }
      if (over > 1) bad.push(`${route} +${over}px`);
    }
    expect(bad).toEqual([]);
  });
}