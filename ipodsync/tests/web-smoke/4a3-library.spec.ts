import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4a3 (23 Dec, the pick between two mockups): the Library shows covers where the music is. Liked songs leads as a box of its own covers, no row of boxes is half
// empty, the first playlist is as high as the two rows of smaller ones beside it; what is not music keeps an icon and words.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
async function seed(full: boolean, only?: string[]) {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i % items.length].Id}/stream?static=true`, t: items[i % items.length].Name, a: items[i % items.length].Artists?.[0] ?? items[i % items.length].AlbumArtist });
  let m = Date.now(); const names = only ?? ['Late Night Drive', 'Gym Mix', 'Sunday', 'Best of Aurora Vale 2', 'Songs For A Very Long Journey Through The Mountains At Night', 'Kitchen', 'Focus', 'Rain', 'Nothing Yet'];
  const playlists = full ? names.map((n, k) => ({ id: `li${k}`, n, m: m -= 1000, jf: null, tracks: n === 'Nothing Yet' ? [] : Array.from({ length: 9 + k * 3 }, (_, i) => song(k * 7 + i * 5)) })) : [];
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: full ? Array.from({ length: 24 }, (_, i) => ({ ...song(i * 7), w: Date.now() - i })) : [], playlists, adminGuided: true, welcomed: true };
  const r = await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  expect(r.ok).toBeTruthy();
}
async function open(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); if (new URL(page.url()).pathname === '/') await setupDone(page);
  await page.goto('/library'); await expect(page.locator('.lib-tile').first()).toBeVisible({ timeout: 20_000 });
}
const look = (page: Page) => page.evaluate(() => {
  const box = (e: Element) => e.getBoundingClientRect(), all = (s: string) => [...document.querySelectorAll(s)];
  // each row of boxes in a group ends where the group ends
  const holes = all('.lib-tiles').flatMap((g) => { const w = box(g), rows = new Map<number, number>(); for (const t of g.children) { const b = box(t); rows.set(Math.round(b.top), Math.max(rows.get(Math.round(b.top)) ?? 0, b.right)); } return [...rows.values()].filter((r) => w.right - r > 3).map((r) => `${g.getAttribute('aria-label') ?? g.className}: ${Math.round(w.right - r)}`); });
  const cut = all('.lib-tile b, .lib-tile small, .lib-cover .card-title').filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
  const liked = box(document.querySelector('.lib-liked')!), yours = box(document.querySelector('.lib-yours')!), lead = document.querySelector('.lib-covers.lead'), card = document.querySelector('.lib-lead')!;
  const small = lead ? [...lead.children].map((c) => box(c.querySelector('.lib-cover-pic')!)) : [];
  return { holes, cut, side: document.documentElement.scrollWidth - innerWidth, liked: Math.round(liked.height), beside: liked.right <= yours.left, level: Math.round(liked.bottom - yours.bottom),
    pics: all('.lib-pic').length, icons: all('.lib-tile .lib-glyph').length, big: lead ? Math.round(box(card).width) : 0, bigH: lead ? Math.round(box(card).height) : 0, small: small.map((b) => Math.round(b.width)), rows: new Set(small.map((b) => Math.round(b.top))).size,
    gap: lead ? Math.round(box(lead).right - Math.max(...[...lead.children].map((c) => box(c).right))) : 0, foot: lead && innerWidth >= 1280 ? Math.round(Math.max(...[...lead.children].map((c) => box(c).bottom)) - box(card).bottom) : 0,
    square: small.every((b) => Math.abs(b.width - b.height) < 2), ends: Math.round(box(document.querySelector('.lib-section')!).bottom - box(document.querySelector('.lib-top')!).top) };
});

test('4a3: covers where the music is, full rows, the first playlist big, at every size', async ({ page }) => {
  test.setTimeout(120_000); await seed(true); await page.setViewportSize({ width: 1440, height: 900 }); await open(page); await expect(page.locator('.lib-liked-covers')).toBeVisible({ timeout: 20_000 });   /* (the likes come a moment after the page on a busy machine) */ const bad: string[] = [];
  for (const [w, h] of [[1920, 1000], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); const a = await look(page), at = `${w}: `; console.log(at, JSON.stringify(a));
    await page.screenshot({ path: `test-results/shots/4a3-${w}.png`, fullPage: w < 800 });
    if (a.holes.length) bad.push(at + 'holes ' + a.holes); if (a.cut.length) bad.push(at + 'cut ' + a.cut); if (a.side > 0) bad.push(at + 'sideways ' + a.side);
    // the name of Liked songs is read on any cover: the dark shade lies over the covers, not under them
    if (!await page.evaluate(() => { const c = document.querySelector('.lib-liked-covers')!, z = getComputedStyle(c, '::after').zIndex; return z !== 'auto' && Number(z) > 0; })) bad.push(at + 'the shade is under the covers');
    if (a.pics !== 7) bad.push(at + a.pics + ' covers'); if (a.rows !== 2 || !a.square) bad.push(at + 'the small ones ' + a.rows); if (a.gap > 2) bad.push(at + `${a.gap} px empty beside the playlists`); if (Math.abs(a.foot) > 24) bad.push(at + `the big one ends ${a.foot} px from the small ones`);
    if (a.big < a.small[0] * 1.9 || a.big < a.bigH) bad.push(at + `the big one ${a.big}x${a.bigH}`);
    if (w >= 1280 ? !a.beside || Math.abs(a.level) > 1 || a.liked > (w > 1600 ? 215 : 190) : a.beside || a.liked > 150) bad.push(at + `Liked songs ${a.liked} high, ${a.level}`);
  }
  expect(bad.join('\n')).toBe('');
  // a name is never shaved at its foot: the big one's g and y went 2 px past their box; an everyday name of three lines lost its last one on a phone (24 Dec)
  for (const w of [1440, 390, 360, 320]) { await page.setViewportSize({ width: w, height: 900 }); expect(await page.evaluate(() => [...document.querySelectorAll('.lib-cover .card-title, .lib-lead-name, .lib-lead-sub')].filter((e) => e.scrollHeight > e.clientHeight + 1 && !/Very Long/.test(e.textContent!)).map((e) => `${e.textContent} ${e.scrollHeight - e.clientHeight}`))).toEqual([]); }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.lib-liked').click(); await expect(page).toHaveURL(/\/favorites$/); await page.goBack();
  await page.locator('main:not(.kept-page) .lib-lead-open').click({ position: { x: 20, y: 20 } }); await expect(page).toHaveURL(/\/playlist\/li/);
});

// 4n5 (29 Dec, pick A): the card's cover is the first song's, whole; Shuffle changes it and Play starts exactly the order shown
test('4n5: the first playlist plays what its card shows, in order and shuffled', async ({ page }) => {
  test.setTimeout(90_000); await seed(true); await page.setViewportSize({ width: 1680, height: 900 }); await open(page);
  const card = page.locator('main:not(.kept-page) .lib-lead'), sub = card.locator('.lib-lead-sub'), next = card.locator('.lib-lead-next b'), playing = () => page.evaluate(() => navigator.mediaSession.metadata?.title ?? '');
  await expect(card.locator('.lib-lead-cover .cover').first()).toBeVisible({ timeout: 20_000 }); await expect.poll(async () => { const c = await card.locator('.lib-lead-cover').boundingBox(); return c ? Math.abs(c.width - c.height) < 2 && c.width > 200 : null; }).toBe(true); await expect(next).toHaveCount(5);
  await card.getByRole('button', { name: /^Play Best/ }).click(); const first = (await sub.innerText()).replace('Starts with ', ''); await expect.poll(playing).toBe(first);
  await card.getByRole('button', { name: /^Pause Best/ }).click(); await expect(card.getByRole('button', { name: /^Play Best/ })).toBeVisible();
  const before = await next.allInnerTexts(); await card.getByRole('button', { name: /^Shuffle/ }).click(); await expect(card.getByRole('button', { name: /^Shuffle/ })).toHaveAttribute('aria-pressed', 'true'); await expect.poll(() => next.allInnerTexts()).not.toEqual(before);
  const second = await next.first().innerText(); await next.first().click(); await expect.poll(playing).toBe(second);
});

// 31 Dec: a playlist that holds a song twice, both among the next ones on the card: Shuffle broke the page off, and again at every load, since the order is kept with the account
test('4n5: Shuffle on a playlist with the same songs in it twice', async ({ page }) => {
  await seed(true, ['Twice']); const r = await (await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { headers: AUTH })).json(), prof = JSON.parse(r.CustomPrefs['ipodplayer.profile']);
  prof.playlists[0].tracks = [0, 1, 0, 1, 0, 1, 0].map((i) => prof.playlists[0].tracks[i]);
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(prof) }, Client: 'ipodplayer' }) });
  const broke: string[] = []; page.on('console', (m) => { if (/unhandled exception/.test(m.text())) broke.push(m.text().slice(0, 120)); });
  await page.setViewportSize({ width: 1680, height: 900 }); await open(page); const card = page.locator('main:not(.kept-page) .lib-lead'), mix = card.getByRole('button', { name: /^Shuffle/ });
  await expect(card.locator('.lib-lead-next b')).toHaveCount(5, { timeout: 20_000 });
  for (const on of ['true', 'false', 'true']) { await mix.click(); await expect(mix).toHaveAttribute('aria-pressed', on); }
  await expect(card.locator('.lib-lead-next b')).toHaveCount(5); expect(broke).toEqual([]);
});

test('4a3: an account with nothing yet: words and icons, no empty covers', async ({ page }) => {
  await seed(false); await page.setViewportSize({ width: 1440, height: 900 }); await open(page);
  await expect(page.locator('.lib-liked')).toContainText('Give a song a heart'); await expect(page.locator('.lib-liked .cover')).toHaveCount(0); await page.waitForTimeout(900);   // (the boxes have risen into place)
  const a = await look(page); expect([a.holes, a.cut, a.side]).toEqual([[], [], 0]);
  await page.screenshot({ path: 'test-results/shots/4a3-empty.png' });
});

// 24 Dec: an everyday name lost its last line on a phone when the account had only a few playlists (another spec's playlist showed it now and then)
for (const n of [1, 2, 3, 4]) test(`4a3: with ${n} playlists every name is whole, a phone and a PC`, async ({ page }) => {
  await seed(true, Array.from({ length: n }, (_, i) => `Best of Aurora Vale ${i + 2}`)); await page.setViewportSize({ width: 360, height: 780 }); await open(page); await expect(page.locator('.lib-lead')).toBeVisible({ timeout: 20_000 }); 
  // (the test before this one can still save its own playlists a moment after this one's were put there: then once more)
  await expect(async () => { if (await page.locator('.lib-cover').count() !== n - 1) { await seed(true, Array.from({ length: n }, (_, i) => `Best of Aurora Vale ${i + 2}`)); await page.reload(); } await expect(page.locator('.lib-cover')).toHaveCount(n - 1, { timeout: 6_000 }); }).toPass({ timeout: 40_000 });
  const bad: string[] = [];
  for (const w of [1440, 820, 390, 360, 320]) { await page.setViewportSize({ width: w, height: 780 }); await page.waitForTimeout(500); bad.push(...await page.evaluate((w) => [...document.querySelectorAll<HTMLElement>('.lib-cover .card-title, .lib-lead-name, .lib-lead-sub')].filter((e) => e.scrollHeight > e.clientHeight + 1).map((e) => `${w}: ${e.textContent} ${e.clientWidth} wide, ${e.scrollHeight} of ${e.clientHeight}, ${getComputedStyle(e).fontSize}/${getComputedStyle(e).lineHeight}`), w)); }
  expect(bad).toEqual([]);
});
