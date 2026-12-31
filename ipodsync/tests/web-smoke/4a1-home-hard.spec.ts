import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4a1 / 3z7 (23 Dec): the hard cases of Home's top: words stay readable on the palest and the darkest cover, in both themes; very long names keep
// inside their column; covers that never come, or come late, leave no hole and hold nothing up.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const LONG = 'The Extraordinarily Long Playlist Of Everything We Ever Danced To In The Kitchen Between Midnight And Morning, Part Two (Remastered, Extended)';
const WORD = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichenverordnung';
async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=60`, { headers: AUTH })).json()).Items as any[];
  const songs = (long: boolean) => Array.from({ length: 14 }, (_, i) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: long ? `${i} ${LONG}` : items[i].Name, a: long ? WORD : items[i].AlbumArtist }));
  const playlists = [{ id: 'lg1', n: LONG, m: Date.now(), jf: null, tracks: songs(true) }, { id: 'lg2', n: WORD, m: Date.now(), jf: null, tracks: songs(true) }, { id: 'lg3', n: 'Gym', m: Date.now(), jf: null, tracks: songs(false) }];
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists, adminGuided: true, welcomed: true };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}
async function open(page: Page) {
  await seed(); await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/'); await setupDone(page);
  await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 });
}
const WORDS = '.htri-title, .htri-sel-text small, .htri-kind, .htri-list-head, .htri-all, .htri-tabs button:not(:disabled), .htri-grid-head h2, .htri-grid-head button, .htri-tile-title, .htri-tile-line, .htri-mid .track-title, .htri-mid .track-sub';
/** What each piece of text stands on, as painted: a picture of the page without its words, and the worst contrast of each. */
async function contrast(page: Page) {
  const read = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => (e as HTMLElement).offsetParent && e.getBoundingClientRect().bottom < innerHeight - 90).map((e) => {
    const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = getComputedStyle(e).color; c.fillRect(0, 0, 1, 1); const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), s = getComputedStyle(e);
    return { what: String(e.className || e.tagName) + ' ' + (e.textContent ?? '').trim().slice(0, 14), big: parseFloat(s.fontSize) >= 24, rgb: [...c.getImageData(0, 0, 1, 1).data].slice(0, 3), x: r.x, y: r.y, w: r.width, h: r.height };
  }).filter((t) => t.w > 2 && t.x >= 0), WORDS);
  let texts = await read(), png = '';
  // the picture and the places of the words belong together: a list that comes in between (the station's strip, a second row) pushes the words down, and
  // their old places then lie on a cover (white on white, 1.1: 26 Dec). So the places are read again after the picture, and both again if they moved
  const places = (l: typeof texts) => JSON.stringify(l.map((t) => [t.what, Math.round(t.x), Math.round(t.y)]));
  await expect.poll(async () => {
    texts = await read();
    const hide = await page.addStyleTag({ content: '.home-hero *{color:transparent!important;transition:none!important}' });
    png = (await page.screenshot({ animations: 'disabled', scale: 'css' })).toString('base64');
    await hide.evaluate((e) => (e as HTMLElement).remove());
    return places(await read()) === places(texts);
  }, { timeout: 20_000, message: 'the words of Home stand still' }).toBe(true);
  return page.evaluate(async ([texts, png]) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0);
    const lum = (r: number, gr: number, b: number) => [r, gr, b].map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, k) => s + v * [.2126, .7152, .0722][k], 0);
    return (texts as any[]).map((t) => {
      const d = g.getImageData(Math.max(0, t.x), Math.max(0, t.y), Math.max(1, Math.min(t.w, 300)), Math.max(1, t.h)).data, me = lum(t.rgb[0], t.rgb[1], t.rgb[2]), all: number[] = [];
      for (let k = 0; k < d.length; k += 16) { const l = lum(d[k], d[k + 1], d[k + 2]); all.push((Math.max(l, me) + .05) / (Math.min(l, me) + .05)); }
      return { what: t.what, big: t.big, ratio: +all.sort((a, b) => a - b)[Math.floor(all.length * .05)].toFixed(2) };
    });
  }, [texts, png] as const);
}

for (const [size, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]] as const)
  test(`words on Home stay readable on a white, a black and a loud cover, ${size}`, async ({ page }) => {
    test.setTimeout(120_000);
    let fill = '#fff'; await page.route('**/art/**', (r) => r.fulfill({ contentType: 'image/svg+xml', headers: { 'cache-control': 'no-store' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${fill}"/></svg>` }));
    await page.setViewportSize({ width, height }); await open(page); const bad: string[] = [];
    for (const f of ['#fff', '#000', '#ffd400']) {
      fill = f; await page.reload(); await expect(page.locator('.home-cover .cover.in img').last()).toBeVisible({ timeout: 20_000 });
      for (const theme of ['dark', 'light']) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(1700);
        const all = await contrast(page); expect(all.length).toBeGreaterThan(5);
        await page.screenshot({ path: `test-results/shots/4a1-hard-${size}-${theme}-${f.slice(1)}.png` });
        for (const t of all) if (t.ratio < (t.big ? 3 : 4.5)) bad.push(`${theme} on ${f}: ${t.what} ${t.ratio}`);
      }
    }
    expect(bad.join('\n')).toBe('');
  });

