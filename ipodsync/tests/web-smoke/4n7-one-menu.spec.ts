import { test, expect, type Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { menuUp } from './menu-up';

// 4n7, 4n6, 4m9 (26 Dec): every ⋯ menu, opened one after the other on every page that has them. Never two open, not even for a moment; nothing is drawn over an
// open menu; it is solid, in the one ground menus have, and its words can be read on it; no head, no ring for the mouse, a clear one for the keyboard; and a
// song's menu is the same behind its row and in Now Playing. All of it by what is on the screen (elementsFromPoint, the colours drawn), not by the code.
test.use({ actionTimeout: 15_000 });
const SIZES = [['phone', 390, 844], ['PC', 1440, 900]] as const;
const OPEN = '[role="menu"]:not(.m-ghost)';

/** Every picture the browser draws: how many menus stand open in it. */
const watch = (page: Page) => page.evaluate((sel) => {
  const w = window as any; w.__most = 0; if (w.__watching) return; w.__watching = true;
  const look = () => { const n = [...document.querySelectorAll(sel)].filter((m) => m.getClientRects().length && !m.parentElement!.closest(sel)).length; w.__most = Math.max(w.__most, n); requestAnimationFrame(look); }; look();
}, OPEN);
const most = (page: Page) => page.evaluate(() => { const w = window as any, n = w.__most; w.__most = 0; return n as number; });

/** What is wrong with the open menu as it is drawn: something over it, a ground that lets the page through, words that can't be read. */
const faults = (page: Page) => page.evaluate((sel) => {
  type C = [number, number, number, number];
  const rgba = (c: string): C => { const n = (c.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number); const k = c.startsWith('color(') ? 255 : 1; return [n[0] * k, n[1] * k, n[2] * k, n[3] ?? 1]; };
  const over = (a: C, b: C): C => { const t = a[3] + b[3] * (1 - a[3]); return t ? [0, 1, 2].map((i) => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / t).concat(t) as C : [0, 0, 0, 0]; };
  const light = (c: C) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a: C, b: C) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const out: string[] = [], menu = document.querySelector<HTMLElement>(sel); if (!menu) return ['no menu is open'];
  const parts = menu.matches('.song-sheet') && innerWidth > 760 ? [...menu.querySelectorAll<HTMLElement>('.sm-p')].filter((p) => p.offsetParent) : [menu];
  for (const p of parts) {
    const r = p.getBoundingClientRect(), id = p.className;
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${id}: off the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 14; j++) {
      const x = r.left + 14 + (r.width - 28) * i / 7, y = r.top + 14 + (r.height - 28) * j / 13, top = document.elementsFromPoint(x, y).find((e) => getComputedStyle(e).visibility !== 'hidden');
      if (top && !menu.contains(top)) { out.push(`${id}: ${top.tagName}.${(top as HTMLElement).className} lies over it at ${Math.round(x)},${Math.round(y)}`); i = 8; break; }
    }
    for (let e: HTMLElement | null = p; e; e = e.parentElement) if (parseFloat(getComputedStyle(e).opacity) < 0.99) out.push(`${id}: see-through, ${e.className || e.tagName} is at ${getComputedStyle(e).opacity}`);
    const ground = rgba(getComputedStyle(p).backgroundColor); if (ground[3] < 0.99) { out.push(`${id}: its ground lets the page through (${getComputedStyle(p).backgroundColor})`); continue; }
    const words = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const el = words.currentNode.parentElement!, text = words.currentNode.textContent!.trim(); if (!text || !el.getClientRects().length || el.closest(':disabled, [aria-hidden="true"], input')) continue;
      let bg: C = [0, 0, 0, 0], dim = 1; for (let e: HTMLElement | null = el; e; e = e.parentElement) { bg = over(bg, rgba(getComputedStyle(e).backgroundColor)); if (e !== p) dim *= parseFloat(getComputedStyle(e).opacity); if (e === p) break; }
      const c = rgba(getComputedStyle(el).color), n = contrast(over([c[0], c[1], c[2], c[3] * dim], bg), bg); if (n < 4.5) out.push(`${id}: "${text.slice(0, 30)}" at ${n.toFixed(1)} on its ground`);
    }
  }
  if (menu.querySelector('.nps-head, .pb-for') || menu.querySelector('.sm-root img, .sm-root .cover')) out.push('it has a head');
  if (!(menu.getAttribute('aria-label') ?? '').trim()) out.push('it has no name for a screen reader');
  return [...new Set(out)];
}, OPEN);

