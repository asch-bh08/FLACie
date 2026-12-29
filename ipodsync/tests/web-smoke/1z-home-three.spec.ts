import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's top in three even columns (owner, 12 Dec, drawn over the mockup: "…"; "…"). No Carry on card in the corner (owner: "…"). A narrow window stacks them.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };

async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const pl = (id: string, n: string, from: number, k: number) => ({ id, n, m: Date.now(), jf: null, tracks: Array.from({ length: k }, (_, i) => song(from + i)) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [pl('tw1', 'Late Night Drive', 2, 8), pl('tw2', 'Gym Mix', 12, 6), pl('tw3', 'Sunday', 20, 5), pl('tw4', 'Throwbacks', 28, 7)], adminGuided: true, welcomed: true };
  const r = await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  expect(r.ok).toBeTruthy();
}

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

// text in the new parts cut with "…" (owner hates it) or running out of its box
const cuts = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const e of document.querySelectorAll('.home-tri *')) {
    const h = e as HTMLElement; if (!h.offsetParent) continue;
    if (getComputedStyle(h).textOverflow === 'ellipsis') out.push('ellipsis ' + h.className);
  }
  for (const e of document.querySelectorAll('.htri-tile :is(.htri-tile-kind, .htri-tile-title, .htri-tile-sub), .htri-dial :is(.htri-kind, .htri-title)')) {
    const h = e as HTMLElement; if (h.offsetParent && h.scrollWidth > h.clientWidth + 1) out.push('overflow ' + h.className + ' ' + h.textContent);
  }
  return out;
});

test('the half circle with the pick under it, a labelled grid beside them; tabs spin the dial; a tile fills the middle', async ({ page }) => {
  test.setTimeout(180_000);
  await seed();
  await page.setViewportSize({ width: 1600, height: 900 });
  await signIn(page);
  const tri = page.locator('.home-tri');
  await expect(tri).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.carry-on')).toHaveCount(0);
  const cols = tri.locator(':scope > .htri-col');
  await expect(cols).toHaveCount(3);
  await expect(tri.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  const boxes = await cols.evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
  const triBox = (await tri.boundingBox())!;
  console.log('COLS', JSON.stringify(boxes), 'TRI', JSON.stringify(triBox));
  // the random picks on the left, the half circle in the middle, the pick with its buttons and songs on the right, all from the same height (4a1, 22 Dec)
  expect(boxes[2].x + boxes[2].w).toBeLessThanOrEqual(boxes[0].x + 1); expect(boxes[0].x + boxes[0].w).toBeLessThanOrEqual(boxes[1].x + 1);
  expect(Math.max(...boxes.map((b) => b.y)) - Math.min(...boxes.map((b) => b.y))).toBeLessThan(24);
  // low enough that the rows of Home show under it
  expect(triBox.y + triBox.height).toBeLessThan(900 * 0.8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: 'test-results/home-three-1600.png' });

  // the grid: every tile says what it is, under its cover, never over the art; more than one kind
  const tiles = tri.locator('.htri-tile:visible');   // Home deals more than fit and hides the rest
  expect(await tri.locator('.htri-tile').count()).toBeGreaterThanOrEqual(9);
  const tileInfo = await tiles.evaluateAll((ts) => ts.map((t) => {
    // (4i0: in the last row, where what it is and whose do not fit on one line, whose it is stays: that line is measured then)
    const c = t.querySelector('.cover')!.getBoundingClientRect(), k = t.querySelector(t.hasAttribute('data-short') ? '.htri-tile-sub' : '.htri-tile-kind') as HTMLElement, n = t.querySelector('.htri-tile-title') as HTMLElement;
    return { kind: k?.textContent?.trim() ?? '', says: t.querySelector('.htri-tile-kind')!.textContent!.trim(), title: n?.textContent?.trim() ?? '', coverBottom: c.bottom, kindTop: k?.getBoundingClientRect().top ?? -1, titleTop: n?.getBoundingClientRect().top ?? -1 };
  }));
  console.log('TILES', JSON.stringify(tileInfo.map((t) => t.kind + ': ' + t.title)));
  for (const t of tileInfo) {
    expect(t.kind.length, `kind on ${t.title}`).toBeGreaterThan(0);
    expect(t.kindTop, `${t.title}: its label is under its cover`).toBeGreaterThanOrEqual(t.coverBottom - 1);
    expect(t.titleTop, `${t.title}: its name is under its cover`).toBeGreaterThanOrEqual(t.coverBottom - 1);
  }
  expect(new Set(await tri.locator('.htri-tile .htri-tile-kind').allTextContents()).size).toBeGreaterThanOrEqual(3);

  // the dial: Playlists first (the account has playlists), Quick picks on the other tab; switching spins the dial in
  const tabs = tri.locator('.htri-tabs [role=tab]');
  await expect(tabs).toHaveText(['Playlists', 'Quick picks', 'Radio']);
  const pTab = tabs.filter({ hasText: 'Playlists' }), qTab = tabs.filter({ hasText: 'Quick picks' });
  await expect(pTab).toHaveAttribute('aria-selected', 'true');
  const dial = tri.locator('.htri-dial .odial');
  await expect(dial.locator('.odial-item').first()).toBeAttached({ timeout: 20_000 });
  expect(await dial.locator('.odial-item:not(.pl)').count()).toBe(0);
  const before = await dial.locator('.odial-item').evaluateAll((xs) => xs.map((x) => x.getAttribute('aria-label')).join('|'));
  await qTab.click();
  await expect(qTab).toHaveAttribute('aria-selected', 'true');
  const spin = tri.locator('.htri-spin');
  expect(await spin.evaluate((e) => getComputedStyle(e).animationName)).not.toBe('none');
  await expect.poll(() => dial.locator('.odial-item').evaluateAll((xs) => xs.map((x) => x.getAttribute('aria-label')).join('|')), { timeout: 5000 }).not.toBe(before);
  expect(await dial.locator('.odial-item.pl').count()).toBe(0);
  // the middle shows the tab's pick after a switch
  await expect(tri.locator('.htri-dial .htri-kind')).toHaveText(/quick pick/i, { timeout: 5000 });
  // a sideways swipe on the tabs goes back to Playlists
  await page.waitForTimeout(1000);
  const tb = (await tri.locator('.htri-tabs').boundingBox())!;
  await page.mouse.move(tb.x + tb.width * 0.2, tb.y + tb.height / 2); await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(tb.x + tb.width * (0.2 + i * 0.07), tb.y + tb.height / 2); await page.waitForTimeout(15); }
  await page.mouse.up();
  await expect(pTab).toHaveAttribute('aria-selected', 'true', { timeout: 5000 });

  // a tile goes to the middle (it doesn't leave Home): its kind, its name, its songs as the usual rows
  const mid = tri.locator('.htri-mid');
  const midTitle = tri.locator('.htri-title');
  const now = (await midTitle.textContent())?.trim();
  const at = tileInfo.findIndex((t) => t.title !== now);
  await tiles.nth(at).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(midTitle).toHaveText(tileInfo[at].title, { timeout: 5000 });
  await expect(tri.locator('.htri-kind')).toHaveText(new RegExp(tileInfo[at].says, 'i'));
  await expect(tiles.nth(at)).toHaveAttribute('aria-pressed', 'true');
  await expect(tri.locator('.htri-dial .odial-play')).toBeVisible(); for (const word of ['Shuffle']) await expect(tri.locator('.htri-acts button:visible', { hasText: word })).toBeVisible();
  // an album, a playlist or a mix lists its songs (TrackList's rows)
  const listed = tileInfo.findIndex((t) => /album|playlist|mix|mood/i.test(t.kind));
  if (listed >= 0) { await tiles.nth(listed).click(); await expect(mid.locator('ol.tracks li.track').first()).toBeVisible({ timeout: 5000 }); }
  expect(await cuts(page)).toEqual([]);
  await page.screenshot({ path: 'test-results/home-three-1600-picked.png' });

  // Play from the middle starts it
  await tri.locator('.htri-dial .odial-play').click();
  await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
});