test('very long names keep inside their column, every size', async ({ page }) => {
  test.setTimeout(120_000); await page.setViewportSize({ width: 1440, height: 900 }); await open(page); const bad: string[] = [];
  for (const name of [LONG, WORD]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator(`.htri-dial .odial-item[aria-label*="${name.slice(0, 20)}"], .htri-dial .odial-item[title*="${name.slice(0, 20)}"]`).first().click();
    await expect(page.locator('.htri-title')).toContainText(name.slice(0, 20), { timeout: 10_000 });
    for (const [w, h] of [[2560, 1200], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [840, 900], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600);
      const m = await page.evaluate(() => {
        for (const x of document.getAnimations()) if (x.effect?.getComputedTiming().iterations !== Infinity) try { x.finish(); } catch { }   // (its places, not where it rises from: on a busy PC the first size was read 13 px into that, 24 Dec)
        const b = (e: Element) => e.getBoundingClientRect(), mid = b(document.querySelector('.htri-mid')!), rows = [...document.querySelectorAll('.htri-mid li.track')].filter((e) => (e as HTMLElement).offsetParent);
        const last = rows.length ? b(rows.at(-1)!).bottom : 0, block = document.querySelector('.home-tri')!, tri = b(getComputedStyle(block).display === 'contents' ? block.parentElement! : block) /* (a short phone's block has no box of its own, so the radio strip can stand inside it: its bottom read 0, 25 Dec) */, next = document.querySelector('.home-hero ~ .shelf');
        return { side: document.documentElement.scrollWidth - innerWidth, title: b(document.querySelector('.htri-title')!).right - mid.right /* (4y8: over its songs) */, rows: rows.length, over: last - (next ? b(next).top : 1e9), foot: last - tri.bottom };
      });
      if (m.side > 1 || m.title > 1 || m.rows < 1 || m.over > 0 || Math.round(m.foot) > 20)   /* (4i0: the last song's words end on the line, its row hangs under it) */ bad.push(`${name.slice(0, 5)} ${w}: ${JSON.stringify(m)}`);
      if (w === 1280 || w === 1440 || w === 320) await page.screenshot({ path: `test-results/shots/4a1-long-${name.slice(0, 5).trim()}-${w}.png` });
    }
  }
  expect(bad.join('\n')).toBe('');
});

for (const how of ['fail', 'late'] as const)
  test(`covers that ${how}: Home is there and works`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.route('**/art/**', async (r) => { if (how === 'late') { await new Promise((ok) => setTimeout(ok, 6000)); return r.continue().catch(() => { }); } return r.fulfill({ status: 500 }); });
    await page.setViewportSize({ width: 1440, height: 900 }); await open(page);
    await expect(page.locator('.htri-mid li.track:visible').first()).toBeVisible();
    const h = await page.locator('.home-tri').evaluate((e) => e.getBoundingClientRect().height);
    if (how === 'fail') { await page.waitForTimeout(1500); expect(await page.locator('.home-cover img').evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).complete && !(i as HTMLImageElement).naturalWidth && getComputedStyle(i).visibility !== 'hidden' && getComputedStyle(i).display !== 'none' && +getComputedStyle(i).opacity > 0).length)).toBe(0); }
    await page.locator('.htri-tile:visible').nth(1).click(); await expect(page.locator('.htri-tile:visible').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: `test-results/shots/4a1-covers-${how}.png` });
    if (how === 'late') { await page.waitForTimeout(7000); expect(Math.abs(await page.locator('.home-tri').evaluate((e) => e.getBoundingClientRect().height) - h)).toBeLessThan(3); }
  });

test('a song is dealt once, never as a quick pick and a random song at the same time; the half circle stands in the middle of its column', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 950 }); await open(page); await expect(page.locator('.htri-tile:visible').first()).toBeVisible();
  for (let i = 0; i < 12; i++) {
    const songs = await page.locator('.htri-tile[data-warm]').evaluateAll((l) => l.map((e) => e.getAttribute('data-warm')).filter(Boolean));
    expect(songs.length).toBeGreaterThan(1); expect(new Set(songs).size, songs.join(' ')).toBe(songs.length);
    const was = await page.locator('.htri-tiles').innerText(); await page.getByRole('button', { name: 'New picks' }).click(); await expect.poll(() => page.locator('.htri-tiles').innerText()).not.toBe(was);
  }
  const room = await page.evaluate(() => { const b = (s: string) => document.querySelector(s)!.getBoundingClientRect(); return { over: b('.odial-stage').top - b('.htri-tabs').bottom, under: b('.htri-acts').top - b('.odial-stage').bottom };   // (4i0: its buttons stand on the columns' last line, it is in the middle of what is left)
    });
  expect(room.over).toBeGreaterThanOrEqual(0); expect(room.under).toBeGreaterThanOrEqual(-1); expect(Math.abs(room.over - room.under), JSON.stringify(room)).toBeLessThan(24);
});

