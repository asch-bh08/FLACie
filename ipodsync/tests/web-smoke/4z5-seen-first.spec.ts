import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4z5 (30 Dec): faults of 29 Dec that no test saw, each measured here: the folded side menu lost its boxes and the open one had grown (4y1), the holes
// beside Home's half circle with the menu folded (4y2), its row of buttons not under the cover (4y5), Now Playing's bar without a way to the whole queue (4y3).
// The others stand with their own part: covers 4n1 and CoverVetting, Liked songs 4x6, stations 4v0, the DJ's words 1z, lyrics LyricsSoundAlike, the phone's marks SongLabels.
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await setupDone(page);
}
/** The boxes of the side menu: links that stand against each other on the same ground, as the eye groups them. */
const boxes = (page: Page) => page.evaluate(() => {
  const l = [...document.querySelectorAll<HTMLElement>('.rail a')].filter((e) => e.offsetParent).map((e) => ({ at: e.getAttribute('href'), r: e.getBoundingClientRect(), bg: getComputedStyle(e).backgroundColor })).sort((a, b) => a.r.top - b.r.top);
  const out: string[][] = []; let foot = -99;
  for (const x of l) { if (x.r.top - foot > 3) out.push([]); out.at(-1)!.push(x.at + ''); foot = x.r.bottom; }
  return { out, bare: l.filter((x) => x.bg === 'rgba(0, 0, 0, 0)').length, w: document.querySelector('.rail')!.getBoundingClientRect().width };
});

test('the side menu has the same boxes open and folded, and is no wider than its words need', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  const open = await boxes(page);
  expect(open.out.length).toBeGreaterThanOrEqual(3); expect(open.bare).toBe(0); expect(open.w).toBeLessThanOrEqual(210);
  await page.locator('button.top-burger').click(); await expect(page.locator('.app.collapsed')).toBeVisible(); await page.waitForTimeout(600);
  const shut = await boxes(page);
  expect(shut.out).toEqual(open.out); expect(shut.bare).toBe(0); expect(shut.w).toBeLessThan(90);
});

for (const [w, h, folded] of [[1440, 900, false], [1920, 1080, true]] as const)
  test(`Home's half circle: even room on both sides, its buttons under the cover (${w}${folded ? ', menu folded' : ''})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    if (folded) await page.locator('button.top-burger').click();
    const row = page.locator('.home-tri .htri-acts.under').first(); await expect(row).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1200);
    const m = await page.evaluate(() => {
      const r = (e: Element) => e.getBoundingClientRect(), stage = r(document.querySelector('.home-tri .odial-stage')!);
      const b = [...document.querySelectorAll<HTMLElement>('.home-tri .htri-acts.under > *')].filter((e) => e.offsetParent).map(r);
      const greet = r(document.querySelector('.home-tri')!);
      return { mid: stage.left + stage.width / 2, l: b[0].left, r: b.at(-1)!.right, gaps: b.slice(1).map((x, i) => Math.round(x.left - b[i].right)), hs: b.map((x) => Math.round(x.height)), ws: b.map((x) => Math.round(x.width)), edge: innerWidth - greet.right };
    });
    expect(Math.abs((m.l + m.r) / 2 - m.mid), JSON.stringify(m)).toBeLessThanOrEqual(3);
    expect(Math.max(...m.gaps) - Math.min(...m.gaps), JSON.stringify(m)).toBeLessThanOrEqual(1);
    expect(Math.min(...m.hs), JSON.stringify(m)).toBeGreaterThanOrEqual(44);
    expect(m.edge, 'the right column stands off the edge').toBeGreaterThanOrEqual(16);
  });

test("Now Playing's bar opens the whole queue from its Up next card", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/songs'); await page.getByRole('button', { name: /^Play .+ by / }).first().click();
  await page.locator('section.player .bar-song').click(); await expect(page.locator('.np')).toBeVisible();
  const card = page.locator('.ls-dock-next .ls-peek'); await expect(card).toBeVisible({ timeout: 15_000 });
  for (const w of [1366, 1920, 1440]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(700); console.log('card', w, (await card.boundingBox())!.width); await page.screenshot({ path: `test-results/4z5-bar-${w}.png`, clip: { x: 0, y: 700, width: w, height: 200 } });
    await expect(card.locator(':scope > svg'), `the queue's sign at ${w}`).toBeVisible();
  }
  await page.locator('.ls-seg [aria-label="Info"]').click(); await expect(page.locator('.ls-panel .q-head')).toHaveCount(0);
  await card.click(); await expect(page.locator('.ls-panel .q-head')).toBeVisible();
});
