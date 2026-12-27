import { test, expect, Page } from '@playwright/test';
import { uneven } from './even-gaps';

// The owner (1 Nov, before 1.0): "…", with no spacing bugs. Every main page at small and
// large phones, a tablet, a phone on its side and a short laptop: nothing scrolls sideways, no button pokes out of the window, no two buttons of the
// player overlap, and the full-screen player's controls are on screen. 4m7: and like things stand evenly spaced (even-gaps.ts).

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
}

const sizes: [string, number, number][] = [
  ['small phone', 320, 568], ['phone', 360, 740], ['S22', 384, 854], ['big phone', 430, 932],
  ['phone on its side', 844, 390], ['tablet', 768, 1024], ['short laptop', 1280, 640],
  // the landscape sweep (team log: never done): a big phone and a tablet on their sides too
  ['big phone on its side', 915, 412], ['tablet on its side', 1180, 820],
];
const pages = ['/', '/search', '/songs', '/albums', '/playlists', '/favorites', '/settings', '/import', '/account', '/devices'];
// pages looked at for even spacing only: each loaded once and pulled to every size
const more = ['/library', '/artists', '/genres', '/charts', '/recent', '/radio', '/jam', '/downloads', '/explore', '/headphones', '/search?q=brass', '/artist/The%20Prodigy', '/genre/Electronic'];

/** Buttons and links whose box reaches outside the window sideways (hidden ones and ones inside a sideways-scrolling row don't count). */
async function poking(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scrollsSideways = (e: Element | null): boolean => {
      for (let p = e?.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if ((s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden') && p.scrollWidth > p.clientWidth + 1) return true; }
      return false;
    };
    return [...document.querySelectorAll('button, a, input, select')].filter((e) => {
      const el = e as HTMLElement; if (!el.offsetParent || getComputedStyle(el).visibility === 'hidden') return false;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false;
      return (r.left < -1 || r.right > w + 1) && !scrollsSideways(el);
    }).slice(0, 8).map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.tagName).trim().slice(0, 40));
  });
}

for (const [name, w, h] of sizes) {
  test.describe(`fits a ${name} (${w} x ${h})`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: w, height: h }); await signIn(page); });

    test('every main page: no sideways scroll, nothing pokes out, even gaps', async ({ page }) => {
      const bad: string[] = [];
      for (const p of pages) {
        await page.goto(p); await page.waitForLoadState('load'); await page.waitForTimeout(700);
        // a row still sliding in is a little wider than its place for a moment: what is left after two seconds is wrong
        let sw = 0, out: string[] = [];
        for (let i = 0; i < 8; i++) {
          sw = await page.evaluate(() => document.documentElement.scrollWidth); out = await poking(page);
          if (sw <= w + 1 && !out.length) break;
          await page.waitForTimeout(250);
        }
        if (sw > w + 1) bad.push(`${p}: page is ${sw} wide`);
        if (out.length) bad.push(`${p}: ${out.join(', ')}`);
        bad.push(...(await uneven(page)).map((l) => `${p}: ${l}`));
      }
      expect(bad).toEqual([]);
    });

    test('the full-screen player fits: its controls on screen, none overlapping', async ({ page }) => {
      await page.goto('/songs');
      await page.locator('.tracks .track-main').first().click();
      await expect(page.locator('.player')).toBeVisible();
      await page.locator('.player .bar-song').click();
      await expect(page.locator('.ls')).toBeVisible();
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth, vh = window.innerHeight;
        const els = [...document.querySelectorAll('.ls-transport button, .ls-play, .ls-actions button')].filter((e) => (e as HTMLElement).offsetParent !== null);
        const boxes = els.map((e) => ({ n: e.getAttribute('aria-label') || (e as HTMLElement).innerText.trim() || e.className, b: e.getBoundingClientRect() }));
        const off = boxes.filter(({ b }) => b.left < -1 || b.right > vw + 1 || b.top < -1 || b.bottom > vh + 1).map((x) => x.n);
        const over: string[] = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].b, b = boxes[j].b;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) over.push(`${boxes[i].n} / ${boxes[j].n}`);
        }
        return { off, over, sw: document.documentElement.scrollWidth, vw };
      });
      expect(r.off).toEqual([]);
      expect(r.over).toEqual([]);
      expect(r.sw).toBeLessThanOrEqual(r.vw + 1);
      await page.screenshot({ path: `test-results/shots/fit-player-${w}x${h}.png` });
    });
  });
}

test('the other pages, and an album: even gaps at every size', async ({ page }) => {
  test.setTimeout(180_000); await signIn(page); const bad = new Map<string, string[]>();
  const look = async (p: string) => {
    for (const [, w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
      // (what is still being set for the new size is looked at again)
      let l = await uneven(page); if (l.length) { await page.waitForTimeout(700); l = await uneven(page); }
      for (const x of l) bad.set(`${p}: ${x.replace(/ [\d, -]+ px$/, '')}`, [...(bad.get(`${p}: ${x.replace(/ [\d, -]+ px$/, '')}`) ?? []), `${w}x${h} ${x.match(/ ([\d, -]+ px)$/)![1]}`]);
    }
  };
  const open = async (p: string) => { await page.goto(p); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.waitForTimeout(700); };
  for (const p of more) { await open(p); await look(p); }
  await open('/albums'); await page.locator('main a.card[href^="/album/"]').first().click(); await page.locator('main .track-main').first().waitFor(); await page.waitForTimeout(700); await look('an album');
  expect([...bad].map(([k, v]) => `${k}: ${v.slice(0, 4).join('; ')}${v.length > 4 ? ` (+${v.length - 4} sizes)` : ''}`)).toEqual([]);
});

// the check itself, on a made-up page: an even row and grid pass, one card pushed 10 px along and one row set lower are both said
test('the even-gaps check sees an uneven row', async ({ page }) => {
  await page.setContent(`<style>body{margin:0}.g{display:grid;grid-template-columns:repeat(3,100px);gap:12px}.c{height:60px}</style>
    <div class="g">${'<div class="c">x</div>'.repeat(9)}</div>`);
  expect(await uneven(page)).toEqual([]);
  await page.addStyleTag({ content: '.c:nth-child(2){margin-left:10px;width:90px}.c:nth-child(n+7){position:relative;top:9px}' });
  expect(await uneven(page)).toEqual(['div.g > div.c: gaps in a row 22, 12 px', 'div.g > div.c: gaps between rows 12, 21 px']);
});
