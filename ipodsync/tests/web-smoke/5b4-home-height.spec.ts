import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 5b4 (1 Jan): on a wide window Home's top was sometimes so tall that no row showed under it. Whatever the half circle shows, whatever plays and whatever picks were
// dealt: the next row's heading and a good part of its covers are in sight, and the buttons stand close under the half circle.
test.use({ locale: 'en-GB' });
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/'); await setupDone(page); await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 });
}
const read = (page: Page) => page.evaluate(() => {
  const r = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].find((e) => e.offsetParent)?.getBoundingClientRect(), t = document.querySelector<HTMLElement>('.home-tri')!;
  const bar = r('.player')?.top ?? innerHeight, head = r('.home-hero ~ .shelf .shelf-head'), acts = r('.htri-acts.under'), ball = [...document.querySelectorAll<HTMLElement>('.htri-dial .odial-stage button')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().bottom);
  const tiles = [...document.querySelectorAll<HTMLElement>('.htri-tile')].filter((e) => e.offsetParent);
  return { under: Math.round(Math.min(bar, innerHeight) - (head?.bottom ?? 9999)), apart: Math.round((acts?.top ?? 0) - Math.max(...ball)), rows: new Set(tiles.map((e) => e.offsetTop)).size, n: tiles.length, h: Math.round(t.offsetHeight), grow: t.style.getPropertyValue('--grow'), top: t.style.getPropertyValue('--tri-top'), acts: t.style.getPropertyValue('--acts') };
});
for (const [w, h] of [[1920, 945], [1536, 730], [1366, 768]] as const)
  test(`the next row is in sight under Home's top, whatever it shows (${w}x${h})`, async ({ page }, info) => {
    test.setTimeout(120_000); await page.setViewportSize({ width: w, height: h }); await signIn(page); const seen: string[] = [], bad: string[] = [];
    const look = async (what: string) => { await page.waitForTimeout(900); const s = await read(page), line = `${what}: ${JSON.stringify(s)}`; seen.push(line); if (s.under < 60 || s.apart > 48) bad.push(line); };
    const tab = (name: string) => page.locator('.htri-tabs').getByRole('button', { name }).or(page.locator('.htri-tabs').getByRole('tab', { name })).first().click();
    await look('opened');
    for (const t of ['Quick picks', 'Radio', 'Playlists']) { await tab(t); await look(t); }
    for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'New picks' }).click(); await look(`deal ${i}`); }
    await tab('Radio'); await page.locator('.htri-station').first().click(); await look('a station on'); await page.screenshot({ path: `test-results/5b4-${w}-radio.png` });
    await page.getByRole('button', { name: /^(Stop|Pause)/ }).first().click(); await look('stopped'); await page.reload(); await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 }); await look('opened again');
    await page.locator('a[href="/library"]:visible').first().click(); await page.waitForTimeout(800); await page.locator('a[href="/"]:visible').first().click(); await look('back from Library');
    await page.setViewportSize({ width: w, height: h + 260 }); await page.waitForTimeout(500); await page.setViewportSize({ width: w, height: h }); await look('made taller and back'); await page.screenshot({ path: `test-results/5b4-${w}.png` });
    console.log(seen.join('\n')); expect(bad).toEqual([]);
  });