/** The ring somebody sees: round a button in the menu, or round the row the menu was opened from. */
const ring = (page: Page) => page.evaluate((sel) => {
  const seen = (e: Element) => { const s = getComputedStyle(e); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0; };
  const menu = document.querySelector(sel)!, row = menu.closest('.track, .opair-row-wrap');
  return [...menu.querySelectorAll('button, a'), menu, ...(row ? [row] : [])].filter((e) => seen(e) || e === row && /inset/.test(getComputedStyle(e).boxShadow)).map((e) => (e as HTMLElement).className);
}, OPEN);

/** The menu buttons in sight, one of each kind and two song rows. */
async function buttons(page: Page, root: string) {
  return page.evaluate((root) => {
    document.querySelectorAll('[data-m]').forEach((e) => e.removeAttribute('data-m'));
    const all = [...document.querySelectorAll<HTMLElement>(`${root} button[aria-haspopup="menu"]`)].filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && !(b as HTMLButtonElement).disabled && getComputedStyle(b).visibility !== 'hidden'; });
    const seen = new Map<string, number>(), out: string[] = [];
    for (const b of all) {
      const kind = b.closest('.track') ? 'song' : b.closest('.pb-more') ? 'page' : b.closest('.np-more') ? 'player' : b.closest('.opair-row-wrap') ? 'dial' : b.className;
      const n = seen.get(kind) ?? 0; if (n >= (kind === 'song' ? 2 : 1)) continue; seen.set(kind, n + 1);
      b.dataset.m = `${kind}${n || ''}`.replace(/[^\w-]+/g, '_'); out.push(b.dataset.m);
    }
    return out;
  }, root);
}
/** Presses it as a person can: with the mouse where it can be got at, else (an open menu or its layer lies on it) with the keyboard. */
async function press(page: Page, m: string) {
  const b = page.locator(`[data-m="${m}"]`);
  const at = await b.evaluate((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return top && (e === top || e.contains(top)) ? { x, y } : null; });
  if (at) await page.mouse.click(at.x, at.y); else { await b.focus(); await page.keyboard.press('Enter'); }
  return !!at;
}
async function pairs(page: Page, where: string, root = 'body') {
  const all = await buttons(page, root); expect(all.length, `${where}: menus to open`).toBeGreaterThan(0);
  await watch(page); const wrong: string[] = [];
  for (const a of all) for (const b of all) {
    if (a === b && all.length > 1) continue;
    await press(page, a); await expect(page.locator(`[data-m="${a}"]`), `${where}: ${a} opens`).toHaveAttribute('aria-expanded', 'true'); await menuUp(page);
    const mouse = await page.evaluate(() => document.documentElement.dataset.by === 'pointer');
    for (const f of await faults(page)) wrong.push(`${where}, ${a}: ${f}`);
    if (mouse) for (const f of await ring(page)) wrong.push(`${where}, ${a}: a ring for the mouse round ${f}`);
    if (a !== b) {
      await press(page, b); const B = page.locator(`[data-m="${b}"]`);
      await expect(B, `${where}: ${b} opens after ${a}`).toHaveAttribute('aria-expanded', 'true'); await expect(page.locator(`[data-m="${a}"]`)).toHaveAttribute('aria-expanded', 'false'); await menuUp(page);
      for (const f of await faults(page)) wrong.push(`${where}, ${b} after ${a}: ${f}`);
    }
    const n = await most(page); if (n > 1) wrong.push(`${where}, ${a} then ${b}: ${n} menus at once`);
    await page.keyboard.press('Escape'); await expect(page.locator(OPEN), `${where}: ${b} closes`).toHaveCount(0); await most(page);
  }
  expect([...new Set(wrong)], where).toEqual([]);
  return all;
}
const live = async (page: Page, url: string) => { await page.goto(url); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.waitForTimeout(900); };

