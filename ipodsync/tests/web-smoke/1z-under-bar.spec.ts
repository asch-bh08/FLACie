import { test, expect, type Page } from '@playwright/test';

// plan D3 (13 Dec): nothing hidden under the player bar on any page: with a song playing, a page scrolled to its end shows its last thing above the bar
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  // (27 Dec, 52112085786: once the sign-in waited three minutes for the next page and said nothing of what held it. It now gives up after one and names what was still on its way)
  const open = new Set<string>(); page.on('request', (r) => open.add(`${r.method()} ${r.url()}`)); for (const e of ['requestfinished', 'requestfailed'] as const) page.on(e as 'requestfinished', (r) => open.delete(`${r.method()} ${r.url()}`));
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 }).catch((e) => { throw new Error(`the sign-in went nowhere: at ${page.url()}, still on its way: ${[...open].join(' | ') || 'nothing'}. ${e.message}`); });
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`pages end above the player bar (${w}x${h})`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/songs');
    await page.waitForTimeout(2000);
    await page.locator('button.track-main').first().click({ timeout: 20_000 });
    await expect(page.locator('.bar').first()).toBeVisible({ timeout: 15_000 });
    const bad: string[] = [];
    for (const path of ['/', '/library', '/songs', '/favourites', '/settings', '/radio', '/devices']) {
      await page.evaluate((p) => (window as any).Blazor.navigateTo(p), path); await page.waitForTimeout(2500);
      const r = await page.evaluate(async () => {
        const bar = [...document.querySelectorAll('.bar')].find((b) => b.getBoundingClientRect().height > 0) as HTMLElement | undefined;
        if (!bar) return 'no bar';
        // every scroller on the page to its end
        // (long lists grow as they scroll: again until the length stops changing)
        let last = -1;
        for (let i = 0; i < 40; i++) {
          let total = 0;
          for (const el of [document.scrollingElement!, ...document.querySelectorAll('*')] as HTMLElement[]) {
            const s = getComputedStyle(el); if (el === document.scrollingElement || /(auto|scroll)/.test(s.overflowY)) { el.scrollTop = el.scrollHeight; total += el.scrollHeight; }
          }
          await new Promise((r) => setTimeout(r, 400));
          if (total === last) break; last = total;
        }
        const top = bar.getBoundingClientRect().top;
        // the last visible things that can be read or tapped, outside the bar and fixed layers
        const items = [...document.querySelectorAll('main a, main button, main p, main li, main h2, main input')].filter((e) => {
          const b = e.getBoundingClientRect(); if (b.width === 0 || b.height === 0) return false;
          if (!(e as any).checkVisibility({ contentVisibilityAuto: false })) return false;   // (inside a closed <details>: Chrome gives it a size now, but it is not on screen)
          for (let p: Element | null = e; p; p = p.parentElement) { const st = getComputedStyle(p); if (st.position === 'fixed' || st.visibility === 'hidden') return false; if (p.matches('[role=dialog], .row-scroll')) break; }
          return true;
        });
        const low = items.map((e) => ({ e, b: e.getBoundingClientRect() })).filter((x) => x.b.bottom > top + 2 && x.b.top < window.innerHeight);
        return low.length ? low.slice(0, 2).map((x) => `${x.e.tagName}.${(x.e as HTMLElement).className} "${(x.e.textContent || '').trim().slice(0, 30)}" bottom ${Math.round(x.b.bottom)} > bar ${Math.round(top)}`).join('; ') : '';
      });
      if (r) { bad.push(`${path}: ${r}`); await page.screenshot({ path: `test-results/under-bar-${w}-${path.replace(/\//g, '_')}.png` }); }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
}
