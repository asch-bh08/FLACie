import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3t3 (24 Dec): the text sizes as they are drawn, not as the stylesheets say: what a page inherits, what the browser gives a button by itself, and the pages with
// nothing on them. A name, a button or a value is 15, a note 13, a label 11; bigger is a title. And a button that can't be used is faint the same way everywhere.
const PAGES = ['/songs', '/albums', '/artists', '/genres', '/playlists', '/favorites', '/recent', '/radio', '/jam', '/devices', '/settings', '/account', '/downloads', '/search', '/search?q=lab',
  '/search?q=zzzznothing', '/artist/Nobody%20At%20All', '/album/not-there', '/playlist/not-there', '/artist/Hires%20Lab'];
// (typed text is 16: under that a phone zooms the page in; Home, sign-in and Retro keep their own; the letters of the A to Z rail and a name
// lettered on a radio cover are drawn to fit their picture)
const odd = (page: Page) => page.evaluate(() => {
  const out = new Map<string, string>(), name = (e: Element) => `${e.tagName.toLowerCase()}${[...e.classList].slice(0, 2).map((c) => '.' + c).join('')}`;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!; if (!n.textContent!.trim() || e.closest('input, textarea, select, option, script, style, svg, noscript, .ipod-area, .az-rail, .radio-cover-name') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const s = parseFloat(getComputedStyle(e).fontSize); if (s >= 18 || [11, 13, 15].some((x) => Math.abs(x - s) < .05)) continue;
    const k = `${name(e.parentElement!)} > ${name(e)} ${s}px`; if (!out.has(k)) out.set(k, n.textContent!.trim().slice(0, 30));
  }
  const dim = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--k-disabled'));
  for (const b of document.querySelectorAll<HTMLButtonElement>('button:disabled')) {
    if (!b.checkVisibility()) continue; const o = parseFloat(getComputedStyle(b).opacity); if (![dim, .7, 1].some((x) => Math.abs(x - o) < .02)) out.set(`${name(b)} faint ${o}`, b.textContent!.trim().slice(0, 30));
  }
  return [...out].map(([k, t]) => `${k} "${t}"`);
});

for (const [size, w, h] of [['small phone', 320, 568], ['wide window', 1440, 900]] as const)
  test(`every text drawn is one of the shared sizes (${size})`, async ({ page }) => {
    test.setTimeout(150_000); await page.setViewportSize({ width: w, height: h }); await signIn(page); const bad = new Map<string, string>();
    for (const p of PAGES) { await page.goto(p); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.waitForTimeout(900); for (const l of await odd(page)) if (!bad.has(l)) bad.set(l, p); }
    expect([...bad].map(([l, p]) => `${p}: ${l}`).join('\n')).toBe('');
  });