test('what is playing fills the middle until something is picked', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await signIn(page);
  const tri = page.locator('.home-tri');
  await expect(tri.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 30_000 });
  const tiles = tri.locator('.htri-tile:visible');   // Home deals more than fit and hides the rest
  const kinds = await tiles.locator('.htri-tile-kind').allTextContents();
  const song = kinds.findIndex((k) => /album|playlist|mix|mood/i.test(k));
  await tiles.nth(song >= 0 ? song : 0).click();
  await tri.locator('.htri-dial .odial-play').click();
  await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
  const close = page.getByRole('button', { name: 'Close Now Playing' });
  if (await close.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) { await close.click(); await page.waitForTimeout(1000); }
  // back to what's playing: the song, who sings it, and the queue under it
  await tri.locator('.htri-back-now:visible').click();
  await expect(tri.locator('.htri-dial .htri-kind')).toHaveText(/playing now|paused/i, { timeout: 5000 });
  await expect(tri.locator('.htri-mid .htri-queue li.track').first()).toBeVisible({ timeout: 5000 });
  await page.screenshot({ path: 'test-results/home-three-now.png' });
});

for (const w of [360, 390]) {
  test(`a ${w} px window stacks them: the dial, the pick, the grid; nothing runs off the side`, async ({ page }) => {
    test.setTimeout(120_000);
    await seed();
    await page.setViewportSize({ width: w, height: 844 });
    await signIn(page);
    const tri = page.locator('.home-tri');
    await expect(tri.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1000);
    const ys = await tri.locator(':scope > .htri-col').evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
    console.log('STACK', w, JSON.stringify(ys));
    expect(ys[0].bottom).toBeLessThanOrEqual(ys[1].top + 1);
    expect(ys[1].bottom).toBeLessThanOrEqual(ys[2].top + 1);
    for (const y of ys) { expect(y.left).toBeGreaterThanOrEqual(-1); expect(y.right).toBeLessThanOrEqual(w + 1); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(await cuts(page)).toEqual([]);
    await tri.locator('.htri-grid').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/home-three-${w}.png`, fullPage: true });
  });
}