for (const [name, w, h] of SIZES) {
  test(`one menu at a time, on top, solid and readable: playlist, album, artist, liked songs (${name})`, async ({ page }, info) => {
    test.setTimeout(240_000); await page.setViewportSize({ width: w, height: h }); await signIn(page);
    const name = `Pairs ${w}${'ab'[info.retry] ?? 'c'}`;   // (a second try meets the first one's list)
    await live(page, '/playlists'); await page.getByLabel('New playlist name').fill(name); await page.getByRole('button', { name: 'Create' }).click(); await page.waitForURL(/\/playlist\//); const list = page.url();
    await live(page, '/songs');
    for (const i of [0, 1, 2]) { await page.locator('.track button[aria-label^="More for"]').nth(i).click(); await menuUp(page); await page.getByRole('menuitem', { name: 'Add to playlist' }).click(); await page.getByRole('menuitem', { name: `Add to ${name}` }).click(); await expect(page.locator(OPEN)).toHaveCount(0); }
    await live(page, list); expect(await pairs(page, 'playlist')).toEqual(expect.arrayContaining(['song', 'song1', 'page']));
    await live(page, '/artist/Hires%20Lab'); await pairs(page, 'artist');
    await page.getByRole('link', { name: /Lab Album/ }).first().click(); await page.locator('.tracks .track-title').first().waitFor(); await page.waitForTimeout(900); expect(await pairs(page, 'album')).toEqual(expect.arrayContaining(['song', 'page']));
    await live(page, '/favorites'); await pairs(page, 'liked songs');
  });

  test(`one menu at a time, on top, solid and readable: songs, search, home, Now Playing (${name})`, async ({ page }) => {
    test.setTimeout(240_000); await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await live(page, '/songs'); await pairs(page, 'songs');
    await live(page, '/search?q=lab'); await page.waitForTimeout(1500); await pairs(page, 'search');
    await live(page, '/'); await page.waitForTimeout(1500); await pairs(page, 'home');
    await live(page, '/songs'); await page.locator('.track button.track-main').first().click(); await page.locator('.player button[aria-label^="Pause"], .top-chip').first().waitFor(); await pairs(page, 'songs with a song playing');
    await page.locator('.player .bar-song:visible, .top-chip:visible').first().click(); await page.locator('.np.ls .ls-more-btn:visible').first().waitFor(); await page.waitForTimeout(1200); await pairs(page, 'Now Playing', '.np.ls');
  });

  test(`a song's menu is the same behind its row and in Now Playing (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    // (the mock's songs last 3 s: looped, or on a busy machine the next one was playing by the time Now Playing's menu was open)
    await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.song-sheet:not(.m-ghost) .sm-root [role="menuitem"]:not(.sm-place)')].map((e) => { const s = getComputedStyle(e), p = getComputedStyle(e.closest('.sm-p')!), g = getComputedStyle(e.closest('.song-sheet')!); return [e.getAttribute('aria-label') ?? '', (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), s.color, s.backgroundColor, s.fontSize, p.backgroundColor, g.backgroundColor].join(' | '); }));
    await live(page, '/songs'); const row = page.locator('.track').first();
    await row.locator('button[aria-label^="More for"]').click(); await menuUp(page); await page.locator('.song-sheet[data-accent="cover"]').waitFor(); const there = await rows(); expect(there.length).toBeGreaterThan(5);
    await page.keyboard.press('Escape'); await expect(page.locator(OPEN)).toHaveCount(0);
    const title = (await row.locator('.track-title').innerText()).trim(); await row.locator('button.track-main').click(); await expect(page.locator('.player .bar-song:visible, .top-chip:visible').first()).toContainText(title); await page.locator('.player .bar-song:visible, .top-chip:visible').first().click(); const more = page.locator('.np.ls .ls-more-btn:visible').first(); await more.waitFor(); await page.waitForTimeout(1200);
    await more.click(); await menuUp(page); await page.locator('.np-more .song-sheet[data-accent="cover"]').waitFor(); await page.mouse.move(2, 2); await page.waitForTimeout(300);
    expect(await rows()).toEqual(there);
    // only what belongs to the player is added, and it is all there
    await page.locator('.sm-place').click(); await menuUp(page); for (const word of ['Speed', 'Sleep timer', 'Sound', 'Equaliser', 'Settings', 'Car mode']) await expect(page.locator('.np-rows').getByRole('menuitem', { name: word })).toHaveCount(1);
    expect(await faults(page)).toEqual([]);
  });
}

test('the keyboard keeps a clear mark, the mouse gets none', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await live(page, '/songs');
  const more = page.locator('.track button[aria-label^="More for"]').first();
  await more.click(); await menuUp(page); await page.locator('.sm-last').click(); await page.locator('.sm-more').waitFor(); await menuUp(page); expect(await ring(page), 'opened with the mouse').toEqual([]);
  await page.keyboard.press('Tab'); expect((await ring(page)).length, 'Tab: the button it stands on is marked').toBe(1);
  await page.keyboard.press('Escape'); await expect(page.locator(OPEN)).toHaveCount(0);
  await more.focus(); await page.keyboard.press('Enter'); await menuUp(page); await page.keyboard.press('Tab'); expect((await ring(page)).length, 'opened with the keyboard').toBe(1);
});