test('a random pick: one click shows it and plays nothing, a double click plays it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await open(page);
  // the picks are random: four without a song (playlists, artists, stations) are dealt again (23 Dec, as in 3z7-home-cover)
  for (let i = 0; i < 12 && !await page.locator('.htri-tile[data-warm]:visible').count(); i++) { await page.getByRole('button', { name: 'New picks' }).click(); await page.waitForTimeout(500); }
  const tile = page.locator('.htri-tile[data-warm]:visible').first(), name = (await tile.locator('.htri-tile-title').innerText()).trim();
  await tile.click(); await expect(page.locator('.htri-title')).toHaveText(name); await page.waitForTimeout(1200);
  await expect(page.locator('.player')).toHaveCount(0);
  await tile.dblclick(); // (asked of the player itself: the browser's playbackState stays "none", and its sound is not an element of the page. The test songs last 3 s, so name and sound at once)
  await expect.poll(() => page.evaluate(() => (window as any).flacie.playing() && navigator.mediaSession.metadata?.title), { timeout: 20_000, intervals: [100] }).toBe(name);
});

test('whatever is dealt, the random picks end level with the block, on a small laptop too', async ({ page }) => {
  test.setTimeout(120_000); await page.setViewportSize({ width: 1440, height: 900 }); await open(page); const bad: string[] = [], low: string[] = [];   // (low: about one deal in thirty is a row of words too tall at 1280x720, before and after 31 Dec; its repair is on the list, more than that is a new fault)
  for (const [w, h] of [[1366, 768], [1280, 720], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    for (let i = 0; i < 6; i++) {
      await page.getByRole('button', { name: 'New picks' }).click(); await page.waitForTimeout(700); await page.evaluate(() => { for (const x of document.querySelector('.htri-tiles')!.getAnimations({ subtree: true })) try { x.finish(); } catch { } });   // (measured as they stand, not as they grow in)
      const m = await page.evaluate(() => { const b = (e: Element) => e.getBoundingClientRect().bottom, t = [...document.querySelectorAll('.htri-tile')].filter((e) => (e as HTMLElement).offsetParent); return { hole: Math.round(b(document.querySelector('.home-tri')!) - Math.max(...t.map(b))), n: t.length, below: Math.round((document.querySelector('.player') ? document.querySelector('.player')!.getBoundingClientRect().top : innerHeight) - document.querySelector('.home-hero ~ .shelf')!.getBoundingClientRect().top) }; });
      if (Math.abs(m.hole) > 8) bad.push(`${w}: ${JSON.stringify(m)}`); else if (m.below < 48 /* the next row's heading is seen; 60 before a third row of picks took the place of two rows 84 px apart (4m6) */) low.push(`${w}: ${JSON.stringify(m)}`);
    }
  }
  expect(low.length, low.join(' ')).toBeLessThanOrEqual(3);
  expect(bad.join('\n')).toBe('');
});

// 23 Dec: now and then a deal left three covers over a hole of 53 px: the one with the long name stood in the row under them, and a shown one was taken away
test('one very long name among the random picks, wherever it stands, leaves no hole under them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await open(page); const bad: string[] = [];
  for (const [w, h] of [[1366, 768], [1280, 720], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
    bad.push(...await page.evaluate(async (w) => {
      const out: string[] = [], tiles = [...document.querySelectorAll('.htri-tile')], names = tiles.map((t) => t.querySelector('.htri-tile-title')!), b = (e: Element) => e.getBoundingClientRect().bottom;
      for (let k = 0; k < tiles.length; k++) {
        names.forEach((n, i) => { n.textContent = i === k ? 'Everything Now (Continued) and the whole of the evening after it, live from the old theatre by the river' : `Pick ${i + 1}`; });
        (window as any).flacie.homeLevel(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const x of document.querySelector('.htri-tiles')!.getAnimations({ subtree: true })) try { x.finish(); } catch { }
        const t = tiles.filter((e) => (e as HTMLElement).offsetParent), hole = Math.round(b(document.querySelector('.home-tri')!) - Math.max(...t.map(b)));
        if (Math.abs(hole) > 8) out.push(`${w}, the long name at ${k + 1} of ${tiles.length}: a hole of ${hole}, ${t.length} shown`);
      }
      return out;
    }, w));
  }
  expect(bad.join('\n')).toBe('');
});

// 23 Dec: Home's page scrolled through the half see-through bar at the foot, its words over the bar's own
test('on a phone the bar at the foot hides what scrolls under it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  for (const [w, h] of [[390, 844], [320, 568], [800, 1100]]) {
    await page.setViewportSize({ width: w, height: h });
    const see = await page.locator('.rail').evaluate((e) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[3] / 255; });
    expect(see, `${w} wide`).toBeGreaterThan(.92);
  }
});
