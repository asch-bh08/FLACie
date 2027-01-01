import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 5b4 (1 Jan): on a wide window Home's top was sometimes so tall that no row showed under it. Whatever the half circle shows, whatever plays and whatever picks were
// dealt: the next row's heading and a good part of its covers are in sight, and the buttons stand close under the half circle.
test.use({ locale: 'en-GB', actionTimeout: 8_000 });
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/'); await setupDone(page); await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 });
  const got = page.getByRole('button', { name: 'Got it' }); if (await got.isVisible()) await got.click();   // (the first visit's card stands between the block and the rows)
}
const read = (page: Page) => page.evaluate(() => {
  const r = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].find((e) => e.offsetParent)?.getBoundingClientRect(), t = document.querySelector<HTMLElement>('.home-tri')!;
  const bar = r('.player')?.top ?? innerHeight, head = r('.home-hero ~ .shelf .shelf-head'), acts = r('.htri-acts.under'), ball = [...document.querySelectorAll<HTMLElement>('.htri-dial .odial-stage button')].filter((e) => e.offsetParent && e.checkVisibility({ opacityProperty: true }) && +getComputedStyle(e).opacity > .2).map((e) => e.getBoundingClientRect().bottom);
  const tiles = [...document.querySelectorAll<HTMLElement>('.htri-tile')].filter((e) => e.offsetParent);
  return { under: Math.round(Math.min(bar, innerHeight) - (head?.bottom ?? 9999)), apart: Math.round((acts?.top ?? 0) - Math.max(...ball)), rows: new Set(tiles.map((e) => e.offsetTop)).size, n: tiles.length, h: Math.round(t.offsetHeight), grow: t.style.getPropertyValue('--grow'), top: t.style.getPropertyValue('--tri-top'), acts: t.style.getPropertyValue('--acts') };
});
for (const [w, h] of [[1909, 989], [1536, 730], [1366, 768]] as const)
  test(`the next row is in sight under Home's top, whatever it shows (${w}x${h})`, async ({ page }, info) => {
    test.setTimeout(120_000); await page.setViewportSize({ width: w, height: h }); await signIn(page); const seen: string[] = [], bad: string[] = [];
    const look = async (what: string) => { await page.waitForTimeout(500); let s = await read(page); for (let i = 0; i < 8 && !(s.under >= 48 && s.apart <= 48 && s.top); i++) { await page.waitForTimeout(250); s = await read(page); } const line = `${what}: ${JSON.stringify(s)}`; seen.push(line); if (s.under < 48 || s.apart > 48) bad.push(line); };
    const tab = (name: string) => page.locator('.htri-tabs').getByRole('button', { name }).or(page.locator('.htri-tabs').getByRole('tab', { name })).first().click();
    await look('opened');
    for (const t of ['Radio', 'Quick picks']) { await tab(t); await look(t); }   // (the test library has no playlists)
    for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'New picks' }).click(); await look(`deal ${i}`); }
    await tab('Radio'); await page.locator('.htri-station').first().click(); await look('a station on'); await page.screenshot({ path: `test-results/5b4-${w}-radio.png` });
    await page.getByRole('button', { name: /^(Stop|Pause)/ }).first().click(); await look('stopped');
    // names as a real library has them: all of one line, of two, of three, or mixed; with the player bar there and the station stopped, as it was seen
    for (let k = 0; k < 5; k++) {
      await page.evaluate((k) => document.querySelectorAll('.htri-tile-title').forEach((e, i) => { const n = k < 3 ? k + 1 : [1, 3, 4, 2, 3][(i * k) % 5]; e.firstChild!.nodeValue = 'Evening songs '.repeat(n).trim(); }), k); await look(`names ${k}`);
    }
    await page.screenshot({ path: `test-results/5b4-${w}-names.png` });
    await page.reload(); await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 }); await look('opened again');
    await page.locator('a[href="/library"]:visible').first().click(); await page.waitForTimeout(800); await page.locator('a[href="/"]:visible').first().click(); await look('back from Library');
    await page.setViewportSize({ width: w, height: h + 260 }); await page.waitForTimeout(500); await page.setViewportSize({ width: w, height: h }); await look('made taller and back'); await page.screenshot({ path: `test-results/5b4-${w}.png` });
    console.log(seen.join('\n')); expect(bad).toEqual([]);
  });
